import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Droplets,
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
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  AlertTriangle,
  Info,
  Eye,
} from "lucide-react";
import type { Asset, Liability } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/format";
import {
  buildInitialStateFromUserData,
  computeFlowMetrics,
  computeNiceScaleMax,
  INCOME_STREAM_COLORS,
  stepSimulationMonth,
  type CashFlowSummaryInput,
  type LiquidLedgerState,
} from "@/lib/liquid-ledger-sim";
import { liquidAudio } from "@/lib/liquid-audio";
import { LiquidLedgerCanvas } from "@/components/liquid-ledger-canvas";

type CurrencyNumberInputProps = {
  id?: string;
  value: number;
  onValueChange: (value: number) => void;
  className?: string;
  "aria-label"?: string;
  "data-testid"?: string;
};

function CurrencyNumberInput({
  id,
  value,
  onValueChange,
  className,
  "aria-label": ariaLabel,
  "data-testid": testId,
}: CurrencyNumberInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState("");
  const formattedValue = formatCurrency(value);

  return (
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      value={isFocused ? draft : formattedValue}
      onFocus={() => {
        setIsFocused(true);
        setDraft(String(Math.round(value)));
      }}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "");
        setDraft(digits);
        onValueChange(digits ? Number(digits) : 0);
      }}
      onBlur={() => setIsFocused(false)}
      className={className}
      aria-label={ariaLabel}
      data-testid={testId}
    />
  );
}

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
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const [disclaimersOpen, setDisclaimersOpen] = useState(false);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const [sfxOn, setSfxOn] = useState(true);
  const [debtJustPaidOff, setDebtJustPaidOff] = useState(false);
  const [assetsDepletedStop, setAssetsDepletedStop] = useState(false);

  // Keep tank scale stable during an active time-lapse so level movement is unmistakable
  const fixedCapacityRef = useRef<number | undefined>(undefined);

  // Initialize from live user data once loaded (unless the user already made local edits)
  useEffect(() => {
    if (!isLoading && !hasLocalEdits) {
      setSimState(liveBaseline);
      const peak = Math.max(liveBaseline.assets, liveBaseline.liabilities, 10000);
      fixedCapacityRef.current = computeNiceScaleMax(peak);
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
  const snapshotBreakdown = useMemo(() => {
    const assetRows = assets.map((asset) => ({
      name: asset.name || asset.type || "Asset",
      startingValue: Math.max(0, Number.parseFloat(asset.value || "0") || 0),
    }));
    const startingAssetsTotal = assetRows.reduce((sum, asset) => sum + asset.startingValue, 0);
    const estimatedAssets =
      startingAssetsTotal > 0
        ? assetRows.map((asset) => ({
            name: asset.name,
            amount: (activeState.assets * asset.startingValue) / startingAssetsTotal,
          }))
        : [{ name: "Combined assets", amount: activeState.assets }];

    const liabilityRows = liabilities.map((liability) => ({
      name: liability.name || liability.type || "Liability",
      startingValue: Math.max(0, Number.parseFloat(liability.balance || "0") || 0),
    }));
    const startingLiabilitiesTotal = liabilityRows.reduce((sum, item) => sum + item.startingValue, 0);
    const estimatedLiabilities =
      startingLiabilitiesTotal > 0
        ? liabilityRows.map((item) => ({
            name: item.name,
            amount: (activeState.liabilities * item.startingValue) / startingLiabilitiesTotal,
          }))
        : [{ name: "Combined liabilities", amount: activeState.liabilities }];

    const expenseCategories = (cashFlowSummary?.categories ?? [])
      .filter((category) => category.type === "expense" && Number.isFinite(category.average) && category.average > 0)
      .map((category) => ({ name: category.subcategory || "Other expenses", amount: category.average }));
    const categoryExpenseTotal = expenseCategories.reduce((sum, category) => sum + category.amount, 0);
    const expenses =
      categoryExpenseTotal > 0
        ? expenseCategories.map((category) => ({
            name: category.name,
            amount: (activeState.monthlyExpenses * category.amount) / categoryExpenseTotal,
          }))
        : [{ name: "Monthly expenses", amount: activeState.monthlyExpenses }];

    return { assets: estimatedAssets, liabilities: estimatedLiabilities, expenses };
  }, [assets, liabilities, activeState, cashFlowSummary]);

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
            if (res.insufficientFundsStop) {
              setAssetsDepletedStop(true);
              liquidAudio.playDrain();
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
          if (res.insufficientFundsStop) {
            setAssetsDepletedStop(true);
            setIsPlaying(false);
            liquidAudio.playDrain();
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
        if (assetsDepletedStop) {
          const nextMetrics = computeFlowMetrics(next, fixedCapacityRef.current);
          if (next.assets > 0 || !nextMetrics.isDeficit) {
            setAssetsDepletedStop(false);
          }
        }
        return next;
      });
    },
    [liveBaseline, debtJustPaidOff, assetsDepletedStop],
  );

  const handleToggleSimulation = useCallback(() => {
    setHasLocalEdits(true);
    if (isPlaying) {
      setIsPlaying(false);
      liquidAudio.playBubble();
      return;
    }
    if (activeState.assets <= 0 && metrics.isDeficit) {
      setAssetsDepletedStop(true);
      liquidAudio.playDrain();
      return;
    }
    setAssetsDepletedStop(false);
    if (targetMonths === null) {
      setTargetMonths(120);
    }
    setIsPlaying(true);
    liquidAudio.playPour();
  }, [isPlaying, targetMonths, activeState.assets, metrics.isDeficit]);

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    setTargetMonths(null);
    setElapsedMonths(0);
    setHasLocalEdits(false);
    setDebtJustPaidOff(false);
    setAssetsDepletedStop(false);
    setSimState(liveBaseline);
    const peak = Math.max(liveBaseline.assets, liveBaseline.liabilities, 10000);
    fixedCapacityRef.current = computeNiceScaleMax(peak);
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

        {/* Audio & Panel Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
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

      {/* Assets Depleted / Insufficient Cash Flow Warning Banner */}
      {assetsDepletedStop && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-300/80 bg-rose-50/95 dark:border-rose-800/70 dark:bg-rose-950/60 px-4 py-3 text-xs sm:text-sm text-rose-900 dark:text-rose-200 shadow-sm"
          data-testid="banner-assets-depleted"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>
              <strong>Simulation Stopped — Assets Depleted:</strong> Your Assets tank has reached $0 and monthly cash flow is not sufficient to cover expenses and debt payments
              {metrics.isDeficit ? ` (${formatCurrency(metrics.deficitDrawdown)}/mo shortfall)` : ""}. Adjust income, expenses, or debt payments in Simulation Controls, or reset to continue.
            </span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setAssetsDepletedStop(false)}
            className="text-rose-700 dark:text-rose-300 shrink-0"
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Deficit Warning Banner */}
      {metrics.isDeficit && !assetsDepletedStop && (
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

      {/* Main Fluid Stage + Collapsible Controls Panel */}
      <div className={`grid gap-5 items-start ${controlsOpen ? "lg:grid-cols-[1fr_320px]" : "grid-cols-1"}`}>
        <div className="space-y-4 min-w-0">
          {/* 2.5D/3D Fluid Visualization */}
          <LiquidLedgerCanvas
            assets={assets}
            liabilities={liabilities}
            state={activeState}
            metrics={metrics}
            isSimulating={isPlaying}
            flowStopped={assetsDepletedStop}
            debtJustPaidOff={debtJustPaidOff}
            elapsedMonths={elapsedMonths}
            simulationControls={
              <div className="flex flex-wrap items-center gap-2" data-testid="simulation-card-controls">
                <Button
                  size="sm"
                  variant={isPlaying ? "default" : "outline"}
                  onClick={handleToggleSimulation}
                  disabled={!isPlaying && elapsedMonths >= 120}
                  className="gap-1.5 text-white border-0"
                  style={isPlaying ? undefined : { background: "linear-gradient(135deg, #0284c7 0%, #0ea5e9 60%, #14b8a6 100%)" }}
                  data-testid="button-simulate"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <FastForward className="h-4 w-4" />}
                  <span>
                    {isPlaying
                      ? "Pause"
                      : elapsedMonths >= 120
                        ? "Simulation Complete"
                        : elapsedMonths > 0
                          ? "Continue"
                          : "Simulate"}
                  </span>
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
                {elapsedMonths > 0 && (
                  <>
                    <Badge
                      variant="secondary"
                      className="h-8 bg-sky-100 px-3 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200 tabular-nums"
                      data-testid="badge-simulation-month"
                      aria-live="polite"
                    >
                      Month {Math.ceil(elapsedMonths)}
                    </Badge>
                    {!isPlaying && (
                      <Dialog open={snapshotOpen} onOpenChange={setSnapshotOpen}>
                        <DialogTrigger asChild>
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1.5"
                            data-testid="button-view-simulation-snapshot"
                          >
                            <Eye className="h-4 w-4" />
                            <span>View current state</span>
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                          <DialogHeader>
                            <DialogTitle>Simulation snapshot · Month {Math.ceil(elapsedMonths)}</DialogTitle>
                            <DialogDescription>
                              Current simulated balances and the monthly income and expense assumptions at this point.
                            </DialogDescription>
                          </DialogHeader>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <section className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900 dark:bg-sky-950/30">
                              <h3 className="mb-3 text-sm font-semibold text-sky-900 dark:text-sky-200">
                                Assets · {formatCurrency(activeState.assets)}
                              </h3>
                              <ul className="space-y-2 text-sm">
                                {snapshotBreakdown.assets.map((item, index) => (
                                  <li key={`${item.name}-${index}`} className="flex justify-between gap-3">
                                    <span className="truncate text-muted-foreground">{item.name}</span>
                                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(item.amount)}</span>
                                  </li>
                                ))}
                              </ul>
                            </section>
                            <section className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900 dark:bg-rose-950/30">
                              <h3 className="mb-3 text-sm font-semibold text-rose-900 dark:text-rose-200">
                                Liabilities · {formatCurrency(activeState.liabilities)}
                              </h3>
                              <ul className="space-y-2 text-sm">
                                {snapshotBreakdown.liabilities.map((item, index) => (
                                  <li key={`${item.name}-${index}`} className="flex justify-between gap-3">
                                    <span className="truncate text-muted-foreground">{item.name}</span>
                                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(item.amount)}</span>
                                  </li>
                                ))}
                              </ul>
                            </section>
                            <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
                              <h3 className="mb-3 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                                Monthly income · {formatCurrency(metrics.totalEarnedIncome)}
                              </h3>
                              <ul className="space-y-2 text-sm">
                                {activeState.incomeStreams.map((stream) => (
                                  <li key={stream.id} className="flex justify-between gap-3">
                                    <span className="truncate text-muted-foreground">{stream.name}</span>
                                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(stream.monthlyAmount)}</span>
                                  </li>
                                ))}
                                <li className="flex justify-between gap-3 border-t border-emerald-200 pt-2 dark:border-emerald-900">
                                  <span className="text-muted-foreground">Asset earnings</span>
                                  <span className="font-medium tabular-nums">{formatCurrency(metrics.monthlyAssetEarnings)}</span>
                                </li>
                              </ul>
                            </section>
                            <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900 dark:bg-amber-950/30">
                              <h3 className="mb-3 text-sm font-semibold text-amber-900 dark:text-amber-200">
                                Monthly expenses · {formatCurrency(activeState.monthlyExpenses)}
                              </h3>
                              <ul className="space-y-2 text-sm">
                                {snapshotBreakdown.expenses.map((item, index) => (
                                  <li key={`${item.name}-${index}`} className="flex justify-between gap-3">
                                    <span className="truncate text-muted-foreground">{item.name}</span>
                                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(item.amount)}</span>
                                  </li>
                                ))}
                                <li className="flex justify-between gap-3 border-t border-amber-200 pt-2 dark:border-amber-900">
                                  <span className="text-muted-foreground">Debt payment</span>
                                  <span className="font-medium tabular-nums">
                                    {formatCurrency(metrics.effectiveDebtPayment)}
                                  </span>
                                </li>
                              </ul>
                            </section>
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            The simulation models assets and liabilities as combined balances. Their individual amounts above are estimates allocated using each account’s starting share; income streams and monthly expense categories reflect the current simulation inputs.
                          </p>
                        </DialogContent>
                      </Dialog>
                    )}
                  </>
                )}
              </div>
            }
          />

          {/* Collapsible How It Works & Assumptions Card */}
          <section
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
            data-testid="card-simulation-assumptions"
          >
            <button
              type="button"
              onClick={() => setAssumptionsOpen((prev) => !prev)}
              aria-expanded={assumptionsOpen}
              aria-controls="liquid-ledger-assumptions-content"
              className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              data-testid="button-toggle-assumptions"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Info className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    How Liquid Ledger Works &amp; Assumptions
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Data sources, aggregate rates, and simulation rules
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-200 ${
                  assumptionsOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {assumptionsOpen && (
              <div
                id="liquid-ledger-assumptions-content"
                className="border-t border-slate-200/80 dark:border-slate-800 px-5 py-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-4"
                data-testid="content-simulation-assumptions"
              >
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                      Starting Data
                    </h3>
                    <ul className="space-y-1.5 list-disc pl-4 leading-relaxed">
                      <li>
                        <strong>Assets &amp; Liabilities:</strong> Combined totals of your recorded assets and liabilities.
                      </li>
                      <li>
                        <strong>Income &amp; Expenses:</strong> Derived from your transaction monthly averages (top income categories plus Other Income).
                      </li>
                      <li>
                        <strong>Debt Payments:</strong> Starts as the sum of recorded minimum payments across your liabilities.
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                      Aggregate Rates
                    </h3>
                    <ul className="space-y-1.5 list-disc pl-4 leading-relaxed">
                      <li>
                        <strong>Assets Yield:</strong> Uses a balance-weighted average of recorded asset rates applied monthly to the combined Assets balance, rather than per-account compounding.
                      </li>
                      <li>
                        <strong>Liabilities APR:</strong> Uses a balance-weighted average APR accruing monthly interest on the combined Liabilities balance.
                      </li>
                      <li>
                        <strong>Missing Rates:</strong> Accounts without a recorded rate are excluded from the weighted average rather than treated as 0%. If no rates exist, the rate starts at 0.00%.
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                      Simulation Rules
                    </h3>
                    <ul className="space-y-1.5 list-disc pl-4 leading-relaxed">
                      <li>
                        <strong>Cash Flow &amp; Deficit:</strong> Earned income plus asset yield covers expenses and debt payments first. Surplus grows Assets; any shortfall drains Assets. If Assets reach $0 while cash flow cannot cover expenses and debt, the simulation stops with a warning.
                      </li>
                      <li>
                        <strong>Debt Payoff &amp; Horizon:</strong> Debt payments stop once Liabilities reach $0, redirecting cash flow to Assets. Playback runs up to 120 months (10 years).
                      </li>
                      <li>
                        <strong>Local Sandbox:</strong> Adjustments in Simulation Controls stay local to this page and never change your saved accounts.
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Collapsible Disclaimers Card */}
          <section
            className="rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
            data-testid="card-liquid-ledger-disclaimers"
          >
            <button
              type="button"
              onClick={() => setDisclaimersOpen((prev) => !prev)}
              aria-expanded={disclaimersOpen}
              aria-controls="liquid-ledger-disclaimers-content"
              className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-amber-50/70 dark:hover:bg-amber-950/20"
              data-testid="button-toggle-liquid-ledger-disclaimers"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Disclaimers
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Important information about using this simulation
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-200 ${
                  disclaimersOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {disclaimersOpen && (
              <div
                id="liquid-ledger-disclaimers-content"
                className="border-t border-amber-200/80 dark:border-amber-900/70 px-5 py-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300"
                data-testid="content-liquid-ledger-disclaimers"
              >
                <ul className="space-y-2 list-disc pl-5 leading-relaxed">
                  <li>
                    <strong>For educational purposes only.</strong> Liquid Ledger is an illustrative tool, not financial, investment, tax, or legal advice and not a recommendation to take any action.
                  </li>
                  <li>
                    <strong>Results are estimates.</strong> The simulation uses the values and assumptions shown on this page. Actual results may differ substantially because of changing income, expenses, interest rates, investment returns, inflation, fees, taxes, and other events.
                  </li>
                  <li>
                    <strong>No guarantee of accuracy.</strong> The information may be incomplete or inaccurate. Review your inputs and verify important figures with their original sources before relying on them.
                  </li>
                  <li>
                    <strong>Consult a qualified professional.</strong> Speak with a licensed financial advisor before making financial decisions, and consult tax or legal professionals for advice in those areas.
                  </li>
                  <li>
                    <strong>Use your own judgment.</strong> Do not rely on this visualization as the sole basis for a financial decision or as a substitute for individualized professional guidance.
                  </li>
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* Collapsible Local Simulation Controls Panel */}
        {controlsOpen && (
          <aside
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-5"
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
              <CurrencyNumberInput
                id="input-assets"
                value={activeState.assets}
                onValueChange={(val) => {
                  const sound = val >= activeState.assets ? "pour" : "drain";
                  updateLocalState((prev) => ({ ...prev, assets: val }), sound);
                }}
                data-testid="input-sim-assets"
              />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Annual Asset Yield</span>
                  <span className="font-semibold tabular-nums">{activeState.assetAnnualYieldPct.toFixed(2)}%</span>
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
              <CurrencyNumberInput
                id="input-liabilities"
                value={activeState.liabilities}
                onValueChange={(val) => {
                  const sound = val < activeState.liabilities ? "pour" : "drain";
                  updateLocalState((prev) => ({ ...prev, liabilities: val }), sound);
                }}
                data-testid="input-sim-liabilities"
              />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Average Debt APR</span>
                  <span className="font-semibold tabular-nums">{activeState.liabilityAnnualAprPct.toFixed(2)}%</span>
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
                    <CurrencyNumberInput
                      value={stream.monthlyAmount}
                      onValueChange={(val) => {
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
              <CurrencyNumberInput
                  id="input-expenses"
                value={activeState.monthlyExpenses}
                onValueChange={(val) => {
                    const sound = val > activeState.monthlyExpenses ? "drain" : "pour";
                    updateLocalState(
                      (prev) => ({
                        ...prev,
                        monthlyExpenses: val,
                        cumulativeExpenses: elapsedMonths === 0 ? val : prev.cumulativeExpenses,
                      }),
                      sound,
                    );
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
                <CurrencyNumberInput
                  id="input-debt-payment"
                  value={activeState.monthlyDebtPayment}
                  onValueChange={(val) => {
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
