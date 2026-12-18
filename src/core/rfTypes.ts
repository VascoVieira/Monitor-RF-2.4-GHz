export type InterferencePhase = 'SEM_INTERFERENCIA' | 'COM_INTERFERENCIA';

export type PacketStatus = 'OK' | 'TIMEOUT' | 'ERRO' | 'reassociando';

export type HttpFetchMode = 'cors-json' | 'no-cors';

export interface ProbeConfig {
  ip: string;
  port: number;
  endpoint: string;
  httpMode: HttpFetchMode;
  intervalMs: number;
  timeoutMs: number;
  windowSize: 50 | 100;
}

export interface RfContext {
  wifiChannel: number;
  nrfRange: string;
  interfererModeActive: string;
  interfererModeBaseline: string;
  txPowerDbm: number;
  txPowerLabel: string;
}

export interface Esp32PingJsonResponse {
  ok: boolean;
  seq: number;
  t0: number;
  rx_count: number;
  rssi?: number;
  uptime_ms: number;
  ch: number;
  tx_power_dbm: number;
  tx_power_label: string;
}

export interface Esp32InfoJsonResponse {
  ssid: string;
  channel: number;
  band: string;
  ip: string;
  stations: number;
  rssi?: number;
  rx_count: number;
  tx_power_dbm: number;
  tx_power_label: string;
}

export interface Esp32PowerJsonResponse {
  ok: boolean;
  tx_power_dbm: number;
  tx_power_label: string;
  ch: number;
  error?: string;
}

export interface Esp32ChannelJsonResponse {
  ok: boolean;
  ch: number;
  tx_power_dbm: number;
  tx_power_label: string;
  error?: string;
}

export interface ProbeSample {
  seq: number;
  timestampMs: number;
  timestampIso: string;
  phase: InterferencePhase;
  stepIndex: number;
  stageLabel: string;
  wifiChannel: number;
  txPowerDbm: number | null;
  txPowerLabel?: string | null;
  nrfRange: string;
  interfererMode: string;
  rttMs: number | null;
  status: PacketStatus;
  windowLossPct: number;
  rssiDbm: number | null;
  esp32RssiDbm: number | null;
  rxCountEsp32: number | null;
  payloadBytes: number;
}

export interface PhaseTransition {
  seq: number;
  timestampMs: number;
  from: InterferencePhase;
  to: InterferencePhase;
  label?: string;
}

export interface PhaseSummary {
  total: number;
  okCount: number;
  timeoutCount: number;
  errorCount: number;
  lossPct: number;
  avgRttMs: number | null;
  minRttMs: number | null;
  maxRttMs: number | null;
  p95RttMs: number | null;
  jitterMs: number | null;
  packetsPerSec: number;
}

export interface LiveMetrics {
  currentRttMs: number | null;
  avgRttMs: number | null;
  maxRttMs: number | null;
  minRttMs: number | null;
  windowLossPct: number;
  sessionLossPct: number;
  packetsPerSec: number;
  goodputKbps: number;
  totalSent: number;
  totalReceived: number;
  totalLost: number;
  lastStatus: PacketStatus | null;
  latestRxCountEsp32: number | null;
  latestEsp32RssiDbm: number | null;
  latestEsp32Channel: number | null;
  latestEsp32TxPowerDbm: number | null;
  latestEsp32TxPowerLabel: string | null;
  lastErrorDetail: string | null;
}

export interface Esp32InfoResult {
  ok: boolean;
  rttMs: number | null;
  ssid?: string;
  channel?: number;
  band?: string;
  ip?: string;
  stations?: number;
  rxCount?: number;
  rssiDbm?: number;
  tx_power_dbm?: number;
  tx_power_label?: string;
  uptimeMs?: number;
  rawText?: string;
  errorMessage?: string;
}

export interface Esp32RadioCommandResult {
  ok: boolean;
  channel?: number;
  tx_power_dbm?: number;
  tx_power_label?: string;
  errorMessage?: string;
}

export type ProtocolMode = 'guided' | 'series' | 'free';

export type ProtocolLimitType = 'time' | 'samples';

export type GuidedStage =
  | 'idle'
  | 'running_baseline'
  | 'awaiting_d2'
  | 'running_interference'
  | 'completed';

export interface ProtocolConfig {
  protocolMode: ProtocolMode;
  limitType: ProtocolLimitType;
  targetSeconds: number;
  targetSamples: number;
  seriesStepCount: number;
  seriesLabels: string[];
}

export interface GuidedProgress {
  stage: GuidedStage;
  elapsedPhaseMs: number;
  phaseSamplesCount: number;
  progressPct: number;
  remainingSeconds: number | null;
  remainingSamples: number | null;
  seriesCurrentStep: number;
  seriesTotalSteps: number;
  nextStepIndex: number | null;
  nextStepLabel: string | null;
}

export interface SeriesStageSummary {
  stepIndex: number;
  stageLabel: string;
  phase: InterferencePhase;
  summary: PhaseSummary;
}
