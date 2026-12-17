export type BenchmarkSummary = {
  period: { startMonth: string | null; endMonth: string | null; months: number };
  averages: { expenses: number };
  categories: {
    type: string; categoryId?: number | null; subcategory: string;
    average: number; total: number; transactionCount: number;
  }[];
};

export type BenchmarkTimePeriod = "3" | "6" | "12" | "24" | "all";

export const BENCHMARK_TIME_PERIODS: readonly { value: BenchmarkTimePeriod; label: string }[] = [
  { value: "3", label: "3M" },
  { value: "6", label: "6M" },
  { value: "12", label: "12M" },
  { value: "24", label: "24M" },
  { value: "all", label: "All" },
];

export type BenchmarkFilters = {
  householdComposition: string;
  salaryRange: string;
  region: string;
};

export const DEFAULT_BENCHMARK_FILTERS: BenchmarkFilters = {
  householdComposition: "all",
  salaryRange: "all",
  region: "all",
};

export const HOUSEHOLD_COMPOSITION_OPTIONS = [
  { value: "all", label: "All households" },
  { value: "single", label: "Single" },
  { value: "married_no_children", label: "Married / Partnered" },
  { value: "family_with_children", label: "Family with children" },
  { value: "single_parent", label: "Single parent" },
  { value: "retired", label: "Retired / 65+" },
] as const;

export const SALARY_RANGE_OPTIONS = [
  { value: "all", label: "All incomes" },
  { value: "under_50k", label: "Under $50k" },
  { value: "50k_100k", label: "$50k – $100k" },
  { value: "100k_150k", label: "$100k – $150k" },
  { value: "150k_250k", label: "$150k – $250k" },
  { value: "250k_plus", label: "$250k+" },
] as const;

export const REGION_OPTIONS = [
  { value: "all", label: "All U.S. regions" },
  { value: "northeast", label: "Northeast" },
  { value: "midwest", label: "Midwest" },
  { value: "south", label: "South" },
  { value: "west", label: "West" },
] as const;

export function hasActiveDemographicFilters(filters: BenchmarkFilters): boolean {
  return (
    filters.householdComposition !== "all" ||
    filters.salaryRange !== "all" ||
    filters.region !== "all"
  );
}

export const BENCHMARK_SOURCE = {
  name: "BLS Consumer Expenditure Survey",
  year: 2024,
  totalAnnualExpenditures: 78535,
  url: "https://www.bls.gov/news.release/archives/cesan_12192025.htm",
  population: "All U.S. consumer units (households and financially independent individuals)",
  methodology: "Category shares use BLS 2024 Table A annual expenditures ($78,535 total) and your selected completed-month period. National averages are descriptive, not personalized targets, and are not adjusted for income, household size, or location until a segmented benchmark table is connected.",
};

export type BenchmarkEntry = {
  key: string;
  label: string;
  annual: number;
  category: string;
  surveyCategory: string;
  /** Optional explicit share of total expenditures (0-100) for future database-backed benchmark rows. */
  sharePercent?: number;
};

// BLS Table A, 2024 annual dollars, published December 19, 2025.
// Broad categories such as Insurance, Shopping and Housing are deliberately
// omitted: the application's buckets do not align cleanly with the survey.
const DEFAULT_BENCHMARKS: readonly BenchmarkEntry[] = [
  { key: "groceries", label: "Groceries", annual: 6224, category: "Groceries", surveyCategory: "Food at home" },
  { key: "dining", label: "Dining out", annual: 3945, category: "Dining Out", surveyCategory: "Food away from home" },
  { key: "entertainment", label: "Entertainment", annual: 3609, category: "Entertainment", surveyCategory: "Entertainment" },
  { key: "personal-care", label: "Personal care", annual: 978, category: "Personal Care", surveyCategory: "Personal care products and services" },
  { key: "education", label: "Education", annual: 1569, category: "Education", surveyCategory: "Education" },
];

export type BenchmarkRow = {
  key: string;
  label: string;
  surveyCategory: string;
  userMonthly: number;
  benchmarkMonthly: number;
  delta: number;
  userPercent: number;
  benchmarkPercent: number;
  percentDelta: number;
  hasActivity: boolean;
};

const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function buildSpendingBenchmarks(
  summary: BenchmarkSummary,
  entries: readonly BenchmarkEntry[] = DEFAULT_BENCHMARKS,
) {
  const expenseCategories = summary.categories.filter((category) => category.type.toLowerCase() === "expense");
  const totalMonthly = summary.averages.expenses;

  const rows: BenchmarkRow[] = entries.map((benchmark) => {
    const matches = expenseCategories.filter((category) => normalize(category.subcategory) === normalize(benchmark.category));
    const userMonthly = matches.reduce((sum, category) => sum + category.average, 0);
    const benchmarkMonthly = benchmark.annual / 12;
    const userPercent = totalMonthly > 0 ? (userMonthly / totalMonthly) * 100 : 0;
    const benchmarkPercent = benchmark.sharePercent ?? (benchmark.annual / BENCHMARK_SOURCE.totalAnnualExpenditures) * 100;
    return {
      key: benchmark.key,
      label: benchmark.label,
      surveyCategory: benchmark.surveyCategory,
      userMonthly,
      benchmarkMonthly,
      delta: userMonthly - benchmarkMonthly,
      userPercent,
      benchmarkPercent,
      percentDelta: userPercent - benchmarkPercent,
      hasActivity: matches.some((category) => category.transactionCount > 0),
    };
  });

  const matchedMonthly = rows.reduce((sum, row) => sum + row.userMonthly, 0);
  const matchedBenchmarkPercent = rows.reduce((sum, row) => sum + row.benchmarkPercent, 0);

  return {
    rows,
    matchedMonthly,
    totalMonthly,
    unmatchedMonthly: Math.max(0, totalMonthly - matchedMonthly),
    coveragePercent: totalMonthly > 0 ? Math.min(100, Math.max(0, (matchedMonthly / totalMonthly) * 100)) : 0,
    matchedBenchmarkPercent,
  };
}
