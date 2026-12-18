import type { Asset, Liability } from "@shared/schema";
import { summarizeAssetRates } from "./asset-rates";
import { summarizeLiabilityRates } from "./liability-rates";

export type IncomeStream = {
  id: string;
  name: string;
  monthlyAmount: number;
  color: string;
};

export type LiquidLedgerState = {
  assets: number;
  liabilities: number;
  assetAnnualYieldPct: number;
  liabilityAnnualAprPct: number;
  incomeStreams: IncomeStream[];
  monthlyExpenses: number;
  monthlyDebtPayment: number;
  cumulativeExpenses: number;
};

export type CashFlowCategoryInput = {
  type: "income" | "expense";
  subcategory: string;
  total: number;
  average: number;
  transactionCount: number;
};

export type CashFlowSummaryInput = {
  period?: {
    startMonth: string | null;
    endMonth: string | null;
    months: number;
  };
  averages?: {
    income: number;
    expenses: number;
    net: number;
    savingsRate: number;
  };
  categories?: CashFlowCategoryInput[];
};

export type FlowMetrics = {
  totalEarnedIncome: number;
  monthlyAssetEarnings: number;
  totalInflow: number;
  monthlyExpenses: number;
  effectiveDebtPayment: number;
  totalOutflowBeforeSavings: number;
  netCashFlow: number;
  netSavings: number;
  deficitDrawdown: number;
  isDeficit: boolean;
  netWorth: number;
  savingsRatePct: number;
  tankCapacity: number;
  scaleTicks: number[];
  assetsFillRatio: number;
  liabilitiesFillRatio: number;
  expensesBucketCapacity: number;
  expensesBucketFillRatio: number;
  funnelFillRatio: number;
  pipeWidths: {
    assetFeedback: number;
    expenses: number;
    debtPayment: number;
    netSavings: number;
    deficitSiphon: number;
    incomeStreams: Record<string, number>;
  };
  flowPercentages: {
    assetFeedback: number;
    expenses: number;
    debtPayment: number;
    netSavings: number;
    deficitSiphon: number;
    incomeStreams: Record<string, number>;
  };
};

// Restrained, institutional fintech palette for income streams
export const INCOME_STREAM_COLORS = [
  "#0f766e", // deep teal
  "#0369a1", // steel blue
  "#15803d", // forest emerald
  "#1d4ed8", // royal slate blue
  "#4338ca", // deep indigo
  "#0e7490", // dark cyan
];

function formatCategoryLabel(raw: string): string {
  if (!raw || raw === "unassigned") return "Other Income";
  return raw
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Computes a clean, human-readable round ceiling for the shared Assets/Liabilities tank scale
 * so that 4 equal intervals produce crisp $K or $M markings (e.g. $0, $250K, $500K, $750K, $1M).
 */
export function computeNiceScaleMax(peakValue: number): number {
  const safePeak = Math.max(peakValue * 1.18, 10000);
  const exponent = Math.floor(Math.log10(safePeak));
  const magnitude = Math.pow(10, exponent);
  const normalized = safePeak / magnitude;

  // Pick a nice multiplier divisible cleanly into 4 quarters
  let niceMult: number;
  if (normalized <= 1.0) niceMult = 1.0;
  else if (normalized <= 1.2) niceMult = 1.2;
  else if (normalized <= 1.6) niceMult = 1.6;
  else if (normalized <= 2.0) niceMult = 2.0;
  else if (normalized <= 2.4) niceMult = 2.4;
  else if (normalized <= 3.0) niceMult = 3.0;
  else if (normalized <= 4.0) niceMult = 4.0;
  else if (normalized <= 5.0) niceMult = 5.0;
  else if (normalized <= 6.0) niceMult = 6.0;
  else if (normalized <= 8.0) niceMult = 8.0;
  else niceMult = 10.0;

  return Math.round(niceMult * magnitude);
}

/**
 * Formats a tank scale tick cleanly in thousands (K) or millions (M).
 */
export function formatScaleTick(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0";
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    const formatted = Number.isInteger(millions)
      ? millions.toString()
      : millions.toFixed(millions >= 10 ? 1 : 2).replace(/\.?0+$/, "");
    return `$${formatted}M`;
  }
  if (value >= 1_000) {
    const thousands = value / 1_000;
    const formatted = Number.isInteger(thousands)
      ? thousands.toString()
      : thousands.toFixed(1).replace(/\.0$/, "");
    return `$${formatted}K`;
  }
  return `$${Math.round(value)}`;
}

