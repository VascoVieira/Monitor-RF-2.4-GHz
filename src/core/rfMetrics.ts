import {
  InterferencePhase,
  LiveMetrics,
  PacketStatus,
  PhaseSummary,
  ProbeSample,
  SeriesStageSummary,
} from './rfTypes';

export function summarizeSampleSlice(
  filtered: ProbeSample[],
  intervalMs: number
): PhaseSummary {
  const measurable = filtered.filter((s) => s.status !== 'reassociando');
  const total = measurable.length;
  if (total === 0) {
    return {
      total: 0,
      okCount: 0,
      timeoutCount: 0,
      errorCount: 0,
      lossPct: 0,
      avgRttMs: null,
      minRttMs: null,
      maxRttMs: null,
      p95RttMs: null,
      jitterMs: null,
      packetsPerSec: 0,
    };
  }

  let okCount = 0;
  let timeoutCount = 0;
  let errorCount = 0;
  const rtts: number[] = [];

  for (const s of measurable) {
    if (s.status === 'OK' && s.rttMs !== null) {
      okCount += 1;
      rtts.push(s.rttMs);
    } else if (s.status === 'TIMEOUT') {
      timeoutCount += 1;
    } else {
      errorCount += 1;
    }
  }

  const lossPct = ((total - okCount) / total) * 100;

  // Estimate effective active time for this phase from total sample count * interval or observed span
  const estimatedSpanSec = Math.max(intervalMs / 1000, (total * intervalMs) / 1000);
  const observedSpanSec =
    measurable.length >= 2
      ? Math.max(
          estimatedSpanSec * 0.5,
          (measurable[measurable.length - 1].timestampMs - measurable[0].timestampMs + intervalMs) /
            1000
        )
      : estimatedSpanSec;
  const packetsPerSec = okCount > 0 ? okCount / observedSpanSec : 0;

  if (rtts.length === 0) {
    return {
      total,
      okCount,
      timeoutCount,
      errorCount,
      lossPct,
      avgRttMs: null,
      minRttMs: null,
      maxRttMs: null,
      p95RttMs: null,
      jitterMs: null,
      packetsPerSec: 0,
    };
  }

  const sorted = [...rtts].sort((a, b) => a - b);
  const sum = rtts.reduce((acc, v) => acc + v, 0);
  const avgRttMs = sum / rtts.length;
  const minRttMs = sorted[0];
  const maxRttMs = sorted[sorted.length - 1];
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  const p95RttMs = sorted[p95Idx];

  let jitterSum = 0;
  for (let i = 1; i < rtts.length; i++) {
    jitterSum += Math.abs(rtts[i] - rtts[i - 1]);
  }
  const jitterMs = rtts.length > 1 ? jitterSum / (rtts.length - 1) : 0;

  return {
    total,
    okCount,
    timeoutCount,
    errorCount,
    lossPct,
    avgRttMs,
    minRttMs,
    maxRttMs,
    p95RttMs,
    jitterMs,
    packetsPerSec,
  };
}

export function computePhaseSummary(
  samples: ProbeSample[],
  phase: InterferencePhase,
  intervalMs: number
): PhaseSummary {
  return summarizeSampleSlice(
    samples.filter((s) => s.phase === phase),
    intervalMs
  );
}

export function computeSeriesStageSummaries(
  samples: ProbeSample[],
  intervalMs: number
): SeriesStageSummary[] {
  if (samples.length === 0) return [];

  const groups = new Map<
    number,
    { stepIndex: number; stageLabel: string; phase: InterferencePhase; items: ProbeSample[] }
  >();

  for (const s of samples) {
    const idx = s.stepIndex ?? (s.phase === 'SEM_INTERFERENCIA' ? 0 : 1);
    const existing = groups.get(idx);
    if (existing) {
      existing.items.push(s);
      existing.stageLabel = s.stageLabel || existing.stageLabel;
    } else {
      groups.set(idx, {
        stepIndex: idx,
        stageLabel:
          s.stageLabel || (idx === 0 ? 'Baseline' : `Etapa ${idx}`),
        phase: s.phase,
        items: [s],
      });
    }
  }

  return Array.from(groups.values())
    .sort((a, b) => a.stepIndex - b.stepIndex)
    .map((g) => ({
      stepIndex: g.stepIndex,
      stageLabel: g.stageLabel,
      phase: g.phase,
      summary: summarizeSampleSlice(g.items, intervalMs),
    }));
}

export function computeWindowLossPct(
  previousSamples: ProbeSample[],
  nextStatus: PacketStatus,
  windowSize: number
): number {
  const measurablePrev = previousSamples.filter((s) => s.status !== 'reassociando');

  if (nextStatus === 'reassociando') {
    const currentWin = measurablePrev.slice(-windowSize);
    if (currentWin.length === 0) return 0;
    let lost = 0;
    for (const s of currentWin) {
      if (s.status !== 'OK') lost += 1;
    }
    return (lost / currentWin.length) * 100;
  }

  const recent = measurablePrev.slice(-(windowSize - 1));
  const totalInWindow = recent.length + 1;
  let lost = nextStatus === 'OK' ? 0 : 1;
  for (const s of recent) {
    if (s.status !== 'OK') lost += 1;
  }
  return (lost / totalInWindow) * 100;
}

