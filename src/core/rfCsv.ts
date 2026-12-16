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
      csvEscape(s.interfererMode),
      s.rttMs !== null ? s.rttMs.toFixed(2) : '',
      s.status,
      s.windowLossPct.toFixed(2),
      s.rssiDbm,
      s.rxCountEsp32 !== null ? s.rxCountEsp32 : '',
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function downloadCsvFile(samples: ProbeSample[], wifiChannel: number): void {
  const csv = buildCsvContent(samples);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `rf_24ghz_ch${wifiChannel}_${stamp}.csv`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
