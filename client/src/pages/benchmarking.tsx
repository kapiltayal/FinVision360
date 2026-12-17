import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  CircleDollarSign,
  ExternalLink,
  Film,
  GraduationCap,
  Info,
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

const CATEGORY_VISUALS: Record<string, { icon: typeof Tag; color: string; bg: string }> = {
  groceries: { icon: ShoppingCart, color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-500/10" },
  dining: { icon: Utensils, color: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/10" },
  entertainment: { icon: Film, color: "text-violet-600 dark:text-violet-400", bg: "bg-violet-500/10" },
  "personal-care": { icon: Sparkles, color: "text-rose-600 dark:text-rose-400", bg: "bg-rose-500/10" },
  education: { icon: GraduationCap, color: "text-sky-600 dark:text-sky-400", bg: "bg-sky-500/10" },
};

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

function BenchmarkTooltip({ active, payload, mode }: { active?: boolean; payload?: any[]; mode: CompareMode }) {
  if (!active || !payload?.length) return null;
  const row: BenchmarkRow | undefined = payload[0]?.payload;
  if (!row) return null;
  const pp = row.percentDelta;
  const ppSign = pp > 0 ? "+" : pp < 0 ? "-" : "";

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="mb-1.5 font-semibold text-foreground">{row.label}</p>
      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-[#1C91D4]" />
            Your spend
          </span>
          <span className="font-semibold text-foreground">
            {mode === "percent" ? formatPct(row.userPercent) : `${formatCurrency(row.userMonthly)}/mo`}
            <span className="ml-1.5 font-normal text-muted-foreground">
              ({mode === "percent" ? `${formatCurrency(row.userMonthly)}/mo` : formatPct(row.userPercent)})
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-slate-400" />
            Survey avg
          </span>
          <span className="font-medium text-muted-foreground">
            {mode === "percent" ? formatPct(row.benchmarkPercent) : `${formatCurrency(row.benchmarkMonthly)}/mo`}
            <span className="ml-1.5 font-normal">
              ({mode === "percent" ? `${formatCurrency(row.benchmarkMonthly)}/mo` : formatPct(row.benchmarkPercent)})
            </span>
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between border-t pt-1.5 text-[11px] text-muted-foreground">
          <span>Difference</span>
          <span className="font-semibold text-foreground">
            {ppSign}{Math.abs(pp).toFixed(1)} pp
          </span>
        </div>
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-5" aria-label="Loading spending benchmarks" role="status">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[1, 2, 3].map((item) => <Skeleton key={item} className="h-24 rounded-2xl" />)}
      </div>
      <Skeleton className="h-72 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

export default function BenchmarkingPage() {
  const [timePeriod, setTimePeriod] = useState<BenchmarkTimePeriod>("12");
  const [filters, setFilters] = useState<BenchmarkFilters>(DEFAULT_BENCHMARK_FILTERS);
  const [compareMode, setCompareMode] = useState<CompareMode>("percent");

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

  const topVarianceRow = useMemo(() => {
    if (!activeRows.length) return null;
    return activeRows.reduce((best, row) => (Math.abs(row.percentDelta) > Math.abs(best.percentDelta) ? row : best), activeRows[0]);
  }, [activeRows]);

  const maxBarValue = useMemo(() => {
    if (!activeRows.length) return 10;
    const values = activeRows.flatMap((row) =>
      compareMode === "percent"
        ? [row.userPercent, row.benchmarkPercent]
        : [row.userMonthly, row.benchmarkMonthly],
    );
    return Math.max(...values, 1);
  }, [activeRows, compareMode]);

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
          {/* Compact Visual KPI Strip */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-label="Benchmark summary">
            <Card className="rounded-2xl border-slate-200/70 shadow-sm dark:border-slate-800">
              <CardContent className="p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Avg Monthly Spend</span>
                  <span className="text-[11px] text-muted-foreground">{summary.period.months} mo</span>
                </div>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                  {formatCurrency(benchmark.totalMonthly)}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[#1C91D4] transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, benchmark.coveragePercent))}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                    {benchmark.coveragePercent.toFixed(0)}% matched
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-200/70 shadow-sm dark:border-slate-800">
              <CardContent className="p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Matched Categories</span>
                  <span className="text-[11px] text-muted-foreground">
                    {activeRows.length} of {benchmark.rows.length} active
                  </span>
                </div>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                  {formatPct(benchmark.coveragePercent)}
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                  {formatCurrency(benchmark.matchedMonthly)}/mo matched · {formatCurrency(benchmark.unmatchedMonthly)}/mo other
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-200/70 shadow-sm dark:border-slate-800">
              <CardContent className="p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Biggest Variance</span>
                  <span className="text-[11px] text-muted-foreground">vs. BLS {BENCHMARK_SOURCE.year}</span>
                </div>
                {topVarianceRow ? (
                  <>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="truncate text-xl font-bold tracking-tight">{topVarianceRow.label}</p>
                      <DeltaPill row={topVarianceRow} mode="percent" />
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                      You {formatPct(topVarianceRow.userPercent)} · Survey {formatPct(topVarianceRow.benchmarkPercent)}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">No matched categories yet</p>
                )}
              </CardContent>
            </Card>
          </section>

          {/* Hero Visual Chart */}
          {activeRows.length > 0 && (
            <Card className="rounded-2xl border-slate-200/70 shadow-sm dark:border-slate-800">
              <CardContent className="p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <h2 className="text-sm font-semibold tracking-tight">
                      {compareMode === "percent" ? "Spend Share vs. Survey (%)" : "Monthly Spend vs. Survey ($)"}
                    </h2>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-[#1C91D4]" />
                        You
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-slate-600" />
                        Survey
                      </span>
                    </div>
                  </div>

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

                <div className="h-64 w-full" data-testid="chart-benchmark-comparison">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activeRows}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                      barGap={4}
                      barCategoryGap="24%"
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
                        dataKey="label"
                        width={110}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 12, fill: "currentColor" }}
                        className="text-foreground"
                      />
                      <RechartsTooltip
                        cursor={{ fill: "rgba(148, 163, 184, 0.1)" }}
                        content={<BenchmarkTooltip mode={compareMode} />}
                      />
                      <Bar
                        dataKey={compareMode === "percent" ? "userPercent" : "userMonthly"}
                        name="You"
                        fill="#1C91D4"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={18}
                      />
                      <Bar
                        dataKey={compareMode === "percent" ? "benchmarkPercent" : "benchmarkMonthly"}
                        name="Survey"
                        fill="#cbd5e1"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={18}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Visual Category Breakdown */}
          <Card className="rounded-2xl border-slate-200/70 shadow-sm dark:border-slate-800">
            <CardContent className="divide-y p-0">
              {activeRows.map((row) => {
                const visual = CATEGORY_VISUALS[row.key] ?? { icon: Tag, color: "text-primary", bg: "bg-primary/10" };
                const Icon = visual.icon;
                const userWidth = ((compareMode === "percent" ? row.userPercent : row.userMonthly) / maxBarValue) * 100;
                const surveyWidth = ((compareMode === "percent" ? row.benchmarkPercent : row.benchmarkMonthly) / maxBarValue) * 100;

                return (
                  <div
                    key={row.key}
                    data-testid={`benchmark-row-${row.key}`}
                    className="grid grid-cols-1 items-center gap-3 px-5 py-4 transition-colors hover:bg-muted/20 sm:grid-cols-[190px_1fr_185px]"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${visual.bg}`}>
                        <Icon className={`h-4 w-4 ${visual.color}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{row.label}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {formatCurrency(row.userMonthly)}/mo
                        </p>
                      </div>
                    </div>

                    {/* Dual Comparative Progress Bars */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted/60">
                          <div
                            className="h-full rounded-full bg-[#1C91D4] transition-all duration-300"
                            style={{ width: `${Math.max(2, Math.min(100, userWidth))}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/40">
                          <div
                            className="h-full rounded-full bg-slate-300 transition-all duration-300 dark:bg-slate-600"
                            style={{ width: `${Math.max(2, Math.min(100, surveyWidth))}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Right-aligned numbers + delta pill */}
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

              {inactiveRows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 bg-muted/20 px-5 py-3 text-xs text-muted-foreground">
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
              Source: {BENCHMARK_SOURCE.name} ({BENCHMARK_SOURCE.year}) · Descriptive U.S. averages, not targets · Unmatched:{" "}
              {formatCurrency(benchmark.unmatchedMonthly)}/mo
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
