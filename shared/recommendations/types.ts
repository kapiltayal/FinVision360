/** Only the financial fields used by proactive rules; no user identity or AI data. */
export interface RecommendationContext {
  assets: readonly { category: string; value: string | null }[];
  liabilities: readonly { category: string; balance: string | null; interestRate: string | null }[];
  policies: readonly { type: string }[];
  cashFlow: { income: number; expenses: number; savingsRate: number };
  retirement401kBalance: string | null;
}

export type RecommendationCategory = "earn" | "save" | "others";
export type RecommendationPriority = "high" | "medium" | "low";

export interface ProactiveRecommendation {
  id: string;
  priority: RecommendationPriority;
  title: string;
  description: string;
  category: RecommendationCategory;
  /** Existing monthly estimate, not a guaranteed saving or return. */
  monthlyPotential: number;
}

export interface RecommendationRule {
  id: string;
  evaluate(context: RecommendationContext): Omit<ProactiveRecommendation, "id"> | null;
}
