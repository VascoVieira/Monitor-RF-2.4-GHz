import React from 'react';

interface SignalStrengthMeterProps {
  rssiDbm: number | null;
  source: 'esp32-ping' | 'esp32-info' | 'none';
  wifiChannel: number;
  centerMhz: number;
  compact?: boolean;
}

interface SignalTier {
  label: string;
  glyph: string;
  bars: number;
  strokeClass: string;
  textClass: string;
  barActiveClass: string;
}

function getSignalTier(rssi: number | null): SignalTier {
  if (rssi === null) {
    return {
      label: 'A aguardar',
      glyph: '○',
      bars: 0,
      strokeClass: 'stroke-slate-300 dark:stroke-slate-700',
      textClass: 'text-slate-500 dark:text-slate-400',
      barActiveClass: 'bg-slate-300 dark:bg-slate-700',
    };
  }
  if (rssi >= -50) {
    return {
      label: 'Excelente',
      glyph: '●',
      bars: 5,
      strokeClass: 'stroke-emerald-500 dark:stroke-emerald-400',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      barActiveClass: 'bg-emerald-500 dark:bg-emerald-400',
    };
  }
  if (rssi >= -62) {
    return {
      label: 'Bom',
      glyph: '●',
      bars: 4,
      strokeClass: 'stroke-cyan-600 dark:stroke-cyan-400',
      textClass: 'text-cyan-700 dark:text-cyan-400',
      barActiveClass: 'bg-cyan-600 dark:bg-cyan-400',
    };
  }
  if (rssi >= -72) {
    return {
      label: 'Moderado',
      glyph: '▲',
      bars: 3,
      strokeClass: 'stroke-amber-500 dark:stroke-amber-400',
      textClass: 'text-amber-700 dark:text-amber-400',
      barActiveClass: 'bg-amber-500 dark:bg-amber-400',
    };
  }
  if (rssi >= -82) {
    return {
      label: 'Fraco',
      glyph: '▲',
      bars: 2,
      strokeClass: 'stroke-orange-600 dark:stroke-orange-400',
      textClass: 'text-orange-700 dark:text-orange-400',
      barActiveClass: 'bg-orange-600 dark:bg-orange-400',
    };
  }
  return {
    label: 'Crítico',
    glyph: '✖',
    bars: 1,
    strokeClass: 'stroke-rose-600 dark:stroke-rose-400',
    textClass: 'text-rose-700 dark:text-rose-400',
    barActiveClass: 'bg-rose-600 dark:bg-rose-400',
  };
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

export const SignalStrengthMeter: React.FC<SignalStrengthMeterProps> = ({
  rssiDbm,
  source,
  wifiChannel,
  centerMhz,
  compact = false,
}) => {
  const minDbm = -100;
  const maxDbm = -20;
  const clamped = rssiDbm !== null ? Math.max(minDbm, Math.min(maxDbm, rssiDbm)) : null;
  const ratio = clamped !== null ? (clamped - minDbm) / (maxDbm - minDbm) : 0;

  const cx = 110;
  const cy = 102;
  const radius = 78;
  const startAngle = -125;
  const endAngle = 125;
  const totalSweep = endAngle - startAngle;
  const arcLen = (totalSweep / 360) * 2 * Math.PI * radius;
  const dashOffset = arcLen * (1 - ratio);
  const trackPath = describeArc(cx, cy, radius, startAngle, endAngle);

  const needleAngle = startAngle + ratio * totalSweep;
  const needleTip = polarToCartesian(cx, cy, radius - 14, needleAngle);
  const needleBase = polarToCartesian(cx, cy, 12, needleAngle + 180);

  const tier = getSignalTier(clamped);
  const marginDb = clamped !== null ? Math.max(0, clamped - -95) : null;
  const tickValues = [-100, -80, -60, -40, -20];

  const sourceLabel =
    source === 'esp32-ping'
      ? 'Leitura real Wi-Fi (/ping)'
      : source === 'esp32-info'
        ? 'Leitura real Wi-Fi (/info)'
        : 'A aguardar leitura real Wi-Fi';

  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
            Intensidade Real do Sinal Wi-Fi (RSSI)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Canal {wifiChannel} ({centerMhz} MHz) · Fonte: {sourceLabel}
          </p>
        </div>

        {/* 5-Bar RF Signal Indicator */}
        <div
          className="flex items-end gap-1 h-6 pt-1"
          aria-label={`Nível de sinal ${tier.bars} de 5`}
        >
          {[1, 2, 3, 4, 5].map((bar) => (
            <span
              key={bar}
              className={`w-1.5 rounded-xs transition-colors ${
                bar <= tier.bars
                  ? tier.barActiveClass
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
              style={{ height: `${bar * 4 + 4}px` }}
            />
          ))}
        </div>
      </div>

      <div
        className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-12' : 'md:grid-cols-12'} gap-4 items-center`}
      >
        {/* Radial S-Meter SVG */}
        <div className={`${compact ? 'sm:col-span-5' : 'md:col-span-5'} flex justify-center`}>
          <div className="w-full max-w-[220px]">
            <svg
              viewBox="0 0 220 165"
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label={
                clamped !== null
                  ? `Mostrador de intensidade de sinal Wi-Fi ${clamped} dBm`
                  : 'Mostrador de intensidade de sinal Wi-Fi a aguardar leitura'
              }
            >
              {tickValues.map((val) => {
                const t = (val - minDbm) / (maxDbm - minDbm);
                const angle = startAngle + t * totalSweep;
                const p1 = polarToCartesian(cx, cy, radius + 7, angle);
                const p2 = polarToCartesian(cx, cy, radius + 12, angle);
                const lbl = polarToCartesian(cx, cy, radius + 22, angle);
                return (
                  <g key={val}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      className="stroke-slate-300 dark:stroke-slate-700"
                      strokeWidth="1.25"
                      strokeLinecap="round"
                    />
                    <text
                      x={lbl.x}
                      y={lbl.y + 3}
                      textAnchor="middle"
                      className="fill-slate-400 dark:fill-slate-500 font-mono text-[9px]"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Track */}
              <path
                d={trackPath}
                fill="none"
                className="stroke-slate-100 dark:stroke-slate-800"
                strokeWidth="12"
                strokeLinecap="round"
              />

              {/* Active Signal Arc */}
              {clamped !== null && (
                <path
                  d={trackPath}
                  fill="none"
                  className={`${tier.strokeClass} transition-[stroke-dashoffset] duration-300 ease-out`}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={arcLen}
                  strokeDashoffset={dashOffset}
                />
              )}

              {/* Calibrated Pointer Needle */}
              <line
                x1={needleBase.x}
                y1={needleBase.y}
                x2={needleTip.x}
                y2={needleTip.y}
                className={`transition-all duration-300 ease-out ${
                  clamped !== null
                    ? 'stroke-slate-700 dark:stroke-slate-200'
                    : 'stroke-slate-300 dark:stroke-slate-700'
                }`}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle
                cx={cx}
                cy={cy}
                r="4"
                className="fill-slate-800 dark:fill-slate-100"
              />

              {/* Numeric Readout */}
              <text
                x={cx}
                y={cy + 26}
                textAnchor="middle"
                className="fill-slate-900 dark:fill-white font-mono tabular-nums text-[22px] font-bold"
              >
                {clamped !== null ? clamped : '—'}
              </text>
              <text
                x={cx}
                y={cy + 40}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 font-mono text-[11px]"
              >
                dBm
              </text>
            </svg>
          </div>
        </div>

        {/* Real Wi-Fi Signal Telemetry Breakdown */}
        <div
          className={`${compact ? 'sm:col-span-7' : 'md:col-span-7'} space-y-3`}
        >
          <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Qualidade</div>
              <div className={`mt-0.5 text-sm font-semibold ${tier.textClass}`}>
                {tier.glyph} {tier.label}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Margem RF</div>
              <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                {marginDb !== null ? `+${marginDb} dB` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Escala</div>
              <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                {clamped !== null ? `${Math.round(ratio * 100)}%` : '—'}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {clamped !== null
              ? 'Valor RSSI real medido na ligação Wi-Fi ao SoftAP do ESP32 (sem ajuste manual).'
              : 'Sem leitura RSSI recebida ainda. Prima "Testar /info" ou inicie a sondagem com o campo "rssi" ativo no ESP32.'}
          </p>
        </div>
      </div>
    </article>
  );
};
