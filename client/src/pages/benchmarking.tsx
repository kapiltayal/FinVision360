import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart2,
  CalendarDays,
  CircleDollarSign,
  ExternalLink,
  Film,
  GraduationCap,
  Info,
  Layers,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShoppingCart,
  Sparkles,
  Tag,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import {
  BENCHMARK_SOURCE,
  BENCHMARK_TIME_PERIODS,
  DEFAULT_BENCHMARK_FILTERS,
  HOUSEHOLD_COMPOSITION_OPTIONS,
  REGION_OPTIONS,
  SALARY_RANGE_OPTIONS,
  buildSpendingBenchmarks,
  hasActiveDemographicFilters,
  type BenchmarkFilters,
  type BenchmarkRow,
  type BenchmarkSummary,
  type BenchmarkTimePeriod,
} from "@/lib/spending-benchmarks";

type CompareMode = "percent" | "dollars";
type ChartView = "category" | "stacked";

const CATEGORY_VISUALS: Record<string, { icon: typeof Tag; color: string; bg: string; hex: string }> = {
  groceries: { icon: ShoppingCart, color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-500/10", hex: "#10b981" },
  dining: { icon: Utensils, color: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/10", hex: "#f59e0b" },
  entertainment: { icon: Film, color: "text-violet-600 dark:text-violet-400", bg: "bg-violet-500/10", hex: "#8b5cf6" },
  "personal-care": { icon: Sparkles, color: "text-rose-600 dark:text-rose-400", bg: "bg-rose-500/10", hex: "#f43f5e" },
  education: { icon: GraduationCap, color: "text-sky-600 dark:text-sky-400", bg: "bg-sky-500/10", hex: "#0ea5e9" },
};

const FALLBACK_COLORS = ["#1C91D4", "#14b8a6", "#6366f1", "#ec4899", "#eab308", "#64748b"];

function getCategoryVisual(key: string, index: number) {
  return CATEGORY_VISUALS[key] ?? {
    icon: Tag,
    color: "text-primary",
    bg: "bg-primary/10",
    hex: FALLBACK_COLORS[index % FALLBACK_COLORS.length],
  };
}

function formatShortMonth(value: string): string {
  return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function periodBadgeText(summary: BenchmarkSummary): string {
  const { period } = summary;
  if (period.months === 0 || !period.startMonth || !period.endMonth) {
    return "No completed months";
  }
  if (period.months === 1) return `${formatShortMonth(period.endMonth)} · 1 mo`;
  return `${formatShortMonth(period.startMonth)} – ${formatShortMonth(period.endMonth)} · ${period.months} mo`;
}

function formatPct(value: number): string {
  return `${value.toFixed(1)}%`;
}

function computeAxisTicks(maxValue: number, mode: CompareMode): { max: number; ticks: number[] } {
  if (maxValue <= 0) {
    return { max: mode === "percent" ? 10 : 500, ticks: [0, mode === "percent" ? 5 : 250, mode === "percent" ? 10 : 500] };
  }
  const rawStep = maxValue / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  const niceNormalized = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  const step = niceNormalized * magnitude;
  const niceMax = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Math.round(v * 100) / 100);
  }
  return { max: niceMax, ticks };
}

function DeltaPill({ row, mode }: { row: BenchmarkRow; mode: CompareMode }) {
  const value = mode === "percent" ? row.percentDelta : row.delta;
  const nearZero = mode === "percent" ? Math.abs(value) < 0.05 : Math.abs(value) < 0.5;
  if (nearZero) {
    return (
      <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
        On par
      </span>
    );
  }
  const isAbove = value > 0;
  const Icon = isAbove ? ArrowUpRight : ArrowDownRight;
  const text = mode === "percent"
    ? `${isAbove ? "+" : "-"}${Math.abs(value).toFixed(1)} pp`
    : `${isAbove ? "+" : "-"}${formatCurrency(Math.abs(value))}`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
        isAbove
          ? "bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
          : "bg-teal-500/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300"
      }`}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {text}
    </span>
  );
}

function StackedTooltip({
  active,
  payload,
  label,
  mode,
}: {
  active?: boolean;
  payload?: any[];
  label?: string;
  mode: CompareMode;
}) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <div className="mb-1.5 flex items-center justify-between gap-6 border-b pb-1">
        <span className="font-semibold text-foreground">{label}</span>
        <span className="font-semibold text-foreground tabular-nums">
          {mode === "percent" ? formatPct(total) : `${formatCurrency(total)}/mo`}
        </span>
      </div>
      <div className="space-y-1 tabular-nums">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-medium text-foreground">
              {mode === "percent" ? formatPct(Number(entry.value) || 0) : `${formatCurrency(Number(entry.value) || 0)}/mo`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-4" aria-label="Loading spending benchmarks" role="status">
      <Skeleton className="h-80 rounded-2xl" />
      <Skeleton className="h-24 rounded-2xl" />
    </div>
  );
}

export default function BenchmarkingPage() {
  const [timePeriod, setTimePeriod] = useState<BenchmarkTimePeriod>("12");
  const [filters, setFilters] = useState<BenchmarkFilters>(DEFAULT_BENCHMARK_FILTERS);
  const [compareMode, setCompareMode] = useState<CompareMode>("percent");
  const [chartView, setChartView] = useState<ChartView>("category");

  const endpoint = timePeriod === "12"
    ? "/api/transactions/monthly-averages"
    : `/api/transactions/monthly-averages?months=${timePeriod}`;

  const { data: summary, isLoading, isError, refetch, isFetching } = useQuery<BenchmarkSummary>({
    queryKey: [endpoint],
  });

  const hasTransactions = Boolean(
    summary && summary.period.months > 0 && summary.categories.some((category) => category.transactionCount > 0),
  );
  const benchmark = useMemo(() => (summary ? buildSpendingBenchmarks(summary) : null), [summary]);
  const activeRows = useMemo(
    () => (benchmark?.rows.filter((row) => row.hasActivity) ?? []).slice().sort((a, b) => b.userPercent - a.userPercent),
    [benchmark],
  );
  const inactiveRows = useMemo(() => benchmark?.rows.filter((row) => !row.hasActivity) ?? [], [benchmark]);

  const { max: axisMax, ticks: axisTicks } = useMemo(() => {
    if (!activeRows.length) return computeAxisTicks(0, compareMode);
    const values = activeRows.flatMap((row) =>
      compareMode === "percent"
        ? [row.userPercent, row.benchmarkPercent]
        : [row.userMonthly, row.benchmarkMonthly],
    );
    return computeAxisTicks(Math.max(...values, 0), compareMode);
  }, [activeRows, compareMode]);

  const stackedData = useMemo(() => {
    const youEntry: Record<string, string | number> = { group: "You" };
    const surveyEntry: Record<string, string | number> = { group: "Survey" };
    for (const row of activeRows) {
      youEntry[row.key] = compareMode === "percent" ? Number(row.userPercent.toFixed(2)) : Number(row.userMonthly.toFixed(2));
      surveyEntry[row.key] = compareMode === "percent" ? Number(row.benchmarkPercent.toFixed(2)) : Number(row.benchmarkMonthly.toFixed(2));
    }
    return [youEntry, surveyEntry];
  }, [activeRows, compareMode]);

  const activeYouTotal = useMemo(
    () => activeRows.reduce((sum, row) => sum + (compareMode === "percent" ? row.userPercent : row.userMonthly), 0),
    [activeRows, compareMode],
  );
  const activeSurveyTotal = useMemo(
    () => activeRows.reduce((sum, row) => sum + (compareMode === "percent" ? row.benchmarkPercent : row.benchmarkMonthly), 0),
    [activeRows, compareMode],
  );

  const filtersActive = hasActiveDemographicFilters(filters);

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      {/* Top Bar: Title + Period Selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl" data-testid="text-benchmarking-title">
            Spending Benchmarks
          </h1>
          {summary && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
              data-testid="text-benchmarking-period"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              {periodBadgeText(summary)}
            </span>
          )}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="About survey methodology"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Info className="h-4 w-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-2 text-xs leading-relaxed">
              <p className="font-semibold text-foreground">
                {BENCHMARK_SOURCE.name} ({BENCHMARK_SOURCE.year})
              </p>
              <p className="text-muted-foreground">{BENCHMARK_SOURCE.methodology}</p>
              <a
                href={BENCHMARK_SOURCE.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                View BLS source <ExternalLink className="h-3 w-3" />
              </a>
            </PopoverContent>
          </Popover>
        </div>

        {/* Time Period Control */}
        <div
          className="inline-flex w-fit items-center rounded-xl border bg-muted/40 p-1"
          role="group"
          aria-label="Comparison time period"
          data-testid="toggle-benchmark-period"
        >
          {BENCHMARK_TIME_PERIODS.map((option) => {
            const active = timePeriod === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setTimePeriod(option.value)}
                data-testid={`button-period-${option.value}`}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                  active
                    ? "bg-[#1C91D4] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <p
        className="text-sm leading-relaxed text-muted-foreground"
        data-testid="text-benchmarking-intro"
      >
        Compare how your spending is divided across categories with survey averages. Choose a time period and comparison group; differences are descriptive, not targets.
      </p>

      {/* Benchmark Demographic Filter Bar */}
      <section
        aria-label="Benchmark filters"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/80 px-3.5 py-2.5 shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-muted-foreground" />
            <Select
              value={filters.householdComposition}
              onValueChange={(value) => setFilters((prev) => ({ ...prev, householdComposition: value }))}
            >
              <SelectTrigger
                className="h-8 w-[168px] border-0 bg-muted/50 text-xs font-medium shadow-none focus:ring-1"
                aria-label="Household composition"
                data-testid="select-household-composition"
              >
                <SelectValue placeholder="Household" />
              </SelectTrigger>
              <SelectContent>
                {HOUSEHOLD_COMPOSITION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
            <Select
              value={filters.salaryRange}
              onValueChange={(value) => setFilters((prev) => ({ ...prev, salaryRange: value }))}
            >
              <SelectTrigger
                className="h-8 w-[148px] border-0 bg-muted/50 text-xs font-medium shadow-none focus:ring-1"
                aria-label="Salary range"
                data-testid="select-salary-range"
              >
                <SelectValue placeholder="Salary range" />
              </SelectTrigger>
              <SelectContent>
                {SALARY_RANGE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
            <Select
              value={filters.region}
              onValueChange={(value) => setFilters((prev) => ({ ...prev, region: value }))}
            >
              <SelectTrigger
                className="h-8 w-[146px] border-0 bg-muted/50 text-xs font-medium shadow-none focus:ring-1"
                aria-label="Region"
                data-testid="select-region"
              >
                <SelectValue placeholder="Region" />
              </SelectTrigger>
              <SelectContent>
                {REGION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {filtersActive ? (
            <>
              <Badge
                variant="outline"
                className="border-amber-300/60 bg-amber-50/70 text-[11px] font-medium text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-300"
                data-testid="badge-segment-pending"
              >
                U.S. baseline · Segment data pending
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => setFilters(DEFAULT_BENCHMARK_FILTERS)}
                data-testid="button-reset-filters"
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                Reset
              </Button>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">U.S. national baseline</span>
          )}
        </div>
      </section>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <Card className="rounded-2xl border-destructive/30">
          <CardContent className="flex flex-col items-center py-12 text-center">
            <AlertCircle className="mb-3 h-9 w-9 text-destructive" />
            <h2 className="font-semibold">Benchmarks could not be loaded</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Your transaction summary is temporarily unavailable.
            </p>
            <Button className="mt-4" variant="outline" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : !summary || !hasTransactions || !benchmark ? (
        <Card className="rounded-2xl">
          <CardContent className="py-14 text-center">
            <CircleDollarSign className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
            <h2 className="text-base font-semibold">No transaction history to compare yet</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
              Categorize completed-month expenses in Transactions to see visual benchmark comparisons.
            </p>
            <Button asChild className="mt-5">
              <a href="/income-expenses/finance-tracker">Open Transactions</a>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Single Unified Visual Comparison Card */}
          <Card className="rounded-2xl border-slate-200/70 shadow-sm dark:border-slate-800">
            <CardContent className="p-5">
              {/* Card Header: Title, Legend, View Toggle & Metric Toggle */}
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <h2 className="text-sm font-semibold tracking-tight">
                    {compareMode === "percent" ? "Spend Share vs. Survey (%)" : "Monthly Spend vs. Survey ($)"}
                  </h2>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-slate-600 dark:bg-slate-300" />
                      You · full color
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-slate-400/45" />
                      Survey · lighter tint
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Chart View Toggle: By Category vs Stacked */}
                  <div
                    className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5 text-xs"
                    role="group"
                    aria-label="Chart layout"
                    data-testid="toggle-chart-view"
                  >
                    <button
                      type="button"
                      onClick={() => setChartView("category")}
                      data-testid="button-view-category"
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                        chartView === "category"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <BarChart2 className="h-3.5 w-3.5" />
                      By Category
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartView("stacked")}
                      data-testid="button-view-stacked"
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                        chartView === "stacked"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Stacked
                    </button>
                  </div>

                  {/* Metric Toggle: % Share vs $/mo */}
                  <div
                    className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5 text-xs"
                    role="group"
                    aria-label="Comparison metric"
                  >
                    <button
                      type="button"
                      onClick={() => setCompareMode("percent")}
                      data-testid="button-mode-percent"
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        compareMode === "percent"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      % Share
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareMode("dollars")}
                      data-testid="button-mode-dollars"
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        compareMode === "dollars"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      $/mo
                    </button>
                  </div>
                </div>
              </div>

              {activeRows.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  No spending recorded in comparable survey categories for this period.
                </div>
              ) : chartView === "category" ? (
                /* Unified By-Category Visual Chart (Icons + Scaled Bars + Numbers + Delta Pills) */
                <div className="space-y-1" data-testid="chart-benchmark-comparison">
                  {activeRows.map((row, index) => {
                    const visual = getCategoryVisual(row.key, index);
                    const Icon = visual.icon;
                    const userVal = compareMode === "percent" ? row.userPercent : row.userMonthly;
                    const surveyVal = compareMode === "percent" ? row.benchmarkPercent : row.benchmarkMonthly;
                    const userWidth = axisMax > 0 ? (userVal / axisMax) * 100 : 0;
                    const surveyWidth = axisMax > 0 ? (surveyVal / axisMax) * 100 : 0;

                    return (
                      <div
                        key={row.key}
                        data-testid={`benchmark-row-${row.key}`}
                        className="grid grid-cols-1 items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted/25 sm:grid-cols-[185px_1fr_185px]"
                      >
                        <div className="flex items-center gap-3">
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${visual.bg}`}>
                            <Icon className={`h-4 w-4 ${visual.color}`} />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">{row.label}</p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {compareMode === "percent"
                                ? `${formatCurrency(row.userMonthly)}/mo`
                                : formatPct(row.userPercent)}
                            </p>
                          </div>
                        </div>

                        {/* Scaled Dual Comparison Bars with Subtle Vertical Gridlines */}
                        <div className="relative py-1">
                          <div className="pointer-events-none absolute inset-0 flex justify-between" aria-hidden="true">
                            {axisTicks.map((tick) => (
                              <span key={tick} className="h-full border-l border-dashed border-border/50" />
                            ))}
                          </div>
                          <div className="relative space-y-2">
                            <div className="h-3 w-full overflow-hidden rounded-full bg-muted/45">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${Math.max(1.5, Math.min(100, userWidth))}%`,
                                  backgroundColor: visual.hex,
                                }}
                                title={`You: ${formatPct(row.userPercent)} (${formatCurrency(row.userMonthly)}/mo)`}
                              />
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/30">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${Math.max(1.5, Math.min(100, surveyWidth))}%`,
                                  backgroundColor: visual.hex,
                                  opacity: 0.42,
                                }}
                                title={`Survey: ${formatPct(row.benchmarkPercent)} (${formatCurrency(row.benchmarkMonthly)}/mo)`}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Right-aligned Numbers + Delta Pill */}
                        <div className="flex items-center justify-between gap-2 sm:justify-end">
                          <div className="text-left tabular-nums sm:text-right">
                            <p className="text-sm font-bold text-foreground">
                              {compareMode === "percent" ? formatPct(row.userPercent) : formatCurrency(row.userMonthly)}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              vs {compareMode === "percent" ? formatPct(row.benchmarkPercent) : formatCurrency(row.benchmarkMonthly)}
                            </p>
                          </div>
                          <DeltaPill row={row} mode={compareMode} />
                        </div>
                      </div>
                    );
                  })}

                  {/* Scale Axis Row */}
                  <div className="hidden grid-cols-[185px_1fr_185px] items-center gap-3 px-2 pt-2 text-[11px] text-muted-foreground sm:grid">
                    <span />
                    <div className="flex justify-between tabular-nums">
                      {axisTicks.map((tick) => (
                        <span key={tick}>
                          {compareMode === "percent" ? `${tick}%` : formatCurrency(tick)}
                        </span>
                      ))}
                    </div>
                    <span />
                  </div>
                </div>
              ) : (
                /* Stacked Bar View: One Stacked Bar for You vs. One for Survey */
                <div className="space-y-5" data-testid="chart-benchmark-stacked">
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={stackedData}
                        layout="vertical"
                        margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
                        barCategoryGap="28%"
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} className="stroke-border/60" />
                        <XAxis
                          type="number"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11, fill: "currentColor" }}
                          className="text-muted-foreground"
                          tickFormatter={(val) =>
                            compareMode === "percent" ? `${Number(val).toFixed(0)}%` : formatCurrency(Number(val))
                          }
                        />
                        <YAxis
                          type="category"
                          dataKey="group"
                          width={72}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 13, fontWeight: 600, fill: "currentColor" }}
                          className="text-foreground"
                        />
                        <RechartsTooltip
                          cursor={{ fill: "rgba(148, 163, 184, 0.08)" }}
                          content={<StackedTooltip mode={compareMode} />}
                        />
                        {activeRows.map((row, index) => {
                          const visual = getCategoryVisual(row.key, index);
                          const isLast = index === activeRows.length - 1;
                          return (
                            <Bar
                              key={row.key}
                              dataKey={row.key}
                              name={row.label}
                              stackId="spend"
                              fill={visual.hex}
                              radius={isLast ? [0, 6, 6, 0] : [0, 0, 0, 0]}
                              maxBarSize={38}
                            >
                              {stackedData.map((entry, entryIndex) => (
                                <Cell
                                  key={`${row.key}-${entry.group}`}
                                  fill={visual.hex}
                                  fillOpacity={entryIndex === 0 ? 1 : 0.42}
                                />
                              ))}
                            </Bar>
                          );
                        })}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Stacked Totals + Category Breakdown Legend */}
                  <div className="space-y-3 border-t pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>Matched total across {activeRows.length} active {activeRows.length === 1 ? "category" : "categories"}</span>
                      <span className="font-semibold text-foreground tabular-nums">
                        You {compareMode === "percent" ? formatPct(activeYouTotal) : `${formatCurrency(activeYouTotal)}/mo`}
                        <span className="mx-1.5 font-normal text-muted-foreground">vs</span>
                        Survey {compareMode === "percent" ? formatPct(activeSurveyTotal) : `${formatCurrency(activeSurveyTotal)}/mo`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {activeRows.map((row, index) => {
                        const visual = getCategoryVisual(row.key, index);
                        const Icon = visual.icon;
                        return (
                          <div
                            key={row.key}
                            className="flex items-center justify-between gap-2 rounded-xl border bg-muted/20 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: visual.hex }} />
                              <Icon className={`h-3.5 w-3.5 shrink-0 ${visual.color}`} />
                              <span className="truncate text-xs font-medium text-foreground">{row.label}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                              <span className="font-semibold text-foreground">
                                {compareMode === "percent" ? formatPct(row.userPercent) : formatCurrency(row.userMonthly)}
                              </span>
                              <span className="text-muted-foreground">
                                / {compareMode === "percent" ? formatPct(row.benchmarkPercent) : formatCurrency(row.benchmarkMonthly)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Compact Coverage & Missing Data Summary Below Chart */}
          <Card
            className="rounded-2xl border-slate-200/70 bg-muted/20 shadow-none dark:border-slate-800"
            aria-label="Benchmark data coverage"
            data-testid="section-benchmark-coverage"
          >
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
                  <div>
                    <span className="text-muted-foreground">Avg monthly spend: </span>
                    <span className="font-semibold text-foreground tabular-nums">{formatCurrency(benchmark.totalMonthly)}/mo</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Matched ({activeRows.length}/{benchmark.rows.length} categories): </span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {formatCurrency(benchmark.matchedMonthly)}/mo ({formatPct(benchmark.coveragePercent)})
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Outside survey scope: </span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {formatCurrency(benchmark.unmatchedMonthly)}/mo
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 sm:w-44">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[#1C91D4] transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, benchmark.coveragePercent))}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                    {benchmark.coveragePercent.toFixed(0)}%
                  </span>
                </div>
              </div>

              {inactiveRows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t pt-2.5 text-xs text-muted-foreground">
                  <span className="font-medium">No recorded charges:</span>
                  {inactiveRows.map((row) => (
                    <span
                      key={row.key}
                      className="rounded-full border bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground"
                    >
                      {row.label} ({formatPct(row.benchmarkPercent)})
                    </span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Compact 1-Line Source Attribution */}
          <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
            <span>
              Source: {BENCHMARK_SOURCE.name} ({BENCHMARK_SOURCE.year}) · Descriptive U.S. averages, not targets
            </span>
            <a
              href={BENCHMARK_SOURCE.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              BLS Table A <ExternalLink aria-hidden="true" className="h-3 w-3" />
            </a>
          </footer>
        </>
      )}
    </main>
  );
}
