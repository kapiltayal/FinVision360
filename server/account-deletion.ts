import type { Pool } from "pg";

export type DeleteUserAccountOptions = {
  pool: Pool;
  userId: string;
  deleteSupabaseUser: (supabaseId: string) => Promise<void>;
  revokePlaidToken?: (accessToken: string) => Promise<void>;
};

export type DeleteUserAccountResult = {
  deleted: boolean;
  revokedPlaidCount: number;
};

/**
 * Atomically deletes a user and all user-owned database rows, deleting the
 * Supabase Auth user before committing so a Supabase failure rolls back the
 * local database cleanly. Plaid tokens are revoked best-effort after commit.
 */
export async function deleteUserAccount({
  pool,
  userId,
  deleteSupabaseUser,
  revokePlaidToken,
}: DeleteUserAccountOptions): Promise<DeleteUserAccountResult> {
  const client = await pool.connect();
  let plaidTokens: string[] = [];

  try {
    await client.query("BEGIN");

    const { rows: [userRow] } = await client.query<{ id: string; supabase_id: string | null }>(
      "SELECT id, supabase_id FROM users WHERE id = $1 FOR UPDATE",
      [userId],
    );

    if (!userRow) {
      await client.query("ROLLBACK");
      return { deleted: false, revokedPlaidCount: 0 };
    }

    const { rows: plaidRows } = await client.query<{ access_token: string }>(
      "SELECT access_token FROM plaid_items WHERE user_id = $1",
      [userId],
    );
    plaidTokens = plaidRows.map((row) => row.access_token).filter(Boolean);

    // Delete tables with NO ACTION FKs or without ON DELETE CASCADE on users.id.
    // estate_beneficiary_entries must be deleted before estate_beneficiary_people.
    await client.query("DELETE FROM estate_beneficiary_entries WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM estate_beneficiary_people WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM estate_beneficiaries WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM estate_contacts WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM estate_documents WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM transaction_change_history WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM transaction_import_receipts WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM transactions WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM ai_advisor_history WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM ai_usage WHERE user_id = $1", [userId]);

    // Deleting from users cascades to all remaining user-owned tables.
    await client.query("DELETE FROM users WHERE id = $1", [userId]);

    if (userRow.supabase_id) {
      await deleteSupabaseUser(userRow.supabase_id);
    }

    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection is already broken.
    }
    throw error;
  } finally {
    client.release();
  }

  let revokedPlaidCount = 0;
  if (revokePlaidToken && plaidTokens.length > 0) {
    for (const token of plaidTokens) {
      try {
        await revokePlaidToken(token);
        revokedPlaidCount += 1;
      } catch {
        // Best-effort revocation after local deletion has committed.
      }
    }
  }

  return { deleted: true, revokedPlaidCount };
}
