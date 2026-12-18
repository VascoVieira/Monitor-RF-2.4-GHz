import React, { useMemo, useRef, useState } from 'react';
import { InterferencePhase, PhaseTransition, ProbeSample } from '../core/rfTypes';

interface TelemetryChartProps {
  samples: ProbeSample[];
  transitions: PhaseTransition[];
  timeoutMs: number;
  windowSize: number;
  currentPhase: InterferencePhase;
}

type SpanOption = 60 | 150 | 'all';

export const TelemetryChart: React.FC<TelemetryChartProps> = ({
  samples,
  transitions,
  timeoutMs,
  windowSize,
  currentPhase,
}) => {
  const [span, setSpan] = useState<SpanOption>(150);
  const [showLossStrip, setShowLossStrip] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleSamples = useMemo(() => {
    if (span === 'all' || samples.length <= span) return samples;
    return samples.slice(samples.length - span);
  }, [samples, span]);

  const width = 920;
  const height = showLossStrip ? 360 : 250;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 26;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;

  const rttPlotTop = padTop;
  const rttPlotH = showLossStrip ? 196 : height - padTop - padBottom;
  const lossGap = 24;
  const lossPlotTop = rttPlotTop + rttPlotH + lossGap;
  const lossPlotH = showLossStrip ? height - padBottom - lossPlotTop : 0;

  const maxRtt = useMemo(() => {
    let highest = 60;
    for (const s of visibleSamples) {
      if (s.rttMs !== null && s.rttMs > highest) {
        highest = s.rttMs;
      }
    }
    const ceiling = Math.min(Math.max(highest * 1.18, 60), Math.max(timeoutMs, highest * 1.1));
    return Math.ceil(ceiling / 10) * 10;
  }, [visibleSamples, timeoutMs]);

  const xForIndex = (idx: number, total: number) => {
    if (total <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (total - 1)) * plotW;
  };

  const yForRtt = (rtt: number) => {
    const clamped = Math.max(0, Math.min(maxRtt, rtt));
    return rttPlotTop + rttPlotH - (clamped / maxRtt) * rttPlotH;
  };

  const yForLoss = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return lossPlotTop + lossPlotH - (clamped / 100) * lossPlotH;
  };

  // Build contiguous interference shaded intervals
  const interferenceBands = useMemo(() => {
    if (visibleSamples.length === 0) return [];
    const bands: Array<{ x1: number; x2: number }> = [];
    const n = visibleSamples.length;
    let startIdx: number | null = null;

    for (let i = 0; i < n; i++) {
      if (visibleSamples[i].phase === 'COM_INTERFERENCIA') {
        if (startIdx === null) startIdx = i;
      } else if (startIdx !== null) {
        const x1 = xForIndex(startIdx, n);
        const x2 = xForIndex(i, n);
        bands.push({ x1, x2: Math.max(x1 + 2, x2) });
        startIdx = null;
      }
    }
    if (startIdx !== null) {
      const x1 = xForIndex(startIdx, n);
      const x2 = xForIndex(n - 1, n);
      bands.push({ x1, x2: Math.max(x1 + 3, x2) });
    }
    return bands;
  }, [visibleSamples, plotW]);

  // Phase transition markers visible in the current slice
  const visibleTransitions = useMemo(() => {
    if (visibleSamples.length === 0) return [];
    const minSeq = visibleSamples[0].seq;
    const maxSeq = visibleSamples[visibleSamples.length - 1].seq;
    const n = visibleSamples.length;

    return transitions
      .filter((t) => t.seq >= minSeq && t.seq <= maxSeq)
      .map((t) => {
        let idx = visibleSamples.findIndex((s) => s.seq >= t.seq);
        if (idx === -1) idx = n - 1;
        return {
          ...t,
          x: xForIndex(idx, n),
        };
      });
  }, [transitions, visibleSamples, plotW]);

  // Segmented RTT path (breaks cleanly across lost packets so dropouts are visually unmistakable)
  const rttSegments = useMemo(() => {
    const segments: string[] = [];
    const n = visibleSamples.length;
    let currentPath = '';

    for (let i = 0; i < n; i++) {
      const s = visibleSamples[i];
      if (s.status === 'OK' && s.rttMs !== null) {
        const x = xForIndex(i, n).toFixed(1);
        const y = yForRtt(s.rttMs).toFixed(1);
        currentPath += currentPath === '' ? `M ${x} ${y}` : ` L ${x} ${y}`;
      } else if (currentPath !== '') {
        segments.push(currentPath);
        currentPath = '';
      }
    }
    if (currentPath !== '') segments.push(currentPath);
    return segments;
  }, [visibleSamples, maxRtt, rttPlotH, plotW]);

  const lossPath = useMemo(() => {
    if (!showLossStrip || visibleSamples.length === 0) return { line: '', area: '' };
    const n = visibleSamples.length;
    const pts = visibleSamples.map((s, i) => ({
      x: xForIndex(i, n),
      y: yForLoss(s.windowLossPct),
    }));
    const line = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const base = (lossPlotTop + lossPlotH).toFixed(1);
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${base} L ${pts[0].x.toFixed(1)} ${base} Z`;
    return { line, area };
  }, [visibleSamples, showLossStrip, lossPlotTop, lossPlotH, plotW]);

  const handlePointerMove = (clientX: number) => {
    if (!svgRef.current || visibleSamples.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clampedPlotX = Math.max(padLeft, Math.min(padLeft + plotW, relX));
    const ratio = (clampedPlotX - padLeft) / plotW;
    const idx = Math.round(ratio * (visibleSamples.length - 1));
    setHoverIdx(Math.max(0, Math.min(visibleSamples.length - 1, idx)));
  };

  const hoveredSample = hoverIdx !== null ? visibleSamples[hoverIdx] : null;
  const hoveredX =
    hoverIdx !== null && visibleSamples.length > 0
      ? xForIndex(hoverIdx, visibleSamples.length)
      : null;

  const rttTicks = [0, Math.round(maxRtt * 0.33), Math.round(maxRtt * 0.66), maxRtt];

  return (
    <section
      id="telemetria"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Série Temporal de Latência (RTT) e Perda de Pacotes
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Faixas sombreadas em âmbar indicam trechos com interferência ativa · Marcas × assinalam pacotes perdidos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Janela de visualização"
            className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            {([60, 150, 'all'] as SpanOption[]).map((opt) => (
              <button
                key={String(opt)}
                type="button"
                onClick={() => setSpan(opt)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  span === opt
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt === 'all' ? 'Toda sessão' : `Últimos ${opt}`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowLossStrip((prev) => !prev)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showLossStrip
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {showLossStrip ? 'Ocultar % Perda' : 'Mostrar % Perda'}
          </button>
        </div>
      </div>

      {/* Legend & Active Inspect Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pb-2 border-b border-slate-100 dark:border-slate-800 mb-2">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-cyan-600 dark:bg-cyan-400 inline-block" />
            <span>RTT (ms)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-rose-600 dark:text-rose-400 font-bold leading-none">×</span>
            <span>Timeout / Erro</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-500 dark:bg-sky-400 inline-block" />
            <span>Reassociando (canal)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 bg-amber-500/20 border border-amber-500/50 inline-block rounded-xs" />
            <span>Com Interferência</span>
          </span>
          {showLossStrip && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-rose-600 dark:bg-rose-400 inline-block" />
              <span>Perda Janela ({windowSize} pct)</span>
            </span>
          )}
        </div>

        {hoveredSample ? (
          <div className="font-mono tabular-nums text-xs text-slate-800 dark:text-slate-200 flex flex-wrap items-center gap-2">
            <span>seq #{hoveredSample.seq}</span>
            <span aria-hidden="true">·</span>
            <span>{hoveredSample.stageLabel}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                hoveredSample.status === 'OK'
                  ? 'text-cyan-700 dark:text-cyan-300 font-semibold'
                  : hoveredSample.status === 'reassociando'
                    ? 'text-sky-600 dark:text-sky-400 font-semibold'
                    : 'text-rose-600 dark:text-rose-400 font-semibold'
              }
            >
              {hoveredSample.status === 'OK' && hoveredSample.rttMs !== null
                ? `${hoveredSample.rttMs.toFixed(1)} ms`
                : hoveredSample.status}
            </span>
            <span aria-hidden="true">·</span>
            <span>Perda {hoveredSample.windowLossPct.toFixed(1)}%</span>
          </div>
        ) : (
          <div className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Fase atual:{' '}
            <span
              className={
                currentPhase === 'COM_INTERFERENCIA'
                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                  : 'text-emerald-700 dark:text-emerald-400 font-semibold'
              }
            >
              {currentPhase === 'COM_INTERFERENCIA'
                ? 'COM INTERFERÊNCIA (Ativo)'
                : 'SEM INTERFERÊNCIA (Baseline)'}
            </span>
          </div>
        )}
      </div>

      {visibleSamples.length === 0 ? (
        <div className="h-64 flex flex-col items-center justify-center text-center px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/70 dark:bg-slate-950/40">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Nenhuma sondagem registada nesta sessão
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
            Prima &ldquo;Iniciar Teste&rdquo; para começar a medir o RTT e a perda de pacotes em tempo real.
          </p>
        </div>
      ) : (
        <div className="relative w-full select-none">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto cursor-crosshair touch-none"
            onMouseMove={(e) => handlePointerMove(e.clientX)}
            onMouseLeave={() => setHoverIdx(null)}
            onTouchStart={(e) => {
              if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
            }}
            onTouchEnd={() => setHoverIdx(null)}
            role="img"
            aria-label="Gráfico temporal de latência RTT e perda de pacotes"
          >
            {/* Interference shaded bands */}
            {interferenceBands.map((b, i) => (
              <rect
                key={`band-${i}`}
                x={b.x1}
                y={rttPlotTop}
                width={b.x2 - b.x1}
                height={showLossStrip ? lossPlotTop + lossPlotH - rttPlotTop : rttPlotH}
                className="fill-amber-500/12 dark:fill-amber-400/12"
              />
            ))}

            {/* Horizontal RTT Gridlines & Y labels */}
            {rttTicks.map((tick) => {
              const y = yForRtt(tick);
              return (
                <g key={`rtt-tick-${tick}`}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* RTT Axis unit */}
            <text
              x={8}
              y={rttPlotTop + 10}
              className="fill-slate-400 dark:fill-slate-500 font-mono text-[10px]"
            >
              ms
            </text>

            {/* Phase Transition Vertical Markers */}
            {visibleTransitions.map((tr, i) => (
              <g key={`tr-${tr.seq}-${i}`}>
                <line
                  x1={tr.x}
                  y1={rttPlotTop - 6}
                  x2={tr.x}
                  y2={showLossStrip ? lossPlotTop + lossPlotH : rttPlotTop + rttPlotH}
                  className={
                    tr.to === 'COM_INTERFERENCIA'
                      ? 'stroke-amber-600 dark:stroke-amber-400'
                      : 'stroke-emerald-600 dark:stroke-emerald-400'
                  }
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <text
                  x={Math.min(padLeft + plotW - 76, Math.max(padLeft + 4, tr.x + 4))}
                  y={rttPlotTop - 10}
                  className={`font-mono text-[10px] font-semibold ${
                    tr.to === 'COM_INTERFERENCIA'
                      ? 'fill-amber-700 dark:fill-amber-300'
                      : 'fill-emerald-700 dark:fill-emerald-300'
                  }`}
                >
                  {tr.label
                    ? `▶ ${tr.label}`
                    : tr.to === 'COM_INTERFERENCIA'
                      ? '▶ COM INTERF.'
                      : '▶ BASELINE'}
                </text>
              </g>
            ))}

            {/* RTT Waveform segments */}
            {rttSegments.map((d, idx) => (
              <path
                key={`seg-${idx}`}
                d={d}
                fill="none"
                className="stroke-cyan-600 dark:stroke-cyan-400"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {/* Individual RTT points & Timeout/Error X markers */}
            {visibleSamples.map((s, idx) => {
              const x = xForIndex(idx, visibleSamples.length);
              if (s.status === 'OK' && s.rttMs !== null) {
                if (visibleSamples.length > 100 && hoverIdx !== idx) return null;
                const y = yForRtt(s.rttMs);
                return (
                  <circle
                    key={`pt-${s.seq}`}
                    cx={x}
                    cy={y}
                    r={hoverIdx === idx ? 4 : 2.2}
                    className={
                      s.phase === 'COM_INTERFERENCIA'
                        ? 'fill-amber-600 dark:fill-amber-300'
                        : 'fill-cyan-600 dark:fill-cyan-400'
                    }
                  />
                );
              }
              if (s.status === 'reassociando') {
                const yReassoc = rttPlotTop + 8;
                return (
                  <g key={`reassoc-${s.seq}`}>
                    <line
                      x1={x}
                      y1={rttPlotTop}
                      x2={x}
                      y2={rttPlotTop + rttPlotH}
                      className="stroke-sky-500/35 dark:stroke-sky-400/35"
                      strokeWidth="1.25"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={x}
                      cy={yReassoc}
                      r={hoverIdx === idx ? 4 : 2.5}
                      className="fill-sky-500 dark:fill-sky-400"
                    />
                  </g>
                );
              }
              // Lost packet marker near top of RTT chart
              const yLost = rttPlotTop + 8;
              return (
                <g key={`lost-${s.seq}`}>
                  <line
                    x1={x}
                    y1={rttPlotTop}
                    x2={x}
                    y2={rttPlotTop + rttPlotH}
                    className="stroke-rose-500/20"
                    strokeWidth="1"
                  />
                  <path
                    d={`M ${x - 3.5} ${yLost - 3.5} L ${x + 3.5} ${yLost + 3.5} M ${x + 3.5} ${yLost - 3.5} L ${x - 3.5} ${yLost + 3.5}`}
                    className="stroke-rose-600 dark:stroke-rose-400"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {/* Sliding Window Packet Loss Strip */}
            {showLossStrip && (
              <g>
                {[0, 50, 100].map((pct) => {
                  const y = yForLoss(pct);
                  return (
                    <g key={`loss-tick-${pct}`}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={padLeft + plotW}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeWidth="1"
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}
                {lossPath.area && (
                  <path
                    d={lossPath.area}
                    className="fill-rose-500/15 dark:fill-rose-400/15"
                  />
                )}
                {lossPath.line && (
                  <path
                    d={lossPath.line}
                    fill="none"
                    className="stroke-rose-600 dark:stroke-rose-400"
                    strokeWidth="1.75"
                    strokeLinejoin="round"
                  />
                )}
              </g>
            )}

            {/* X-axis seq labels */}
            {visibleSamples.length > 0 && (
              <>
                <text
                  x={padLeft}
                  y={height - 6}
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  #{visibleSamples[0].seq}
                </text>
                <text
                  x={padLeft + plotW / 2}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  #{visibleSamples[Math.floor(visibleSamples.length / 2)].seq}
                </text>
                <text
                  x={padLeft + plotW}
                  y={height - 6}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  #{visibleSamples[visibleSamples.length - 1].seq}
                </text>
              </>
            )}

            {/* Crosshair vertical line */}
            {hoveredX !== null && (
              <line
                x1={hoveredX}
                y1={rttPlotTop}
                x2={hoveredX}
                y2={showLossStrip ? lossPlotTop + lossPlotH : rttPlotTop + rttPlotH}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}
          </svg>
        </div>
      )}
    </section>
  );
};
