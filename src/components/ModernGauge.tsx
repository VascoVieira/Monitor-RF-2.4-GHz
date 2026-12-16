import React from 'react';

interface DualArcGaugeProps {
  title: string;
  subtitle: string;
  unit: string;
  baselineValue: number | null;
  interferenceValue: number | null;
  liveValue?: number | null;
  maxScale: number;
  decimals?: number;
  /** 'lower-is-better' for RTT/Loss/Jitter, 'higher-is-better' for PPS/Delivery */
  polarity?: 'lower-is-better' | 'higher-is-better';
  baselineColorClass?: string;
  interferenceColorClass?: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const DualArcGauge: React.FC<DualArcGaugeProps> = ({
  title,
  subtitle,
  unit,
  baselineValue,
  interferenceValue,
  liveValue,
  maxScale,
  decimals = 1,
  polarity = 'lower-is-better',
  baselineColorClass = 'stroke-emerald-500 dark:stroke-emerald-400',
  interferenceColorClass = 'stroke-amber-500 dark:stroke-amber-400',
}) => {
  const cx = 110;
  const cy = 104;
  const outerR = 82;
  const innerR = 64;
  const startAngle = -125;
  const endAngle = 125;
  const totalSweep = endAngle - startAngle; // 250 deg

  const safeMax = Math.max(maxScale, 1);
  const clampRatio = (v: number | null) => {
    if (v === null || !Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v / safeMax));
  };

  const interfRatio = clampRatio(interferenceValue);
  const baseRatio = clampRatio(baselineValue);

  const outerTrackPath = describeArc(cx, cy, outerR, startAngle, endAngle);
  const innerTrackPath = describeArc(cx, cy, innerR, startAngle, endAngle);

  const outerArcLen = (totalSweep / 360) * 2 * Math.PI * outerR;
  const innerArcLen = (totalSweep / 360) * 2 * Math.PI * innerR;

  const outerOffset = outerArcLen * (1 - interfRatio);
  const innerOffset = innerArcLen * (1 - baseRatio);

  // Delta calculation
  const hasBoth = baselineValue !== null && interferenceValue !== null;
  const delta = hasBoth ? interferenceValue! - baselineValue! : null;
  const isDegraded =
    delta !== null &&
    (polarity === 'lower-is-better' ? delta > 0.05 : delta < -0.05);
  const isImproved =
    delta !== null &&
    (polarity === 'lower-is-better' ? delta < -0.05 : delta > 0.05);

  const ratio =
    hasBoth && baselineValue! > 0 && interferenceValue! > 0
      ? interferenceValue! / baselineValue!
      : null;

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const primaryDisplay =
    interferenceValue !== null
      ? interferenceValue
      : baselineValue !== null
        ? baselineValue
        : liveValue ?? null;

  const primaryLabel =
    interferenceValue !== null
      ? 'Interferência'
      : baselineValue !== null
        ? 'Baseline'
        : 'Ao vivo';

  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        </div>
        {liveValue !== undefined && liveValue !== null && (
          <div className="text-right font-mono tabular-nums">
            <div className="text-[11px] text-slate-400 dark:text-slate-500">Atual</div>
            <div className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">
              {liveValue.toFixed(decimals)} {unit}
            </div>
          </div>
        )}
      </div>

      {/* Radial Gauge SVG */}
      <div className="relative mx-auto w-full max-w-[240px] my-2">
        <svg viewBox="0 0 220 176" className="w-full h-auto overflow-visible" role="img" aria-label={title}>
          {/* Subtle calibrated scale ticks */}
          {ticks.map((t) => {
            const angle = startAngle + t * totalSweep;
            const p1 = polarToCartesian(cx, cy, outerR + 8, angle);
            const p2 = polarToCartesian(cx, cy, outerR + 13, angle);
            const labelPos = polarToCartesian(cx, cy, outerR + 22, angle);
            const tickVal = t * safeMax;
            return (
              <g key={t}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  className="stroke-slate-300 dark:stroke-slate-700"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
                {(t === 0 || t === 0.5 || t === 1) && (
                  <text
                    x={labelPos.x}
                    y={labelPos.y + 3}
                    textAnchor="middle"
                    className="fill-slate-400 dark:fill-slate-500 font-mono text-[9px]"
                  >
                    {safeMax >= 10 ? Math.round(tickVal) : tickVal.toFixed(1)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Outer Track (Interference) */}
          <path
            d={outerTrackPath}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-800"
            strokeWidth="11"
            strokeLinecap="round"
          />
          {interferenceValue !== null && (
            <path
              d={outerTrackPath}
              fill="none"
              className={`${interferenceColorClass} transition-[stroke-dashoffset] duration-300 ease-out`}
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={outerArcLen}
              strokeDashoffset={outerOffset}
            />
          )}

          {/* Inner Track (Baseline) */}
          <path
            d={innerTrackPath}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-800/80"
            strokeWidth="8"
            strokeLinecap="round"
          />
          {baselineValue !== null && (
            <path
              d={innerTrackPath}
              fill="none"
              className={`${baselineColorClass} transition-[stroke-dashoffset] duration-300 ease-out`}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={innerArcLen}
              strokeDashoffset={innerOffset}
            />
          )}

          {/* Center Readout */}
          <text
            x={cx}
            y={cy - 10}
            textAnchor="middle"
            className="fill-slate-400 dark:fill-slate-500 text-[10px] font-medium"
          >
            {primaryLabel}
          </text>
          <text
            x={cx}
            y={cy + 16}
            textAnchor="middle"
            className="fill-slate-900 dark:fill-white font-mono tabular-nums text-[24px] font-bold"
          >
            {primaryDisplay !== null ? primaryDisplay.toFixed(decimals) : '—'}
          </text>
          <text
            x={cx}
            y={cy + 32}
            textAnchor="middle"
            className="fill-slate-500 dark:fill-slate-400 font-mono text-[11px]"
          >
            {unit}
          </text>

          {/* Bottom Delta Callout inside Gauge Arch */}
          {delta !== null && (
            <text
              x={cx}
              y={162}
              textAnchor="middle"
              className={`font-mono tabular-nums text-[11px] font-semibold ${
                isDegraded
                  ? 'fill-rose-600 dark:fill-rose-400'
                  : isImproved
                    ? 'fill-emerald-600 dark:fill-emerald-400'
                    : 'fill-slate-500 dark:fill-slate-400'
              }`}
            >
              Δ {delta >= 0 ? '+' : ''}
              {delta.toFixed(decimals)} {unit}
              {polarity === 'lower-is-better' && ratio !== null && ratio >= 1.15
                ? ` (${ratio.toFixed(1)}×)`
                : ''}
            </text>
          )}
        </svg>
      </div>

      {/* Clean Dual Legend Readout */}
      <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div className="flex flex-col">
          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 dark:bg-emerald-400 shrink-0" />
            <span>Baseline</span>
          </span>
          <span className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
            {baselineValue !== null ? `${baselineValue.toFixed(decimals)} ${unit}` : '—'}
          </span>
        </div>

        <div className="flex flex-col text-right">
          <span className="inline-flex items-center justify-end gap-1.5 text-slate-500 dark:text-slate-400">
            <span>Interferência</span>
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 dark:bg-amber-400 shrink-0" />
          </span>
          <span className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
            {interferenceValue !== null ? `${interferenceValue.toFixed(decimals)} ${unit}` : '—'}
          </span>
        </div>
      </div>
    </article>
  );
};
