import React from 'react';
import { LiveMetrics, PhaseSummary, ProbeConfig } from '../core/rfTypes';
import { DualArcGauge } from './ModernGauge';
import { SignalStrengthMeter } from './SignalStrengthMeter';

interface GaugesDashboardProps {
  liveMetrics: LiveMetrics;
  baseline: PhaseSummary;
  interference: PhaseSummary;
  config: ProbeConfig;
  rssiDbm: number;
  rssiSource: 'esp32-ping' | 'esp32-info' | 'manual';
  wifiChannel: number;
  centerMhz: number;
  onManualRssiChange: (nextDbm: number) => void;
}

interface ComparisonRow {
  label: string;
  unit: string;
  baseVal: number | null;
  interfVal: number | null;
  decimals?: number;
  polarity: 'lower-is-better' | 'higher-is-better';
}

export const GaugesDashboard: React.FC<GaugesDashboardProps> = ({
  liveMetrics,
  baseline,
  interference,
  config,
  rssiDbm,
  rssiSource,
  wifiChannel,
  centerMhz,
  onManualRssiChange,
}) => {
  const theoreticalMaxPps = Math.max(5, Math.round(1000 / Math.max(50, config.intervalMs)));

  const rttAvgMaxScale = Math.max(
    100,
    Math.ceil(
      Math.max(baseline.avgRttMs ?? 0, interference.avgRttMs ?? 0, 50) * 1.35 / 50
    ) * 50
  );

  const rttPeakMaxScale = Math.max(
    config.timeoutMs,
    Math.ceil(
      Math.max(baseline.maxRttMs ?? 0, interference.maxRttMs ?? 0, 100) * 1.2 / 50
    ) * 50
  );

  const jitterMaxScale = Math.max(
    40,
    Math.ceil(
      Math.max(baseline.jitterMs ?? 0, interference.jitterMs ?? 0, 20) * 1.4 / 10
    ) * 10
  );

  const baselineDeliveryPct = baseline.total > 0 ? 100 - baseline.lossPct : null;
  const interferenceDeliveryPct = interference.total > 0 ? 100 - interference.lossPct : null;

  const rows: ComparisonRow[] = [
    {
      label: 'RTT Médio',
      unit: 'ms',
      baseVal: baseline.avgRttMs,
      interfVal: interference.avgRttMs,
      decimals: 1,
      polarity: 'lower-is-better',
    },
    {
      label: 'RTT Mínimo',
      unit: 'ms',
      baseVal: baseline.minRttMs,
      interfVal: interference.minRttMs,
      decimals: 1,
      polarity: 'lower-is-better',
    },
    {
      label: 'RTT P95',
      unit: 'ms',
      baseVal: baseline.p95RttMs,
      interfVal: interference.p95RttMs,
      decimals: 1,
      polarity: 'lower-is-better',
    },
    {
      label: 'RTT Máximo (Pico)',
      unit: 'ms',
      baseVal: baseline.maxRttMs,
      interfVal: interference.maxRttMs,
      decimals: 1,
      polarity: 'lower-is-better',
    },
    {
      label: 'Jitter Médio',
      unit: 'ms',
      baseVal: baseline.jitterMs,
      interfVal: interference.jitterMs,
      decimals: 1,
      polarity: 'lower-is-better',
    },
    {
      label: 'Perda de Pacotes',
      unit: '%',
      baseVal: baseline.total > 0 ? baseline.lossPct : null,
      interfVal: interference.total > 0 ? interference.lossPct : null,
      decimals: 1,
      polarity: 'lower-is-better',
    },
    {
      label: 'Taxa de Entrega OK',
      unit: '%',
      baseVal: baselineDeliveryPct,
      interfVal: interferenceDeliveryPct,
      decimals: 1,
      polarity: 'higher-is-better',
    },
    {
      label: 'Taxa Útil',
      unit: 'pps',
      baseVal: baseline.total > 0 ? baseline.packetsPerSec : null,
      interfVal: interference.total > 0 ? interference.packetsPerSec : null,
      decimals: 1,
      polarity: 'higher-is-better',
    },
  ];

  const hasAnySamples = baseline.total > 0 || interference.total > 0;

  return (
    <div className="space-y-6">
      {/* Header & Guidance Banner when one phase is missing */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Dashboard Comparativo em Gauges
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Arco interno: <strong>SEM INTERFERÊNCIA (Baseline)</strong> · Arco externo: <strong>COM INTERFERÊNCIA (Ativo)</strong>
          </p>
        </div>

        <div className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-3">
          <span>
            Baseline: <strong>{baseline.total}</strong> pct
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span>
            Interferência: <strong>{interference.total}</strong> pct
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span>
            Débito atual: <strong>{liveMetrics.goodputKbps.toFixed(1)} kbps</strong>
          </span>
        </div>
      </div>

      {/* Signal Strength RF S-Meter */}
      <SignalStrengthMeter
        rssiDbm={rssiDbm}
        source={rssiSource}
        wifiChannel={wifiChannel}
        centerMhz={centerMhz}
        onManualChange={onManualRssiChange}
      />

      {!hasAnySamples && (
        <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 text-xs text-slate-600 dark:text-slate-400 text-center">
          Sem medições recolhidas ainda. Prima <strong>Iniciar Guiado</strong> no painel superior, recolha amostras em <strong>Baseline</strong> e depois avance para <strong>COM INTERFERÊNCIA</strong> para preencher os gauges comparativos.
        </div>
      )}

      {/* 6 Modern Dual-Arc Gauges Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <DualArcGauge
          title="RTT Médio"
          subtitle="Latência média de ida e volta"
          unit="ms"
          baselineValue={baseline.avgRttMs}
          interferenceValue={interference.avgRttMs}
          liveValue={liveMetrics.currentRttMs}
          maxScale={rttAvgMaxScale}
          decimals={1}
          polarity="lower-is-better"
          baselineColorClass="stroke-emerald-500 dark:stroke-emerald-400"
          interferenceColorClass="stroke-amber-500 dark:stroke-amber-400"
        />

        <DualArcGauge
          title="Perda de Pacotes"
          subtitle="Percentagem de timeouts e falhas"
          unit="%"
          baselineValue={baseline.total > 0 ? baseline.lossPct : null}
          interferenceValue={interference.total > 0 ? interference.lossPct : null}
          liveValue={liveMetrics.totalSent > 0 ? liveMetrics.windowLossPct : null}
          maxScale={100}
          decimals={1}
          polarity="lower-is-better"
          baselineColorClass="stroke-emerald-500 dark:stroke-emerald-400"
          interferenceColorClass="stroke-rose-500 dark:stroke-rose-400"
        />

        <DualArcGauge
          title="Taxa Útil (Throughput)"
          subtitle={`Pacotes válidos por segundo (máx. ~${theoreticalMaxPps} pps)`}
          unit="pps"
          baselineValue={baseline.total > 0 ? baseline.packetsPerSec : null}
          interferenceValue={interference.total > 0 ? interference.packetsPerSec : null}
          liveValue={liveMetrics.packetsPerSec}
          maxScale={theoreticalMaxPps}
          decimals={1}
          polarity="higher-is-better"
          baselineColorClass="stroke-emerald-500 dark:stroke-emerald-400"
          interferenceColorClass="stroke-cyan-500 dark:stroke-cyan-400"
        />

        <DualArcGauge
          title="RTT Máximo (Pico)"
          subtitle="Pior latência registada por fase"
          unit="ms"
          baselineValue={baseline.maxRttMs}
          interferenceValue={interference.maxRttMs}
          liveValue={liveMetrics.maxRttMs}
          maxScale={rttPeakMaxScale}
          decimals={1}
          polarity="lower-is-better"
          baselineColorClass="stroke-emerald-500 dark:stroke-emerald-400"
          interferenceColorClass="stroke-amber-500 dark:stroke-amber-400"
        />

        <DualArcGauge
          title="Jitter Médio"
          subtitle="Variação média entre RTTs consecutivos"
          unit="ms"
          baselineValue={baseline.jitterMs}
          interferenceValue={interference.jitterMs}
          maxScale={jitterMaxScale}
          decimals={1}
          polarity="lower-is-better"
          baselineColorClass="stroke-emerald-500 dark:stroke-emerald-400"
          interferenceColorClass="stroke-amber-500 dark:stroke-amber-400"
        />

        <DualArcGauge
          title="Taxa de Entrega Válida"
          subtitle="Integridade do enlace (100% − perda)"
          unit="%"
          baselineValue={baselineDeliveryPct}
          interferenceValue={interferenceDeliveryPct}
          liveValue={liveMetrics.totalSent > 0 ? 100 - liveMetrics.windowLossPct : null}
          maxScale={100}
          decimals={1}
          polarity="higher-is-better"
          baselineColorClass="stroke-emerald-500 dark:stroke-emerald-400"
          interferenceColorClass="stroke-cyan-500 dark:stroke-cyan-400"
        />
      </div>

      {/* Comparative Impact Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
        <div className="mb-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Matriz Comparativa: Baseline vs. Interferência
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Diferença absoluta (Δ) e fator de degradação entre as duas fases do ensaio
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-sans font-medium">Métrica</th>
                <th className="py-2.5 px-3 font-medium text-right text-emerald-700 dark:text-emerald-400">
                  Baseline
                </th>
                <th className="py-2.5 px-3 font-medium text-right text-amber-700 dark:text-amber-400">
                  Com Interferência
                </th>
                <th className="py-2.5 px-3 font-medium text-right">Δ Diferença</th>
                <th className="py-2.5 pl-3 font-sans font-medium text-right">Impacto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {rows.map((row) => {
                const dec = row.decimals ?? 1;
                const hasBoth = row.baseVal !== null && row.interfVal !== null;
                const delta = hasBoth ? row.interfVal! - row.baseVal! : null;
                const ratio =
                  hasBoth && row.baseVal! > 0 && row.interfVal! > 0
                    ? row.interfVal! / row.baseVal!
                    : null;

                let impactText = '—';
                let impactColor = 'text-slate-500 dark:text-slate-400';

                if (delta !== null) {
                  const degraded =
                    row.polarity === 'lower-is-better' ? delta > 0.05 : delta < -0.05;
                  const improved =
                    row.polarity === 'lower-is-better' ? delta < -0.05 : delta > 0.05;

                  if (degraded) {
                    impactColor = 'text-rose-600 dark:text-rose-400 font-semibold';
                    if (row.polarity === 'lower-is-better' && ratio !== null && ratio >= 1.15) {
                      impactText = `▲ Degradado (${ratio.toFixed(1)}×)`;
                    } else if (row.polarity === 'higher-is-better' && row.baseVal! > 0) {
                      const pctDrop = ((row.baseVal! - row.interfVal!) / row.baseVal!) * 100;
                      impactText = `▼ -${pctDrop.toFixed(0)}%`;
                    } else {
                      impactText = '▲ Degradado';
                    }
                  } else if (improved) {
                    impactColor = 'text-emerald-700 dark:text-emerald-400';
                    impactText = '● Melhor';
                  } else {
                    impactText = '— Estável';
                  }
                }

                return (
                  <tr key={row.label} className="text-slate-800 dark:text-slate-200">
                    <td className="py-2.5 pr-4 font-sans font-medium text-slate-900 dark:text-slate-100">
                      {row.label}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {row.baseVal !== null ? `${row.baseVal.toFixed(dec)} ${row.unit}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {row.interfVal !== null ? `${row.interfVal.toFixed(dec)} ${row.unit}` : '—'}
                    </td>
                    <td className={`py-2.5 px-3 text-right ${impactColor}`}>
                      {delta !== null
                        ? `${delta >= 0 ? '+' : ''}${delta.toFixed(dec)} ${row.unit}`
                        : '—'}
                    </td>
                    <td className={`py-2.5 pl-3 text-right font-sans text-xs ${impactColor}`}>
                      {impactText}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