/**
 * Maps a monthly dollar flow to a visually readable rectangular pipe inner fluid thickness (px)
 * using a square-root perceptual scale so both small and large flows stay visible.
 */
export function scalePipeWidth(amount: number, referenceMax: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const safeMax = Math.max(referenceMax, 1);
  const ratio = Math.min(amount / safeMax, 1);
  return 4 + Math.sqrt(ratio) * 12;
}

/**
 * Exact linear tank fill ratio aligned to the shared graduated $K/$M scale.
 */
export function scaleTankFill(amount: number, capacity: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const safeCap = Math.max(capacity, 1);
  return Math.min(1, Math.max(0, amount / safeCap));
}

export function buildInitialStateFromUserData({
  assets,
  liabilities,
  cashFlowSummary,
}: {
  assets: Asset[];
  liabilities: Liability[];
  cashFlowSummary?: CashFlowSummaryInput | null;
}): LiquidLedgerState {
  const totalAssets = assets.reduce(
    (sum, item) => sum + Math.max(0, Number.parseFloat(item.value || "0") || 0),
    0,
  );
  const totalLiabilities = liabilities.reduce(
    (sum, item) => sum + Math.max(0, Number.parseFloat(item.balance || "0") || 0),
    0,
  );

  const assetRateSummary = summarizeAssetRates(assets);
  const liabilityRateSummary = summarizeLiabilityRates(liabilities);

  const assetAnnualYieldPct =
    assetRateSummary.weightedRate != null
      ? Math.max(0, Number(assetRateSummary.weightedRate.toFixed(2)))
      : 0;
  const liabilityAnnualAprPct =
    liabilityRateSummary.weightedRate != null
      ? Math.max(0, Number(liabilityRateSummary.weightedRate.toFixed(2)))
      : 0;

  const totalMinimumDebtPayment = liabilities.reduce(
    (sum, item) => sum + Math.max(0, Number.parseFloat(item.minimumPayment || "0") || 0),
    0,
  );

  const incomeCategories = (cashFlowSummary?.categories ?? [])
    .filter((cat) => cat.type === "income" && Number.isFinite(cat.average) && cat.average > 0)
    .sort((a, b) => b.average - a.average);

  let incomeStreams: IncomeStream[] = [];
  if (incomeCategories.length > 0) {
    const topCategories = incomeCategories.slice(0, 4);
    const remaining = incomeCategories.slice(4);
    incomeStreams = topCategories.map((cat, idx) => ({
      id: `inc-${idx + 1}`,
      name: formatCategoryLabel(cat.subcategory),
      monthlyAmount: Math.round(cat.average),
      color: INCOME_STREAM_COLORS[idx % INCOME_STREAM_COLORS.length],
    }));
    if (remaining.length > 0) {
      const otherTotal = remaining.reduce((sum, cat) => sum + cat.average, 0);
      if (otherTotal > 0) {
        incomeStreams.push({
          id: `inc-${incomeStreams.length + 1}`,
          name: "Other Income",
          monthlyAmount: Math.round(otherTotal),
          color: INCOME_STREAM_COLORS[incomeStreams.length % INCOME_STREAM_COLORS.length],
        });
      }
    }
  } else if ((cashFlowSummary?.averages?.income ?? 0) > 0) {
    incomeStreams = [
      {
        id: "inc-1",
        name: "Monthly Income",
        monthlyAmount: Math.round(cashFlowSummary!.averages!.income),
        color: INCOME_STREAM_COLORS[0],
      },
    ];
  } else {
    incomeStreams = [
      {
        id: "inc-1",
        name: "Primary Income",
        monthlyAmount: 0,
        color: INCOME_STREAM_COLORS[0],
      },
    ];
  }

  const monthlyExpenses = Math.max(0, Math.round(cashFlowSummary?.averages?.expenses ?? 0));
  const monthlyDebtPayment =
    totalLiabilities > 0 ? Math.max(0, Math.round(totalMinimumDebtPayment)) : 0;

  return {
    assets: Math.round(totalAssets),
    liabilities: Math.round(totalLiabilities),
    assetAnnualYieldPct,
    liabilityAnnualAprPct,
    incomeStreams,
    monthlyExpenses,
    monthlyDebtPayment,
    cumulativeExpenses: monthlyExpenses,
  };
}

