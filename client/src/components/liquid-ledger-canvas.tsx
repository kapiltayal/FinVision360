import { useEffect, useMemo, useRef, useState } from "react";
import { formatCurrency } from "@/lib/format";
import type { FlowMetrics, LiquidLedgerState } from "@/lib/liquid-ledger-sim";

export type HoverElementInfo = {
  id: string;
  name: string;
  amount: number;
  amountSuffix?: string;
  percentage: number;
  percentageLabel: string;
  accentColor: string;
  detail: string;
};

type LiquidLedgerCanvasProps = {
  state: LiquidLedgerState;
  metrics: FlowMetrics;
  isSimulating: boolean;
  debtJustPaidOff: boolean;
};

/**
 * Generates a smooth multi-harmonic wave SVG path for a tank or funnel liquid surface.
 */
function buildWavePath(
  leftX: number,
  rightX: number,
  surfaceY: number,
  bottomY: number,
  phase: number,
  amplitude: number,
  frequency = 2,
): string {
  const width = rightX - leftX;
  const steps = 28;
  let d = `M ${leftX.toFixed(1)} ${bottomY.toFixed(1)} L ${leftX.toFixed(1)} ${surfaceY.toFixed(1)}`;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = leftX + t * width;
    const y =
      surfaceY +
      Math.sin(t * Math.PI * frequency + phase) * amplitude +
      Math.cos(t * Math.PI * (frequency * 1.65) - phase * 1.3) * (amplitude * 0.42);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${rightX.toFixed(1)} ${bottomY.toFixed(1)} Z`;
  return d;
}

/**
 * Generates only the top wave ridge line for specular meniscus shimmer.
 */
function buildWaveCrestPath(
  leftX: number,
  rightX: number,
  surfaceY: number,
  phase: number,
  amplitude: number,
  frequency = 2,
): string {
  const width = rightX - leftX;
  const steps = 28;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = leftX + t * width;
    const y =
      surfaceY +
      Math.sin(t * Math.PI * frequency + phase) * amplitude +
      Math.cos(t * Math.PI * (frequency * 1.65) - phase * 1.3) * (amplitude * 0.42);
    d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

// Geometry constants for the 1000x660 2.5D stage
const STAGE_W = 1000;
const STAGE_H = 660;

// Cash Flow Funnel (centered above Assets Tank)
const FUNNEL_CX = 390;
const FUNNEL_TOP_Y = 146;
const FUNNEL_TOP_RX = 132;
const FUNNEL_TOP_RY = 20;
const FUNNEL_NECK_Y = 266;
const FUNNEL_COLLAR_BOTTOM_Y = 286;

// Tanks
const TANK_TOP_Y = 348;
const TANK_BOTTOM_Y = 584;
const TANK_H = TANK_BOTTOM_Y - TANK_TOP_Y;
const TANK_RX = 136;
const TANK_RY = 21;

const ASSETS_CX = 390;
const ASSETS_LEFT = ASSETS_CX - TANK_RX;
const ASSETS_RIGHT = ASSETS_CX + TANK_RX;

const LIAB_CX = 770;
const LIAB_LEFT = LIAB_CX - TANK_RX;
const LIAB_RIGHT = LIAB_CX + TANK_RX;

const ASSET_BUBBLES = [
  { xOffset: -78, speed: 0.42, size: 4.5, phase: 0.1 },
  { xOffset: -36, speed: 0.56, size: 3.2, phase: 0.45 },
  { xOffset: 12, speed: 0.48, size: 5.0, phase: 0.72 },
  { xOffset: 54, speed: 0.62, size: 3.6, phase: 0.28 },
  { xOffset: 92, speed: 0.39, size: 2.8, phase: 0.85 },
  { xOffset: -8, speed: 0.51, size: 3.4, phase: 0.58 },
];

const LIAB_BUBBLES = [
  { xOffset: -65, speed: 0.38, size: 3.8, phase: 0.2 },
  { xOffset: -18, speed: 0.5, size: 4.6, phase: 0.61 },
  { xOffset: 34, speed: 0.44, size: 3.2, phase: 0.35 },
  { xOffset: 76, speed: 0.55, size: 4.0, phase: 0.79 },
];

export function LiquidLedgerCanvas({
  state,
  metrics,
  isSimulating,
  debtJustPaidOff,
}: LiquidLedgerCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // 60fps wave physics & fluid flow animation loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const speedMultiplier = isSimulating ? 2.1 : 1.0;
      setPhase((prev) => (prev + dt * 2.4 * speedMultiplier) % (Math.PI * 200));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isSimulating]);

  const totalBalanceVolume = Math.max(state.assets + state.liabilities, 1);

  const hoverMap = useMemo<Record<string, HoverElementInfo>>(() => {
    const map: Record<string, HoverElementInfo> = {
      "assets-tank": {
        id: "assets-tank",
        name: "Assets Tank",
        amount: state.assets,
        percentage: (state.assets / totalBalanceVolume) * 100,
        percentageLabel: "of Assets + Liabilities",
        accentColor: "#0ea5e9",
        detail:
          state.assetAnnualYieldPct > 0
            ? `Generating ${formatCurrency(metrics.monthlyAssetEarnings)}/mo at ${state.assetAnnualYieldPct.toFixed(2)}% annual yield`
            : "Set an annual asset yield in Controls to visualize investment feedback",
      },
      "liabilities-tank": {
        id: "liabilities-tank",
        name: "Liabilities Tank",
        amount: state.liabilities,
        percentage: (state.liabilities / totalBalanceVolume) * 100,
        percentageLabel: "of Assets + Liabilities",
        accentColor: "#f43f5e",
        detail:
          state.liabilities === 0
            ? "Debt-free! Liabilities tank is completely drained."
            : state.liabilityAnnualAprPct > 0
              ? `Accruing ${state.liabilityAnnualAprPct.toFixed(2)}% weighted APR`
              : "Reduced each month by your Debt Payment stream",
      },
      "cashflow-funnel": {
        id: "cashflow-funnel",
        name: "Cash Flow Funnel",
        amount: metrics.totalInflow,
        amountSuffix: "/mo",
        percentage: 100,
        percentageLabel: "of total monthly inflow",
        accentColor: "#14b8a6",
        detail: metrics.isDeficit
          ? `Shortfall of ${formatCurrency(metrics.deficitDrawdown)}/mo drawn from Assets`
          : `Net surplus of ${formatCurrency(metrics.netSavings)}/mo (${metrics.savingsRatePct.toFixed(1)}% savings rate)`,
      },
      "asset-feedback-pipe": {
        id: "asset-feedback-pipe",
        name: "Asset Earnings Feedback",
        amount: metrics.monthlyAssetEarnings,
        amountSuffix: "/mo",
        percentage: metrics.flowPercentages.assetFeedback,
        percentageLabel: "of total monthly inflow",
        accentColor: "#38bdf8",
        detail: `Estimated monthly investment & interest earnings (${state.assetAnnualYieldPct.toFixed(2)}% APR)`,
      },
      "expenses-pipe": {
        id: "expenses-pipe",
        name: "Monthly Expenses Outflow",
        amount: metrics.monthlyExpenses,
        amountSuffix: "/mo",
        percentage: metrics.flowPercentages.expenses,
        percentageLabel: "of total monthly flow",
        accentColor: "#f97316",
        detail: "Living & discretionary expenses draining out of the system",
      },
      "debt-payment-pipe": {
        id: "debt-payment-pipe",
        name: "Debt Payment Pipe",
        amount: metrics.effectiveDebtPayment,
        amountSuffix: "/mo",
        percentage: metrics.flowPercentages.debtPayment,
        percentageLabel: "of total monthly flow",
        accentColor: "#a855f7",
        detail:
          state.liabilities > 0
            ? "Flows into Liabilities tank to reduce your debt balance over time"
            : "No active liabilities remaining to pay down",
      },
      "savings-pipe": metrics.isDeficit
        ? {
            id: "savings-pipe",
            name: "Deficit Drawdown Siphon",
            amount: metrics.deficitDrawdown,
            amountSuffix: "/mo",
            percentage: metrics.flowPercentages.deficitSiphon,
            percentageLabel: "of total monthly flow",
            accentColor: "#ef4444",
            detail: "Expenses + debt exceed inflows; draining Assets tank to cover shortfall",
          }
        : {
            id: "savings-pipe",
            name: "Net Savings Pipe",
            amount: metrics.netSavings,
            amountSuffix: "/mo",
            percentage: metrics.flowPercentages.netSavings,
            percentageLabel: "of total monthly flow",
            accentColor: "#10b981",
            detail: "Monthly surplus flowing into the Assets tank to grow net worth",
          },
    };

    for (const stream of state.incomeStreams) {
      map[`income-${stream.id}`] = {
        id: `income-${stream.id}`,
        name: stream.name || "Income Stream",
        amount: stream.monthlyAmount,
        amountSuffix: "/mo",
        percentage: metrics.flowPercentages.incomeStreams[stream.id] ?? 0,
        percentageLabel: "of total monthly inflow",
        accentColor: stream.color,
        detail: "Monthly income pouring into the Cash Flow Funnel",
      };
    }

    return map;
  }, [state, metrics, totalBalanceVolume]);

  const handlePointerMove = (e: React.MouseEvent<SVGElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setTooltipPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const bindHover = (id: string) => ({
    onMouseEnter: (e: React.MouseEvent<SVGElement>) => {
      setHoveredId(id);
      handlePointerMove(e);
    },
    onMouseMove: handlePointerMove,
    onMouseLeave: () => setHoveredId((curr) => (curr === id ? null : curr)),
    onFocus: () => setHoveredId(id),
    onBlur: () => setHoveredId((curr) => (curr === id ? null : curr)),
    tabIndex: 0,
    style: { cursor: "pointer", outline: "none" } as React.CSSProperties,
  });

  // Compute liquid surface Y coordinates
  const assetsSurfaceY =
    state.assets > 0 ? TANK_BOTTOM_Y - metrics.assetsFillRatio * TANK_H : TANK_BOTTOM_Y;
  const liabSurfaceY =
    state.liabilities > 0 ? TANK_BOTTOM_Y - metrics.liabilitiesFillRatio * TANK_H : TANK_BOTTOM_Y;

  const funnelFluidTopY =
    FUNNEL_NECK_Y - metrics.funnelFillRatio * (FUNNEL_NECK_Y - FUNNEL_TOP_Y - 12);

  // Wave amplitudes respond to flow activity
  const assetWaveAmp = state.assets > 0 ? (isSimulating ? 5.2 : 3.2) : 0;
  const liabWaveAmp = state.liabilities > 0 ? (isSimulating ? 4.8 : 2.8) : 0;
  const funnelWaveAmp = metrics.totalInflow > 0 ? (isSimulating ? 4.2 : 2.6) : 1.0;

  // Dash animation offsets for flowing liquids
  const dashFlowForward = -(phase * 22);
  const dashFlowReverse = phase * 22;

  // Income stream horizontal distribution across the funnel top
  const streamCount = Math.max(state.incomeStreams.length, 1);
  const incomePositions = state.incomeStreams.map((stream, index) => {
    const span = 150;
    const x =
      streamCount === 1
        ? FUNNEL_CX + 16
        : FUNNEL_CX - span / 2 + 24 + (index / (streamCount - 1)) * (span - 16);
    return { stream, x };
  });

  // Pipe SVG paths
  const feedbackPipePath = `M ${ASSETS_LEFT + 2} 452 C 138 452, 118 430, 118 370 L 118 118 C 118 76, 152 62, 206 62 L 268 62 C 296 62, 304 82, 304 114 L 304 ${FUNNEL_TOP_Y + 6}`;
  const expensesPipePath = `M ${FUNNEL_CX - 46} 274 C 280 274, 215 280, 174 304 C 138 324, 96 348, 86 392`;
  const debtPipePath = `M ${FUNNEL_CX + 46} 274 C 545 274, 650 274, 718 286 C 756 293, ${LIAB_CX} 308, ${LIAB_CX} ${Math.min(liabSurfaceY + 8, TANK_BOTTOM_Y - 12)}`;
  const savingsPipeBottomY = Math.min(assetsSurfaceY + 10, TANK_BOTTOM_Y - 10);
  const savingsPipePath = `M ${FUNNEL_CX} ${FUNNEL_COLLAR_BOTTOM_Y - 4} L ${FUNNEL_CX} ${savingsPipeBottomY}`;

  const activeTooltip = hoveredId ? hoverMap[hoveredId] : null;
  const containerWidth = containerRef.current?.clientWidth ?? 900;
  const containerHeight = containerRef.current?.clientHeight ?? 580;

  const clampedTooltipX = Math.min(Math.max(tooltipPos.x + 16, 12), Math.max(12, containerWidth - 270));
  const clampedTooltipY = Math.min(Math.max(tooltipPos.y - 24, 12), Math.max(12, containerHeight - 140));

  const isHighlighted = (id: string) => hoveredId === id;
  const dimOpacity = (id: string) => (hoveredId && hoveredId !== id ? 0.58 : 1);

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden rounded-3xl border border-sky-200/60 dark:border-slate-700/70 bg-gradient-to-br from-slate-50 via-sky-50/50 to-indigo-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-sky-950/50 shadow-xl backdrop-blur-xl"
      data-testid="liquid-ledger-stage"
    >
      {/* Subtle studio ambient backdrop lighting */}
      <div
        className="pointer-events-none absolute -top-24 left-1/4 h-72 w-72 rounded-full bg-sky-400/15 blur-3xl dark:bg-sky-500/15"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-0 right-1/6 h-72 w-72 rounded-full bg-rose-400/12 blur-3xl dark:bg-rose-500/10"
        aria-hidden="true"
      />

      <svg
        viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
        className="relative z-10 block h-auto w-full select-none"
        role="img"
        aria-label="Liquid Ledger interactive fluid visualization of Assets, Liabilities, and Cash Flow"
      >
        <defs>
          {/* Glow filter for hover & active streams */}
          <filter id="liquid-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="soft-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="8" />
          </filter>

          {/* 3D Glass Wall Gradients */}
          <linearGradient id="glass-body-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
            <stop offset="14%" stopColor="#e0f2fe" stopOpacity="0.12" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="86%" stopColor="#e0f2fe" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.42" />
          </linearGradient>

          <linearGradient id="glass-specular-left" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="glass-specular-right" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.34" />
          </linearGradient>

          {/* Assets Blue Fluid Gradients */}
          <linearGradient id="assets-fluid-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.88" />
            <stop offset="45%" stopColor="#0284c7" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#0369a1" stopOpacity="0.97" />
          </linearGradient>
          <linearGradient id="assets-fluid-back" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#075985" stopOpacity="0.8" />
          </linearGradient>

          {/* Liabilities Light Reddish Fluid Gradients */}
          <linearGradient id="liab-fluid-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fda4af" stopOpacity="0.88" />
            <stop offset="48%" stopColor="#fb7185" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#e11d48" stopOpacity="0.94" />
          </linearGradient>
          <linearGradient id="liab-fluid-back" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fecdd3" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#be123c" stopOpacity="0.78" />
          </linearGradient>

          {/* Cash Flow Funnel Fluid Gradient */}
          <linearGradient id="funnel-fluid-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={metrics.isDeficit ? "#fb923c" : "#2dd4bf"} stopOpacity="0.88" />
            <stop offset="100%" stopColor={metrics.isDeficit ? "#e11d48" : "#0284c7"} stopOpacity="0.94" />
          </linearGradient>

          {/* Clip paths for 3D cylindrical tanks */}
          <clipPath id="assets-tank-clip">
            <path
              d={`M ${ASSETS_LEFT + 3} ${TANK_TOP_Y} L ${ASSETS_LEFT + 3} ${TANK_BOTTOM_Y} A ${TANK_RX - 3} ${TANK_RY} 0 0 0 ${ASSETS_RIGHT - 3} ${TANK_BOTTOM_Y} L ${ASSETS_RIGHT - 3} ${TANK_TOP_Y} Z`}
            />
          </clipPath>

          <clipPath id="liab-tank-clip">
            <path
              d={`M ${LIAB_LEFT + 3} ${TANK_TOP_Y} L ${LIAB_LEFT + 3} ${TANK_BOTTOM_Y} A ${TANK_RX - 3} ${TANK_RY} 0 0 0 ${LIAB_RIGHT - 3} ${TANK_BOTTOM_Y} L ${LIAB_RIGHT - 3} ${TANK_TOP_Y} Z`}
            />
          </clipPath>

          <clipPath id="funnel-clip">
            <path
              d={`M ${FUNNEL_CX - FUNNEL_TOP_RX + 4} ${FUNNEL_TOP_Y} Q ${FUNNEL_CX - 102} 225, ${FUNNEL_CX - 46} ${FUNNEL_NECK_Y} L ${FUNNEL_CX - 46} ${FUNNEL_COLLAR_BOTTOM_Y} L ${FUNNEL_CX + 46} ${FUNNEL_COLLAR_BOTTOM_Y} L ${FUNNEL_CX + 46} ${FUNNEL_NECK_Y} Q ${FUNNEL_CX + 102} 225, ${FUNNEL_CX + FUNNEL_TOP_RX - 4} ${FUNNEL_TOP_Y} Z`}
            />
          </clipPath>
        </defs>

        {/* Floor Shadows beneath the 3D glass tanks */}
        <ellipse
          cx={ASSETS_CX}
          cy={TANK_BOTTOM_Y + 26}
          rx={TANK_RX + 8}
          ry={22}
          fill="#0284c7"
          fillOpacity="0.16"
          filter="url(#soft-shadow)"
        />
        <ellipse
          cx={LIAB_CX}
          cy={TANK_BOTTOM_Y + 26}
          rx={TANK_RX + 8}
          ry={22}
          fill={state.liabilities === 0 ? "#10b981" : "#f43f5e"}
          fillOpacity="0.15"
          filter="url(#soft-shadow)"
        />

        {/* ============================================================ */}
        {/* 1. ASSET EARNINGS FEEDBACK PIPE (Assets Tank -> Funnel Top)  */}
        {/* ============================================================ */}
        <g
          {...bindHover("asset-feedback-pipe")}
          opacity={dimOpacity("asset-feedback-pipe")}
          filter={isHighlighted("asset-feedback-pipe") ? "url(#liquid-glow)" : undefined}
          data-testid="pipe-asset-feedback"
        >
          {/* Outer glass tube */}
          <path
            d={feedbackPipePath}
            fill="none"
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth={Math.max(metrics.pipeWidths.assetFeedback + 7, 13)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Inner glass cavity */}
          <path
            d={feedbackPipePath}
            fill="none"
            stroke="rgba(255, 255, 255, 0.25)"
            strokeWidth={Math.max(metrics.pipeWidths.assetFeedback + 3, 9)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Animated upward asset-yield fluid stream */}
          {metrics.monthlyAssetEarnings > 0 ? (
            <>
              <path
                d={feedbackPipePath}
                fill="none"
                stroke="#38bdf8"
                strokeOpacity="0.6"
                strokeWidth={metrics.pipeWidths.assetFeedback}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={feedbackPipePath}
                fill="none"
                stroke="#bae6fd"
                strokeWidth={Math.max(metrics.pipeWidths.assetFeedback * 0.55, 3)}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="10 18"
                strokeDashoffset={dashFlowForward}
              />
            </>
          ) : (
            <path
              d={feedbackPipePath}
              fill="none"
              stroke="#94a3b8"
              strokeOpacity="0.35"
              strokeWidth="2"
              strokeDasharray="5 6"
            />
          )}

          {/* Pipe label pill */}
          <g transform="translate(36, 174)">
            <rect
              x="0"
              y="0"
              width="134"
              height="44"
              rx="12"
              className="fill-white/85 dark:fill-slate-900/85 stroke-sky-300/60 dark:stroke-sky-500/40"
              strokeWidth="1"
            />
            <text x="12" y="18" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold uppercase tracking-wider">
              Asset Yield
            </text>
            <text x="12" y="34" className="fill-sky-600 dark:fill-sky-300 text-[12px] font-bold">
              +{formatCurrency(metrics.monthlyAssetEarnings)}/mo
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 2. EXPENSES OUTFLOW PIPE (Funnel -> Left Drain Basin)        */}
        {/* ============================================================ */}
        <g
          {...bindHover("expenses-pipe")}
          opacity={dimOpacity("expenses-pipe")}
          filter={isHighlighted("expenses-pipe") ? "url(#liquid-glow)" : undefined}
          data-testid="pipe-expenses"
        >
          {/* Outer glass tube */}
          <path
            d={expensesPipePath}
            fill="none"
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth={Math.max(metrics.pipeWidths.expenses + 7, 14)}
            strokeLinecap="round"
          />
          {metrics.monthlyExpenses > 0 && (
            <>
              <path
                d={expensesPipePath}
                fill="none"
                stroke="#f97316"
                strokeOpacity="0.78"
                strokeWidth={metrics.pipeWidths.expenses}
                strokeLinecap="round"
              />
              <path
                d={expensesPipePath}
                fill="none"
                stroke="#ffedd5"
                strokeWidth={Math.max(metrics.pipeWidths.expenses * 0.45, 3)}
                strokeLinecap="round"
                strokeDasharray="10 16"
                strokeDashoffset={dashFlowForward}
              />
            </>
          )}

          {/* Outflow Drain Basin on the far left */}
          <g transform="translate(86, 404)">
            <ellipse
              cx="0"
              cy="0"
              rx="42"
              ry="11"
              className="fill-orange-500/15 stroke-orange-400/60"
              strokeWidth="1.5"
            />
            {metrics.monthlyExpenses > 0 && (
              <ellipse
                cx="0"
                cy="0"
                rx={14 + Math.abs(Math.sin(phase * 1.4)) * 18}
                ry={3.5 + Math.abs(Math.sin(phase * 1.4)) * 4.5}
                fill="none"
                stroke="#fb923c"
                strokeOpacity="0.7"
                strokeWidth="1.5"
              />
            )}
            <text
              x="0"
              y="28"
              textAnchor="middle"
              className="fill-slate-600 dark:fill-slate-300 text-[11px] font-semibold uppercase tracking-wider"
            >
              Expenses
            </text>
            <text
              x="0"
              y="45"
              textAnchor="middle"
              className="fill-orange-600 dark:fill-orange-400 text-[13px] font-bold"
            >
              -{formatCurrency(metrics.monthlyExpenses)}/mo
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 3. DEBT PAYMENT PIPE (Funnel -> Liabilities Tank)            */}
        {/* ============================================================ */}
        <g
          {...bindHover("debt-payment-pipe")}
          opacity={dimOpacity("debt-payment-pipe")}
          filter={isHighlighted("debt-payment-pipe") ? "url(#liquid-glow)" : undefined}
          data-testid="pipe-debt-payment"
        >
          {/* Outer glass tube */}
          <path
            d={debtPipePath}
            fill="none"
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth={Math.max(metrics.pipeWidths.debtPayment + 7, 14)}
            strokeLinecap="round"
          />
          {metrics.effectiveDebtPayment > 0 ? (
            <>
              <path
                d={debtPipePath}
                fill="none"
                stroke="#8b5cf6"
                strokeOpacity="0.82"
                strokeWidth={metrics.pipeWidths.debtPayment}
                strokeLinecap="round"
              />
              <path
                d={debtPipePath}
                fill="none"
                stroke="#ede9fe"
                strokeWidth={Math.max(metrics.pipeWidths.debtPayment * 0.45, 3)}
                strokeLinecap="round"
                strokeDasharray="10 16"
                strokeDashoffset={dashFlowForward}
              />
            </>
          ) : (
            <path
              d={debtPipePath}
              fill="none"
              stroke="#94a3b8"
              strokeOpacity="0.3"
              strokeWidth="2"
              strokeDasharray="5 6"
            />
          )}

          {/* Pipe label pill */}
          <g transform="translate(546, 224)">
            <rect
              x="0"
              y="0"
              width="148"
              height="44"
              rx="12"
              className="fill-white/85 dark:fill-slate-900/85 stroke-violet-300/60 dark:stroke-violet-500/40"
              strokeWidth="1"
            />
            <text x="12" y="18" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold uppercase tracking-wider">
              Debt Payment
            </text>
            <text x="12" y="34" className="fill-violet-600 dark:fill-violet-300 text-[12px] font-bold">
              {formatCurrency(metrics.effectiveDebtPayment)}/mo →
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 4. NET SAVINGS PIPE / DEFICIT SIPHON (Funnel <-> Assets)     */}
        {/* ============================================================ */}
        <g
          {...bindHover("savings-pipe")}
          opacity={dimOpacity("savings-pipe")}
          filter={isHighlighted("savings-pipe") ? "url(#liquid-glow)" : undefined}
          data-testid="pipe-net-savings"
        >
          {/* Outer glass tube */}
          <path
            d={savingsPipePath}
            fill="none"
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth={
              Math.max(
                metrics.isDeficit
                  ? metrics.pipeWidths.deficitSiphon + 7
                  : metrics.pipeWidths.netSavings + 7,
                14,
              )
            }
            strokeLinecap="round"
          />

          {metrics.isDeficit ? (
            <>
              {/* Deficit: fluid drains UPWARD out of Assets tank */}
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#ef4444"
                strokeOpacity="0.86"
                strokeWidth={metrics.pipeWidths.deficitSiphon}
                strokeLinecap="round"
              />
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#fecaca"
                strokeWidth={Math.max(metrics.pipeWidths.deficitSiphon * 0.45, 3)}
                strokeLinecap="round"
                strokeDasharray="9 14"
                strokeDashoffset={dashFlowReverse}
              />
              {/* Deficit pill badge */}
              <g transform={`translate(${FUNNEL_CX + 22}, 296)`}>
                <rect
                  x="0"
                  y="0"
                  width="156"
                  height="38"
                  rx="10"
                  className="fill-red-50/95 dark:fill-red-950/90 stroke-red-400/70"
                  strokeWidth="1.2"
                />
                <text x="10" y="15" className="fill-red-600 dark:fill-red-300 text-[10px] font-bold uppercase tracking-wider">
                  ↑ Deficit Drawdown
                </text>
                <text x="10" y="30" className="fill-red-700 dark:fill-red-200 text-[12px] font-bold">
                  -{formatCurrency(metrics.deficitDrawdown)}/mo
                </text>
              </g>
            </>
          ) : metrics.netSavings > 0 ? (
            <>
              {/* Surplus: fluid pours DOWNWARD into Assets tank */}
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#10b981"
                strokeOpacity="0.85"
                strokeWidth={metrics.pipeWidths.netSavings}
                strokeLinecap="round"
              />
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#d1fae5"
                strokeWidth={Math.max(metrics.pipeWidths.netSavings * 0.45, 3)}
                strokeLinecap="round"
                strokeDasharray="9 14"
                strokeDashoffset={dashFlowForward}
              />
              {/* Net Savings pill badge */}
              <g transform={`translate(${FUNNEL_CX + 22}, 296)`}>
                <rect
                  x="0"
                  y="0"
                  width="142"
                  height="38"
                  rx="10"
                  className="fill-emerald-50/95 dark:fill-emerald-950/90 stroke-emerald-400/60"
                  strokeWidth="1"
                />
                <text x="10" y="15" className="fill-emerald-600 dark:fill-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                  ↓ Net Savings
                </text>
                <text x="10" y="30" className="fill-emerald-700 dark:fill-emerald-200 text-[12px] font-bold">
                  +{formatCurrency(metrics.netSavings)}/mo
                </text>
              </g>
            </>
          ) : (
            <path
              d={savingsPipePath}
              fill="none"
              stroke="#94a3b8"
              strokeOpacity="0.3"
              strokeWidth="2"
              strokeDasharray="4 6"
            />
          )}
        </g>

        {/* ============================================================ */}
        {/* 5. ASSETS TANK (3D Glass Cylinder with Blue Fluid)           */}
        {/* ============================================================ */}
        <g
          {...bindHover("assets-tank")}
          opacity={dimOpacity("assets-tank")}
          filter={isHighlighted("assets-tank") ? "url(#liquid-glow)" : undefined}
          data-testid="tank-assets"
        >
          {/* Back rim ellipse */}
          <ellipse
            cx={ASSETS_CX}
            cy={TANK_TOP_Y}
            rx={TANK_RX}
            ry={TANK_RY}
            fill="rgba(186, 230, 253, 0.14)"
            stroke="rgba(125, 211, 252, 0.55)"
            strokeWidth="1.5"
          />

          {/* Tank interior glass background */}
          <path
            d={`M ${ASSETS_LEFT} ${TANK_TOP_Y} L ${ASSETS_LEFT} ${TANK_BOTTOM_Y} A ${TANK_RX} ${TANK_RY} 0 0 0 ${ASSETS_RIGHT} ${TANK_BOTTOM_Y} L ${ASSETS_RIGHT} ${TANK_TOP_Y} Z`}
            fill="url(#glass-body-grad)"
            stroke="rgba(125, 211, 252, 0.5)"
            strokeWidth="1.5"
          />

          {/* Animated Blue Fluid inside Assets Tank */}
          {state.assets > 0 && (
            <g clipPath="url(#assets-tank-clip)">
              {/* Back wave layer */}
              <path
                d={buildWavePath(
                  ASSETS_LEFT,
                  ASSETS_RIGHT,
                  assetsSurfaceY - 2,
                  TANK_BOTTOM_Y + TANK_RY + 4,
                  phase * 0.85 + 1.4,
                  assetWaveAmp * 0.85,
                  2.1,
                )}
                fill="url(#assets-fluid-back)"
              />
              {/* 3D Elliptical Liquid Meniscus Top */}
              <ellipse
                cx={ASSETS_CX}
                cy={assetsSurfaceY + 1}
                rx={TANK_RX - 3}
                ry={14}
                fill="#7dd3fc"
                fillOpacity="0.52"
              />
              {/* Front wave layer */}
              <path
                d={buildWavePath(
                  ASSETS_LEFT,
                  ASSETS_RIGHT,
                  assetsSurfaceY + 2,
                  TANK_BOTTOM_Y + TANK_RY + 4,
                  phase,
                  assetWaveAmp,
                  2,
                )}
                fill="url(#assets-fluid-front)"
              />
              {/* Specular wave crest highlight */}
              <path
                d={buildWaveCrestPath(
                  ASSETS_LEFT,
                  ASSETS_RIGHT,
                  assetsSurfaceY + 2,
                  phase,
                  assetWaveAmp,
                  2,
                )}
                fill="none"
                stroke="#e0f2fe"
                strokeOpacity="0.72"
                strokeWidth="2"
              />
              {/* Splash ripple where Net Savings pours in */}
              {!metrics.isDeficit && metrics.netSavings > 0 && (
                <ellipse
                  cx={ASSETS_CX}
                  cy={assetsSurfaceY + 2}
                  rx={12 + Math.abs(Math.sin(phase * 1.8)) * 24}
                  ry={3 + Math.abs(Math.sin(phase * 1.8)) * 5}
                  fill="none"
                  stroke="#e0f2fe"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                />
              )}
              {/* Rising micro-bubbles */}
              {ASSET_BUBBLES.map((b, idx) => {
                const fluidHeight = Math.max(TANK_BOTTOM_Y - assetsSurfaceY, 1);
                if (fluidHeight < 28) return null;
                const progress = ((phase * 0.08 * b.speed + b.phase) % 1);
                const cy = TANK_BOTTOM_Y - progress * (fluidHeight - 14);
                const cx = ASSETS_CX + b.xOffset + Math.sin(phase + idx * 2) * 5;
                return (
                  <circle
                    key={idx}
                    cx={cx}
                    cy={cy}
                    r={b.size}
                    fill="#e0f2fe"
                    fillOpacity={(1 - progress) * 0.45}
                  />
                );
              })}
            </g>
          )}

          {/* Etched volume measurement ticks */}
          {[0.25, 0.5, 0.75].map((tick) => {
            const y = TANK_BOTTOM_Y - tick * TANK_H;
            return (
              <line
                key={tick}
                x1={ASSETS_LEFT + 10}
                y1={y}
                x2={ASSETS_LEFT + 22}
                y2={y}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            );
          })}

          {/* Front glass specular reflections */}
          <rect
            x={ASSETS_LEFT + 10}
            y={TANK_TOP_Y + 12}
            width="24"
            height={TANK_H - 18}
            rx="10"
            fill="url(#glass-specular-left)"
            pointerEvents="none"
          />
          <rect
            x={ASSETS_RIGHT - 28}
            y={TANK_TOP_Y + 12}
            width="16"
            height={TANK_H - 18}
            rx="8"
            fill="url(#glass-specular-right)"
            pointerEvents="none"
          />

          {/* Front glass rim highlight */}
          <path
            d={`M ${ASSETS_LEFT} ${TANK_TOP_Y} A ${TANK_RX} ${TANK_RY} 0 0 0 ${ASSETS_RIGHT} ${TANK_TOP_Y}`}
            fill="none"
            stroke="rgba(255, 255, 255, 0.78)"
            strokeWidth="2.2"
          />

          {/* Assets Tank Label & Value */}
          <g transform={`translate(${ASSETS_CX}, ${TANK_BOTTOM_Y + 46})`}>
            <text
              x="0"
              y="0"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[12px] font-bold uppercase tracking-[0.16em]"
            >
              Assets Tank
            </text>
            <text
              x="0"
              y="24"
              textAnchor="middle"
              className="fill-sky-700 dark:fill-sky-300 text-[22px] font-extrabold tabular-nums"
              data-testid="value-assets-tank"
            >
              {formatCurrency(state.assets)}
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 6. LIABILITIES TANK (3D Glass Cylinder with Light Red Fluid) */}
        {/* ============================================================ */}
        <g
          {...bindHover("liabilities-tank")}
          opacity={dimOpacity("liabilities-tank")}
          filter={isHighlighted("liabilities-tank") ? "url(#liquid-glow)" : undefined}
          data-testid="tank-liabilities"
        >
          {/* Back rim ellipse */}
          <ellipse
            cx={LIAB_CX}
            cy={TANK_TOP_Y}
            rx={TANK_RX}
            ry={TANK_RY}
            fill={state.liabilities === 0 ? "rgba(16, 185, 129, 0.1)" : "rgba(254, 205, 211, 0.16)"}
            stroke={state.liabilities === 0 ? "rgba(16, 185, 129, 0.65)" : "rgba(251, 113, 133, 0.55)"}
            strokeWidth="1.5"
          />

          {/* Tank interior glass background */}
          <path
            d={`M ${LIAB_LEFT} ${TANK_TOP_Y} L ${LIAB_LEFT} ${TANK_BOTTOM_Y} A ${TANK_RX} ${TANK_RY} 0 0 0 ${LIAB_RIGHT} ${TANK_BOTTOM_Y} L ${LIAB_RIGHT} ${TANK_TOP_Y} Z`}
            fill="url(#glass-body-grad)"
            stroke={state.liabilities === 0 ? "rgba(16, 185, 129, 0.55)" : "rgba(251, 113, 133, 0.5)"}
            strokeWidth="1.5"
          />

          {/* Animated Light Reddish Fluid inside Liabilities Tank */}
          {state.liabilities > 0 ? (
            <g clipPath="url(#liab-tank-clip)">
              <path
                d={buildWavePath(
                  LIAB_LEFT,
                  LIAB_RIGHT,
                  liabSurfaceY - 2,
                  TANK_BOTTOM_Y + TANK_RY + 4,
                  phase * 0.9 + 2.2,
                  liabWaveAmp * 0.85,
                  2.1,
                )}
                fill="url(#liab-fluid-back)"
              />
              <ellipse
                cx={LIAB_CX}
                cy={liabSurfaceY + 1}
                rx={TANK_RX - 3}
                ry={14}
                fill="#fecdd3"
                fillOpacity="0.56"
              />
              <path
                d={buildWavePath(
                  LIAB_LEFT,
                  LIAB_RIGHT,
                  liabSurfaceY + 2,
                  TANK_BOTTOM_Y + TANK_RY + 4,
                  phase + 0.8,
                  liabWaveAmp,
                  2,
                )}
                fill="url(#liab-fluid-front)"
              />
              <path
                d={buildWaveCrestPath(
                  LIAB_LEFT,
                  LIAB_RIGHT,
                  liabSurfaceY + 2,
                  phase + 0.8,
                  liabWaveAmp,
                  2,
                )}
                fill="none"
                stroke="#fff1f2"
                strokeOpacity="0.72"
                strokeWidth="2"
              />
              {/* Neutralizing ripple when Debt Payment pours in */}
              {metrics.effectiveDebtPayment > 0 && (
                <ellipse
                  cx={LIAB_CX}
                  cy={liabSurfaceY + 2}
                  rx={12 + Math.abs(Math.sin(phase * 1.9)) * 22}
                  ry={3 + Math.abs(Math.sin(phase * 1.9)) * 5}
                  fill="none"
                  stroke="#ddd6fe"
                  strokeOpacity="0.75"
                  strokeWidth="1.6"
                />
              )}
              {LIAB_BUBBLES.map((b, idx) => {
                const fluidHeight = Math.max(TANK_BOTTOM_Y - liabSurfaceY, 1);
                if (fluidHeight < 28) return null;
                const progress = (phase * 0.075 * b.speed + b.phase) % 1;
                const cy = TANK_BOTTOM_Y - progress * (fluidHeight - 14);
                const cx = LIAB_CX + b.xOffset + Math.cos(phase + idx * 1.8) * 5;
                return (
                  <circle
                    key={idx}
                    cx={cx}
                    cy={cy}
                    r={b.size}
                    fill="#fff1f2"
                    fillOpacity={(1 - progress) * 0.48}
                  />
                );
              })}
            </g>
          ) : (
            /* Debt-Free Celebratory Badge inside empty crystal tank */
            <g transform={`translate(${LIAB_CX}, ${TANK_TOP_Y + TANK_H / 2})`}>
              <circle
                cx="0"
                cy="0"
                r={debtJustPaidOff ? 48 + Math.sin(phase * 3) * 4 : 44}
                fill="rgba(16, 185, 129, 0.14)"
                stroke="rgba(16, 185, 129, 0.55)"
                strokeWidth="1.5"
              />
              <text
                x="0"
                y="-4"
                textAnchor="middle"
                className="fill-emerald-600 dark:fill-emerald-300 text-[13px] font-extrabold uppercase tracking-wider"
              >
                Debt Free
              </text>
              <text
                x="0"
                y="14"
                textAnchor="middle"
                className="fill-emerald-500 dark:fill-emerald-400 text-[11px] font-semibold"
              >
                $0 Balance
              </text>
            </g>
          )}

          {/* Etched volume ticks */}
          {[0.25, 0.5, 0.75].map((tick) => {
            const y = TANK_BOTTOM_Y - tick * TANK_H;
            return (
              <line
                key={tick}
                x1={LIAB_LEFT + 10}
                y1={y}
                x2={LIAB_LEFT + 22}
                y2={y}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            );
          })}

          {/* Front glass specular reflections */}
          <rect
            x={LIAB_LEFT + 10}
            y={TANK_TOP_Y + 12}
            width="24"
            height={TANK_H - 18}
            rx="10"
            fill="url(#glass-specular-left)"
            pointerEvents="none"
          />
          <rect
            x={LIAB_RIGHT - 28}
            y={TANK_TOP_Y + 12}
            width="16"
            height={TANK_H - 18}
            rx="8"
            fill="url(#glass-specular-right)"
            pointerEvents="none"
          />

          {/* Front rim highlight */}
          <path
            d={`M ${LIAB_LEFT} ${TANK_TOP_Y} A ${TANK_RX} ${TANK_RY} 0 0 0 ${LIAB_RIGHT} ${TANK_TOP_Y}`}
            fill="none"
            stroke="rgba(255, 255, 255, 0.78)"
            strokeWidth="2.2"
          />

          {/* Liabilities Tank Label & Value */}
          <g transform={`translate(${LIAB_CX}, ${TANK_BOTTOM_Y + 46})`}>
            <text
              x="0"
              y="0"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[12px] font-bold uppercase tracking-[0.16em]"
            >
              Liabilities Tank
            </text>
            <text
              x="0"
              y="24"
              textAnchor="middle"
              className={`${state.liabilities === 0 ? "fill-emerald-600 dark:fill-emerald-400" : "fill-rose-600 dark:fill-rose-400"} text-[22px] font-extrabold tabular-nums`}
              data-testid="value-liabilities-tank"
            >
              {formatCurrency(state.liabilities)}
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 7. INCOME INFLOW STREAMS (Pouring into top of Funnel)        */}
        {/* ============================================================ */}
        {incomePositions.map(({ stream, x }) => {
          const id = `income-${stream.id}`;
          const width = metrics.pipeWidths.incomeStreams[stream.id] ?? 0;
          const streamPath = `M ${x} 46 L ${x} ${funnelFluidTopY + 10}`;
          const shortName = stream.name.length > 14 ? `${stream.name.slice(0, 13)}…` : stream.name;

          return (
            <g
              key={stream.id}
              {...bindHover(id)}
              opacity={dimOpacity(id)}
              filter={isHighlighted(id) ? "url(#liquid-glow)" : undefined}
              data-testid={`stream-${stream.id}`}
            >
              {/* Top emitter nozzle */}
              <rect
                x={x - 12}
                y={30}
                width="24"
                height="18"
                rx="6"
                className="fill-slate-200/90 dark:fill-slate-700/90 stroke-slate-400/60"
                strokeWidth="1.2"
              />
              {/* Stream label above nozzle */}
              <text
                x={x}
                y={20}
                textAnchor="middle"
                className="fill-slate-600 dark:fill-slate-300 text-[10px] font-semibold"
              >
                {shortName}
              </text>
              {/* Flowing liquid stream */}
              {width > 0 ? (
                <>
                  <path
                    d={streamPath}
                    fill="none"
                    stroke={stream.color}
                    strokeOpacity="0.82"
                    strokeWidth={width}
                    strokeLinecap="round"
                  />
                  <path
                    d={streamPath}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.65"
                    strokeWidth={Math.max(width * 0.36, 2)}
                    strokeLinecap="round"
                    strokeDasharray="8 14"
                    strokeDashoffset={dashFlowForward}
                  />
                  {/* Splash ring on funnel surface */}
                  <ellipse
                    cx={x}
                    cy={funnelFluidTopY + 6}
                    rx={6 + Math.abs(Math.sin(phase * 2 + x)) * 8}
                    ry={2 + Math.abs(Math.sin(phase * 2 + x)) * 2.5}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.65"
                    strokeWidth="1.2"
                  />
                </>
              ) : (
                <path
                  d={streamPath}
                  fill="none"
                  stroke="#94a3b8"
                  strokeOpacity="0.3"
                  strokeWidth="2"
                  strokeDasharray="4 6"
                />
              )}
            </g>
          );
        })}

        {/* ============================================================ */}
        {/* 8. CASH FLOW FUNNEL (3D Glass Funnel above Assets Tank)      */}
        {/* ============================================================ */}
        <g
          {...bindHover("cashflow-funnel")}
          opacity={dimOpacity("cashflow-funnel")}
          filter={isHighlighted("cashflow-funnel") ? "url(#liquid-glow)" : undefined}
          data-testid="cashflow-funnel"
        >
          {/* Funnel top back rim */}
          <ellipse
            cx={FUNNEL_CX}
            cy={FUNNEL_TOP_Y}
            rx={FUNNEL_TOP_RX}
            ry={FUNNEL_TOP_RY}
            fill="rgba(255, 255, 255, 0.24)"
            stroke="rgba(148, 163, 184, 0.55)"
            strokeWidth="1.5"
          />

          {/* Funnel glass cone shell */}
          <path
            d={`M ${FUNNEL_CX - FUNNEL_TOP_RX} ${FUNNEL_TOP_Y} Q ${FUNNEL_CX - 102} 225, ${FUNNEL_CX - 46} ${FUNNEL_NECK_Y} L ${FUNNEL_CX - 46} ${FUNNEL_COLLAR_BOTTOM_Y} L ${FUNNEL_CX + 46} ${FUNNEL_COLLAR_BOTTOM_Y} L ${FUNNEL_CX + 46} ${FUNNEL_NECK_Y} Q ${FUNNEL_CX + 102} 225, ${FUNNEL_CX + FUNNEL_TOP_RX} ${FUNNEL_TOP_Y} Z`}
            fill="url(#glass-body-grad)"
            stroke="rgba(148, 163, 184, 0.5)"
            strokeWidth="1.6"
          />

          {/* Swirling liquid pool inside funnel */}
          <g clipPath="url(#funnel-clip)">
            <path
              d={buildWavePath(
                FUNNEL_CX - FUNNEL_TOP_RX,
                FUNNEL_CX + FUNNEL_TOP_RX,
                funnelFluidTopY,
                FUNNEL_COLLAR_BOTTOM_Y + 4,
                phase * 1.15,
                funnelWaveAmp,
                2.4,
              )}
              fill="url(#funnel-fluid-grad)"
            />
            <path
              d={buildWaveCrestPath(
                FUNNEL_CX - FUNNEL_TOP_RX,
                FUNNEL_CX + FUNNEL_TOP_RX,
                funnelFluidTopY,
                phase * 1.15,
                funnelWaveAmp,
                2.4,
              )}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.65"
              strokeWidth="1.8"
            />
          </g>

          {/* Funnel front rim specular highlight */}
          <path
            d={`M ${FUNNEL_CX - FUNNEL_TOP_RX} ${FUNNEL_TOP_Y} A ${FUNNEL_TOP_RX} ${FUNNEL_TOP_RY} 0 0 0 ${FUNNEL_CX + FUNNEL_TOP_RX} ${FUNNEL_TOP_Y}`}
            fill="none"
            stroke="rgba(255, 255, 255, 0.85)"
            strokeWidth="2.2"
          />

          {/* Funnel center readout pill */}
          <g transform={`translate(${FUNNEL_CX}, 218)`}>
            <rect
              x="-66"
              y="-22"
              width="132"
              height="40"
              rx="12"
              className="fill-slate-950/55 stroke-white/30"
              strokeWidth="1"
            />
            <text
              x="0"
              y="-6"
              textAnchor="middle"
              className="fill-sky-100 text-[9.5px] font-semibold uppercase tracking-[0.14em]"
            >
              Cash Flow Funnel
            </text>
            <text
              x="0"
              y="11"
              textAnchor="middle"
              className="fill-white text-[13px] font-bold tabular-nums"
            >
              {formatCurrency(metrics.totalInflow)}/mo in
            </text>
          </g>
        </g>
      </svg>

      {/* Floating Glassmorphic Hover Tooltip */}
      {activeTooltip && (
        <div
          className="pointer-events-none absolute z-30 w-64 rounded-2xl border border-white/50 dark:border-slate-600/60 bg-white/88 dark:bg-slate-900/90 p-3.5 shadow-2xl backdrop-blur-xl transition-opacity duration-150"
          style={{
            left: `${clampedTooltipX}px`,
            top: `${clampedTooltipY}px`,
          }}
          data-testid="liquid-ledger-tooltip"
        >
          <div className="flex items-center gap-2 mb-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeTooltip.accentColor }}
            />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 truncate">
              {activeTooltip.name}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(activeTooltip.amount)}
              {activeTooltip.amountSuffix ?? ""}
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-bold tabular-nums"
              style={{
                backgroundColor: `${activeTooltip.accentColor}22`,
                color: activeTooltip.accentColor,
              }}
            >
              {activeTooltip.percentage.toFixed(1)}%
            </span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {activeTooltip.percentageLabel}
          </p>
          <p className="mt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 pt-1.5 text-xs leading-snug text-slate-600 dark:text-slate-300">
            {activeTooltip.detail}
          </p>
        </div>
      )}
    </div>
  );
}
