import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Droplets,
  Play,
  Pause,
  FastForward,
  RotateCcw,
  Volume2,
  VolumeX,
  Music,
  SlidersHorizontal,
  Plus,
  Trash2,
  Sparkles,
  TrendingUp,
  TrendingDown,
  ChevronRight,
  ChevronLeft,
  AlertTriangle,
} from "lucide-react";
import type { Asset, Liability } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import {
  buildInitialStateFromUserData,
  computeFlowMetrics,
  INCOME_STREAM_COLORS,
  stepSimulationMonth,
  type CashFlowSummaryInput,
  type LiquidLedgerState,
} from "@/lib/liquid-ledger-sim";
import { liquidAudio } from "@/lib/liquid-audio";
import { LiquidLedgerCanvas } from "@/components/liquid-ledger-canvas";

export default function LiquidLedgerPage() {
  const { data: assets = [], isLoading: assetsLoading } = useQuery<Asset[]>({
    queryKey: ["/api/assets"],
  });
  const { data: liabilities = [], isLoading: liabilitiesLoading } = useQuery<Liability[]>({
    queryKey: ["/api/liabilities"],
  });
  const { data: cashFlowSummary, isLoading: cashFlowLoading } = useQuery<CashFlowSummaryInput>({
    queryKey: ["/api/transactions/monthly-averages"],
  });

  const isLoading = assetsLoading || liabilitiesLoading || cashFlowLoading;

  const liveBaseline = useMemo(
    () => buildInitialStateFromUserData({ assets, liabilities, cashFlowSummary }),
    [assets, liabilities, cashFlowSummary],
  );

  const [simState, setSimState] = useState<LiquidLedgerState | null>(null);
  const [hasLocalEdits, setHasLocalEdits] = useState(false);
  const [elapsedMonths, setElapsedMonths] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [targetMonths, setTargetMonths] = useState<number | null>(null);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [musicOn, setMusicOn] = useState(false);
  const [sfxOn, setSfxOn] = useState(true);
  const [debtJustPaidOff, setDebtJustPaidOff] = useState(false);

  // Keep tank scale stable during an active time-lapse so level movement is unmistakable
  const fixedCapacityRef = useRef<number | undefined>(undefined);

  // Initialize from live user data once loaded (unless the user already made local edits)
  useEffect(() => {
    if (!isLoading && !hasLocalEdits) {
      setSimState(liveBaseline);
      const peak = Math.max(liveBaseline.assets, liveBaseline.liabilities, 10000);
      fixedCapacityRef.current = peak * 1.3;
    }
  }, [isLoading, liveBaseline, hasLocalEdits]);

  // Stop ambient music cleanly on page unmount
  useEffect(() => {
    return () => {
      liquidAudio.stopAmbientMusic();
    };
  }, []);

  // Sync SFX preference
  useEffect(() => {
    liquidAudio.setSfxEnabled(sfxOn);
  }, [sfxOn]);

  const activeState = simState ?? liveBaseline;
  const metrics = useMemo(
    () => computeFlowMetrics(activeState, fixedCapacityRef.current),
    [activeState],
  );

  // Smooth time-lapse animation loop (advances ~2.4 simulated months per real second)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const deltaMonths = dtSec * 2.4;

      setElapsedMonths((prevMonths) => {
        const nextMonths = prevMonths + deltaMonths;
        if (targetMonths !== null && nextMonths >= targetMonths) {
          const clampedDelta = Math.max(0, targetMonths - prevMonths);
          setSimState((curr) => {
            if (!curr) return curr;
            const res = stepSimulationMonth(curr, clampedDelta);
            if (res.debtPaidOffNow) {
              setDebtJustPaidOff(true);
              liquidAudio.playCelebrationChime();
            }
            return res.nextState;
          });
          setIsPlaying(false);
          setTargetMonths(null);
          return targetMonths;
        }

        setSimState((curr) => {
          if (!curr) return curr;
          const res = stepSimulationMonth(curr, deltaMonths);
          if (res.debtPaidOffNow) {
            setDebtJustPaidOff(true);
            liquidAudio.playCelebrationChime();
          }
          return res.nextState;
        });
        return nextMonths;
      });

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, targetMonths]);

  const toggleMusic = useCallback(() => {
    setMusicOn((prev) => {
      const next = !prev;
      if (next) {
        liquidAudio.startAmbientMusic();
      } else {
        liquidAudio.stopAmbientMusic();
      }
      return next;
    });
  }, []);

  const toggleSfx = useCallback(() => {
    setSfxOn((prev) => !prev);
  }, []);

  const updateLocalState = useCallback(
    (updater: (prev: LiquidLedgerState) => LiquidLedgerState, sound?: "pour" | "drain" | "bubble") => {
      setHasLocalEdits(true);
      setSimState((prev) => {
        const base = prev ?? liveBaseline;
        const next = updater(base);
        if (base.liabilities > 0 && next.liabilities === 0) {
          setDebtJustPaidOff(true);
          liquidAudio.playCelebrationChime();
        } else if (next.liabilities > 0 && debtJustPaidOff) {
          setDebtJustPaidOff(false);
        } else if (sound === "pour") {
          liquidAudio.playPour();
        } else if (sound === "drain") {
          liquidAudio.playDrain();
        } else if (sound === "bubble") {
          liquidAudio.playBubble();
        }
        return next;
      });
    },
    [liveBaseline, debtJustPaidOff],
  );

  const handleTogglePlay = useCallback(() => {
    setTargetMonths(null);
    setHasLocalEdits(true);
    setIsPlaying((prev) => {
      const next = !prev;
      if (next) liquidAudio.playPour();
      else liquidAudio.playBubble();
      return next;
    });
  }, []);

  const handleSimulateOneYear = useCallback(() => {
    setHasLocalEdits(true);
    setTargetMonths(Math.floor(elapsedMonths) + 12);
    setIsPlaying(true);
    liquidAudio.playPour();
  }, [elapsedMonths]);

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    setTargetMonths(null);
    setElapsedMonths(0);
    setHasLocalEdits(false);
    setDebtJustPaidOff(false);
    setSimState(liveBaseline);
    const peak = Math.max(liveBaseline.assets, liveBaseline.liabilities, 10000);
    fixedCapacityRef.current = peak * 1.3;
    liquidAudio.playBubble();
  }, [liveBaseline]);

  const handleAddIncomeStream = useCallback(() => {
    updateLocalState(
      (prev) => ({
        ...prev,
        incomeStreams: [
          ...prev.incomeStreams,
          {
            id: `inc-${Date.now()}`,
            name: `Income ${prev.incomeStreams.length + 1}`,
            monthlyAmount: 500,
            color: INCOME_STREAM_COLORS[prev.incomeStreams.length % INCOME_STREAM_COLORS.length],
          },
        ],
      }),
      "pour",
    );
  }, [updateLocalState]);

  const handleRemoveIncomeStream = useCallback(
    (id: string) => {
      updateLocalState(
        (prev) => ({
          ...prev,
          incomeStreams: prev.incomeStreams.filter((s) => s.id !== id),
        }),
        "drain",
      );
    },
    [updateLocalState],
  );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-9 w-80" />
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-[520px] w-full rounded-3xl" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-5" data-testid="page-liquid-ledger">
      {/* Header & Primary Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-md"
            style={{ background: "linear-gradient(135deg, #0284c7 0%, #0ea5e9 55%, #14b8a6 100%)" }}
          >
            <Droplets className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Liquid Ledger
              </h1>
              {elapsedMonths > 0 && (
                <Badge
                  variant="secondary"
                  className="bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200 tabular-nums"
                  data-testid="badge-elapsed-months"
                >
                  +{elapsedMonths.toFixed(1)} mo simulated
                </Badge>
              )}
              {hasLocalEdits && elapsedMonths === 0 && (
                <Badge variant="outline" className="text-xs">
                  Local Sandbox
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Live fluid dynamics of your assets, liabilities, and monthly cash flow. Hover any vessel or pipe to inspect.
            </p>
          </div>
        </div>

        {/* Simulation & Audio Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={isPlaying ? "default" : "outline"}
            onClick={handleTogglePlay}
            className="gap-1.5"
            data-testid="button-play-pause"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{isPlaying ? "Pause" : "Play"}</span>
          </Button>

          <Button
            size="sm"
            onClick={handleSimulateOneYear}
            className="gap-1.5 text-white border-0"
            style={{ background: "linear-gradient(135deg, #0284c7 0%, #0ea5e9 60%, #14b8a6 100%)" }}
            data-testid="button-simulate-1-year"
          >
            <FastForward className="h-4 w-4" />
            <span>Simulate 1 Year</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={handleReset}
            className="gap-1.5"
            data-testid="button-reset-simulation"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reset</span>
          </Button>

          <div className="h-6 w-px bg-border mx-0.5 hidden sm:block" aria-hidden="true" />

          {/* Ambient Music Toggle (Muted by Default) */}
          <Button
            size="sm"
            variant={musicOn ? "secondary" : "outline"}
            onClick={toggleMusic}
            className="gap-1.5"
            title={musicOn ? "Mute ambient music" : "Unmute ambient music"}
            data-testid="button-toggle-music"
          >
            <Music className="h-4 w-4" />
            <span className="hidden sm:inline">{musicOn ? "Music On" : "Music Muted"}</span>
          </Button>

          {/* Liquid SFX Toggle */}
          <Button
            size="sm"
            variant={sfxOn ? "secondary" : "outline"}
            onClick={toggleSfx}
            className="gap-1.5"
            title={sfxOn ? "Mute liquid sound effects" : "Unmute liquid sound effects"}
            data-testid="button-toggle-sfx"
          >
            {sfxOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span className="hidden sm:inline">{sfxOn ? "SFX On" : "SFX Off"}</span>
          </Button>

          {/* Collapse/Expand Controls Panel */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setControlsOpen((prev) => !prev)}
            className="gap-1.5"
            data-testid="button-toggle-controls"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Controls</span>
            {controlsOpen ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      {/* Debt-Free Celebratory Banner */}
      {debtJustPaidOff && activeState.liabilities === 0 && (
        <div
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300/70 bg-emerald-50/90 dark:border-emerald-700/60 dark:bg-emerald-950/50 px-4 py-3 text-emerald-800 dark:text-emerald-200 shadow-sm"
          data-testid="banner-debt-free"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium">
            <Sparkles className="h-5 w-5 text-emerald-500 shrink-0" />
            <span>
              <strong>Debt-Free Milestone Reached!</strong> Your Liabilities tank has drained to $0, freeing up all future cash flow toward Assets.
            </span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setDebtJustPaidOff(false)}
            className="text-emerald-700 dark:text-emerald-300"
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Deficit Warning Banner */}
      {metrics.isDeficit && (
        <div
          className="flex items-center gap-2.5 rounded-2xl border border-amber-300/70 bg-amber-50/90 dark:border-amber-700/60 dark:bg-amber-950/40 px-4 py-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
          data-testid="banner-deficit"
        >
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            <strong>Monthly Deficit ({formatCurrency(metrics.deficitDrawdown)}/mo):</strong> Outflows exceed inflows, so fluid is siphoning out of the Assets tank to cover the shortfall.
          </span>
        </div>
      )}

      {/* At-a-Glance Financial Health KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/70 dark:border-slate-700/60 bg-white/75 dark:bg-slate-900/75 p-4 backdrop-blur-md shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Net Worth</p>
          <p
            className={`mt-1 text-2xl font-extrabold tabular-nums ${metrics.netWorth >= 0 ? "text-sky-700 dark:text-sky-300" : "text-rose-600 dark:text-rose-400"}`}
            data-testid="kpi-net-worth"
          >
            {formatCurrency(metrics.netWorth)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Assets minus Liabilities
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/70 dark:border-slate-700/60 bg-white/75 dark:bg-slate-900/75 p-4 backdrop-blur-md shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Monthly Inflow</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400" data-testid="kpi-monthly-inflow">
            +{formatCurrency(metrics.totalInflow)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Income + {formatCurrency(metrics.monthlyAssetEarnings)} asset yield
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/70 dark:border-slate-700/60 bg-white/75 dark:bg-slate-900/75 p-4 backdrop-blur-md shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Monthly Outflow</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-orange-600 dark:text-orange-400" data-testid="kpi-monthly-outflow">
            -{formatCurrency(metrics.totalOutflowBeforeSavings)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Expenses + {formatCurrency(metrics.effectiveDebtPayment)} debt paydown
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/70 dark:border-slate-700/60 bg-white/75 dark:bg-slate-900/75 p-4 backdrop-blur-md shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {metrics.isDeficit ? "Monthly Deficit" : "Net Savings Flow"}
            </p>
            {metrics.isDeficit ? (
              <TrendingDown className="h-4 w-4 text-rose-500" />
            ) : (
              <TrendingUp className="h-4 w-4 text-emerald-500" />
            )}
          </div>
          <p
            className={`mt-1 text-2xl font-extrabold tabular-nums ${metrics.isDeficit ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}
            data-testid="kpi-net-cashflow"
          >
            {metrics.isDeficit ? `-${formatCurrency(metrics.deficitDrawdown)}` : `+${formatCurrency(metrics.netSavings)}`}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {metrics.isDeficit
              ? "Draining from Assets tank"
              : `${metrics.savingsRatePct.toFixed(1)}% savings rate`}
          </p>
        </div>
      </div>

      {/* Main Fluid Stage + Collapsible Controls Panel */}
      <div className={`grid gap-5 items-start ${controlsOpen ? "lg:grid-cols-[1fr_340px]" : "grid-cols-1"}`}>
        {/* 2.5D/3D Fluid Visualization */}
        <LiquidLedgerCanvas
          state={activeState}
          metrics={metrics}
          isSimulating={isPlaying}
          debtJustPaidOff={debtJustPaidOff}
        />

        {/* Collapsible Local Simulation Controls Panel */}
        {controlsOpen && (
          <aside
            className="rounded-3xl border border-slate-200/70 dark:border-slate-700/70 bg-white/85 dark:bg-slate-900/85 p-5 shadow-lg backdrop-blur-xl space-y-5"
            data-testid="panel-simulation-controls"
          >
            <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Simulation Controls</h2>
                <p className="text-xs text-muted-foreground">Edits stay local to this page</p>
              </div>
              <Button size="sm" variant="ghost" onClick={handleReset} className="h-7 px-2 text-xs">
                Reset
              </Button>
            </div>

            {/* Assets Controls */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label htmlFor="input-assets" className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Assets Balance
                </Label>
                <span className="text-xs font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  {formatCurrency(activeState.assets)}
                </span>
              </div>
              <Input
                id="input-assets"
                type="number"
                min={0}
                step={1000}
                value={Math.round(activeState.assets)}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  const sound = val >= activeState.assets ? "pour" : "drain";
                  updateLocalState((prev) => ({ ...prev, assets: val }), sound);
                }}
                data-testid="input-sim-assets"
              />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Annual Asset Yield</span>
                  <span className="font-semibold tabular-nums">{activeState.assetAnnualYieldPct.toFixed(1)}%</span>
                </div>
                <Slider
                  value={[activeState.assetAnnualYieldPct]}
                  min={0}
                  max={15}
                  step={0.5}
                  onValueChange={([v]) =>
                    updateLocalState(
                      (prev) => ({ ...prev, assetAnnualYieldPct: v }),
                      v >= activeState.assetAnnualYieldPct ? "pour" : "drain",
                    )
                  }
                  data-testid="slider-asset-yield"
                />
              </div>
            </div>

            {/* Liabilities Controls */}
            <div className="space-y-3 border-t border-slate-200/70 dark:border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="input-liabilities" className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Liabilities Balance
                </Label>
                <span className="text-xs font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatCurrency(activeState.liabilities)}
                </span>
              </div>
              <Input
                id="input-liabilities"
                type="number"
                min={0}
                step={500}
                value={Math.round(activeState.liabilities)}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  const sound = val < activeState.liabilities ? "pour" : "drain";
                  updateLocalState((prev) => ({ ...prev, liabilities: val }), sound);
                }}
                data-testid="input-sim-liabilities"
              />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Average Debt APR</span>
                  <span className="font-semibold tabular-nums">{activeState.liabilityAnnualAprPct.toFixed(1)}%</span>
                </div>
                <Slider
                  value={[activeState.liabilityAnnualAprPct]}
                  min={0}
                  max={30}
                  step={0.5}
                  onValueChange={([v]) =>
                    updateLocalState((prev) => ({ ...prev, liabilityAnnualAprPct: v }), "bubble")
                  }
                  data-testid="slider-liability-apr"
                />
              </div>
            </div>

            {/* Income Streams Controls */}
            <div className="space-y-2.5 border-t border-slate-200/70 dark:border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Income Streams (/mo)
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleAddIncomeStream}
                  className="h-6 px-2 text-xs gap-1 text-emerald-700 dark:text-emerald-300"
                  data-testid="button-add-income-stream"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {activeState.incomeStreams.map((stream) => (
                  <div key={stream.id} className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: stream.color }}
                    />
                    <Input
                      value={stream.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        updateLocalState((prev) => ({
                          ...prev,
                          incomeStreams: prev.incomeStreams.map((s) =>
                            s.id === stream.id ? { ...s, name } : s,
                          ),
                        }));
                      }}
                      className="h-8 text-xs flex-1 min-w-0"
                      aria-label="Income stream name"
                    />
                    <Input
                      type="number"
                      min={0}
                      step={100}
                      value={Math.round(stream.monthlyAmount)}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        const sound = val >= stream.monthlyAmount ? "pour" : "drain";
                        updateLocalState(
                          (prev) => ({
                            ...prev,
                            incomeStreams: prev.incomeStreams.map((s) =>
                              s.id === stream.id ? { ...s, monthlyAmount: val } : s,
                            ),
                          }),
                          sound,
                        );
                      }}
                      className="h-8 w-24 text-xs tabular-nums"
                      aria-label={`${stream.name} monthly amount`}
                      data-testid={`input-income-${stream.id}`}
                    />
                    {activeState.incomeStreams.length > 1 && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleRemoveIncomeStream(stream.id)}
                        className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                        aria-label={`Remove ${stream.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Expenses & Debt Payment Controls */}
            <div className="space-y-3 border-t border-slate-200/70 dark:border-slate-800 pt-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="input-expenses" className="text-xs font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                    Monthly Expenses
                  </Label>
                  <span className="text-xs font-bold tabular-nums text-orange-600 dark:text-orange-400">
                    {formatCurrency(activeState.monthlyExpenses)}/mo
                  </span>
                </div>
                <Input
                  id="input-expenses"
                  type="number"
                  min={0}
                  step={100}
                  value={Math.round(activeState.monthlyExpenses)}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    const sound = val > activeState.monthlyExpenses ? "drain" : "pour";
                    updateLocalState((prev) => ({ ...prev, monthlyExpenses: val }), sound);
                  }}
                  data-testid="input-sim-expenses"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="input-debt-payment" className="text-xs font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                    Monthly Debt Payment
                  </Label>
                  <span className="text-xs font-bold tabular-nums text-violet-600 dark:text-violet-400">
                    {formatCurrency(activeState.monthlyDebtPayment)}/mo
                  </span>
                </div>
                <Input
                  id="input-debt-payment"
                  type="number"
                  min={0}
                  step={100}
                  value={Math.round(activeState.monthlyDebtPayment)}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    updateLocalState((prev) => ({ ...prev, monthlyDebtPayment: val }), "bubble");
                  }}
                  data-testid="input-sim-debt-payment"
                />
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