export function computeFlowMetrics(
  state: LiquidLedgerState,
  fixedCapacity?: number,
): FlowMetrics {
  const totalEarnedIncome = state.incomeStreams.reduce(
    (sum, s) => sum + Math.max(0, s.monthlyAmount || 0),
    0,
  );
  const monthlyAssetEarnings =
    state.assets > 0 && state.assetAnnualYieldPct > 0
      ? (state.assets * (state.assetAnnualYieldPct / 100)) / 12
      : 0;
  const totalInflow = totalEarnedIncome + monthlyAssetEarnings;

  const monthlyExpenses = Math.max(0, state.monthlyExpenses || 0);
  const effectiveDebtPayment =
    state.liabilities > 0 ? Math.max(0, state.monthlyDebtPayment || 0) : 0;
  const totalOutflowBeforeSavings = monthlyExpenses + effectiveDebtPayment;

  const netCashFlow = totalInflow - totalOutflowBeforeSavings;
  const isDeficit = netCashFlow < 0;
  const netSavings = isDeficit ? 0 : netCashFlow;
  const deficitDrawdown = isDeficit ? Math.abs(netCashFlow) : 0;

  const netWorth = state.assets - state.liabilities;
  const savingsRatePct =
    totalInflow > 0 ? (netSavings / totalInflow) * 100 : 0;

  const peakBalance = Math.max(state.assets, state.liabilities, 10000);
  const tankCapacity =
    fixedCapacity && fixedCapacity >= peakBalance
      ? fixedCapacity
      : computeNiceScaleMax(peakBalance);

  const scaleTicks = [
    0,
    tankCapacity * 0.25,
    tankCapacity * 0.5,
    tankCapacity * 0.75,
    tankCapacity,
  ];

  const assetsFillRatio = scaleTankFill(state.assets, tankCapacity);
  const liabilitiesFillRatio = scaleTankFill(state.liabilities, tankCapacity);

  // Expenses bucket scales to 12 months of expenses (so 1 year simulation fills the bucket cleanly)
  const expensesBucketCapacity = Math.max(monthlyExpenses * 12, state.cumulativeExpenses * 1.1, 1000);
  const expensesBucketFillRatio =
    state.cumulativeExpenses > 0
      ? Math.min(0.95, Math.max(0.12, state.cumulativeExpenses / expensesBucketCapacity))
      : 0;

  const totalFlowVolume = Math.max(totalInflow, totalOutflowBeforeSavings);
  const funnelFillRatio =
    totalFlowVolume > 0
      ? Math.min(0.82, Math.max(0.28, 0.45 + (netCashFlow / Math.max(totalFlowVolume, 1)) * 0.22))
      : 0.1;

  const referenceMaxFlow = Math.max(
    totalInflow,
    monthlyExpenses,
    effectiveDebtPayment,
    netSavings,
    deficitDrawdown,
    100,
  );

  const incomeStreamWidths: Record<string, number> = {};
  const incomeStreamPcts: Record<string, number> = {};
  const inflowDenom = Math.max(totalInflow, 1);

  for (const stream of state.incomeStreams) {
    const amt = Math.max(0, stream.monthlyAmount || 0);
    incomeStreamWidths[stream.id] = scalePipeWidth(amt, referenceMaxFlow);
    incomeStreamPcts[stream.id] = totalInflow > 0 ? (amt / inflowDenom) * 100 : 0;
  }

  const outflowDenom = Math.max(totalInflow + deficitDrawdown, totalOutflowBeforeSavings, 1);

  return {
    totalEarnedIncome,
    monthlyAssetEarnings,
    totalInflow,
    monthlyExpenses,
    effectiveDebtPayment,
    totalOutflowBeforeSavings,
    netCashFlow,
    netSavings,
    deficitDrawdown,
    isDeficit,
    netWorth,
    savingsRatePct,
    tankCapacity,
    scaleTicks,
    assetsFillRatio,
    liabilitiesFillRatio,
    expensesBucketCapacity,
    expensesBucketFillRatio,
    funnelFillRatio,
    pipeWidths: {
      assetFeedback: scalePipeWidth(monthlyAssetEarnings, referenceMaxFlow),
      expenses: scalePipeWidth(monthlyExpenses, referenceMaxFlow),
      debtPayment: scalePipeWidth(effectiveDebtPayment, referenceMaxFlow),
      netSavings: scalePipeWidth(netSavings, referenceMaxFlow),
      deficitSiphon: scalePipeWidth(deficitDrawdown, referenceMaxFlow),
      incomeStreams: incomeStreamWidths,
    },
    flowPercentages: {
      assetFeedback: totalInflow > 0 ? (monthlyAssetEarnings / inflowDenom) * 100 : 0,
      expenses: outflowDenom > 0 ? (monthlyExpenses / outflowDenom) * 100 : 0,
      debtPayment: outflowDenom > 0 ? (effectiveDebtPayment / outflowDenom) * 100 : 0,
      netSavings: outflowDenom > 0 ? (netSavings / outflowDenom) * 100 : 0,
      deficitSiphon: outflowDenom > 0 ? (deficitDrawdown / outflowDenom) * 100 : 0,
      incomeStreams: incomeStreamPcts,
    },
  };
}

