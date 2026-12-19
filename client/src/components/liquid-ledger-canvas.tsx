import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatCurrency } from "@/lib/format";
import type { Asset, Liability } from "@shared/schema";
import {
  formatScaleTick,
  type FlowMetrics,
  type LiquidLedgerState,
} from "@/lib/liquid-ledger-sim";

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
  assets: Asset[];
  liabilities: Liability[];
  state: LiquidLedgerState;
  metrics: FlowMetrics;
  isSimulating: boolean;
  flowStopped: boolean;
  debtJustPaidOff: boolean;
  elapsedMonths: number;
  simulationControls: ReactNode;
};

/**
 * Generates a subtle, realistic surface-tension wave SVG path inside a rectangular vessel.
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
      Math.cos(t * Math.PI * (frequency * 1.6) - phase * 1.2) * (amplitude * 0.35);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${rightX.toFixed(1)} ${bottomY.toFixed(1)} Z`;
  return d;
}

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
      Math.cos(t * Math.PI * (frequency * 1.6) - phase * 1.2) * (amplitude * 0.35);
    d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

// Stage dimensions
const STAGE_W = 1120;
const STAGE_H = 760;

// Cash Flow Funnel (architectural glass hopper above Assets Tank)
const FUNNEL_CX = 470;
const FUNNEL_TOP_Y = 126;
const FUNNEL_HALF_W = 112;
const FUNNEL_NECK_HALF_W = 42;
const FUNNEL_NECK_Y = 224;
const FUNNEL_MANIFOLD_BOTTOM_Y = 250;

// Tall Assets & Liabilities Tanks (shared graduated $K/$M scale)
const TANK_TOP_Y = 326;
const TANK_BOTTOM_Y = 678;
const TANK_H = TANK_BOTTOM_Y - TANK_TOP_Y; // 352px tall
const TANK_W = 224;
const TANK_HALF_W = TANK_W / 2;

const ASSETS_CX = 470;
const ASSETS_LEFT = ASSETS_CX - TANK_HALF_W;
const ASSETS_RIGHT = ASSETS_CX + TANK_HALF_W;

const LIAB_CX = 850;
const LIAB_LEFT = LIAB_CX - TANK_HALF_W;
const LIAB_RIGHT = LIAB_CX + TANK_HALF_W;

// Expenses Collection Bucket (left side, aligned to same floor baseline)
const EXP_CX = 132;
const EXP_TOP_Y = 468;
const EXP_BOTTOM_Y = 678;
const EXP_H = EXP_BOTTOM_Y - EXP_TOP_Y; // 210px tall
const EXP_TOP_HALF_W = 74;
const EXP_BOTTOM_HALF_W = 56;

type DripStreamProps = {
  x: number;
  startY: number;
  endY: number;
  width: number;
  color: string;
  highlightColor: string;
  phase: number;
  reverse?: boolean;
};

/**
 * Renders an animated falling liquid stream + discrete falling droplets + surface splash ring
 * exiting a rectangular pipe mouth into a vessel (or rising suction droplets when reversed).
 */
function LiquidDripStream({
  x,
  startY,
  endY,
  width,
  color,
  highlightColor,
  phase,
  reverse = false,
}: DripStreamProps) {
  if (width <= 0 || endY <= startY + 2) return null;
  const span = endY - startY;
  const streamW = Math.max(2.5, Math.min(width * 0.72, 11));
  const dropletCount = Math.max(2, Math.min(5, Math.floor(span / 42)));

  return (
    <g pointerEvents="none">
      {/* Continuous translucent liquid column */}
      <line
        x1={x}
        y1={startY}
        x2={x}
        y2={endY}
        stroke={color}
        strokeOpacity="0.68"
        strokeWidth={streamW}
        strokeLinecap="butt"
      />
      {/* Animated inner velocity streak */}
      <line
        x1={x}
        y1={startY}
        x2={x}
        y2={endY}
        stroke={highlightColor}
        strokeOpacity="0.72"
        strokeWidth={Math.max(1.5, streamW * 0.35)}
        strokeDasharray="7 14"
        strokeDashoffset={reverse ? phase * 32 : -(phase * 32)}
      />
      {/* Discrete animated droplets dripping along the stream */}
      {Array.from({ length: dropletCount }).map((_, idx) => {
        const rawT = (phase * 0.28 + idx / dropletCount) % 1;
        // Gravity acceleration curve (t^1.4) for falling drops, linear for upward siphon
        const t = reverse ? 1 - rawT : Math.pow(rawT, 1.35);
        const cy = startY + t * span;
        const rx = Math.max(2, streamW * 0.44);
        const ry = rx * 1.65;
        return (
          <ellipse
            key={idx}
            cx={x}
            cy={cy}
            rx={rx}
            ry={ry}
            fill={color}
            fillOpacity={0.9}
          />
        );
      })}
      {/* Subtle surface impact ripple */}
      {!reverse && (
        <ellipse
          cx={x}
          cy={endY}
          rx={6 + Math.abs(Math.sin(phase * 2.2 + x)) * 12}
          ry={1.6 + Math.abs(Math.sin(phase * 2.2 + x)) * 2.4}
          fill="none"
          stroke={highlightColor}
          strokeOpacity="0.75"
          strokeWidth="1.2"
        />
      )}
    </g>
  );
}

/**
 * Renders a crisp rectangular flange collar at pipe mouths or manifold joints.
 */
function PipeFlange({ x, y, width, horizontal = true }: { x: number; y: number; width: number; horizontal?: boolean }) {
  if (horizontal) {
    return (
      <rect
        x={x - width / 2}
        y={y - 3}
        width={width}
        height={6}
        rx={1}
        className="fill-slate-300 dark:fill-slate-600 stroke-slate-500/80 dark:stroke-slate-400/70"
        strokeWidth="1"
      />
    );
  }
  return (
    <rect
      x={x - 3}
      y={y - width / 2}
      width={6}
      height={width}
      rx={1}
      className="fill-slate-300 dark:fill-slate-600 stroke-slate-500/80 dark:stroke-slate-400/70"
      strokeWidth="1"
    />
  );
}

type TankBubbleDatum = {
  id: string;
  name: string;
  amount: number;
  category: string;
  institution?: string | null;
  interestRate?: string | null;
  minimumPayment?: string | null;
  groupedCount?: number;
};

type TankBubblePosition = TankBubbleDatum & {
  cx: number;
  cy: number;
  radius: number;
  floatAmplitudeX: number;
  floatAmplitudeY: number;
  floatSpeed: number;
  floatPhase: number;
};

