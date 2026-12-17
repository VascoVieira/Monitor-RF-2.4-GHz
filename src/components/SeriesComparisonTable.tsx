import React from 'react';
import { Download } from 'lucide-react';
import { SeriesStageSummary } from '../core/rfTypes';

interface SeriesComparisonTableProps {
  stages: SeriesStageSummary[];
  onExportCsv: () => void;
}

export const SeriesComparisonTable: React.FC<SeriesComparisonTableProps> = ({
  stages,
  onExportCsv,
}) => {
  const baseline = stages.find(
    (st) => st.stepIndex === 0 || st.phase === 'SEM_INTERFERENCIA'
  );
  const interferenceStages = stages.filter((st) => st !== baseline);

  return (
    <section
      id="tabela-serie"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Tabela Comparativa da Série (Baseline Único vs. Etapas)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Comparação direta de cada etapa de interferência face ao mesmo Baseline inicial
          </p>
        </div>

        <button
          type="button"
          onClick={onExportCsv}
          disabled={stages.length === 0}
          className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Exportar CSV Único</span>
        </button>
      </div>

      {stages.length === 0 ? (
        <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          Inicie a série para recolher o Baseline inicial e preencher a comparação por etapa.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-sans font-medium whitespace-nowrap">Etapa / Etiqueta</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Amostras</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">RTT Médio</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">RTT P95</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">RTT Máx.</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Jitter</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Perda</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Taxa Útil</th>
                <th className="py-2.5 pl-3 font-sans font-medium text-right whitespace-nowrap">
                  Δ vs. Baseline
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {baseline && (
                <tr className="bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-900 dark:text-slate-100">
                  <td className="py-3 pr-4 font-sans whitespace-nowrap">
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                      ● {baseline.stageLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Referência sem interferência
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right">{baseline.summary.total}</td>
                  <td className="py-3 px-3 text-right font-semibold">
                    {baseline.summary.avgRttMs !== null
                      ? `${baseline.summary.avgRttMs.toFixed(1)} ms`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {baseline.summary.p95RttMs !== null
                      ? `${baseline.summary.p95RttMs.toFixed(1)} ms`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {baseline.summary.maxRttMs !== null
                      ? `${baseline.summary.maxRttMs.toFixed(1)} ms`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {baseline.summary.jitterMs !== null
                      ? `${baseline.summary.jitterMs.toFixed(1)} ms`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {baseline.summary.lossPct.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3 text-right">
                    {baseline.summary.packetsPerSec.toFixed(1)} pps
                  </td>
                  <td className="py-3 pl-3 text-right font-sans text-xs text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
                    Base 0
                  </td>
                </tr>
              )}

              {interferenceStages.map((stage) => {
                const baseAvg = baseline?.summary.avgRttMs ?? null;
                const stageAvg = stage.summary.avgRttMs;
                const deltaRtt =
                  baseAvg !== null && stageAvg !== null ? stageAvg - baseAvg : null;
                const deltaLoss = baseline
                  ? stage.summary.lossPct - baseline.summary.lossPct
                  : null;

                const degraded =
                  (deltaRtt !== null && deltaRtt > 1.5) ||
                  (deltaLoss !== null && deltaLoss > 1.0);

                return (
                  <tr
                    key={`${stage.stepIndex}-${stage.stageLabel}`}
                    className="text-slate-800 dark:text-slate-200"
                  >
                    <td className="py-3 pr-4 font-sans whitespace-nowrap">
                      <div className="font-semibold text-amber-800 dark:text-amber-300">
                        {stage.stageLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Com interferência · {stage.summary.okCount}/{stage.summary.total} OK
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">{stage.summary.total}</td>
                    <td className="py-3 px-3 text-right font-semibold">
                      {stageAvg !== null ? `${stageAvg.toFixed(1)} ms` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {stage.summary.p95RttMs !== null
                        ? `${stage.summary.p95RttMs.toFixed(1)} ms`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {stage.summary.maxRttMs !== null
                        ? `${stage.summary.maxRttMs.toFixed(1)} ms`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {stage.summary.jitterMs !== null
                        ? `${stage.summary.jitterMs.toFixed(1)} ms`
                        : '—'}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-semibold ${
                        stage.summary.lossPct >= 10
                          ? 'text-rose-600 dark:text-rose-400'
                          : stage.summary.lossPct > 2
                            ? 'text-amber-700 dark:text-amber-400'
                            : ''
                      }`}
                    >
                      {stage.summary.lossPct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right">
                      {stage.summary.packetsPerSec.toFixed(1)} pps
                    </td>
                    <td
                      className={`py-3 pl-3 text-right text-xs whitespace-nowrap ${
                        degraded
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {baseline ? (
                        <>
                          <span>
                            {deltaRtt !== null
                              ? `${deltaRtt >= 0 ? '+' : ''}${deltaRtt.toFixed(1)} ms`
                              : '—'}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {deltaLoss !== null
                              ? `${deltaLoss >= 0 ? '+' : ''}${deltaLoss.toFixed(1)}%`
                              : '—'}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
