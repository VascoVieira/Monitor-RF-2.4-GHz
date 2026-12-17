import { Capacitor, registerPlugin } from '@capacitor/core';

export type WifiBand = '2.4 GHz' | '5 GHz' | '6 GHz' | 'Outra';

export interface ScannedWifiNetwork {
  ssid: string;
  hidden: boolean;
  bssid: string;
  frequencyMhz: number;
  channel: number | null;
  band: WifiBand;
  rssiDbm: number;
  bandwidthMhz: number | null;
  isConnected: boolean;
}

export interface WifiScanResponse {
  supported: boolean;
  permissionDenied?: boolean;
  locationDisabled?: boolean;
  wifiDisabled?: boolean;
  scanThrottled?: boolean;
  scannedAtMs: number;
  networks: ScannedWifiNetwork[];
  errorMessage?: string;
}

interface WifiScannerPluginInterface {
  scanNetworks(): Promise<WifiScanResponse>;
}

const WifiScannerNative = registerPlugin<WifiScannerPluginInterface>('WifiScanner');

export function frequencyToWifiChannel(freqMhz: number): number | null {
  if (freqMhz === 2484) return 14;
  if (freqMhz >= 2412 && freqMhz <= 2472) {
    return Math.round((freqMhz - 2407) / 5);
  }
  if (freqMhz >= 5005 && freqMhz <= 5895) {
    return Math.round((freqMhz - 5000) / 5);
  }
  if (freqMhz === 5935) return 2;
  if (freqMhz >= 5955 && freqMhz <= 7115) {
    return Math.round((freqMhz - 5950) / 5);
  }
  return null;
}

export function frequencyToWifiBand(freqMhz: number): WifiBand {
  if (freqMhz >= 2400 && freqMhz <= 2500) return '2.4 GHz';
  if (freqMhz >= 4900 && freqMhz <= 5900) return '5 GHz';
  if (freqMhz >= 5925 && freqMhz <= 7125) return '6 GHz';
  return 'Outra';
}

export async function scanNearbyWifiNetworks(): Promise<WifiScanResponse> {
  if (!Capacitor.isNativePlatform()) {
    return {
      supported: false,
      scannedAtMs: Date.now(),
      networks: [],
      errorMessage:
        'A listagem das redes Wi-Fi próximas (SSID, canal e banda) só está disponível no APK Android instalado. Os navegadores web bloqueiam a leitura das redes Wi-Fi envolventes por motivos de privacidade.',
    };
  }

  try {
    const raw = await WifiScannerNative.scanNetworks();
    const list: ScannedWifiNetwork[] = Array.isArray(raw.networks)
      ? raw.networks.map((item) => {
          const freq = Number(item.frequencyMhz) || 0;
          const computedChannel =
            typeof item.channel === 'number' && Number.isFinite(item.channel)
              ? item.channel
              : frequencyToWifiChannel(freq);
          const computedBand = item.band || frequencyToWifiBand(freq);
          return {
            ssid: String(item.ssid || '(Rede oculta)'),
            hidden: Boolean(item.hidden),
            bssid: String(item.bssid || ''),
            frequencyMhz: freq,
            channel: computedChannel,
            band: computedBand,
            rssiDbm: Number(item.rssiDbm) || -100,
            bandwidthMhz:
              typeof item.bandwidthMhz === 'number' && Number.isFinite(item.bandwidthMhz)
                ? item.bandwidthMhz
                : null,
            isConnected: Boolean(item.isConnected),
          };
        })
      : [];

    list.sort((a, b) => b.rssiDbm - a.rssiDbm);

    return {
      supported: Boolean(raw.supported),
      permissionDenied: Boolean(raw.permissionDenied),
      locationDisabled: Boolean(raw.locationDisabled),
      wifiDisabled: Boolean(raw.wifiDisabled),
      scanThrottled: Boolean(raw.scanThrottled),
      scannedAtMs: raw.scannedAtMs || Date.now(),
      networks: list,
      errorMessage: raw.errorMessage,
    };
  } catch (err) {
    return {
      supported: false,
      scannedAtMs: Date.now(),
      networks: [],
      errorMessage:
        err instanceof Error
          ? `Não foi possível ler as redes Wi-Fi do dispositivo: ${err.message}`
          : 'Não foi possível ler as redes Wi-Fi do dispositivo.',
    };
  }
}
