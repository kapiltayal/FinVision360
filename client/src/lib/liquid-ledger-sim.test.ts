import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildInitialStateFromUserData,
  computeFlowMetrics,
  computeNiceScaleMax,
  formatScaleTick,
  scalePipeWidth,
  scaleTankFill,
  stepSimulationMonth,
  type LiquidLedgerState,
} from "./liquid-ledger-sim";

describe("Liquid Ledger simulation engine", () => {
  it("maps user assets, liabilities, and cash flow categories into initial state", () => {
    const state = buildInitialStateFromUserData({
      assets: [
        {
          id: 1,
          userId: "u1",
          name: "Brokerage",
          category: "investment",
          value: "120000",
          interestRate: "6.00",
          institution: null,
          notes: null,
          createdAt: new Date(),
        },
        {
          id: 2,
          userId: "u1",
          name: "Checking",
          category: "bank_account",
          value: "30000",
          interestRate: null,
          institution: null,
          notes: null,
          createdAt: new Date(),
        },
      ],
      liabilities: [
        {
          id: 1,
          userId: "u1",
          name: "Auto Loan",
          category: "auto_loan",
          balance: "18000",
          interestRate: "5.50",
          minimumPayment: "450",
          maturityDate: null,
          institution: null,
          notes: null,
          createdAt: new Date(),
        },
      ],
      cashFlowSummary: {
        averages: { income: 7500, expenses: 4200, net: 3300, savingsRate: 44 },
        categories: [
          { type: "income", subcategory: "salary", total: 72000, average: 6000, transactionCount: 12 },
          { type: "income", subcategory: "freelance", total: 18000, average: 1500, transactionCount: 6 },
          { type: "expense", subcategory: "housing", total: 24000, average: 2000, transactionCount: 12 },
        ],
      },
    });

    assert.equal(state.assets, 150000);
    assert.equal(state.liabilities, 18000);
    assert.equal(state.assetAnnualYieldPct, 6);
    assert.equal(state.liabilityAnnualAprPct, 5.5);
    assert.equal(state.monthlyExpenses, 4200);
    assert.equal(state.cumulativeExpenses, 4200);
    assert.equal(state.monthlyDebtPayment, 450);
    assert.equal(state.incomeStreams.length, 2);
    assert.equal(state.incomeStreams[0].name, "Salary");
    assert.equal(state.incomeStreams[0].monthlyAmount, 6000);
  });

  it("computes shared linear tank scale with clean $K / $M markings", () => {
    assert.equal(computeNiceScaleMax(420000), 500000);
    assert.equal(computeNiceScaleMax(1200000), 1600000);
    assert.equal(formatScaleTick(0), "$0");
    assert.equal(formatScaleTick(250000), "$250K");
    assert.equal(formatScaleTick(1000000), "$1M");
    assert.equal(formatScaleTick(1500000), "$1.5M");
  });

  it("computes surplus flows and aligns both tanks on the exact same linear scale", () => {
    const state: LiquidLedgerState = {
      assets: 250000,
      liabilities: 125000,
      assetAnnualYieldPct: 6,
      liabilityAnnualAprPct: 5,
      incomeStreams: [
        { id: "inc-1", name: "Salary", monthlyAmount: 8000, color: "#0f766e" },
        { id: "inc-2", name: "Side", monthlyAmount: 400, color: "#0369a1" },
      ],
      monthlyExpenses: 4500,
      monthlyDebtPayment: 1000,
      cumulativeExpenses: 4500,
    };

    const metrics = computeFlowMetrics(state, 500000);
    assert.equal(metrics.isDeficit, false);
    assert.equal(metrics.monthlyAssetEarnings, 1250);
    assert.equal(metrics.totalInflow, 9650);
    assert.equal(metrics.netSavings, 4150);
    assert.equal(metrics.assetsFillRatio, 0.5);
    assert.equal(metrics.liabilitiesFillRatio, 0.25);
    assert.deepEqual(metrics.scaleTicks, [0, 125000, 250000, 375000, 500000]);
    assert.ok(metrics.pipeWidths.incomeStreams["inc-2"] >= 4);
  });

  it("detects deficit, siphons shortfall from assets, and collects expenses in bucket", () => {
    const state: LiquidLedgerState = {
      assets: 50000,
      liabilities: 0,
      assetAnnualYieldPct: 0,
      liabilityAnnualAprPct: 0,
      incomeStreams: [{ id: "inc-1", name: "Salary", monthlyAmount: 3000, color: "#0f766e" }],
      monthlyExpenses: 4500,
      monthlyDebtPayment: 0,
      cumulativeExpenses: 4500,
    };

    const metrics = computeFlowMetrics(state);
    assert.equal(metrics.isDeficit, true);
    assert.equal(metrics.deficitDrawdown, 1500);
    assert.equal(metrics.netSavings, 0);

    const step = stepSimulationMonth(state, 1);
    assert.equal(step.nextState.assets, 48500);
    assert.equal(step.nextState.cumulativeExpenses, 9000);
    assert.equal(step.debtPaidOffNow, false);
  });

  it("pays down liabilities and triggers debtPaidOffNow when reaching $0", () => {
    const state: LiquidLedgerState = {
      assets: 20000,
      liabilities: 500,
      assetAnnualYieldPct: 0,
      liabilityAnnualAprPct: 0,
      incomeStreams: [{ id: "inc-1", name: "Salary", monthlyAmount: 5000, color: "#0f766e" }],
      monthlyExpenses: 3000,
      monthlyDebtPayment: 1000,
      cumulativeExpenses: 3000,
    };

    const step = stepSimulationMonth(state, 1);
    assert.equal(step.nextState.liabilities, 0);
    assert.equal(step.debtPaidOffNow, true);
    assert.equal(step.nextState.assets, 21500);
  });

  it("scales zero flows and zero tanks cleanly to 0", () => {
    assert.equal(scalePipeWidth(0, 5000), 0);
    assert.equal(scaleTankFill(0, 100000), 0);
  });
});
