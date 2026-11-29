import { proactiveRecommendationRules } from "./rules";
import type { ProactiveRecommendation, RecommendationContext } from "./types";

export type { ProactiveRecommendation, RecommendationContext, RecommendationCategory, RecommendationPriority } from "./types";
export { EMERGENCY_CASH_CATEGORIES, RETIREMENT_ACCOUNT_CATEGORIES } from "./rules";

/**
 * Central, deterministic proactive engine. No database writes, network calls, or
 * AI prompts. Call with one user's financial snapshot from a page or server job.
 * Returns every matching rule; consumers control display limits.
 * Existing preference thresholds are intentionally not applied until their
 * mapping to these rules is specified.
 */
export function generateProactiveRecommendations(context: RecommendationContext): ProactiveRecommendation[] {
  const recommendations: ProactiveRecommendation[] = [];
  for (const rule of proactiveRecommendationRules) {
    const result = rule.evaluate(context);
    if (result) recommendations.push({ id: rule.id, ...result });
  }
  if (!recommendations.length) {
    recommendations.push({
      id: "financial-health",
      priority: "low",
      title: "Great Financial Health!",
      description: "Your finances look strong. Stay consistent with contributions, review your insurance annually, and keep your emergency fund topped up.",
      category: "others",
      monthlyPotential: 0,
    });
  }
  return recommendations;
}
