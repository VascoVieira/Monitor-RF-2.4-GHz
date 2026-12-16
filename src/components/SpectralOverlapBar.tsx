import React from 'react';
import {
  computeChannelOverlapPct,
  getWifiChannelSpec,
  parseNrfRange,
} from '../utils/rfChannels';

interface SpectralOverlapBarProps {
  wifiChannel: number;
  nrfRange: string;
}

export const SpectralOverlapBar: React.FC<SpectralOverlapBarProps> = ({
  wifiChannel,
  nrfRange,
}) => {
  const spec = getWifiChannelSpec(wifiChannel);
  const [nrfLowCh, nrfHighCh] = parseNrfRange(nrfRange);
  const overlapPct = computeChannelOverlapPct(wifiChannel, nrfRange);

  // Spectrum span: 2400 MHz to 2485 MHz
  const minMhz = 2400;
  const maxMhz = 2485;
  const toPct = (mhz: number) =>
    Math.max(0, Math.min(100, ((mhz - minMhz) / (maxMhz - minMhz)) * 100));

  const wifiLeft = toPct(spec.lowMhz);
  const wifiRight = toPct(spec.highMhz);
  const nrfLeft = toPct(2400 + nrfLowCh);
  const nrfRight = toPct(2400 + nrfHighCh + 1);

  return (
    <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
        <span className="font-medium text-slate-700 dark:text-slate-300">
          Sobreposição Espectral 2,4 GHz
        </span>
        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
          Canal Wi-Fi {spec.channel} ({spec.centerMhz} MHz) · nRF24 {2400 + nrfLowCh}–{2400 + nrfHighCh} MHz ·{' '}
          <strong
            className={
              overlapPct >= 40
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-700 dark:text-slate-200'
            }
          >
            {overlapPct}% sobreposição
          </strong>
        </span>
      </div>

      <div className="relative h-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded overflow-hidden">
        {/* Wi-Fi 22 MHz Channel Band */}
        <div
          className="absolute top-1 bottom-3 bg-cyan-500/25 border border-cyan-600/60 dark:border-cyan-400/60 rounded-xs"
          style={{ left: `${wifiLeft}%`, width: `${Math.max(2, wifiRight - wifiLeft)}%` }}
          title={`Wi-Fi Canal ${spec.channel}: ${spec.lowMhz}–${spec.highMhz} MHz`}
        />
        {/* nRF24L01+ Sweep Band */}
        <div
          className="absolute top-3 bottom-1 bg-amber-500/35 border border-amber-600/70 dark:border-amber-400/70 rounded-xs"
          style={{ left: `${nrfLeft}%`, width: `${Math.max(1.5, nrfRight - nrfLeft)}%` }}
          title={`nRF24L01+ canais ${nrfLowCh}..${nrfHighCh}`}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500 mt-1.5">
        <span>2400 MHz (ch 0)</span>
        <span>2437 MHz (Wi-Fi ch 6)</span>
        <span>2484 MHz (ch 84)</span>
      </div>
    </div>
  );
};
