import React from 'react';
import { PhaseSummary } from '../core/rfTypes';

interface ComparisonCardsProps {
  baseline: PhaseSummary;
  interference: PhaseSummary;
}

function fmtMs(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(1)}`;
}

export const ComparisonCards: React.FC<ComparisonCardsProps> = ({ baseline, interference }) => {
  const hasBothRtt = baseline.avgRttMs !== null && interference.avgRttMs !== null;
  const rttDeltaMs = hasBothRtt ? interference.avgRttMs! - baseline.avgRttMs! : null;
  const rttRatio =
    hasBothRtt && baseline.avgRttMs! > 0
      ? interference.avgRttMs! / baseline.avgRttMs!
      : null;

  const hasBothLoss = baseline.total > 0 && interference.total > 0;
  const lossDeltaPp = hasBothLoss ? interference.lossPct - baseline.lossPct : null;

  return (
    <section id="comparacao" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Comparação entre Fases do Experimento
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Resumo comparativo direto: média de RTT, RTT máximo, % de perda e pps
          </p>
        </div>

        {(rttDeltaMs !== null || lossDeltaPp !== null) && (
          <div className="font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-3">
            {rttDeltaMs !== null && (
              <span>
                Δ RTT médio:{' '}
                <strong
                  className={
                    rttDeltaMs > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }
                >
                  {rttDeltaMs >= 0 ? '+' : ''}
                  {rttDeltaMs.toFixed(1)} ms
                </strong>
                {rttRatio !== null && rttRatio >= 1.1 ? ` (${rttRatio.toFixed(1)}×)` : ''}
              </span>
            )}
            {lossDeltaPp !== null && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span>
                  Δ Perda:{' '}
                  <strong
                    className={
                      lossDeltaPp > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }
                  >
                    {lossDeltaPp >= 0 ? '+' : ''}
                    {lossDeltaPp.toFixed(1)} pp
                  </strong>
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Baseline Card */}
        <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                SEM INTERFERÊNCIA (Baseline)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                ● Canal limpo · {baseline.okCount}/{baseline.total} pacotes recebidos
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
              {baseline.total > 0 ? `${baseline.total} amostras` : 'Sem amostras'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">RTT Médio</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                {fmtMs(baseline.avgRttMs)}
                <span className="text-xs font-normal text-slate-400 ml-1">ms</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">RTT Máximo</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                {fmtMs(baseline.maxRttMs)}
                <span className="text-xs font-normal text-slate-400 ml-1">ms</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Perda</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {baseline.total > 0 ? baseline.lossPct.toFixed(1) : '—'}
                <span className="text-xs font-normal text-slate-400 ml-1">%</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Taxa Útil</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                {baseline.total > 0 ? baseline.packetsPerSec.toFixed(1) : '—'}
                <span className="text-xs font-normal text-slate-400 ml-1">pps</span>
              </div>
            </div>
          </div>
        </article>

        {/* Active Interference Card */}
        <article className="bg-white dark:bg-slate-900 border border-amber-300/80 dark:border-amber-700/60 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                COM INTERFERÊNCIA (Ativo)
              </h3>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                ▲ nRF24L01+ ativo · {interference.okCount}/{interference.total} pacotes recebidos
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-amber-700 dark:text-amber-400 font-semibold">
              {interference.total > 0 ? `${interference.total} amostras` : 'Sem amostras'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">RTT Médio</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                {fmtMs(interference.avgRttMs)}
                <span className="text-xs font-normal text-slate-400 ml-1">ms</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">RTT Máximo</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                {fmtMs(interference.maxRttMs)}
                <span className="text-xs font-normal text-slate-400 ml-1">ms</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Perda</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-rose-600 dark:text-rose-400">
                {interference.total > 0 ? interference.lossPct.toFixed(1) : '—'}
                <span className="text-xs font-normal text-slate-400 ml-1">%</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Taxa Útil</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                {interference.total > 0 ? interference.packetsPerSec.toFixed(1) : '—'}
                <span className="text-xs font-normal text-slate-400 ml-1">pps</span>
              </div>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
};
