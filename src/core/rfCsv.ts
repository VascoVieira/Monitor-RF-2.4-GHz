import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { ProbeSample } from './rfTypes';

export interface CsvExportResult {
  filename: string;
  savedToDocuments: boolean;
  shared: boolean;
  locationLabel: string;
}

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
    'etapa_teste',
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
      csvEscape(s.stageLabel),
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
): Promise<CsvExportResult> {
  const csv = buildCsvContent(samples);
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `rf_24ghz_ch${wifiChannel}_${stamp}.csv`;

  if (Capacitor.isNativePlatform()) {
    let savedToDocuments = false;
    let shared = false;

    // 1. Gravar primeiro na pasta Documents do dispositivo
    try {
      const perm = await Filesystem.checkPermissions();
      if (perm.publicStorage !== 'granted') {
        await Filesystem.requestPermissions();
      }
    } catch {
      // Android 11+ pode não exigir permissão pública para ficheiros da própria app
    }

    try {
      await Filesystem.writeFile({
        path: filename,
        data: csv,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      savedToDocuments = true;
    } catch {
      savedToDocuments = false;
    }

    // 2. Disponibilizar de seguida para partilha / transferência via cache FileProvider
    try {
      const cacheRes = await Filesystem.writeFile({
        path: filename,
        data: csv,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: filename,
        text: savedToDocuments
          ? `CSV já gravado em Documents/${filename}`
          : 'Registo CSV — Monitor RF 2,4 GHz',
        url: cacheRes.uri,
        dialogTitle: savedToDocuments
          ? 'Gravado em Documents · Transferir ou partilhar'
          : 'Guardar ou partilhar CSV',
      });
      shared = true;
    } catch {
      // Se o utilizador fechar a folha de partilha ou esta não estiver disponível,
      // o ficheiro já ficou gravado em Documents (quando savedToDocuments === true).
    }

    if (savedToDocuments || shared) {
      return {
        filename,
        savedToDocuments,
        shared,
        locationLabel: savedToDocuments
          ? `Gravado em Documents/${filename}`
          : `Partilhado (${filename})`,
      };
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

  return {
    filename,
    savedToDocuments: false,
    shared: false,
    locationLabel: `Transferido (${filename})`,
  };
}