export function computeLiveMetrics(
  samples: ProbeSample[],
  intervalMs: number,
  isRunning: boolean,
  lastErrorDetail: string | null
): LiveMetrics {
  const measurable = samples.filter((s) => s.status !== 'reassociando');
  const latest = samples.length > 0 ? samples[samples.length - 1] : null;
  const totalSent = measurable.length;

  if (totalSent === 0 || !latest) {
    return {
      currentRttMs: null,
      avgRttMs: null,
      maxRttMs: null,
      minRttMs: null,
      windowLossPct: 0,
      sessionLossPct: 0,
      packetsPerSec: 0,
      goodputKbps: 0,
      totalSent: 0,
      totalReceived: 0,
      totalLost: 0,
      lastStatus: latest ? latest.status : null,
      latestRxCountEsp32: null,
      latestEsp32RssiDbm: null,
      latestEsp32Channel: latest ? latest.wifiChannel : null,
      latestEsp32TxPowerDbm: latest ? latest.txPowerDbm : null,
      latestEsp32TxPowerLabel: latest?.txPowerLabel ?? null,
      lastErrorDetail,
    };
  }

  const okSamples = measurable.filter((s) => s.status === 'OK' && s.rttMs !== null);
  const totalReceived = okSamples.length;
  const totalLost = totalSent - totalReceived;
  const sessionLossPct = (totalLost / totalSent) * 100;

  const windowLossPct = latest.windowLossPct;

  let currentRttMs: number | null = null;
  for (let i = measurable.length - 1; i >= 0; i--) {
    if (measurable[i].status === 'OK' && measurable[i].rttMs !== null) {
      currentRttMs = measurable[i].rttMs;
      break;
    }
  }

  let latestRxCountEsp32: number | null = null;
  for (let i = measurable.length - 1; i >= 0; i--) {
    if (measurable[i].rxCountEsp32 !== null) {
      latestRxCountEsp32 = measurable[i].rxCountEsp32;
      break;
    }
  }

  // Fresh RSSI arrives on every /ping response from ESP32
  let latestEsp32RssiDbm: number | null = null;
  for (let i = measurable.length - 1; i >= 0; i--) {
    if (measurable[i].status === 'OK' && measurable[i].esp32RssiDbm !== null) {
      latestEsp32RssiDbm = measurable[i].esp32RssiDbm;
      break;
    }
  }

  let latestEsp32Channel: number | null = null;
  let latestEsp32TxPowerDbm: number | null = null;
  let latestEsp32TxPowerLabel: string | null = null;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (
      latestEsp32Channel === null &&
      (samples[i].status === 'OK' || samples[i].status === 'reassociando')
    ) {
      latestEsp32Channel = samples[i].wifiChannel;
    }
    if (latestEsp32TxPowerDbm === null && samples[i].txPowerDbm !== null) {
      latestEsp32TxPowerDbm = samples[i].txPowerDbm;
      latestEsp32TxPowerLabel = samples[i].txPowerLabel ?? null;
    }
    if (latestEsp32Channel !== null && latestEsp32TxPowerDbm !== null) break;
  }

  let avgRttMs: number | null = null;
  let maxRttMs: number | null = null;
  let minRttMs: number | null = null;
  if (okSamples.length > 0) {
    let sum = 0;
    let max = -Infinity;
    let min = Infinity;
    for (const s of okSamples) {
      const v = s.rttMs!;
      sum += v;
      if (v > max) max = v;
      if (v < min) min = v;
    }
    avgRttMs = sum / okSamples.length;
    maxRttMs = max;
    minRttMs = min;
  }

  // Compute valid pps and goodput (kbps) over a recent 2-second window
  const latestMeasurable = measurable[measurable.length - 1];
  const refTime = latestMeasurable.timestampMs;
  const recentOk = okSamples.filter((s) => refTime - s.timestampMs <= 2000);
  let packetsPerSec = 0;
  let goodputKbps = 0;

  if (recentOk.length >= 2) {
    const spanSec = Math.max(0.25, (refTime - recentOk[0].timestampMs + intervalMs) / 1000);
    packetsPerSec = recentOk.length / Math.min(2.2, spanSec);
    const bytesInWindow = recentOk.reduce((acc, s) => acc + s.payloadBytes, 0);
    goodputKbps = (bytesInWindow * 8) / Math.min(2.2, spanSec) / 1000;
  } else if (recentOk.length === 1 && isRunning) {
    const stepSec = Math.max(0.2, intervalMs / 1000);
    packetsPerSec = 1 / stepSec;
    goodputKbps = (recentOk[0].payloadBytes * 8) / stepSec / 1000;
  }

  return {
    currentRttMs,
    avgRttMs,
    maxRttMs,
    minRttMs,
    windowLossPct,
    sessionLossPct,
    packetsPerSec,
    goodputKbps,
    totalSent,
    totalReceived,
    totalLost,
    lastStatus: latest.status,
    latestRxCountEsp32,
    latestEsp32RssiDbm,
    latestEsp32Channel,
    latestEsp32TxPowerDbm,
    latestEsp32TxPowerLabel,
    lastErrorDetail,
  };
}
