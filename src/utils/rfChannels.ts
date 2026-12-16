export interface WifiChannelSpec {
  channel: number;
  centerMhz: number;
  lowMhz: number;
  highMhz: number;
  suggestedNrfRange: string;
  suggestedNrfLow: number;
  suggestedNrfHigh: number;
}

export const WIFI_CHANNELS_24GHZ: WifiChannelSpec[] = Array.from({ length: 13 }, (_, idx) => {
  const channel = idx + 1;
  const centerMhz = 2412 + idx * 5;
  const lowMhz = centerMhz - 11;
  const highMhz = centerMhz + 11;
  const nrfLow = Math.max(0, centerMhz - 2400 - 10);
  const nrfHigh = Math.min(125, centerMhz - 2400 + 10);
  return {
    channel,
    centerMhz,
    lowMhz,
    highMhz,
    suggestedNrfRange: `${nrfLow}..${nrfHigh}`,
    suggestedNrfLow: nrfLow,
    suggestedNrfHigh: nrfHigh,
  };
});

export function getWifiChannelSpec(channel: number): WifiChannelSpec {
  return (
    WIFI_CHANNELS_24GHZ.find((c) => c.channel === channel) ??
    WIFI_CHANNELS_24GHZ[5]
  );
}

/**
 * Parses an nRF24L01+ channel string such as "27..47", "37", or "27-47"
 * into [minCh, maxCh] in 0..125 (2400..2525 MHz).
 */
export function parseNrfRange(rangeStr: string): [number, number] {
  const cleaned = rangeStr.trim();
  const match = cleaned.match(/^(\d{1,3})\s*(?:\.\.|-|a|to|,)\s*(\d{1,3})$/i);
  if (match) {
    const a = Math.max(0, Math.min(125, Number(match[1])));
    const b = Math.max(0, Math.min(125, Number(match[2])));
    return [Math.min(a, b), Math.max(a, b)];
  }
  const single = cleaned.match(/(\d{1,3})/);
  if (single) {
    const ch = Math.max(0, Math.min(125, Number(single[1])));
    return [ch, ch];
  }
  return [27, 47];
}

export function computeChannelOverlapPct(wifiChannel: number, nrfRange: string): number {
  const spec = getWifiChannelSpec(wifiChannel);
  const [nrfLowCh, nrfHighCh] = parseNrfRange(nrfRange);
  const nrfLowMhz = 2400 + nrfLowCh;
  const nrfHighMhz = 2400 + nrfHighCh + 1;
  const overlapLow = Math.max(spec.lowMhz, nrfLowMhz);
  const overlapHigh = Math.min(spec.highMhz, nrfHighMhz);
  if (overlapHigh <= overlapLow) return 0;
  const wifiSpan = spec.highMhz - spec.lowMhz;
  return Math.min(100, Math.round(((overlapHigh - overlapLow) / wifiSpan) * 100));
}