export type SimulationStepResult = {
  nextState: LiquidLedgerState;
  debtPaidOffNow: boolean;
  assetsDepletedNow: boolean;
  insufficientFundsStop: boolean;
};

/**
 * Advances the financial fluid system by `deltaMonths` (supports fractional months for smooth 60fps animation).
 */
export function stepSimulationMonth(
  state: LiquidLedgerState,
  deltaMonths: number,
): SimulationStepResult {
  if (deltaMonths <= 0) {
    return {
      nextState: state,
      debtPaidOffNow: false,
      assetsDepletedNow: false,
      insufficientFundsStop: false,
    };
  }

  const prevLiabilities = state.liabilities;
  const prevAssets = state.assets;

  const monthlyAssetEarnings =
    state.assets > 0 && state.assetAnnualYieldPct > 0
      ? (state.assets * (state.assetAnnualYieldPct / 100)) / 12
      : 0;
  const totalEarnedIncome = state.incomeStreams.reduce(
    (sum, s) => sum + Math.max(0, s.monthlyAmount || 0),
    0,
  );
  const totalInflow = totalEarnedIncome + monthlyAssetEarnings;

  const monthlyDebtInterest =
    state.liabilities > 0 && state.liabilityAnnualAprPct > 0
      ? (state.liabilities * (state.liabilityAnnualAprPct / 100)) / 12
      : 0;

  let actualDebtPayment = 0;
  let nextLiabilities = state.liabilities;

  if (state.liabilities > 0) {
    const maxNeededThisStep = state.liabilities + monthlyDebtInterest * deltaMonths;
    const scheduledPayment = Math.max(0, state.monthlyDebtPayment) * deltaMonths;
    actualDebtPayment = Math.min(scheduledPayment, maxNeededThisStep);
    nextLiabilities = Math.max(0, maxNeededThisStep - actualDebtPayment);
    if (nextLiabilities < 0.5) {
      nextLiabilities = 0;
    }
  }

  const expensesThisStep = Math.max(0, state.monthlyExpenses) * deltaMonths;
  const inflowThisStep = totalInflow * deltaMonths;
  const netDeltaAssets = inflowThisStep - expensesThisStep - actualDebtPayment;

  const hasShortfall = netDeltaAssets < 0;
  const nextAssetsRaw = state.assets + netDeltaAssets;
  const nextAssets =
    nextAssetsRaw <= 0 || (hasShortfall && nextAssetsRaw < 0.5) ? 0 : nextAssetsRaw;
  const nextCumulativeExpenses = state.cumulativeExpenses + expensesThisStep;

  const debtPaidOffNow = prevLiabilities > 0 && nextLiabilities === 0;
  const assetsDepletedNow = prevAssets > 0 && nextAssets === 0;
  const insufficientFundsStop = nextAssets === 0 && hasShortfall;

  return {
    nextState: {
      ...state,
      assets: nextAssets,
      liabilities: nextLiabilities,
      cumulativeExpenses: nextCumulativeExpenses,
    },
    debtPaidOffNow,
    assetsDepletedNow,
    insufficientFundsStop,
  };
}
