import { Esp32InfoResult, PacketStatus, ProbeConfig } from './rfTypes';

export interface PingResult {
  status: PacketStatus;
  rttMs: number | null;
  rxCountEsp32: number | null;
  esp32RssiDbm: number | null;
  payloadBytes: number;
  errorDetail: string | null;
}

export function buildBaseUrl(config: Pick<ProbeConfig, 'ip' | 'port'>): string {
  const cleanIp = config.ip.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const portPart = config.port && config.port !== 80 ? `:${config.port}` : '';
  return `http://${cleanIp}${portPart}`;
}

export function buildPingUrl(config: ProbeConfig, seq: number, t0: number): string {
  const base = buildBaseUrl(config);
  const pathPart = config.endpoint.startsWith('/') ? config.endpoint : `/${config.endpoint}`;
  const sep = pathPart.includes('?') ? '&' : '?';
  return `${base}${pathPart}${sep}seq=${seq}&t0=${Math.round(t0)}`;
}

function extractRxCount(parsed: Record<string, unknown>): number | null {
  const raw =
    parsed.rx_count ?? parsed.rx_count_esp32 ?? parsed.rxCount ?? parsed.rx_packets;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) {
    return Number(raw);
  }
  return null;
}

function extractRssiDbm(parsed: Record<string, unknown>): number | null {
  const raw = parsed.rssi ?? parsed.rssi_dbm ?? parsed.sta_rssi ?? parsed.rssiDbm;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw < 0 && raw >= -120) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    if (Number.isFinite(n) && n < 0 && n >= -120) return n;
  }
  return null;
}

export async function pingEsp32(
  config: ProbeConfig,
  seq: number,
  t0Ms: number
): Promise<PingResult> {
  const url = buildPingUrl(config, seq, t0Ms);
  const reqBytes = new TextEncoder().encode(`GET ${url}`).length;
  const controller = new AbortController();
  const timeoutHandle = globalThis.setTimeout(() => controller.abort(), config.timeoutMs);
  const perfStart = performance.now();

  try {
    const response = await fetch(url, {
      method: 'GET',
      mode: config.httpMode === 'no-cors' ? 'no-cors' : 'cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    globalThis.clearTimeout(timeoutHandle);
    const rttMs = Number((performance.now() - perfStart).toFixed(2));

    if (config.httpMode === 'no-cors') {
      return {
        status: 'OK',
        rttMs,
        rxCountEsp32: null,
        esp32RssiDbm: null,
        payloadBytes: reqBytes + 64,
        errorDetail: null,
      };
    }

    if (!response.ok) {
      return {
        status: 'ERRO',
        rttMs: null,
        rxCountEsp32: null,
        esp32RssiDbm: null,
        payloadBytes: 0,
        errorDetail: `HTTP ${response.status} em ${config.ip}`,
      };
    }

    const text = await response.text();
    const respBytes = new TextEncoder().encode(text).length;
    let seqMatches = true;
    let rxCountEsp32: number | null = null;
    let esp32RssiDbm: number | null = null;

    if (text.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (parsed.seq !== undefined && Number(parsed.seq) !== seq) {
          seqMatches = false;
        }
        rxCountEsp32 = extractRxCount(parsed);
        esp32RssiDbm = extractRssiDbm(parsed);
      } catch {
        // Non-JSON payload still valid if HTTP 200
      }
    }

    if (!seqMatches) {
      return {
        status: 'ERRO',
        rttMs: null,
        rxCountEsp32,
        esp32RssiDbm,
        payloadBytes: 0,
        errorDetail: `Sequência divergente na resposta do ESP32 (esperado seq=${seq}).`,
      };
    }

    return {
      status: 'OK',
      rttMs,
      rxCountEsp32,
      esp32RssiDbm,
      payloadBytes: reqBytes + respBytes,
      errorDetail: null,
    };
  } catch (err) {
    globalThis.clearTimeout(timeoutHandle);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    if (isAbort) {
      return {
        status: 'TIMEOUT',
        rttMs: null,
        rxCountEsp32: null,
        esp32RssiDbm: null,
        payloadBytes: 0,
        errorDetail: null,
      };
    }

    const isHttpsPage =
      typeof window !== 'undefined' && window.location.protocol === 'https:';
    return {
      status: 'ERRO',
      rttMs: null,
      rxCountEsp32: null,
      esp32RssiDbm: null,
      payloadBytes: 0,
      errorDetail: isHttpsPage
        ? 'Pedido bloqueado ou inacessível a partir de HTTPS (Mixed Content). Abra a aplicação por HTTP na rede local ou use o APK instalado.'
        : `Falha de rede ao contactar ${buildBaseUrl(config)}${config.endpoint}. Verifique ligação Wi-Fi ao SoftAP do ESP32 e cabeçalhos CORS.`,
    };
  }
}

export async function checkEsp32Info(config: ProbeConfig): Promise<Esp32InfoResult> {
  const url = `${buildBaseUrl(config)}/info`;
  const controller = new AbortController();
  const timeoutHandle = globalThis.setTimeout(
    () => controller.abort(),
    Math.max(800, config.timeoutMs)
  );
  const perfStart = performance.now();

  try {
    const response = await fetch(url, {
      method: 'GET',
      mode: config.httpMode === 'no-cors' ? 'no-cors' : 'cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    globalThis.clearTimeout(timeoutHandle);
    const rttMs = Number((performance.now() - perfStart).toFixed(2));

    if (config.httpMode === 'no-cors') {
      return {
        ok: true,
        rttMs,
        rawText: 'Resposta opaca recebida em modo no-cors.',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        rttMs,
        errorMessage: `HTTP ${response.status} em /info`,
      };
    }

    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return {
        ok: true,
        rttMs,
        channel: typeof parsed.channel === 'number' ? parsed.channel : undefined,
        stations: typeof parsed.stations === 'number' ? parsed.stations : undefined,
        rxCount: extractRxCount(parsed) ?? undefined,
        rssiDbm: extractRssiDbm(parsed) ?? undefined,
        uptimeMs: typeof parsed.uptime_ms === 'number' ? parsed.uptime_ms : undefined,
        rawText: text,
      };
    } catch {
      return {
        ok: true,
        rttMs,
        rawText: text,
      };
    }
  } catch (err) {
    globalThis.clearTimeout(timeoutHandle);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const isHttpsPage =
      typeof window !== 'undefined' && window.location.protocol === 'https:';

    return {
      ok: false,
      rttMs: null,
      errorMessage: isAbort
        ? 'Timeout ao consultar /info do ESP32.'
        : isHttpsPage
          ? 'Bloqueado por HTTPS (Mixed Content) ou ESP32 fora de alcance.'
          : `Não foi possível alcançar ${url}.`,
    };
  }
}
