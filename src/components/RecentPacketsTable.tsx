import React from 'react';
import { ProbeSample } from '../core/rfTypes';

interface RecentPacketsTableProps {
  samples: ProbeSample[];
}

export const RecentPacketsTable: React.FC<RecentPacketsTableProps> = ({ samples }) => {
  const recent = samples.slice(-10).reverse();

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Registo Recente de Sondagens
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Últimas 10 amostras enviadas ao ESP32 · Registo integral exportado no CSV
          </p>
        </div>
        <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
          Total: {samples.length}
        </span>
      </div>

      {recent.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          A aguardar início das sondagens ao ESP32.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-medium">seq</th>
                <th className="py-2 px-3 font-medium">hora</th>
                <th className="py-2 px-3 font-medium">fase</th>
                <th className="py-2 px-3 font-medium">ch / tx</th>
                <th className="py-2 px-3 font-medium">modo</th>
                <th className="py-2 px-3 font-medium">status</th>
                <th className="py-2 px-3 font-medium text-right">rtt (ms)</th>
                <th className="py-2 px-3 font-medium text-right">perda janela</th>
                <th className="py-2 pl-3 font-medium text-right">rx_esp32</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {recent.map((s) => (
                <tr key={s.seq} className="text-slate-700 dark:text-slate-300">
                  <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                    #{s.seq}
                  </td>
                  <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                    {s.timestampIso.slice(11, 23)}
                  </td>
                  <td
                    className={`py-2 px-3 whitespace-nowrap ${
                      s.phase === 'COM_INTERFERENCIA'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {s.stageLabel || (s.phase === 'COM_INTERFERENCIA' ? 'COM INTERF.' : 'BASELINE')}
                  </td>
                  <td className="py-2 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    ch{s.wifiChannel} ·{' '}
                    {s.txPowerLabel ?? (s.txPowerDbm !== null ? `${s.txPowerDbm} dBm` : '—')}
                  </td>
                  <td className="py-2 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {s.interfererMode}
                  </td>
                  <td
                    className={`py-2 px-3 font-semibold ${
                      s.status === 'OK'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : s.status === 'reassociando'
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {s.status}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {s.rttMs !== null ? s.rttMs.toFixed(2) : '—'}
                  </td>
                  <td className="py-2 px-3 text-right">{s.windowLossPct.toFixed(1)}%</td>
                  <td className="py-2 pl-3 text-right text-slate-500 dark:text-slate-400">
                    {s.rxCountEsp32 !== null ? s.rxCountEsp32 : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
