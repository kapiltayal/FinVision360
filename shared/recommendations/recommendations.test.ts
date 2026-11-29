import assert from "node:assert/strict";
import { test } from "node:test";
import { generateProactiveRecommendations, type RecommendationContext } from "./index";
import { proactiveRecommendationRules } from "./rules";

function healthy(overrides: Partial<RecommendationContext> = {}): RecommendationContext {
  return {
    assets: [
      { category: "Savings Account", value: "9000" },
      { category: "Employer Retirement", value: "10000" },
    ],
    liabilities: [],
    policies: [{ type: "life" }, { type: "health" }],
    cashFlow: { income: 5000, expenses: 3000, savingsRate: 40 },
    retirement401kBalance: null,
    ...overrides,
  };
}

const find = (context: RecommendationContext, id: string) =>
  generateProactiveRecommendations(context).find(rec => rec.id === id);

test("healthy inputs retain the existing all-clear message", () => {
  const result = generateProactiveRecommendations(healthy());
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "financial-health");
  assert.equal(result[0].monthlyPotential, 0);
});

test("emergency target is three months with the same priority boundary", () => {
  const context = healthy({ assets: [{ category: "Checking Account", value: "4499" }] });
  const recommendation = find(context, "emergency-fund")!;
  assert.equal(recommendation.priority, "high");
  assert.equal(recommendation.monthlyPotential, 4501 / 12);
  assert.match(recommendation.description, /\$4,499.*\$9,000/);
  context.assets = [{ category: "Checking Account", value: "4500" }];
  assert.equal(find(context, "emergency-fund")?.priority, "medium");
  context.assets = [{ category: "Checking Account", value: "9000" }];
  assert.equal(find(context, "emergency-fund"), undefined);
});

test("no expense history does not create an emergency shortfall", () => {
  assert.equal(find(healthy({
    assets: [],
    cashFlow: { income: 0, expenses: 0, savingsRate: 0 },
  }), "emergency-fund"), undefined);
});

test("credit card calculations retain the existing unweighted APR formula", () => {
  const result = find(healthy({ liabilities: [
    { category: "credit_card", balance: "1000", interestRate: "20" },
    { category: "credit_card", balance: "3000", interestRate: "30" },
    { category: "mortgage", balance: "90000", interestRate: "50" },
  ] }), "high-interest-debt")!;
  assert.match(result.description, /\$4,000.*25.0%/);
  assert.equal(result.monthlyPotential, 4000 * 0.25 / 12);
});

test("unknown and invalid APRs are excluded, while explicit zero remains known", () => {
  const cards = [null, "", " ", "invalid", "-1", "Infinity"].map(interestRate => ({
    category: "credit_card", balance: "1000", interestRate,
  }));
  assert.equal(find(healthy({ liabilities: cards }), "high-interest-debt"), undefined);
  cards.push({ category: "credit_card", balance: "1000", interestRate: "30" });
  cards.push({ category: "credit_card", balance: "1000", interestRate: "0" });
  assert.equal(find(healthy({ liabilities: cards }), "high-interest-debt"), undefined);
  cards[cards.length - 2].interestRate = "32";
  assert.equal(find(healthy({ liabilities: cards }), "high-interest-debt")?.monthlyPotential, 2000 * 0.16 / 12);
});

test("savings recommendations retain 10% priority and 20% target boundaries", () => {
  for (const [rate, priority] of [[9, "high"], [10, "medium"], [19, "medium"]] as const) {
    const rec = find(healthy({ cashFlow: { income: 5000, expenses: 3000, savingsRate: rate } }), "savings-rate")!;
    assert.equal(rec.priority, priority);
    assert.equal(rec.monthlyPotential, 5000 * (0.2 - rate / 100));
  }
  assert.equal(find(healthy({ cashFlow: { income: 0, expenses: 0, savingsRate: 0 } }), "savings-rate"), undefined);
  assert.equal(find(healthy({ cashFlow: { income: 5000, expenses: 4000, savingsRate: 20 } }), "savings-rate"), undefined);
});

test("insurance rule names only missing critical coverage", () => {
  const rec = find(healthy({ policies: [{ type: "life" }, { type: "auto" }] }), "insurance-gaps")!;
  assert.match(rec.description, /missing health insurance/);
  assert.equal(rec.monthlyPotential, 0);
  assert.equal(find(healthy(), "insurance-gaps"), undefined);
});

test("either retirement assets or a 401k balance suppresses the retirement rule", () => {
  assert.ok(find(healthy({ assets: [], retirement401kBalance: null }), "retirement-savings"));
  assert.equal(find(healthy({ assets: [], retirement401kBalance: "100" }), "retirement-savings"), undefined);
  assert.equal(find(healthy({ retirement401kBalance: "0" }), "retirement-savings"), undefined);
});

test("engine returns all five matches in original order, without presentation limits", () => {
  const result = generateProactiveRecommendations(healthy({
    assets: [], policies: [],
    liabilities: [{ category: "credit_card", balance: "1000", interestRate: "25" }],
    cashFlow: { income: 1000, expenses: 950, savingsRate: 5 },
  }));
  assert.deepEqual(result.map(rec => rec.id), proactiveRecommendationRules.map(rule => rule.id));
  assert.equal(new Set(result.map(rec => rec.id)).size, 5);
});

test("runs are deterministic, isolated and do not mutate financial inputs", () => {
  const context = healthy();
  const before = JSON.stringify(context);
  const result = generateProactiveRecommendations(context);
  generateProactiveRecommendations(healthy({ assets: [], policies: [] }));
  assert.deepEqual(generateProactiveRecommendations(context), result);
  assert.equal(JSON.stringify(context), before);
});