function parseRecordAmount(value: string | null | undefined): number {
  const parsed = Number.parseFloat(value ?? "0");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function layoutTankBubbles(
  records: TankBubbleDatum[],
  centerX: number,
  surfaceY: number,
): TankBubblePosition[] {
  const positiveRecords = records
    .filter((record) => Number.isFinite(record.amount) && record.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  if (positiveRecords.length === 0) return [];

  const maxAmount = Math.max(...positiveRecords.map((record) => record.amount), 1);
  const liquidDepth = Math.max(0, TANK_BOTTOM_Y - surfaceY);
  const rowCapacity = Math.max(1, Math.min(5, Math.ceil(liquidDepth / 70)));
  const maxBubbles = rowCapacity * 3;
  const visibleCount =
    positiveRecords.length > maxBubbles ? Math.max(1, maxBubbles - 1) : positiveRecords.length;
  const visible = positiveRecords.slice(0, visibleCount);
  const remaining = positiveRecords.slice(visibleCount);

  if (remaining.length > 0) {
    visible.push({
      id: "other",
      name: `Other (${remaining.length} more)`,
      amount: remaining.reduce((sum, record) => sum + record.amount, 0),
      category: "Grouped accounts",
      groupedCount: remaining.length,
    });
  }

  const maxRadius = 23;
  const placed: TankBubblePosition[] = [];

  for (const record of visible) {
    const radius = Math.max(7, Math.min(maxRadius, maxRadius * Math.sqrt(record.amount / maxAmount)));
    const minX = centerX - TANK_HALF_W + radius + 12;
    const maxX = centerX + TANK_HALF_W - radius - 12;
    const minY = Math.max(TANK_TOP_Y + radius + 12, surfaceY + radius + 20);
    const maxY = TANK_BOTTOM_Y - radius - 18;
    const seedText = `${centerX}:${record.id}`;
    let seed = 2166136261;
    for (let i = 0; i < seedText.length; i++) {
      seed = Math.imul(seed ^ seedText.charCodeAt(i), 16777619);
    }
    const random = () => {
      seed += 0x6d2b79f5;
      let value = seed;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };

    let bestPosition = {
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
    let lowestOverlap = Number.POSITIVE_INFINITY;
    for (let attempt = 0; attempt < 70; attempt++) {
      const candidate = {
        cx: minX + random() * Math.max(0, maxX - minX),
        cy: minY + random() * Math.max(0, maxY - minY),
      };
      let overlapScore = 0;
      for (const other of placed) {
        const distance = Math.hypot(candidate.cx - other.cx, candidate.cy - other.cy);
        const clearance = radius + other.radius + 5;
        if (distance < clearance) overlapScore += (clearance - distance) ** 2;
      }
      if (overlapScore < lowestOverlap) {
        lowestOverlap = overlapScore;
        bestPosition = candidate;
      }
      if (overlapScore === 0) break;
    }

    placed.push({
      ...record,
      ...bestPosition,
      radius,
      floatAmplitudeX: Math.min(7, Math.max(2, (maxX - minX) * 0.035)),
      floatAmplitudeY: 3 + random() * 4,
      floatSpeed: 0.55 + random() * 0.55,
      floatPhase: random() * Math.PI * 2,
    });
  }
  return placed;
}

export function LiquidLedgerCanvas({
  assets,
  liabilities,
  state,
  metrics,
  isSimulating,
  flowStopped,
  debtJustPaidOff,
  elapsedMonths,
  simulationControls,
}: LiquidLedgerCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const speedMultiplier = isSimulating ? 2.0 : 1.0;
      setPhase((prev) => (prev + dt * 2.2 * speedMultiplier) % (Math.PI * 200));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isSimulating]);

  const totalBalanceVolume = Math.max(state.assets + state.liabilities, 1);

  // Exact graduated linear surface Y for Assets & Liabilities (shared scale!)
  const assetsFluidPx = state.assets > 0 ? Math.max(3, metrics.assetsFillRatio * TANK_H) : 0;
  const assetsSurfaceY = TANK_BOTTOM_Y - assetsFluidPx;

  const liabFluidPx = state.liabilities > 0 ? Math.max(3, metrics.liabilitiesFillRatio * TANK_H) : 0;
  const liabSurfaceY = TANK_BOTTOM_Y - liabFluidPx;

  const assetBubbleRecords: TankBubbleDatum[] = assets.map((asset) => ({
    id: String(asset.id),
    name: asset.name,
    amount: parseRecordAmount(asset.value),
    category: asset.category,
    institution: asset.institution,
    interestRate: asset.interestRate,
  }));
  const liabilityBubbleRecords: TankBubbleDatum[] = liabilities.map((liability) => ({
    id: String(liability.id),
    name: liability.name,
    amount: parseRecordAmount(liability.balance),
    category: liability.category,
    institution: liability.institution,
    interestRate: liability.interestRate,
    minimumPayment: liability.minimumPayment,
  }));
  const assetBubbles = useMemo(
    () => layoutTankBubbles(assetBubbleRecords, ASSETS_CX, assetsSurfaceY),
    [assets, state.assets, assetsSurfaceY],
  );
  const liabilityBubbles = useMemo(
    () => layoutTankBubbles(liabilityBubbleRecords, LIAB_CX, liabSurfaceY),
    [liabilities, state.liabilities, liabSurfaceY],
  );

  const hoverMap = useMemo<Record<string, HoverElementInfo>>(() => {
    const map: Record<string, HoverElementInfo> = {
      "assets-tank": {
        id: "assets-tank",
        name: "Assets Tank",
        amount: state.assets,
        percentage: (state.assets / totalBalanceVolume) * 100,
        percentageLabel: "of Assets + Liabilities",
        accentColor: "#0284c7",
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
        accentColor: "#e11d48",
        detail:
          state.liabilities === 0
            ? "Debt-free! Liabilities tank is completely drained."
            : state.liabilityAnnualAprPct > 0
              ? `Accruing ${state.liabilityAnnualAprPct.toFixed(2)}% weighted APR`
              : "Reduced each month by your Debt Payment stream",
      },
      "expenses-bucket": {
        id: "expenses-bucket",
        name: "Expenses Collection Bucket",
        amount: state.cumulativeExpenses,
        percentage: metrics.flowPercentages.expenses,
        percentageLabel: "of total monthly flow",
        accentColor: "#d97706",
        detail: `Collecting ${formatCurrency(metrics.monthlyExpenses)}/mo${elapsedMonths > 0 ? ` (${elapsedMonths.toFixed(1)} mo simulated)` : " (1-month baseline)"}`,
      },
      "cashflow-funnel": {
        id: "cashflow-funnel",
        name: "Cash Flow Funnel",
        amount: metrics.totalInflow,
        amountSuffix: "/mo",
        percentage: 100,
        percentageLabel: "of total monthly inflow",
        accentColor: "#0f766e",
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
        accentColor: "#0284c7",
        detail: `Estimated monthly investment & interest earnings (${state.assetAnnualYieldPct.toFixed(2)}% APR)`,
      },
      "expenses-pipe": {
        id: "expenses-pipe",
        name: "Monthly Expenses Pipe",
        amount: metrics.monthlyExpenses,
        amountSuffix: "/mo",
        percentage: metrics.flowPercentages.expenses,
        percentageLabel: "of total monthly flow",
        accentColor: "#d97706",
        detail: "Monthly living & discretionary expenses pouring into the Expenses Bucket",
      },
      "debt-payment-pipe": {
        id: "debt-payment-pipe",
        name: "Debt Payment Pipe",
        amount: metrics.effectiveDebtPayment,
        amountSuffix: "/mo",
        percentage: metrics.flowPercentages.debtPayment,
        percentageLabel: "of total monthly flow",
        accentColor: "#4f46e5",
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
            accentColor: "#dc2626",
            detail: "Outflows exceed inflows; draining Assets tank upward to cover shortfall",
          }
        : {
            id: "savings-pipe",
            name: "Net Savings Pipe",
            amount: metrics.netSavings,
            amountSuffix: "/mo",
            percentage: metrics.flowPercentages.netSavings,
            percentageLabel: "of total monthly flow",
            accentColor: "#059669",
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

    for (const asset of assets) {
      const amount = parseRecordAmount(asset.value);
      if (amount <= 0) continue;
      map[`asset-bubble-${asset.id}`] = {
        id: `asset-bubble-${asset.id}`,
        name: asset.name,
        amount,
        percentage: (amount / Math.max(1, assets.reduce((sum, item) => sum + parseRecordAmount(item.value), 0))) * 100,
        percentageLabel: "of recorded assets",
        accentColor: "#0284c7",
        detail: `Category: ${asset.category}${asset.institution ? ` · ${asset.institution}` : ""}${asset.interestRate != null ? ` · Rate: ${Number(asset.interestRate).toFixed(2)}%` : " · Rate not recorded"}`,
      };
    }
    if (assetBubbles.some((bubble) => bubble.id === "other")) {
      const grouped = assetBubbles.find((bubble) => bubble.id === "other")!;
      map["asset-bubble-other"] = {
        id: "asset-bubble-other",
        name: grouped.name,
        amount: grouped.amount,
        percentage: (grouped.amount / Math.max(1, assets.reduce((sum, item) => sum + parseRecordAmount(item.value), 0))) * 100,
        percentageLabel: "of recorded assets",
        accentColor: "#0284c7",
        detail: `Includes ${grouped.groupedCount} smaller asset records grouped to keep the tank readable.`,
      };
    }

    for (const liability of liabilities) {
      const amount = parseRecordAmount(liability.balance);
      if (amount <= 0) continue;
      map[`liability-bubble-${liability.id}`] = {
        id: `liability-bubble-${liability.id}`,
        name: liability.name,
        amount,
        percentage: (amount / Math.max(1, liabilities.reduce((sum, item) => sum + parseRecordAmount(item.balance), 0))) * 100,
        percentageLabel: "of recorded liabilities",
        accentColor: "#e11d48",
        detail: `Category: ${liability.category}${liability.institution ? ` · ${liability.institution}` : ""}${liability.interestRate != null ? ` · APR: ${Number(liability.interestRate).toFixed(2)}%` : " · APR not recorded"} · Minimum payment: ${formatCurrency(parseRecordAmount(liability.minimumPayment))}/mo`,
      };
    }
    if (liabilityBubbles.some((bubble) => bubble.id === "other")) {
      const grouped = liabilityBubbles.find((bubble) => bubble.id === "other")!;
      map["liability-bubble-other"] = {
        id: "liability-bubble-other",
        name: grouped.name,
        amount: grouped.amount,
        percentage: (grouped.amount / Math.max(1, liabilities.reduce((sum, item) => sum + parseRecordAmount(item.balance), 0))) * 100,
        percentageLabel: "of recorded liabilities",
        accentColor: "#e11d48",
        detail: `Includes ${grouped.groupedCount} smaller liability records grouped to keep the tank readable.`,
      };
    }

    return map;
  }, [state, metrics, totalBalanceVolume, elapsedMonths, assets, liabilities, assetBubbles, liabilityBubbles]);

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

  const expFluidPx =
    state.cumulativeExpenses > 0 ? Math.max(4, metrics.expensesBucketFillRatio * EXP_H) : 0;
  const expSurfaceY = EXP_BOTTOM_Y - expFluidPx;

  const funnelFluidTopY =
    FUNNEL_NECK_Y - metrics.funnelFillRatio * (FUNNEL_NECK_Y - FUNNEL_TOP_Y - 14);

  // Subtle, realistic surface wave amplitudes
  const assetWaveAmp = state.assets > 0 ? (isSimulating ? 2.8 : 1.6) : 0;
  const liabWaveAmp = state.liabilities > 0 ? (isSimulating ? 2.6 : 1.5) : 0;
  const expWaveAmp = state.cumulativeExpenses > 0 ? (isSimulating ? 2.4 : 1.4) : 0;
  const funnelWaveAmp = metrics.totalInflow > 0 ? (isSimulating ? 2.4 : 1.4) : 0.6;

  const dashFlowForward = -(phase * 22);
  const dashFlowReverse = phase * 22;

  // Income overhead rectangular nozzles positioned cleanly across funnel opening
  const FEEDBACK_NOZZLE_X = 404;
  const streamCount = Math.max(state.incomeStreams.length, 1);
  const incomePositions = state.incomeStreams.map((stream, index) => {
    const startX = FUNNEL_CX - 36;
    const endX = FUNNEL_CX + 66;
    const x =
      streamCount === 1
        ? FUNNEL_CX + 18
        : startX + (index / (streamCount - 1)) * (endX - startX);
    return { stream, x };
  });

  // Compute where a vertical stream at x meets either the funnel liquid pool or the inner sloped wall
  const getFunnelStreamEndY = (x: number) => {
    const dx = Math.abs(x - FUNNEL_CX);
    const innerTopHalfW = FUNNEL_HALF_W - 6;
    const innerNeckHalfW = FUNNEL_NECK_HALF_W - 4;
    if (dx <= innerNeckHalfW) {
      return funnelFluidTopY + 2;
    }
    const clampedDx = Math.min(dx, innerTopHalfW);
    const wallHitY =
      FUNNEL_TOP_Y +
      ((innerTopHalfW - clampedDx) / (innerTopHalfW - innerNeckHalfW)) *
        (FUNNEL_NECK_Y - FUNNEL_TOP_Y);
    return Math.min(funnelFluidTopY + 2, wallHitY);
  };

  // Orthogonal 90-degree rectangular pipe centerlines (sharp mitered corners!)
  const feedbackPipePath = `M ${ASSETS_LEFT} 418 L 284 418 L 284 58 L ${FEEDBACK_NOZZLE_X} 58 L ${FEEDBACK_NOZZLE_X} 84`;
  const expensesPipePath = `M ${FUNNEL_CX - FUNNEL_NECK_HALF_W} 238 L ${EXP_CX} 238 L ${EXP_CX} 436`;
  const debtPipePath = `M ${FUNNEL_CX + FUNNEL_NECK_HALF_W} 238 L ${LIAB_CX} 238 L ${LIAB_CX} 302`;
  const savingsPipePath = metrics.isDeficit
    ? `M ${FUNNEL_CX} ${FUNNEL_MANIFOLD_BOTTOM_Y} L ${FUNNEL_CX} ${Math.min(assetsSurfaceY + 26, TANK_BOTTOM_Y - 12)}`
    : `M ${FUNNEL_CX} ${FUNNEL_MANIFOLD_BOTTOM_Y} L ${FUNNEL_CX} 302`;

  const activeTooltip = hoveredId ? hoverMap[hoveredId] : null;
  const containerWidth = containerRef.current?.clientWidth ?? 960;
  const containerHeight = containerRef.current?.clientHeight ?? 680;
  const tooltipWidth = 256;
  const containerRect = containerRef.current?.getBoundingClientRect();
  const svgRect = containerRef.current?.querySelector("svg")?.getBoundingClientRect();
  let clampedTooltipX = Math.min(
    Math.max(tooltipPos.x + 16, 12),
    Math.max(12, containerWidth - tooltipWidth - 12),
  );
  let clampedTooltipY = Math.min(
    Math.max(tooltipPos.y - 24, 12),
    Math.max(12, containerHeight - 140),
  );
  if (hoveredId === "liabilities-tank") {
    const tankLeft = svgRect && containerRect
      ? svgRect.left - containerRect.left + (LIAB_LEFT / STAGE_W) * svgRect.width
      : (LIAB_LEFT / STAGE_W) * containerWidth;
    if (tankLeft >= tooltipWidth + 24) {
      clampedTooltipX = tankLeft - tooltipWidth - 12;
    } else {
      // On narrow screens, place the tooltip above the tank rather than over it.
      clampedTooltipX = 12;
      const tankTop = svgRect && containerRect
        ? svgRect.top - containerRect.top + (TANK_TOP_Y / STAGE_W) * svgRect.width
        : TANK_TOP_Y;
      clampedTooltipY = Math.min(
        Math.max(tankTop - 128, 12),
        Math.max(12, containerHeight - 140),
      );
    }
  }

  const isHighlighted = (id: string) => hoveredId === id;
  const dimOpacity = (id: string) => (hoveredId && hoveredId !== id ? 0.55 : 1);
  const renderTankBubbles = (
    bubbles: TankBubblePosition[],
    kind: "asset" | "liability",
    clipPath: string,
  ) => {
    const accent = kind === "asset" ? "#38bdf8" : "#fb7185";
    return (
      <g clipPath={`url(#${clipPath})`} data-testid={`${kind}-account-bubbles`}>
        {bubbles.map((bubble) => {
          const id = `${kind}-bubble-${bubble.id}`;
          const x = bubble.cx + Math.sin(phase * bubble.floatSpeed + bubble.floatPhase) * bubble.floatAmplitudeX;
          const y =
            bubble.cy +
            Math.cos(phase * bubble.floatSpeed * 0.82 + bubble.floatPhase) * bubble.floatAmplitudeY;
          const highlighted = isHighlighted(id);
          return (
            <g
              key={bubble.id}
              {...bindHover(id)}
              role="img"
              aria-label={`${bubble.name}, ${formatCurrency(bubble.amount)}`}
              opacity={dimOpacity(id)}
              filter={highlighted ? "url(#hover-highlight)" : undefined}
              data-testid={`bubble-${kind}-${bubble.id}`}
            >
              <circle
                cx={x}
                cy={y}
                r={bubble.radius}
                fill={accent}
                fillOpacity={highlighted ? 0.48 : 0.28}
                stroke={kind === "asset" ? "#e0f2fe" : "#ffe4e6"}
                strokeOpacity={0.9}
                strokeWidth={highlighted ? 2 : 1.2}
              />
              <circle
                cx={x - bubble.radius * 0.32}
                cy={y - bubble.radius * 0.34}
                r={Math.max(1.5, bubble.radius * 0.2)}
                fill="#ffffff"
                fillOpacity={0.78}
                pointerEvents="none"
              />
            </g>
          );
        })}
      </g>
    );
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-b from-white via-slate-50/80 to-slate-100/70 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 shadow-sm"
      data-testid="liquid-ledger-stage"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/75 dark:bg-slate-950/70 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Simulation</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Run your cash-flow model or reset to current account data</p>
        </div>
        {simulationControls}
      </div>

      {/* Subtle architectural header bar inside the stage */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 px-5 py-2.5 text-xs">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-400">
          <span className="font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Hydraulic Cash Flow Schematic
          </span>
          <span className="hidden sm:inline text-slate-400 dark:text-slate-600">|</span>
          <span className="hidden sm:inline tabular-nums">
            Shared Tank Scale: <strong className="text-slate-700 dark:text-slate-300">$0 – {formatScaleTick(metrics.tankCapacity)}</strong>
          </span>
        </div>
        <div className="flex items-center gap-4 tabular-nums">
          <span className="text-slate-500 dark:text-slate-400">
            Net Worth:{" "}
            <strong className={metrics.netWorth >= 0 ? "text-sky-700 dark:text-sky-300" : "text-rose-600 dark:text-rose-400"} data-testid="stage-net-worth">
              {formatCurrency(metrics.netWorth)}
            </strong>
          </span>
          <span className="text-slate-400 dark:text-slate-600">|</span>
          <span className="text-slate-500 dark:text-slate-400">
            Monthly Net:{" "}
            <strong className={metrics.isDeficit ? "text-rose-600 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"} data-testid="stage-net-cashflow">
              {metrics.isDeficit ? `-${formatCurrency(metrics.deficitDrawdown)}/mo` : `+${formatCurrency(metrics.netSavings)}/mo`}
            </strong>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
        className="relative z-10 block h-auto w-full select-none"
        role="img"
        aria-label="Liquid Ledger hydraulic financial schematic showing Assets tank, Liabilities tank, Expenses bucket, and Cash Flow Funnel"
      >
        <defs>
          {/* Subtle architectural blueprint grid pattern */}
          <pattern id="ledger-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path
              d="M 32 0 L 0 0 0 32"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.035"
              strokeWidth="1"
            />
          </pattern>

          {/* Subtle hover glow */}
          <filter id="hover-highlight" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#0284c7" floodOpacity="0.35" />
          </filter>

          {/* Institutional Glass Wall Gradients */}
          <linearGradient id="arch-glass-bg" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.16" />
            <stop offset="10%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="90%" stopColor="#ffffff" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.18" />
          </linearGradient>

          <linearGradient id="arch-glass-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          {/* Assets Sapphire-Steel Fluid */}
          <linearGradient id="assets-liquid-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.88" />
            <stop offset="50%" stopColor="#0284c7" stopOpacity="0.93" />
            <stop offset="100%" stopColor="#075985" stopOpacity="0.97" />
          </linearGradient>
          <linearGradient id="assets-liquid-back" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#0c4a6e" stopOpacity="0.72" />
          </linearGradient>

          {/* Liabilities Institutional Rose-Crimson Fluid */}
          <linearGradient id="liab-liquid-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fb7185" stopOpacity="0.85" />
            <stop offset="50%" stopColor="#e11d48" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#9f1239" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id="liab-liquid-back" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fda4af" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#881337" stopOpacity="0.72" />
          </linearGradient>

          {/* Expenses Warm Amber-Copper Fluid */}
          <linearGradient id="exp-liquid-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.86" />
            <stop offset="55%" stopColor="#d97706" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#92400e" stopOpacity="0.96" />
          </linearGradient>

          {/* Funnel Pool Fluid */}
          <linearGradient id="funnel-liquid" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={metrics.isDeficit ? "#ea580c" : "#0d9488"} stopOpacity="0.86" />
            <stop offset="100%" stopColor={metrics.isDeficit ? "#be123c" : "#0369a1"} stopOpacity="0.94" />
          </linearGradient>

          {/* Clip Paths */}
          <clipPath id="assets-rect-clip">
            <rect x={ASSETS_LEFT + 2} y={TANK_TOP_Y + 2} width={TANK_W - 4} height={TANK_H - 4} rx={3} />
          </clipPath>

          <clipPath id="liab-rect-clip">
            <rect x={LIAB_LEFT + 2} y={TANK_TOP_Y + 2} width={TANK_W - 4} height={TANK_H - 4} rx={3} />
          </clipPath>

          <clipPath id="exp-bucket-clip">
            <polygon
              points={`${EXP_CX - EXP_TOP_HALF_W + 3},${EXP_TOP_Y + 3} ${EXP_CX + EXP_TOP_HALF_W - 3},${EXP_TOP_Y + 3} ${EXP_CX + EXP_BOTTOM_HALF_W - 3},${EXP_BOTTOM_Y - 3} ${EXP_CX - EXP_BOTTOM_HALF_W + 3},${EXP_BOTTOM_Y - 3}`}
            />
          </clipPath>

          <clipPath id="funnel-hopper-clip">
            <polygon
              points={`${FUNNEL_CX - FUNNEL_HALF_W + 3},${FUNNEL_TOP_Y + 2} ${FUNNEL_CX + FUNNEL_HALF_W - 3},${FUNNEL_TOP_Y + 2} ${FUNNEL_CX + FUNNEL_NECK_HALF_W - 2},${FUNNEL_NECK_Y} ${FUNNEL_CX - FUNNEL_NECK_HALF_W + 2},${FUNNEL_NECK_Y}`}
            />
          </clipPath>

          <clipPath id="funnel-inflow-clip">
            <rect x="0" y="0" width={STAGE_W} height={FUNNEL_TOP_Y + 2} />
            <polygon
              points={`${FUNNEL_CX - FUNNEL_HALF_W + 3},${FUNNEL_TOP_Y} ${FUNNEL_CX + FUNNEL_HALF_W - 3},${FUNNEL_TOP_Y} ${FUNNEL_CX + FUNNEL_NECK_HALF_W - 2},${FUNNEL_NECK_Y} ${FUNNEL_CX - FUNNEL_NECK_HALF_W + 2},${FUNNEL_NECK_Y}`}
            />
          </clipPath>
        </defs>

        {/* Subtle technical grid background */}
        <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill="url(#ledger-grid)" className="text-slate-900 dark:text-white" />

        {/* Architectural baseline shelf beneath all vessels */}
        <line
          x1="44"
          y1={TANK_BOTTOM_Y + 8}
          x2={STAGE_W - 44}
          y2={TANK_BOTTOM_Y + 8}
          className="stroke-slate-300 dark:stroke-slate-700"
          strokeWidth="1.5"
        />

        {/* ============================================================ */}
        {/* 1. ASSET EARNINGS FEEDBACK PIPE (Rectangular 90° Conduit)    */}
        {/* ============================================================ */}
        <g
          {...bindHover("asset-feedback-pipe")}
          opacity={dimOpacity("asset-feedback-pipe")}
          filter={isHighlighted("asset-feedback-pipe") ? "url(#hover-highlight)" : undefined}
          data-testid="pipe-asset-feedback"
        >
          {/* Outer rectangular steel/glass casing */}
          <path
            d={feedbackPipePath}
            fill="none"
            className="stroke-slate-400/75 dark:stroke-slate-600"
            strokeWidth={Math.max(metrics.pipeWidths.assetFeedback + 8, 16)}
            strokeLinejoin="miter"
            strokeLinecap="butt"
          />
          {/* Inner glass channel */}
          <path
            d={feedbackPipePath}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-900"
            strokeWidth={Math.max(metrics.pipeWidths.assetFeedback + 4, 12)}
            strokeLinejoin="miter"
            strokeLinecap="butt"
          />
          {metrics.monthlyAssetEarnings > 0 ? (
            <>
              <path
                d={feedbackPipePath}
                fill="none"
                stroke="#0284c7"
                strokeOpacity="0.8"
                strokeWidth={metrics.pipeWidths.assetFeedback}
                strokeLinejoin="miter"
                strokeLinecap="butt"
              />
              <path
                d={feedbackPipePath}
                fill="none"
                stroke="#bae6fd"
                strokeWidth={Math.max(metrics.pipeWidths.assetFeedback * 0.4, 2.5)}
                strokeLinejoin="miter"
                strokeDasharray="9 14"
                strokeDashoffset={dashFlowForward}
              />
            </>
          ) : (
            <path
              d={feedbackPipePath}
              fill="none"
              className="stroke-slate-300 dark:stroke-slate-700"
              strokeWidth="2"
              strokeDasharray="4 6"
            />
          )}

          {/* Pipe joints & outlet flange */}
          <PipeFlange x={ASSETS_LEFT} y={418} width={22} horizontal={false} />
          <PipeFlange x={FEEDBACK_NOZZLE_X} y={84} width={22} horizontal={true} />

          {/* Dripping / pouring stream into Cash Flow Funnel */}
          <g clipPath="url(#funnel-inflow-clip)">
            <LiquidDripStream
              x={FEEDBACK_NOZZLE_X}
              startY={87}
              endY={getFunnelStreamEndY(FEEDBACK_NOZZLE_X)}
              width={metrics.pipeWidths.assetFeedback}
              color="#0284c7"
              highlightColor="#e0f2fe"
              phase={phase}
            />
          </g>

          {/* Technical callout tag */}
          <g transform="translate(182, 134)">
            <rect
              x="0"
              y="0"
              width="94"
              height="38"
              rx="4"
              className="fill-white/95 dark:fill-slate-900/95 stroke-slate-300 dark:stroke-slate-700"
              strokeWidth="1"
            />
            <text x="8" y="15" className="fill-slate-500 dark:fill-slate-400 text-[9px] font-semibold uppercase tracking-wider">
              Asset Yield
            </text>
            <text x="8" y="30" className="fill-sky-700 dark:fill-sky-300 text-[11px] font-bold tabular-nums">
              +{formatCurrency(metrics.monthlyAssetEarnings)}/mo
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 2. EXPENSES PIPE (Rectangular 90° Conduit -> Expenses Bucket)*/}
        {/* ============================================================ */}
        <g
          {...bindHover("expenses-pipe")}
          opacity={dimOpacity("expenses-pipe")}
          filter={isHighlighted("expenses-pipe") ? "url(#hover-highlight)" : undefined}
          data-testid="pipe-expenses"
        >
          <path
            d={expensesPipePath}
            fill="none"
            className="stroke-slate-400/75 dark:stroke-slate-600"
            strokeWidth={Math.max(metrics.pipeWidths.expenses + 8, 18)}
            strokeLinejoin="miter"
            strokeLinecap="butt"
          />
          <path
            d={expensesPipePath}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-900"
            strokeWidth={Math.max(metrics.pipeWidths.expenses + 4, 14)}
            strokeLinejoin="miter"
            strokeLinecap="butt"
          />
          {metrics.monthlyExpenses > 0 && !flowStopped && (
            <>
              <path
                d={expensesPipePath}
                fill="none"
                stroke="#d97706"
                strokeOpacity="0.86"
                strokeWidth={metrics.pipeWidths.expenses}
                strokeLinejoin="miter"
                strokeLinecap="butt"
              />
              <path
                d={expensesPipePath}
                fill="none"
                stroke="#fef3c7"
                strokeWidth={Math.max(metrics.pipeWidths.expenses * 0.38, 2.5)}
                strokeLinejoin="miter"
                strokeDasharray="9 14"
                strokeDashoffset={dashFlowForward}
              />
            </>
          )}

          {/* Flanges */}
          <PipeFlange x={FUNNEL_CX - FUNNEL_NECK_HALF_W} y={238} width={24} horizontal={false} />
          <PipeFlange x={EXP_CX} y={436} width={24} horizontal={true} />

          {/* Pouring / dripping fluid from pipe mouth into Expenses Bucket */}
          {!flowStopped && (
            <LiquidDripStream
              x={EXP_CX}
              startY={439}
              endY={Math.min(expSurfaceY + 2, EXP_BOTTOM_Y - 6)}
              width={metrics.pipeWidths.expenses}
              color="#d97706"
              highlightColor="#fef3c7"
              phase={phase + 0.5}
            />
          )}

          {/* Technical callout */}
          <g transform="translate(154, 256)">
            <rect
              x="0"
              y="0"
              width="110"
              height="38"
              rx="4"
              className="fill-white/95 dark:fill-slate-900/95 stroke-slate-300 dark:stroke-slate-700"
              strokeWidth="1"
            />
            <text x="8" y="15" className="fill-slate-500 dark:fill-slate-400 text-[9px] font-semibold uppercase tracking-wider">
              Expenses Flow
            </text>
            <text x="8" y="30" className="fill-amber-700 dark:fill-amber-400 text-[11px] font-bold tabular-nums">
              -{formatCurrency(metrics.monthlyExpenses)}/mo
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 3. DEBT PAYMENT PIPE (Rectangular 90° Conduit -> Liabilities)*/}
        {/* ============================================================ */}
        <g
          {...bindHover("debt-payment-pipe")}
          opacity={dimOpacity("debt-payment-pipe")}
          filter={isHighlighted("debt-payment-pipe") ? "url(#hover-highlight)" : undefined}
          data-testid="pipe-debt-payment"
        >
          <path
            d={debtPipePath}
            fill="none"
            className="stroke-slate-400/75 dark:stroke-slate-600"
            strokeWidth={Math.max(metrics.pipeWidths.debtPayment + 8, 18)}
            strokeLinejoin="miter"
            strokeLinecap="butt"
          />
          <path
            d={debtPipePath}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-900"
            strokeWidth={Math.max(metrics.pipeWidths.debtPayment + 4, 14)}
            strokeLinejoin="miter"
            strokeLinecap="butt"
          />
          {metrics.effectiveDebtPayment > 0 && !flowStopped ? (
            <>
              <path
                d={debtPipePath}
                fill="none"
                stroke="#4f46e5"
                strokeOpacity="0.86"
                strokeWidth={metrics.pipeWidths.debtPayment}
                strokeLinejoin="miter"
                strokeLinecap="butt"
              />
              <path
                d={debtPipePath}
                fill="none"
                stroke="#e0e7ff"
                strokeWidth={Math.max(metrics.pipeWidths.debtPayment * 0.38, 2.5)}
                strokeLinejoin="miter"
                strokeDasharray="9 14"
                strokeDashoffset={dashFlowForward}
              />
            </>
          ) : (
            <path
              d={debtPipePath}
              fill="none"
              className="stroke-slate-300 dark:stroke-slate-700"
              strokeWidth="2"
              strokeDasharray="4 6"
            />
          )}

          {/* Flanges */}
          <PipeFlange x={FUNNEL_CX + FUNNEL_NECK_HALF_W} y={238} width={24} horizontal={false} />
          <PipeFlange x={LIAB_CX} y={302} width={24} horizontal={true} />

          {/* Pouring / dripping fluid from pipe mouth into Liabilities Tank */}
          {!flowStopped && (
            <LiquidDripStream
              x={LIAB_CX}
              startY={305}
              endY={Math.min(liabSurfaceY + 2, TANK_BOTTOM_Y - 6)}
              width={metrics.pipeWidths.debtPayment}
              color="#4f46e5"
              highlightColor="#e0e7ff"
              phase={phase + 1.1}
            />
          )}

          {/* Technical callout */}
          <g transform="translate(618, 188)">
            <rect
              x="0"
              y="0"
              width="124"
              height="38"
              rx="4"
              className="fill-white/95 dark:fill-slate-900/95 stroke-slate-300 dark:stroke-slate-700"
              strokeWidth="1"
            />
            <text x="8" y="15" className="fill-slate-500 dark:fill-slate-400 text-[9px] font-semibold uppercase tracking-wider">
              Debt Payment
            </text>
            <text x="8" y="30" className="fill-indigo-700 dark:fill-indigo-300 text-[11px] font-bold tabular-nums">
              {formatCurrency(metrics.effectiveDebtPayment)}/mo →
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 4. NET SAVINGS PIPE / DEFICIT SIPHON (Vertical Rectangular)  */}
        {/* ============================================================ */}
        <g
          {...bindHover("savings-pipe")}
          opacity={dimOpacity("savings-pipe")}
          filter={isHighlighted("savings-pipe") ? "url(#hover-highlight)" : undefined}
          data-testid="pipe-net-savings"
        >
          <path
            d={savingsPipePath}
            fill="none"
            className="stroke-slate-400/75 dark:stroke-slate-600"
            strokeWidth={
              Math.max(
                metrics.isDeficit
                  ? metrics.pipeWidths.deficitSiphon + 8
                  : metrics.pipeWidths.netSavings + 8,
                18,
              )
            }
            strokeLinecap="butt"
          />
          <path
            d={savingsPipePath}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-900"
            strokeWidth={
              Math.max(
                metrics.isDeficit
                  ? metrics.pipeWidths.deficitSiphon + 4
                  : metrics.pipeWidths.netSavings + 4,
                14,
              )
            }
            strokeLinecap="butt"
          />

          {flowStopped ? (
            <>
              <PipeFlange x={FUNNEL_CX} y={FUNNEL_MANIFOLD_BOTTOM_Y} width={24} horizontal={true} />
              <PipeFlange x={FUNNEL_CX} y={302} width={24} horizontal={true} />
            </>
          ) : metrics.isDeficit ? (
            <>
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#dc2626"
                strokeOpacity="0.88"
                strokeWidth={metrics.pipeWidths.deficitSiphon}
                strokeLinecap="butt"
              />
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#fee2e2"
                strokeWidth={Math.max(metrics.pipeWidths.deficitSiphon * 0.38, 2.5)}
                strokeDasharray="8 13"
                strokeDashoffset={dashFlowReverse}
              />
              <PipeFlange x={FUNNEL_CX} y={FUNNEL_MANIFOLD_BOTTOM_Y} width={24} horizontal={true} />
              <g transform={`translate(${FUNNEL_CX + 20}, 268)`}>
                <rect
                  x="0"
                  y="0"
                  width="136"
                  height="38"
                  rx="4"
                  className="fill-rose-50 dark:fill-rose-950/90 stroke-rose-300 dark:stroke-rose-700"
                  strokeWidth="1"
                />
                <text x="8" y="15" className="fill-rose-700 dark:fill-rose-300 text-[9px] font-bold uppercase tracking-wider">
                  ↑ Deficit Drawdown
                </text>
                <text x="8" y="30" className="fill-rose-800 dark:fill-rose-200 text-[11px] font-bold tabular-nums">
                  -{formatCurrency(metrics.deficitDrawdown)}/mo
                </text>
              </g>
            </>
          ) : metrics.netSavings > 0 ? (
            <>
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#059669"
                strokeOpacity="0.88"
                strokeWidth={metrics.pipeWidths.netSavings}
                strokeLinecap="butt"
              />
              <path
                d={savingsPipePath}
                fill="none"
                stroke="#d1fae5"
                strokeWidth={Math.max(metrics.pipeWidths.netSavings * 0.38, 2.5)}
                strokeDasharray="8 13"
                strokeDashoffset={dashFlowForward}
              />
              <PipeFlange x={FUNNEL_CX} y={FUNNEL_MANIFOLD_BOTTOM_Y} width={24} horizontal={true} />
              <PipeFlange x={FUNNEL_CX} y={302} width={24} horizontal={true} />
              <LiquidDripStream
                x={FUNNEL_CX}
                startY={305}
                endY={Math.min(assetsSurfaceY + 2, TANK_BOTTOM_Y - 6)}
                width={metrics.pipeWidths.netSavings}
                color="#059669"
                highlightColor="#d1fae5"
                phase={phase + 0.3}
              />
              <g transform={`translate(${FUNNEL_CX + 20}, 268)`}>
                <rect
                  x="0"
                  y="0"
                  width="124"
                  height="38"
                  rx="4"
                  className="fill-emerald-50 dark:fill-emerald-950/90 stroke-emerald-300 dark:stroke-emerald-700"
                  strokeWidth="1"
                />
                <text x="8" y="15" className="fill-emerald-700 dark:fill-emerald-300 text-[9px] font-bold uppercase tracking-wider">
                  ↓ Net Savings
                </text>
                <text x="8" y="30" className="fill-emerald-800 dark:fill-emerald-200 text-[11px] font-bold tabular-nums">
                  +{formatCurrency(metrics.netSavings)}/mo
                </text>
              </g>
            </>
          ) : (
            <>
              <PipeFlange x={FUNNEL_CX} y={FUNNEL_MANIFOLD_BOTTOM_Y} width={24} horizontal={true} />
              <PipeFlange x={FUNNEL_CX} y={302} width={24} horizontal={true} />
            </>
          )}
        </g>

        {/* ============================================================ */}
        {/* 5. EXPENSES COLLECTION BUCKET (Left Vessel)                  */}
        {/* ============================================================ */}
        <g
          {...bindHover("expenses-bucket")}
          opacity={dimOpacity("expenses-bucket")}
          filter={isHighlighted("expenses-bucket") ? "url(#hover-highlight)" : undefined}
          data-testid="bucket-expenses"
        >
          {/* Tapered bucket glass/steel body */}
          <polygon
            points={`${EXP_CX - EXP_TOP_HALF_W},${EXP_TOP_Y} ${EXP_CX + EXP_TOP_HALF_W},${EXP_TOP_Y} ${EXP_CX + EXP_BOTTOM_HALF_W},${EXP_BOTTOM_Y} ${EXP_CX - EXP_BOTTOM_HALF_W},${EXP_BOTTOM_Y}`}
            fill="url(#arch-glass-bg)"
            className="stroke-slate-400 dark:stroke-slate-600"
            strokeWidth="1.6"
          />

          {/* Collected Amber Expense Fluid inside Bucket */}
          {state.cumulativeExpenses > 0 && (
            <g clipPath="url(#exp-bucket-clip)">
              <path
                d={buildWavePath(
                  EXP_CX - EXP_TOP_HALF_W,
                  EXP_CX + EXP_TOP_HALF_W,
                  expSurfaceY,
                  EXP_BOTTOM_Y + 4,
                  phase * 1.05,
                  expWaveAmp,
                  2.2,
                )}
                fill="url(#exp-liquid-front)"
              />
              <path
                d={buildWaveCrestPath(
                  EXP_CX - EXP_TOP_HALF_W,
                  EXP_CX + EXP_TOP_HALF_W,
                  expSurfaceY,
                  phase * 1.05,
                  expWaveAmp,
                  2.2,
                )}
                fill="none"
                stroke="#fef3c7"
                strokeOpacity="0.7"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Top machined rim & side bucket brackets */}
          <rect
            x={EXP_CX - EXP_TOP_HALF_W - 6}
            y={EXP_TOP_Y - 4}
            width={EXP_TOP_HALF_W * 2 + 12}
            height={7}
            rx={2}
            className="fill-slate-300 dark:fill-slate-600 stroke-slate-500/70"
            strokeWidth="1"
          />
          <rect
            x={EXP_CX - EXP_BOTTOM_HALF_W - 4}
            y={EXP_BOTTOM_Y}
            width={EXP_BOTTOM_HALF_W * 2 + 8}
            height={7}
            rx={1.5}
            className="fill-slate-300 dark:fill-slate-700"
          />

          {/* Bucket Footer Readout */}
          <g transform={`translate(${EXP_CX}, ${EXP_BOTTOM_Y + 30})`}>
            <text
              x="0"
              y="0"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-bold uppercase tracking-[0.14em]"
            >
              Expenses Bucket
            </text>
            <text
              x="0"
              y="22"
              textAnchor="middle"
              className="fill-amber-700 dark:fill-amber-400 text-[18px] font-bold tabular-nums"
              data-testid="value-expenses-bucket"
            >
              {formatCurrency(state.cumulativeExpenses)}
            </text>
            <text
              x="0"
              y="37"
              textAnchor="middle"
              className="fill-slate-400 dark:fill-slate-500 text-[10px] tabular-nums"
            >
              {formatCurrency(metrics.monthlyExpenses)}/mo outflow
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 6. ASSETS TANK (Tall Graduated Vessel, Shared $K/$M Scale)   */}
        {/* ============================================================ */}
        <g
          {...bindHover("assets-tank")}
          opacity={dimOpacity("assets-tank")}
          filter={isHighlighted("assets-tank") ? "url(#hover-highlight)" : undefined}
          data-testid="tank-assets"
        >
          {/* Outer architectural glass vessel */}
          <rect
            x={ASSETS_LEFT}
            y={TANK_TOP_Y}
            width={TANK_W}
            height={TANK_H}
            rx={4}
            fill="url(#arch-glass-bg)"
            className="stroke-slate-400 dark:stroke-slate-600"
            strokeWidth="1.6"
          />

          {/* Animated Sapphire-Blue Fluid */}
          {state.assets > 0 && (
            <g clipPath="url(#assets-rect-clip)">
              <path
                d={buildWavePath(
                  ASSETS_LEFT,
                  ASSETS_RIGHT,
                  assetsSurfaceY - 1.5,
                  TANK_BOTTOM_Y + 4,
                  phase * 0.85 + 1.3,
                  assetWaveAmp * 0.85,
                  2.1,
                )}
                fill="url(#assets-liquid-back)"
              />
              <path
                d={buildWavePath(
                  ASSETS_LEFT,
                  ASSETS_RIGHT,
                  assetsSurfaceY + 1,
                  TANK_BOTTOM_Y + 4,
                  phase,
                  assetWaveAmp,
                  2,
                )}
                fill="url(#assets-liquid-front)"
              />
              <path
                d={buildWaveCrestPath(
                  ASSETS_LEFT,
                  ASSETS_RIGHT,
                  assetsSurfaceY + 1,
                  phase,
                  assetWaveAmp,
                  2,
                )}
                fill="none"
                stroke="#e0f2fe"
                strokeOpacity="0.78"
                strokeWidth="1.6"
              />
            </g>
          )}

          {/* Graduated Shared Scale Markings ($K / $M) */}
          {metrics.scaleTicks.map((tickValue, idx) => {
            const ratio = idx / (metrics.scaleTicks.length - 1);
            const y = TANK_BOTTOM_Y - ratio * TANK_H;
            return (
              <g key={idx} pointerEvents="none">
                {idx > 0 && idx < metrics.scaleTicks.length - 1 && (
                  <line
                    x1={ASSETS_LEFT + 2}
                    y1={y}
                    x2={ASSETS_RIGHT - 2}
                    y2={y}
                    className="stroke-slate-400/25 dark:stroke-slate-500/25"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                )}
                <line
                  x1={ASSETS_LEFT}
                  y1={y}
                  x2={ASSETS_LEFT + 11}
                  y2={y}
                  className="stroke-slate-500 dark:stroke-slate-400"
                  strokeWidth="1.4"
                />
                <text
                  x={ASSETS_LEFT - 7}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium tabular-nums"
                >
                  {formatScaleTick(tickValue)}
                </text>
              </g>
            );
          })}
          {/* Minor intermediate ticks */}
          {[0.125, 0.375, 0.625, 0.875].map((r) => {
            const y = TANK_BOTTOM_Y - r * TANK_H;
            return (
              <line
                key={r}
                x1={ASSETS_LEFT}
                y1={y}
                x2={ASSETS_LEFT + 6}
                y2={y}
                className="stroke-slate-400/70 dark:stroke-slate-500/70"
                strokeWidth="1"
              />
            );
          })}

          {/* Subtle vertical frosted glass sheen */}
          <rect
            x={ASSETS_LEFT + 8}
            y={TANK_TOP_Y + 8}
            width="16"
            height={TANK_H - 16}
            rx="2"
            fill="url(#arch-glass-sheen)"
            pointerEvents="none"
          />

          {/* Top steel bezel & base pedestal */}
          <rect
            x={ASSETS_LEFT - 4}
            y={TANK_TOP_Y - 3}
            width={TANK_W + 8}
            height={5}
            rx={1.5}
            className="fill-slate-300 dark:fill-slate-600"
          />
          <rect
            x={ASSETS_LEFT - 6}
            y={TANK_BOTTOM_Y}
            width={TANK_W + 12}
            height={7}
            rx={1.5}
            className="fill-slate-300 dark:fill-slate-700"
          />

          {/* Assets Readout Footer */}
          <g transform={`translate(${ASSETS_CX}, ${TANK_BOTTOM_Y + 30})`}>
            <text
              x="0"
              y="0"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-bold uppercase tracking-[0.16em]"
            >
              Assets Tank
            </text>
            <text
              x="0"
              y="23"
              textAnchor="middle"
              className="fill-sky-700 dark:fill-sky-300 text-[21px] font-extrabold tabular-nums"
              data-testid="value-assets-tank"
            >
              {formatCurrency(state.assets)}
            </text>
          </g>
        </g>

        {/* ============================================================ */}
        {/* 7. LIABILITIES TANK (Tall Vessel, Exact Same $K/$M Scale)    */}
        {/* ============================================================ */}
        <g
          {...bindHover("liabilities-tank")}
          opacity={dimOpacity("liabilities-tank")}
          filter={isHighlighted("liabilities-tank") ? "url(#hover-highlight)" : undefined}
          data-testid="tank-liabilities"
        >
          {/* Outer architectural glass vessel */}
          <rect
            x={LIAB_LEFT}
            y={TANK_TOP_Y}
            width={TANK_W}
            height={TANK_H}
            rx={4}
            fill="url(#arch-glass-bg)"
            className={state.liabilities === 0 ? "stroke-emerald-500/70" : "stroke-slate-400 dark:stroke-slate-600"}
            strokeWidth="1.6"
          />

          {/* Animated Light Reddish Fluid */}
          {state.liabilities > 0 ? (
            <g clipPath="url(#liab-rect-clip)">
              <path
                d={buildWavePath(
                  LIAB_LEFT,
                  LIAB_RIGHT,
                  liabSurfaceY - 1.5,
                  TANK_BOTTOM_Y + 4,
                  phase * 0.9 + 2.1,
                  liabWaveAmp * 0.85,
                  2.1,
                )}
                fill="url(#liab-liquid-back)"
              />
              <path
                d={buildWavePath(
                  LIAB_LEFT,
                  LIAB_RIGHT,
                  liabSurfaceY + 1,
                  TANK_BOTTOM_Y + 4,
                  phase + 0.8,
                  liabWaveAmp,
                  2,
                )}
                fill="url(#liab-liquid-front)"
              />
              <path
                d={buildWaveCrestPath(
                  LIAB_LEFT,
                  LIAB_RIGHT,
                  liabSurfaceY + 1,
                  phase + 0.8,
                  liabWaveAmp,
                  2,
                )}
                fill="none"
                stroke="#ffe4e6"
                strokeOpacity="0.78"
                strokeWidth="1.6"
              />
            </g>
          ) : (
            <g transform={`translate(${LIAB_CX}, ${TANK_TOP_Y + TANK_H / 2})`}>
              <rect
                x="-64"
                y="-26"
                width="128"
                height="52"
                rx="6"
                className="fill-emerald-50/90 dark:fill-emerald-950/80 stroke-emerald-400/70"
                strokeWidth="1.2"
              />
              <text
                x="0"
                y="-3"
                textAnchor="middle"
                className="fill-emerald-700 dark:fill-emerald-300 text-[12px] font-extrabold uppercase tracking-widest"
              >
                Debt Free
              </text>
              <text
                x="0"
                y="14"
                textAnchor="middle"
                className="fill-emerald-600 dark:fill-emerald-400 text-[10.5px] font-medium tabular-nums"
              >
                $0 Balance
              </text>
            </g>
          )}

          {/* Graduated Shared Scale Markings ($K / $M) matching Assets Tank */}
          {metrics.scaleTicks.map((tickValue, idx) => {
            const ratio = idx / (metrics.scaleTicks.length - 1);
            const y = TANK_BOTTOM_Y - ratio * TANK_H;
            return (
              <g key={idx} pointerEvents="none">
                {idx > 0 && idx < metrics.scaleTicks.length - 1 && (
                  <line
                    x1={LIAB_LEFT + 2}
                    y1={y}
                    x2={LIAB_RIGHT - 2}
                    y2={y}
                    className="stroke-slate-400/25 dark:stroke-slate-500/25"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                )}
                <line
                  x1={LIAB_LEFT}
                  y1={y}
                  x2={LIAB_LEFT + 11}
                  y2={y}
                  className="stroke-slate-500 dark:stroke-slate-400"
                  strokeWidth="1.4"
                />
                <text
                  x={LIAB_LEFT - 7}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium tabular-nums"
                >
                  {formatScaleTick(tickValue)}
                </text>
              </g>
            );
          })}
          {[0.125, 0.375, 0.625, 0.875].map((r) => {
            const y = TANK_BOTTOM_Y - r * TANK_H;
            return (
              <line
                key={r}
                x1={LIAB_LEFT}
                y1={y}
                x2={LIAB_LEFT + 6}
                y2={y}
                className="stroke-slate-400/70 dark:stroke-slate-500/70"
                strokeWidth="1"
              />
            );
          })}

          {/* Frosted glass sheen */}
          <rect
            x={LIAB_LEFT + 8}
            y={TANK_TOP_Y + 8}
            width="16"
            height={TANK_H - 16}
            rx="2"
            fill="url(#arch-glass-sheen)"
            pointerEvents="none"
          />

          {/* Top steel bezel & base pedestal */}
          <rect
            x={LIAB_LEFT - 4}
            y={TANK_TOP_Y - 3}
            width={TANK_W + 8}
            height={5}
            rx={1.5}
            className="fill-slate-300 dark:fill-slate-600"
          />
          <rect
            x={LIAB_LEFT - 6}
            y={TANK_BOTTOM_Y}
            width={TANK_W + 12}
            height={7}
            rx={1.5}
            className="fill-slate-300 dark:fill-slate-700"
          />

          {/* Liabilities Readout Footer */}
          <g transform={`translate(${LIAB_CX}, ${TANK_BOTTOM_Y + 30})`}>
            <text
              x="0"
              y="0"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-bold uppercase tracking-[0.16em]"
            >
              Liabilities Tank
            </text>
            <text
              x="0"
              y="23"
              textAnchor="middle"
              className={`${state.liabilities === 0 ? "fill-emerald-600 dark:fill-emerald-400" : "fill-rose-600 dark:fill-rose-400"} text-[21px] font-extrabold tabular-nums`}
              data-testid="value-liabilities-tank"
            >
              {formatCurrency(state.liabilities)}
            </text>
          </g>
        </g>

        {state.assets > 0 && renderTankBubbles(assetBubbles, "asset", "assets-rect-clip")}
        {state.liabilities > 0 &&
          renderTankBubbles(liabilityBubbles, "liability", "liab-rect-clip")}

        {/* ============================================================ */}
        {/* 8. INCOME OVERHEAD RECTANGULAR PIPES + DRIPPING STREAMS      */}
        {/* ============================================================ */}
        {incomePositions.map(({ stream, x }, idx) => {
          const id = `income-${stream.id}`;
          const width = metrics.pipeWidths.incomeStreams[stream.id] ?? 0;
          const shortName = stream.name.length > 13 ? `${stream.name.slice(0, 12)}…` : stream.name;
          const pipeW = Math.max(width + 6, 14);

          return (
            <g
              key={stream.id}
              {...bindHover(id)}
              opacity={dimOpacity(id)}
              filter={isHighlighted(id) ? "url(#hover-highlight)" : undefined}
              data-testid={`stream-${stream.id}`}
            >
              {/* Overhead rectangular vertical duct */}
              <rect
                x={x - pipeW / 2}
                y={36}
                width={pipeW}
                height={48}
                className="fill-slate-100 dark:fill-slate-900 stroke-slate-400/80 dark:stroke-slate-600"
                strokeWidth="1.5"
              />
              {width > 0 && (
                <rect
                  x={x - width / 2}
                  y={38}
                  width={width}
                  height={44}
                  fill={stream.color}
                  fillOpacity="0.82"
                />
              )}
              <PipeFlange x={x} y={84} width={pipeW + 6} horizontal={true} />

              {/* Label above nozzle */}
              <text
                x={x}
                y={24}
                textAnchor="middle"
                className="fill-slate-600 dark:fill-slate-300 text-[10px] font-semibold"
              >
                {shortName}
              </text>

              {/* Animated pouring/dripping stream into Cash Flow Funnel */}
              <g clipPath="url(#funnel-inflow-clip)">
                <LiquidDripStream
                  x={x}
                  startY={87}
                  endY={getFunnelStreamEndY(x)}
                  width={width}
                  color={stream.color}
                  highlightColor="#ffffff"
                  phase={phase + idx * 0.45}
                />
              </g>
            </g>
          );
        })}

        {/* ============================================================ */}
        {/* 9. CASH FLOW FUNNEL (Architectural Glass Hopper)             */}
        {/* ============================================================ */}
        <g
          {...bindHover("cashflow-funnel")}
          opacity={dimOpacity("cashflow-funnel")}
          filter={isHighlighted("cashflow-funnel") ? "url(#hover-highlight)" : undefined}
          data-testid="cashflow-funnel"
        >
          {/* Tapered glass hopper shell */}
          <polygon
            points={`${FUNNEL_CX - FUNNEL_HALF_W},${FUNNEL_TOP_Y} ${FUNNEL_CX + FUNNEL_HALF_W},${FUNNEL_TOP_Y} ${FUNNEL_CX + FUNNEL_NECK_HALF_W},${FUNNEL_NECK_Y} ${FUNNEL_CX - FUNNEL_NECK_HALF_W},${FUNNEL_NECK_Y}`}
            fill="url(#arch-glass-bg)"
            className="stroke-slate-400 dark:stroke-slate-600"
            strokeWidth="1.6"
          />

          {/* Liquid pool inside funnel */}
          <g clipPath="url(#funnel-hopper-clip)">
            <path
              d={buildWavePath(
                FUNNEL_CX - FUNNEL_HALF_W,
                FUNNEL_CX + FUNNEL_HALF_W,
                funnelFluidTopY,
                FUNNEL_NECK_Y + 4,
                phase * 1.1,
                funnelWaveAmp,
                2.2,
              )}
              fill="url(#funnel-liquid)"
            />
            <path
              d={buildWaveCrestPath(
                FUNNEL_CX - FUNNEL_HALF_W,
                FUNNEL_CX + FUNNEL_HALF_W,
                funnelFluidTopY,
                phase * 1.1,
                funnelWaveAmp,
                2.2,
              )}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.65"
              strokeWidth="1.4"
            />
          </g>

          {/* Top machined rim */}
          <rect
            x={FUNNEL_CX - FUNNEL_HALF_W - 6}
            y={FUNNEL_TOP_Y - 3}
            width={FUNNEL_HALF_W * 2 + 12}
            height={5}
            rx={1.5}
            className="fill-slate-300 dark:fill-slate-600"
          />

          {/* Bottom rectangular distribution manifold block */}
          <rect
            x={FUNNEL_CX - FUNNEL_NECK_HALF_W - 4}
            y={FUNNEL_NECK_Y}
            width={FUNNEL_NECK_HALF_W * 2 + 8}
            height={FUNNEL_MANIFOLD_BOTTOM_Y - FUNNEL_NECK_Y}
            rx={2}
            className="fill-slate-200 dark:fill-slate-800 stroke-slate-400 dark:stroke-slate-600"
            strokeWidth="1.4"
          />

          {/* Funnel readout overlay */}
          <g transform={`translate(${FUNNEL_CX}, 170)`}>
            <rect
              x="-66"
              y="-18"
              width="132"
              height="34"
              rx="4"
              className="fill-slate-900/75 stroke-white/25"
              strokeWidth="1"
            />
            <text
              x="0"
              y="-4"
              textAnchor="middle"
              className="fill-slate-300 text-[8.5px] font-semibold uppercase tracking-[0.14em]"
            >
              Cash Flow Funnel
            </text>
            <text
              x="0"
              y="10"
              textAnchor="middle"
              className="fill-white text-[12px] font-bold tabular-nums"
            >
              {formatCurrency(metrics.totalInflow)}/mo in
            </text>
          </g>
        </g>
      </svg>

      {/* Floating Glassmorphic Hover Tooltip */}
      {activeTooltip && (
        <div
          className="pointer-events-none absolute z-30 w-64 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 p-3.5 shadow-xl backdrop-blur-md transition-opacity duration-150"
          style={{
            left: `${clampedTooltipX}px`,
            top: `${clampedTooltipY}px`,
          }}
          data-testid="liquid-ledger-tooltip"
        >
          <div className="flex items-center gap-2 mb-1">
            <span
              className="h-2.5 w-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: activeTooltip.accentColor }}
            />
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 truncate">
              {activeTooltip.name}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(activeTooltip.amount)}
              {activeTooltip.amountSuffix ?? ""}
            </span>
            <span
              className="rounded px-1.5 py-0.5 text-xs font-bold tabular-nums"
              style={{
                backgroundColor: `${activeTooltip.accentColor}1c`,
                color: activeTooltip.accentColor,
              }}
            >
              {activeTooltip.percentage.toFixed(1)}%
            </span>
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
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
