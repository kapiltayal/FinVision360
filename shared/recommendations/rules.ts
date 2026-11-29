import type { RecommendationContext, RecommendationRule } from "./types";

export const EMERGENCY_CASH_CATEGORIES: ReadonlySet<string> = new Set([
  "savings_account", "cash", "bank_account",
  "Savings Account", "Cash & Digital Wallets", "Checking Account",
]);

export const RETIREMENT_ACCOUNT_CATEGORIES: ReadonlySet<string> = new Set([
  "Employer Retirement", "Individual Retirement",
]);

const currency = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0,
}).format(value);

export function retirementAssetBalance(context: RecommendationContext): number {
  return context.assets
    .filter(asset => RETIREMENT_ACCOUNT_CATEGORIES.has(asset.category))
    .reduce((sum, asset) => sum + parseFloat(asset.value || "0"), 0);
}

/** Ordered rules preserve the existing Snapshot recommendation order and formulas.
 * Add future proactive rules here. AI advisors do not use this registry.
 */
export const proactiveRecommendationRules: readonly RecommendationRule[] = [
  {
    id: "emergency-fund",
    evaluate({ assets, cashFlow }) {
      const balance = assets
        .filter(asset => EMERGENCY_CASH_CATEGORIES.has(asset.category))
        .reduce((sum, asset) => sum + parseFloat(asset.value || "0"), 0);
      const target = cashFlow.expenses * 3;
      if (target <= 0 || balance >= target) return null;
      return {
        priority: balance < target * 0.5 ? "high" : "medium",
        title: "Build Your Emergency Fund",
        description: `You have ${currency(balance)} saved. Target at least ${currency(target)} — 3 months of expenses — to weather unexpected events.`,
        category: "others",
        monthlyPotential: Math.max(target - balance, 0) / 12,
      };
    },
  },
  {
    id: "high-interest-debt",
    evaluate({ liabilities }) {
      // Missing/invalid APR is unknown, not an explicit zero.
      const cards = liabilities.filter(liability =>
        liability.category === "credit_card" &&
        liability.interestRate != null && liability.interestRate.trim() !== "" &&
        Number.isFinite(Number(liability.interestRate)) && Number(liability.interestRate) >= 0);
      const total = cards.reduce((sum, card) => sum + parseFloat(card.balance || "0"), 0);
      if (total <= 0) return null;
      const averageRate = cards.reduce((sum, card) => sum + Number(card.interestRate), 0) / cards.length;
      if (averageRate <= 15) return null;
      return {
        priority: "high",
        title: "Eliminate High-Interest Debt",
        description: `${currency(total)} in credit card debt with known APRs averages ~${averageRate.toFixed(1)}% APR. Use the avalanche method to pay off the highest-rate cards first.`,
        category: "save",
        monthlyPotential: (total * (averageRate / 100)) / 12,
      };
    },
  },
  {
    id: "savings-rate",
    evaluate({ cashFlow: { income, savingsRate } }) {
      if (income <= 0 || savingsRate >= 20) return null;
      return {
        priority: savingsRate < 10 ? "high" : "medium",
        title: "Increase Your Savings Rate",
        description: `Your savings rate is ${savingsRate.toFixed(1)}%. Increasing to 20% or more accelerates wealth building — try trimming discretionary spending first.`,
        category: "earn",
        monthlyPotential: Math.max(income * (0.2 - savingsRate / 100), 0),
      };
    },
  },
  {
    id: "insurance-gaps",
    evaluate({ policies }) {
      const missing = ["life", "health"].filter(type => !policies.some(policy => policy.type === type));
      if (!missing.length) return null;
      return {
        priority: "medium",
        title: "Fill Insurance Gaps",
        description: `You appear to be missing ${missing.join(" and ")} insurance. These are foundational protections — review your coverage needs.`,
        category: "others",
        monthlyPotential: 0,
      };
    },
  },
  {
    id: "retirement-savings",
    evaluate(context) {
      const retirementAssets = retirementAssetBalance(context);
      const balance401k = context.retirement401kBalance == null
        ? retirementAssets : parseFloat(context.retirement401kBalance || "0");
      if (retirementAssets !== 0 || balance401k !== 0) return null;
      return {
        priority: "medium",
        title: "Start Saving for Retirement",
        description: "No retirement assets detected. Contributing even a small amount today takes advantage of compounding — start with your employer's 401k match.",
        category: "others",
        monthlyPotential: 0,
      };
    },
  },
];
