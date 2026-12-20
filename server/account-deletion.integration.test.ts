import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { pool } from "./db";
import { deleteUserAccount } from "./account-deletion";

async function seedTestUser(suffix: string) {
  const userId = `acct-del-test-${suffix}`;
  const supabaseId = `sb-${suffix}`;
  const email = `acct-del-${suffix}@example.com`;
  const plaidToken = `access-sandbox-${suffix}`;

  await pool.query(
    `INSERT INTO users (id, email, full_name, supabase_id) VALUES ($1, $2, $3, $4)`,
    [userId, email, `Test User ${suffix}`, supabaseId],
  );

  const { rows: [asset] } = await pool.query<{ id: number }>(
    `INSERT INTO assets (user_id, name, category, value) VALUES ($1, 'Checking', 'cash', '1000.00') RETURNING id`,
    [userId],
  );

  await pool.query(
    `INSERT INTO plaid_items (user_id, access_token, item_id, institution_name) VALUES ($1, $2, $3, 'Test Bank')`,
    [userId, plaidToken, `item-${suffix}`],
  );

  const { rows: [designation] } = await pool.query<{ id: number }>(
    `INSERT INTO estate_beneficiaries (user_id, asset_id, has_beneficiary) VALUES ($1, $2, true) RETURNING id`,
    [userId, asset.id],
  );

  const { rows: [person] } = await pool.query<{ id: number }>(
    `INSERT INTO estate_beneficiary_people (user_id, name, normalized_name) VALUES ($1, 'Alex Doe', 'alex doe') RETURNING id`,
    [userId],
  );

  await pool.query(
    `INSERT INTO estate_beneficiary_entries (designation_id, user_id, asset_id, beneficiary_name, beneficiary_id, allocation_percentage)
     VALUES ($1, $2, $3, 'Alex Doe', $4, '100.00')`,
    [designation.id, userId, asset.id, person.id],
  );

  await pool.query(
    `INSERT INTO estate_contacts (user_id, name, role) VALUES ($1, 'Pat Attorney', 'attorney')`,
    [userId],
  );

  await pool.query(
    `INSERT INTO estate_documents (user_id, document_type, is_complete) VALUES ($1, 'will', true)`,
    [userId],
  );

  const { rows: [tx] } = await pool.query<{ id: number }>(
    `INSERT INTO transactions (user_id, date, description, amount, type) VALUES ($1, '2026-01-15', 'Coffee', '5.50', 'expense') RETURNING id`,
    [userId],
  );

  await pool.query(
    `INSERT INTO transaction_change_history (user_id, transaction_id, field, old_value, new_value)
     VALUES ($1, $2, 'description', 'Coffee', 'Morning Coffee')`,
    [userId, tx.id],
  );

  await pool.query(
    `INSERT INTO transaction_import_receipts (user_id, request_id, payload_hash, result)
     VALUES ($1, $2, 'hash', '{}'::jsonb)`,
    [userId, crypto.randomUUID()],
  );

  await pool.query(
    `INSERT INTO ai_advisor_history (user_id, query_type, query_text, response_text)
     VALUES ($1, 'scenario', 'What if?', 'Here is the analysis.')`,
    [userId],
  );

  await pool.query(
    `INSERT INTO ai_usage (user_id, usage_month) VALUES ($1, '2026-01-01')`,
    [userId],
  );

  return { userId, supabaseId, plaidToken };
}

async function countUserRows(userId: string) {
  const tables = [
    ["users", "id"],
    ["assets", "user_id"],
    ["plaid_items", "user_id"],
    ["estate_beneficiaries", "user_id"],
    ["estate_beneficiary_people", "user_id"],
    ["estate_beneficiary_entries", "user_id"],
    ["estate_contacts", "user_id"],
    ["estate_documents", "user_id"],
    ["transactions", "user_id"],
    ["transaction_change_history", "user_id"],
    ["transaction_import_receipts", "user_id"],
    ["ai_advisor_history", "user_id"],
    ["ai_usage", "user_id"],
  ] as const;

  const counts: Record<string, number> = {};
  for (const [table, col] of tables) {
    const { rows: [row] } = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ${table} WHERE ${col} = $1`,
      [userId],
    );
    counts[table] = Number(row.cnt);
  }
  return counts;
}

test("deleteUserAccount rolls back local DB if Supabase deletion fails, and deletes all user data on success without affecting other users", async () => {
  const runId = crypto.randomBytes(4).toString("hex");
  const victim = await seedTestUser(`victim-${runId}`);
  const bystander = await seedTestUser(`bystander-${runId}`);

  try {
    // 1. Failure in Supabase deletion must roll back all DB changes and not revoke Plaid tokens.
    const revokedOnFailure: string[] = [];
    await assert.rejects(
      () =>
        deleteUserAccount({
          pool,
          userId: victim.userId,
          deleteSupabaseUser: async () => {
            throw new Error("Supabase outage");
          },
          revokePlaidToken: async (token) => {
            revokedOnFailure.push(token);
          },
        }),
      /Supabase outage/,
    );
    assert.deepEqual(revokedOnFailure, []);
    const countsAfterRollback = await countUserRows(victim.userId);
    for (const [table, count] of Object.entries(countsAfterRollback)) {
      assert.equal(count, 1, `Expected ${table} row to survive rollback`);
    }

    // 2. Successful deletion removes every victim row, calls Supabase & Plaid, and preserves bystander.
    const deletedSupabaseIds: string[] = [];
    const revokedTokens: string[] = [];
    const result = await deleteUserAccount({
      pool,
      userId: victim.userId,
      deleteSupabaseUser: async (supabaseId) => {
        deletedSupabaseIds.push(supabaseId);
      },
      revokePlaidToken: async (token) => {
        revokedTokens.push(token);
      },
    });

    assert.equal(result.deleted, true);
    assert.equal(result.revokedPlaidCount, 1);
    assert.deepEqual(deletedSupabaseIds, [victim.supabaseId]);
    assert.deepEqual(revokedTokens, [victim.plaidToken]);

    const victimCountsAfter = await countUserRows(victim.userId);
    for (const [table, count] of Object.entries(victimCountsAfter)) {
      assert.equal(count, 0, `Expected ${table} to have 0 rows after deletion`);
    }

    const bystanderCounts = await countUserRows(bystander.userId);
    for (const [table, count] of Object.entries(bystanderCounts)) {
      assert.equal(count, 1, `Expected bystander ${table} to remain untouched`);
    }

    // 3. Re-deleting a missing user returns deleted: false without calling Supabase.
    let calledAgain = false;
    const missingResult = await deleteUserAccount({
      pool,
      userId: victim.userId,
      deleteSupabaseUser: async () => {
        calledAgain = true;
      },
    });
    assert.equal(missingResult.deleted, false);
    assert.equal(calledAgain, false);
  } finally {
    // Clean up bystander and any leftover victim data.
    for (const uid of [victim.userId, bystander.userId]) {
      await deleteUserAccount({
        pool,
        userId: uid,
        deleteSupabaseUser: async () => {},
      }).catch(() => {});
    }
    await pool.end();
  }
});
