import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import type { Express } from "express";
import { requireAuth } from "./auth";
import { registerRoutes } from "./routes";
import { pool } from "./db";

test("insurance and recommendation writes cannot accept a body-supplied owner", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async () => {
  const handlers = new Map<string, Function[]>();
  const app: any = { use() {}, set() {} };
  for (const method of ["get", "post", "put", "patch", "delete"]) {
    app[method] = (path: string, ...callbacks: Function[]) => handlers.set(`${method} ${path}`, callbacks);
  }
  await registerRoutes(createServer(), app as Express);

  const userA = randomUUID();
  const userB = randomUUID();
  const userIds = [userA, userB];
  const call = async (
    method: string,
    path: string,
    userId: string,
    options: { params?: Record<string, string>; body?: Record<string, unknown> } = {},
  ) => {
    const callbacks = handlers.get(`${method} ${path}`);
    assert.ok(callbacks, `registered handler ${method} ${path}`);
    assert.equal(callbacks[0], requireAuth, `${method} ${path} remains authentication-protected`);
    const response: any = {
      code: 200,
      body: undefined,
      status(code: number) { this.code = code; return this; },
      json(body: unknown) { this.body = body; return this; },
      send(body?: unknown) { this.body = body; return this; },
    };
    await callbacks[callbacks.length - 1]({
      user: { id: userId }, params: options.params ?? {}, body: options.body ?? {},
    }, response);
    return response;
  };

  let insurancePolicyAId: number | undefined;
  try {
    await pool.query("INSERT INTO users(id) VALUES ($1), ($2)", userIds);
    await pool.query(
      `INSERT INTO recommendation_settings(user_id, interest_earning_threshold, ai_advisor_name)
       VALUES ($1, 900, 'Owner B')`,
      [userB],
    );

    const createdPolicy = await call("post", "/api/insurance", userA, {
      body: { type: "life", name: "Owner A policy", userId: userB, provider: "Initial provider" },
    });
    assert.equal(createdPolicy.code, 201);
    insurancePolicyAId = createdPolicy.body.id;
    assert.equal(createdPolicy.body.userId, userA, "insurance creation ignores a body-supplied owner");

    const editedPolicy = await call("put", "/api/insurance/:id", userA, {
      params: { id: String(insurancePolicyAId) },
      body: { provider: "Updated provider", userId: userB },
    });
    assert.equal(editedPolicy.code, 200);
    assert.equal(editedPolicy.body.userId, userA, "insurance updates cannot reassign ownership");
    assert.equal(editedPolicy.body.provider, "Updated provider");
    assert.equal((await pool.query(
      "SELECT user_id FROM insurance_policies WHERE id=$1",
      [insurancePolicyAId],
    )).rows[0].user_id, userA);

    const savedSettings = await call("put", "/api/recommendation-settings", userA, {
      body: { userId: userB, interestEarningThreshold: 123, aiAdvisorName: "Owner A" },
    });
    assert.equal(savedSettings.body.userId, userA, "settings upsert uses the authenticated owner");
    const settingsByOwner = (await pool.query(
      "SELECT user_id, interest_earning_threshold FROM recommendation_settings WHERE user_id=ANY($1::varchar[]) ORDER BY user_id",
      [userIds],
    )).rows.map((row) => [row.user_id, Number(row.interest_earning_threshold)]);
    assert.deepEqual(settingsByOwner, [
      [userA, 123], [userB, 900],
    ].sort(([left], [right]) => String(left).localeCompare(String(right))),
    "settings writes cannot create or overwrite another user's settings");
  } finally {
    await pool.query("DELETE FROM users WHERE id=ANY($1::varchar[])", [userIds]);
    await pool.end();
  }
});
