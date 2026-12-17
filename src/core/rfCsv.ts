import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { ProbeSample } from './rfTypes';

function csvEscape(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(samples: ProbeSample[]): string {
  const header = [
    'timestamp_iso',
    'seq',
    'fase_experimento',
    'canal_wifi',
    'tx_power_dbm',
    'modo_interferidor',
    'rtt_ms',
    'status',
    'perda_janela_pct',
    'rssi_dbm',
    'rx_count_esp32',
  ].join(',');

  const rows = samples.map((s) =>
    [
      csvEscape(s.timestampIso),
      s.seq,
      s.phase,
      s.wifiChannel,
      s.txPowerDbm !== null ? s.txPowerDbm : '',
      csvEscape(s.interfererMode),
      s.rttMs !== null ? s.rttMs.toFixed(2) : '',
      s.status,
      s.windowLossPct.toFixed(2),
      s.rssiDbm !== null ? s.rssiDbm : '',
      s.rxCountEsp32 !== null ? s.rxCountEsp32 : '',
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export async function downloadCsvFile(
  samples: ProbeSample[],
  wifiChannel: number
): Promise<void> {
  const csv = buildCsvContent(samples);
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `rf_24ghz_ch${wifiChannel}_${stamp}.csv`;

  if (Capacitor.isNativePlatform()) {
    try {
      const writeRes = await Filesystem.writeFile({
        path: filename,
        data: csv,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: filename,
        text: 'Registo CSV — Monitor RF 2,4 GHz',
        url: writeRes.uri,
        dialogTitle: 'Guardar ou partilhar CSV',
      });
      return;
    } catch {
      // Fallback to Documents directory if Share sheet is unavailable
      try {
        await Filesystem.writeFile({
          path: filename,
          data: csv,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
        });
        return;
      } catch {
        // Fall through to standard browser blob fallback
      }
    }
  }

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
