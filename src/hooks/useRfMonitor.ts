import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeLiveMetrics,
  computePhaseSummary,
  computeSeriesStageSummaries,
  computeWindowLossPct,
} from '../core/rfMetrics';
import {
  checkEsp32Info,
  pingEsp32,
  setEsp32Channel,
  setEsp32TxPower,
} from '../core/rfProbeClient';
import {
  Esp32InfoResult,
  GuidedProgress,
  GuidedStage,
  InterferencePhase,
  LiveMetrics,
  PhaseTransition,
  ProbeConfig,
  ProbeSample,
  ProtocolConfig,
  ProtocolMode,
  RfContext,
  SeriesStageSummary,
} from '../core/rfTypes';
import { getWifiChannelSpec } from '../utils/rfChannels';

const MAX_STORED_SAMPLES = 5000;

const DEFAULT_CONFIG: ProbeConfig = {
  ip: '192.168.4.1',
  port: 80,
  endpoint: '/ping',
  httpMode: 'cors-json',
  intervalMs: 150,
  timeoutMs: 500,
  windowSize: 50,
};

const DEFAULT_CONTEXT: RfContext = {
  wifiChannel: 6,
  nrfRange: '27..47',
  interfererModeActive: 'Fisher-Yates 27..47',
  interfererModeBaseline: 'Pausa',
  txPowerDbm: 5,
  txPowerLabel: '5 dBm',
};

const DEFAULT_PROTOCOL: ProtocolConfig = {
  protocolMode: 'guided',
  limitType: 'time',
  targetSeconds: 30,
  targetSamples: 200,
  seriesStepCount: 3,
  seriesLabels: ['Etapa 1', 'Etapa 2', 'Etapa 3'],
};

function normalizeSeriesLabels(labels: string[] | undefined, count: number): string[] {
  const safeCount = Math.max(2, Math.min(12, count));
  const source = Array.isArray(labels) ? labels : [];
  return Array.from({ length: safeCount }, (_, idx) => {
    const existing = source[idx];
    return typeof existing === 'string' && existing.length > 0
      ? existing
      : `Etapa ${idx + 1}`;
  });
}

function formatSeriesStepLabel(stepIndex: number, rawLabel?: string): string {
  const trimmed = (rawLabel ?? '').trim();
  if (!trimmed || trimmed.toLowerCase() === `etapa ${stepIndex}`) {
    return `Etapa ${stepIndex}`;
  }
  return `Etapa ${stepIndex} · ${trimmed}`;
}

interface NetworkInformationLike {
  type?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function getBrowserConnection(): NetworkInformationLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
}

function readBrowserWifiReadiness(): { ok: boolean; reason: string | null } {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      reason:
        'Wi-Fi desligado ou sem ligação de rede. Ligue o Wi-Fi do telemóvel e associe ao SoftAP do ESP32 antes de executar os testes.',
    };
  }
  const conn = getBrowserConnection();
  if (conn?.type === 'none') {
    return {
      ok: false,
      reason:
        'Sem ligação de rede ativa. Ligue o Wi-Fi do telemóvel e associe ao SoftAP do ESP32.',
    };
  }
  if (
    conn?.type &&
    conn.type !== 'wifi' &&
    conn.type !== 'ethernet' &&
    conn.type !== 'unknown'
  ) {
    return {
      ok: false,
      reason:
        'O telemóvel não está ligado por Wi-Fi (rede atual: dados móveis/outra). Ligue o Wi-Fi e associe ao SoftAP do ESP32.',
    };
  }
  return { ok: true, reason: null };
}

export function useRfMonitor() {
  const [config, setConfig] = useState<ProbeConfig>(() => {
    try {
      const saved = localStorage.getItem('rf_monitor_config_v2');
      if (saved) return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_CONFIG;
  });

  const [rfContext, setRfContext] = useState<RfContext>(() => {
    try {
      const saved = localStorage.getItem('rf_monitor_context_v2');
      if (saved) return { ...DEFAULT_CONTEXT, ...JSON.parse(saved) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_CONTEXT;
  });

  const [protocolConfig, setProtocolConfig] = useState<ProtocolConfig>(() => {
    try {
      const saved = localStorage.getItem('rf_monitor_protocol_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ProtocolConfig>;
        const stepCount = Math.max(2, Math.min(12, Number(parsed.seriesStepCount) || 3));
        return {
          ...DEFAULT_PROTOCOL,
          ...parsed,
          seriesStepCount: stepCount,
          seriesLabels: normalizeSeriesLabels(parsed.seriesLabels, stepCount),
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PROTOCOL;
  });

  const [isRunning, setIsRunning] = useState(false);
  const [phase, setPhase] = useState<InterferencePhase>('SEM_INTERFERENCIA');
  const [guidedStage, setGuidedStage] = useState<GuidedStage>('idle');
  const [seriesStepIndex, setSeriesStepIndex] = useState(0);
  const [elapsedDisplayMs, setElapsedDisplayMs] = useState(0);
  const [phaseSamplesDisplay, setPhaseSamplesDisplay] = useState(0);

  const [samples, setSamples] = useState<ProbeSample[]>([]);
  const [transitions, setTransitions] = useState<PhaseTransition[]>([]);
  const [lastErrorDetail, setLastErrorDetail] = useState<string | null>(null);
  const [infoStatus, setInfoStatus] = useState<Esp32InfoResult | null>(null);
  const [isTestingInfo, setIsTestingInfo] = useState(false);
  const [isUpdatingPower, setIsUpdatingPower] = useState(false);
  const [isSwitchingChannel, setIsSwitchingChannel] = useState(false);
  const [isCheckingWifi, setIsCheckingWifi] = useState(false);
  const [isWifiUnavailable, setIsWifiUnavailable] = useState(
    () => !readBrowserWifiReadiness().ok
  );
  const [wifiGuardError, setWifiGuardError] = useState<string | null>(null);
  const [connectionDroppedDuringRun, setConnectionDroppedDuringRun] = useState(false);
  const [loopGeneration, setLoopGeneration] = useState(0);
  const [radioFeedback, setRadioFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const seqRef = useRef(0);
  const runEpochRef = useRef(0);
  const consecutiveFailuresRef = useRef(0);
  const configRef = useRef(config);
  const rfContextRef = useRef(rfContext);
  const protocolConfigRef = useRef(protocolConfig);
  const phaseRef = useRef(phase);
  const guidedStageRef = useRef(guidedStage);
  const seriesStepIndexRef = useRef(seriesStepIndex);
  const samplesRef = useRef<ProbeSample[]>(samples);
  const isRunningRef = useRef(isRunning);
  const isCheckingWifiRef = useRef(isCheckingWifi);
  const timerRef = useRef<number | null>(null);
  const channelResumeTimerRef = useRef<number | null>(null);
  const reassociatingUntilRef = useRef<number>(0);

  // Accurate active-time & sample counters per guided/series phase
  const accumulatedPhaseMsRef = useRef(0);
  const activeRunStartedAtRef = useRef<number | null>(null);
  const phaseSamplesCountRef = useRef(0);

  configRef.current = config;
  rfContextRef.current = rfContext;
  protocolConfigRef.current = protocolConfig;
  phaseRef.current = phase;
  guidedStageRef.current = guidedStage;
  seriesStepIndexRef.current = seriesStepIndex;
  samplesRef.current = samples;
  isRunningRef.current = isRunning;
  isCheckingWifiRef.current = isCheckingWifi;

  useEffect(() => {
    try {
      localStorage.setItem('rf_monitor_config_v2', JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem('rf_monitor_context_v2', JSON.stringify(rfContext));
    } catch {
      // ignore
    }
  }, [rfContext]);

  useEffect(() => {
    try {
      localStorage.setItem('rf_monitor_protocol_v1', JSON.stringify(protocolConfig));
    } catch {
      // ignore
    }
  }, [protocolConfig]);

  useEffect(() => {
    return () => {
      if (channelResumeTimerRef.current !== null) {
        window.clearTimeout(channelResumeTimerRef.current);
        channelResumeTimerRef.current = null;
      }
    };
  }, []);

  const syncRadioFromEsp32 = useCallback(
    (ch?: number | null, txPowerDbm?: number | null, txPowerLabel?: string | null) => {
      setRfContext((prev) => {
        let changed = false;
        const next = { ...prev };
        if (
          typeof ch === 'number' &&
          Number.isInteger(ch) &&
          ch >= 1 &&
          ch <= 13 &&
          ch !== prev.wifiChannel
        ) {
          const spec = getWifiChannelSpec(ch);
          next.wifiChannel = spec.channel;
          next.nrfRange = spec.suggestedNrfRange;
          next.interfererModeActive = `Fisher-Yates ${spec.suggestedNrfRange}`;
          changed = true;
        }
        if (
          typeof txPowerDbm === 'number' &&
          Number.isFinite(txPowerDbm) &&
          txPowerDbm !== prev.txPowerDbm
        ) {
          next.txPowerDbm = txPowerDbm;
          next.txPowerLabel =
            txPowerLabel && txPowerLabel.trim() !== ''
              ? txPowerLabel.trim()
              : `${txPowerDbm} dBm`;
          changed = true;
        } else if (
          txPowerLabel &&
          txPowerLabel.trim() !== '' &&
          txPowerLabel.trim() !== prev.txPowerLabel
        ) {
          next.txPowerLabel = txPowerLabel.trim();
          changed = true;
        }
        return changed ? next : prev;
      });
    },
    []
  );

  // Reactive Wi-Fi / network guard: track drops, but keep active runs executing so heavy interference is measured
  useEffect(() => {
    const evaluateConnection = () => {
      const readiness = readBrowserWifiReadiness();
      setIsWifiUnavailable(!readiness.ok);
      if (!readiness.ok) {
        if (isRunningRef.current) {
          setConnectionDroppedDuringRun(true);
          setWifiGuardError(
            'Ligação Wi-Fi perdida durante o ensaio (interferência próxima/alta potência) — o teste continua a registar perdas. Pode repetir a etapa.'
          );
        } else {
          setWifiGuardError(readiness.reason);
        }
      } else {
        setWifiGuardError(null);
      }
    };

    evaluateConnection();
    window.addEventListener('online', evaluateConnection);
    window.addEventListener('offline', evaluateConnection);
    const conn = getBrowserConnection();
    conn?.addEventListener?.('change', evaluateConnection);

    return () => {
      window.removeEventListener('online', evaluateConnection);
      window.removeEventListener('offline', evaluateConnection);
      conn?.removeEventListener?.('change', evaluateConnection);
    };
  }, []);

  const verifyWifiAndEsp32BeforeStart = useCallback(async (): Promise<boolean> => {
    const readiness = readBrowserWifiReadiness();
    setIsWifiUnavailable(!readiness.ok);
    if (!readiness.ok) {
      setWifiGuardError(readiness.reason);
      return false;
    }

    setIsCheckingWifi(true);
    setWifiGuardError(null);
    const info = await checkEsp32Info(configRef.current);
    setInfoStatus(info);
    setIsCheckingWifi(false);

    if (!info.ok) {
      setWifiGuardError(
        `Teste bloqueado: sem ligação Wi-Fi ao ESP32 (${configRef.current.ip}). Ligue o Wi-Fi do telemóvel ao SoftAP e tente novamente.`
      );
      return false;
    }

    syncRadioFromEsp32(
      info.channel ?? null,
      info.tx_power_dbm ?? null,
      info.tx_power_label ?? null
    );
    setWifiGuardError(null);
    return true;
  }, [syncRadioFromEsp32]);

  const getActiveElapsedMs = useCallback(() => {
    if (activeRunStartedAtRef.current === null) {
      return accumulatedPhaseMsRef.current;
    }
    return accumulatedPhaseMsRef.current + (performance.now() - activeRunStartedAtRef.current);
  }, []);

  const finishCurrentGuidedStage = useCallback(() => {
    const stage = guidedStageRef.current;
    const proto = protocolConfigRef.current;
    if (activeRunStartedAtRef.current !== null) {
      accumulatedPhaseMsRef.current += performance.now() - activeRunStartedAtRef.current;
      activeRunStartedAtRef.current = null;
    }
    isRunningRef.current = false;
    setIsRunning(false);
    setElapsedDisplayMs(accumulatedPhaseMsRef.current);

    if (stage === 'running_baseline') {
      guidedStageRef.current = 'awaiting_d2';
      setGuidedStage('awaiting_d2');
    } else if (stage === 'running_interference') {
      if (
        proto.protocolMode === 'series' &&
        seriesStepIndexRef.current < proto.seriesStepCount
      ) {
        guidedStageRef.current = 'awaiting_d2';
        setGuidedStage('awaiting_d2');
      } else {
        guidedStageRef.current = 'completed';
        setGuidedStage('completed');
      }
    }
  }, []);

  const appendSample = useCallback(
    (rawSample: Omit<ProbeSample, 'windowLossPct'>) => {
      const winSize = configRef.current.windowSize;
      const windowLossPct = computeWindowLossPct(
        samplesRef.current,
        rawSample.status,
        winSize
      );

      const completeSample: ProbeSample = {
        ...rawSample,
        windowLossPct,
      };

      setSamples((current) => {
        const next = [...current, completeSample];
        if (next.length > MAX_STORED_SAMPLES) {
          return next.slice(next.length - MAX_STORED_SAMPLES);
        }
        return next;
      });
    },
    []
  );

  // High-resolution timer for guided & series progress + time-limit completion
  useEffect(() => {
    if (
      !isRunning ||
      (protocolConfig.protocolMode !== 'guided' && protocolConfig.protocolMode !== 'series')
    ) {
      return;
    }

    const tickInterval = window.setInterval(() => {
      if (performance.now() < reassociatingUntilRef.current) {
        return;
      }
      const elapsed = getActiveElapsedMs();
      setElapsedDisplayMs(elapsed);

      if (
        protocolConfigRef.current.limitType === 'time' &&
        elapsed >= protocolConfigRef.current.targetSeconds * 1000
      ) {
        finishCurrentGuidedStage();
      }
    }, 80);

    return () => {
      window.clearInterval(tickInterval);
    };
  }, [isRunning, protocolConfig.protocolMode, getActiveElapsedMs, finishCurrentGuidedStage]);

  // Core probe scheduling loop
  useEffect(() => {
    if (!isRunning) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const scheduleNext = async () => {
      if (cancelled || !isRunningRef.current) return;
      const currentEpoch = runEpochRef.current;

      const proto = protocolConfigRef.current;
      const isStandardizedMode =
        proto.protocolMode === 'guided' || proto.protocolMode === 'series';

      const isReassociating = performance.now() < reassociatingUntilRef.current;

      if (!isReassociating && isStandardizedMode) {
        if (proto.limitType === 'time' && getActiveElapsedMs() >= proto.targetSeconds * 1000) {
          finishCurrentGuidedStage();
          return;
        }
        if (proto.limitType === 'samples' && phaseSamplesCountRef.current >= proto.targetSamples) {
          finishCurrentGuidedStage();
          return;
        }
      }

      const tickStart = performance.now();
      seqRef.current += 1;
      const currentSeq = seqRef.current;
      const t0Ms = Date.now();
      const cfg = configRef.current;
      const ctx = rfContextRef.current;
      const currentPhase = phaseRef.current;

      const currentProto = protocolConfigRef.current;
      const sampleStepIndex =
        currentProto.protocolMode === 'series'
          ? seriesStepIndexRef.current
          : currentPhase === 'SEM_INTERFERENCIA'
            ? 0
            : 1;
      const sampleStageLabel =
        currentPhase === 'SEM_INTERFERENCIA'
          ? 'Baseline'
          : currentProto.protocolMode === 'series'
            ? formatSeriesStepLabel(
                sampleStepIndex,
                currentProto.seriesLabels[sampleStepIndex - 1]
              )
            : 'Com Interferência';

      // During channel re-association (~2500 ms), suspend /ping and log 'reassociando' samples without counting packet loss
      if (isReassociating) {
        const spec = getWifiChannelSpec(ctx.wifiChannel);
        const interfererMode =
          currentPhase === 'COM_INTERFERENCIA'
            ? ctx.interfererModeActive.trim() || `Fisher-Yates ${spec.suggestedNrfRange}`
            : ctx.interfererModeBaseline.trim() || 'Pausa';

        appendSample({
          seq: currentSeq,
          timestampMs: t0Ms,
          timestampIso: new Date(t0Ms).toISOString(),
          phase: currentPhase,
          stepIndex: sampleStepIndex,
          stageLabel: sampleStageLabel,
          wifiChannel: ctx.wifiChannel,
          txPowerDbm: ctx.txPowerDbm,
          txPowerLabel: ctx.txPowerLabel,
          nrfRange: ctx.nrfRange,
          interfererMode,
          rttMs: null,
          status: 'reassociando',
          rssiDbm: null,
          esp32RssiDbm: null,
          rxCountEsp32: null,
          payloadBytes: 0,
        });

        const waitMs = Math.max(150, cfg.intervalMs);
        timerRef.current = window.setTimeout(scheduleNext, waitMs);
        return;
      }

      const result = await pingEsp32(cfg, currentSeq, t0Ms);

      if (cancelled || !isRunningRef.current || currentEpoch !== runEpochRef.current) return;

      if (result.status === 'OK') {
        consecutiveFailuresRef.current = 0;
        syncRadioFromEsp32(
          result.esp32Channel,
          result.tx_power_dbm,
          result.tx_power_label
        );
      } else {
        consecutiveFailuresRef.current += 1;
        if (consecutiveFailuresRef.current >= 3) {
          setConnectionDroppedDuringRun(true);
        }
      }

      const effectiveChannel = result.esp32Channel ?? ctx.wifiChannel;
      const effectiveTxPower = result.tx_power_dbm ?? ctx.txPowerDbm;
      const effectiveTxPowerLabel =
        result.tx_power_label ??
        (result.tx_power_dbm !== null ? `${result.tx_power_dbm} dBm` : ctx.txPowerLabel);
      const effectiveSpec = getWifiChannelSpec(effectiveChannel);

      const interfererMode =
        currentPhase === 'COM_INTERFERENCIA'
          ? effectiveChannel !== ctx.wifiChannel
            ? `Fisher-Yates ${effectiveSpec.suggestedNrfRange}`
            : ctx.interfererModeActive.trim() || `Fisher-Yates ${ctx.nrfRange}`
          : ctx.interfererModeBaseline.trim() || 'Pausa';

      appendSample({
        seq: currentSeq,
        timestampMs: t0Ms,
        timestampIso: new Date(t0Ms).toISOString(),
        phase: currentPhase,
        stepIndex: sampleStepIndex,
        stageLabel: sampleStageLabel,
        wifiChannel: effectiveChannel,
        txPowerDbm: effectiveTxPower,
        txPowerLabel: effectiveTxPowerLabel,
        nrfRange: effectiveChannel !== ctx.wifiChannel ? effectiveSpec.suggestedNrfRange : ctx.nrfRange,
        interfererMode,
        rttMs: result.rttMs,
        status: result.status,
        rssiDbm: result.esp32RssiDbm,
        esp32RssiDbm: result.esp32RssiDbm,
        rxCountEsp32: result.rxCountEsp32,
        payloadBytes: result.payloadBytes,
      });

      setLastErrorDetail(result.errorDetail);

      if (
        protocolConfigRef.current.protocolMode === 'guided' ||
        protocolConfigRef.current.protocolMode === 'series'
      ) {
        phaseSamplesCountRef.current += 1;
        setPhaseSamplesDisplay(phaseSamplesCountRef.current);

        const pCfg = protocolConfigRef.current;
        if (pCfg.limitType === 'samples' && phaseSamplesCountRef.current >= pCfg.targetSamples) {
          finishCurrentGuidedStage();
          return;
        }
        if (pCfg.limitType === 'time' && getActiveElapsedMs() >= pCfg.targetSeconds * 1000) {
          finishCurrentGuidedStage();
          return;
        }
      }

      const elapsed = performance.now() - tickStart;
      const waitMs = Math.max(15, configRef.current.intervalMs - elapsed);
      timerRef.current = window.setTimeout(scheduleNext, waitMs);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [
    isRunning,
    loopGeneration,
    appendSample,
    finishCurrentGuidedStage,
    getActiveElapsedMs,
    syncRadioFromEsp32,
  ]);

  const toggleRunning = useCallback(async () => {
    if (isCheckingWifiRef.current) return;

    if (isRunningRef.current) {
      if (channelResumeTimerRef.current !== null) {
        window.clearTimeout(channelResumeTimerRef.current);
        channelResumeTimerRef.current = null;
      }
      reassociatingUntilRef.current = 0;
      setIsSwitchingChannel(false);
      if (
        protocolConfigRef.current.protocolMode !== 'free' &&
        activeRunStartedAtRef.current !== null
      ) {
        accumulatedPhaseMsRef.current += performance.now() - activeRunStartedAtRef.current;
        activeRunStartedAtRef.current = null;
        setElapsedDisplayMs(accumulatedPhaseMsRef.current);
      }
      setIsRunning(false);
      return;
    }

    if (
      protocolConfigRef.current.protocolMode !== 'free' &&
      guidedStageRef.current === 'awaiting_d2'
    ) {
      // Require explicit confirmation button to advance from pause
      return;
    }

    const proto = protocolConfigRef.current;
    const isFreshStart =
      proto.protocolMode === 'free'
        ? samplesRef.current.length === 0
        : guidedStageRef.current === 'idle' || guidedStageRef.current === 'completed';

    if (isFreshStart) {
      const canStart = await verifyWifiAndEsp32BeforeStart();
      if (!canStart) return;
    } else {
      // Resuming mid-test (e.g. after interference pause): only block if explicitly on mobile data
      const conn = getBrowserConnection();
      if (
        conn?.type &&
        conn.type !== 'wifi' &&
        conn.type !== 'ethernet' &&
        conn.type !== 'unknown' &&
        conn.type !== 'none'
      ) {
        setWifiGuardError(
          'O telemóvel mudou para dados móveis. Ligue novamente ao Wi-Fi do ESP32 para retomar ou repetir.'
        );
        return;
      }
    }

    if (proto.protocolMode === 'free') {
      consecutiveFailuresRef.current = 0;
      setIsRunning(true);
      return;
    }

    const stage = guidedStageRef.current;
    if (stage === 'idle' || stage === 'completed') {
      seqRef.current = 0;
      consecutiveFailuresRef.current = 0;
      samplesRef.current = [];
      setSamples([]);
      setTransitions([]);
      setLastErrorDetail(null);
      setConnectionDroppedDuringRun(false);
      phaseRef.current = 'SEM_INTERFERENCIA';
      setPhase('SEM_INTERFERENCIA');
      seriesStepIndexRef.current = 0;
      setSeriesStepIndex(0);
      accumulatedPhaseMsRef.current = 0;
      phaseSamplesCountRef.current = 0;
      setElapsedDisplayMs(0);
      setPhaseSamplesDisplay(0);
      guidedStageRef.current = 'running_baseline';
      setGuidedStage('running_baseline');
      activeRunStartedAtRef.current = performance.now();
      setIsRunning(true);
      return;
    }

    // Resume mid-phase
    consecutiveFailuresRef.current = 0;
    activeRunStartedAtRef.current = performance.now();
    setIsRunning(true);
  }, [verifyWifiAndEsp32BeforeStart]);

  const confirmStartInterference = useCallback(async () => {
    if (guidedStageRef.current !== 'awaiting_d2' || isCheckingWifiRef.current) return;

    // Only block if explicitly switched to cellular data; allow starting even if close-range interferer already degraded Wi-Fi
    const conn = getBrowserConnection();
    if (
      conn?.type &&
      conn.type !== 'wifi' &&
      conn.type !== 'ethernet' &&
      conn.type !== 'unknown' &&
      conn.type !== 'none'
    ) {
      setWifiGuardError(
        'O telemóvel está em dados móveis. Ligue o Wi-Fi ao SoftAP do ESP32 antes de iniciar a etapa.'
      );
      return;
    }

    const readiness = readBrowserWifiReadiness();
    setConnectionDroppedDuringRun(!readiness.ok);
    setWifiGuardError(
      !readiness.ok
        ? 'Ligação Wi-Fi instável ou caída no início da etapa — o ensaio vai continuar e pode repetir a etapa no final.'
        : null
    );

    const proto = protocolConfigRef.current;
    const nextStep = proto.protocolMode === 'series' ? seriesStepIndexRef.current + 1 : 1;
    const label =
      proto.protocolMode === 'series'
        ? formatSeriesStepLabel(nextStep, proto.seriesLabels[nextStep - 1])
        : 'COM INTERF.';

    const currentSeq = seqRef.current;
    const now = Date.now();
    setTransitions((prev) => [
      ...prev,
      {
        seq: currentSeq + 1,
        timestampMs: now,
        from: phaseRef.current,
        to: 'COM_INTERFERENCIA',
        label,
      },
    ]);

    consecutiveFailuresRef.current = 0;
    seriesStepIndexRef.current = nextStep;
    setSeriesStepIndex(nextStep);
    phaseRef.current = 'COM_INTERFERENCIA';
    setPhase('COM_INTERFERENCIA');
    accumulatedPhaseMsRef.current = 0;
    phaseSamplesCountRef.current = 0;
    setElapsedDisplayMs(0);
    setPhaseSamplesDisplay(0);
    guidedStageRef.current = 'running_interference';
    setGuidedStage('running_interference');
    activeRunStartedAtRef.current = performance.now();
    setIsRunning(true);
  }, []);

  const repeatCurrentOrLastStage = useCallback(() => {
    const proto = protocolConfigRef.current;
    runEpochRef.current += 1;
    if (channelResumeTimerRef.current !== null) {
      window.clearTimeout(channelResumeTimerRef.current);
      channelResumeTimerRef.current = null;
    }
    reassociatingUntilRef.current = 0;
    setIsSwitchingChannel(false);

    if (proto.protocolMode === 'free') {
      seqRef.current = 0;
      consecutiveFailuresRef.current = 0;
      samplesRef.current = [];
      setSamples([]);
      setTransitions([]);
      setLastErrorDetail(null);
      setConnectionDroppedDuringRun(false);
      setWifiGuardError(null);
      isRunningRef.current = true;
      setIsRunning(true);
      setLoopGeneration((g) => g + 1);
      return;
    }

    const stage = guidedStageRef.current;
    const shouldRepeatBaseline =
      stage === 'idle' ||
      stage === 'running_baseline' ||
      (stage === 'awaiting_d2' && seriesStepIndexRef.current === 0) ||
      (stage === 'completed' && seriesStepIndexRef.current === 0);

    if (shouldRepeatBaseline) {
      seqRef.current = 0;
      consecutiveFailuresRef.current = 0;
      samplesRef.current = [];
      setSamples([]);
      setTransitions([]);
      setLastErrorDetail(null);
      setConnectionDroppedDuringRun(false);
      setWifiGuardError(null);
      phaseRef.current = 'SEM_INTERFERENCIA';
      setPhase('SEM_INTERFERENCIA');
      seriesStepIndexRef.current = 0;
      setSeriesStepIndex(0);
      accumulatedPhaseMsRef.current = 0;
      phaseSamplesCountRef.current = 0;
      setElapsedDisplayMs(0);
      setPhaseSamplesDisplay(0);
      guidedStageRef.current = 'running_baseline';
      setGuidedStage('running_baseline');
      activeRunStartedAtRef.current = performance.now();
      isRunningRef.current = true;
      setIsRunning(true);
      setLoopGeneration((g) => g + 1);
      return;
    }

    // Repeat current or last interference stage while keeping Baseline and earlier steps
    const stepToRepeat =
      proto.protocolMode === 'series'
        ? Math.max(1, seriesStepIndexRef.current)
        : 1;

    const remainingSamples = samplesRef.current.filter((s) => s.stepIndex !== stepToRepeat);
    const maxRemainingSeq =
      remainingSamples.length > 0 ? remainingSamples[remainingSamples.length - 1].seq : 0;
    const lastRemainingPhase: InterferencePhase =
      remainingSamples.length > 0
        ? remainingSamples[remainingSamples.length - 1].phase
        : 'SEM_INTERFERENCIA';

    const label =
      proto.protocolMode === 'series'
        ? formatSeriesStepLabel(stepToRepeat, proto.seriesLabels[stepToRepeat - 1])
        : 'COM INTERF.';

    samplesRef.current = remainingSamples;
    setSamples(remainingSamples);
    seqRef.current = maxRemainingSeq;

    const now = Date.now();
    setTransitions((prev) => [
      ...prev.filter((t) => t.seq <= maxRemainingSeq),
      {
        seq: maxRemainingSeq + 1,
        timestampMs: now,
        from: lastRemainingPhase,
        to: 'COM_INTERFERENCIA',
        label,
      },
    ]);

    consecutiveFailuresRef.current = 0;
    setLastErrorDetail(null);
    setConnectionDroppedDuringRun(false);
    setWifiGuardError(null);
    seriesStepIndexRef.current = stepToRepeat;
    setSeriesStepIndex(stepToRepeat);
    phaseRef.current = 'COM_INTERFERENCIA';
    setPhase('COM_INTERFERENCIA');
    accumulatedPhaseMsRef.current = 0;
    phaseSamplesCountRef.current = 0;
    setElapsedDisplayMs(0);
    setPhaseSamplesDisplay(0);
    guidedStageRef.current = 'running_interference';
    setGuidedStage('running_interference');
    activeRunStartedAtRef.current = performance.now();
    isRunningRef.current = true;
    setIsRunning(true);
    setLoopGeneration((g) => g + 1);
  }, []);

  const repeatFullTest = useCallback(async () => {
    const canStart = await verifyWifiAndEsp32BeforeStart();
    if (!canStart) return;

    runEpochRef.current += 1;
    if (channelResumeTimerRef.current !== null) {
      window.clearTimeout(channelResumeTimerRef.current);
      channelResumeTimerRef.current = null;
    }
    reassociatingUntilRef.current = 0;
    setIsSwitchingChannel(false);
    seqRef.current = 0;
    consecutiveFailuresRef.current = 0;
    samplesRef.current = [];
    setSamples([]);
    setTransitions([]);
    setLastErrorDetail(null);
    setConnectionDroppedDuringRun(false);
    setWifiGuardError(null);

    if (protocolConfigRef.current.protocolMode === 'free') {
      isRunningRef.current = true;
      setIsRunning(true);
      setLoopGeneration((g) => g + 1);
      return;
    }

    phaseRef.current = 'SEM_INTERFERENCIA';
    setPhase('SEM_INTERFERENCIA');
    seriesStepIndexRef.current = 0;
    setSeriesStepIndex(0);
    accumulatedPhaseMsRef.current = 0;
    phaseSamplesCountRef.current = 0;
    setElapsedDisplayMs(0);
    setPhaseSamplesDisplay(0);
    guidedStageRef.current = 'running_baseline';
    setGuidedStage('running_baseline');
    activeRunStartedAtRef.current = performance.now();
    isRunningRef.current = true;
    setIsRunning(true);
    setLoopGeneration((g) => g + 1);
  }, [verifyWifiAndEsp32BeforeStart]);

  const finishSeriesEarly = useCallback(() => {
    if (
      protocolConfigRef.current.protocolMode === 'series' &&
      guidedStageRef.current === 'awaiting_d2' &&
      seriesStepIndexRef.current >= 1
    ) {
      guidedStageRef.current = 'completed';
      setGuidedStage('completed');
    }
  }, []);

  const setSeriesStepCount = useCallback((count: number) => {
    const minAllowed =
      protocolConfigRef.current.protocolMode === 'series' &&
      guidedStageRef.current !== 'idle' &&
      guidedStageRef.current !== 'completed'
        ? Math.max(2, seriesStepIndexRef.current)
        : 2;
    const clamped = Math.max(minAllowed, Math.min(12, Math.round(count) || 3));
    setProtocolConfig((prev) => ({
      ...prev,
      seriesStepCount: clamped,
      seriesLabels: normalizeSeriesLabels(prev.seriesLabels, clamped),
    }));
  }, []);

  const setSeriesLabel = useCallback((index: number, label: string) => {
    setProtocolConfig((prev) => {
      const nextLabels = normalizeSeriesLabels(prev.seriesLabels, prev.seriesStepCount);
      if (index >= 0 && index < nextLabels.length) {
        nextLabels[index] = label;
      }
      return {
        ...prev,
        seriesLabels: nextLabels,
      };
    });
  }, []);

  const switchPhase = useCallback((nextPhase: InterferencePhase) => {
    if (protocolConfigRef.current.protocolMode !== 'free') {
      return;
    }
    if (nextPhase === phaseRef.current) return;
    const currentSeq = seqRef.current;
    const now = Date.now();
    if (samplesRef.current.length > 0 || isRunningRef.current) {
      setTransitions((prev) => [
        ...prev,
        {
          seq: currentSeq + 1,
          timestampMs: now,
          from: phaseRef.current,
          to: nextPhase,
        },
      ]);
    }
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  const setProtocolMode = useCallback((mode: ProtocolMode) => {
    if (mode === protocolConfigRef.current.protocolMode) return;
    runEpochRef.current += 1;
    if (channelResumeTimerRef.current !== null) {
      window.clearTimeout(channelResumeTimerRef.current);
      channelResumeTimerRef.current = null;
    }
    reassociatingUntilRef.current = 0;
    setIsSwitchingChannel(false);
    if (isRunningRef.current) {
      if (activeRunStartedAtRef.current !== null) {
        accumulatedPhaseMsRef.current += performance.now() - activeRunStartedAtRef.current;
        activeRunStartedAtRef.current = null;
      }
      isRunningRef.current = false;
      setIsRunning(false);
    }
    guidedStageRef.current = 'idle';
    setGuidedStage('idle');
    seriesStepIndexRef.current = 0;
    setSeriesStepIndex(0);
    accumulatedPhaseMsRef.current = 0;
    phaseSamplesCountRef.current = 0;
    consecutiveFailuresRef.current = 0;
    setConnectionDroppedDuringRun(false);
    setElapsedDisplayMs(0);
    setPhaseSamplesDisplay(0);
    setProtocolConfig((prev) => ({ ...prev, protocolMode: mode }));
  }, []);

  const clearData = useCallback(() => {
    runEpochRef.current += 1;
    if (channelResumeTimerRef.current !== null) {
      window.clearTimeout(channelResumeTimerRef.current);
      channelResumeTimerRef.current = null;
    }
    reassociatingUntilRef.current = 0;
    setIsSwitchingChannel(false);
    if (isRunningRef.current) {
      isRunningRef.current = false;
      setIsRunning(false);
    }
    activeRunStartedAtRef.current = null;
    accumulatedPhaseMsRef.current = 0;
    phaseSamplesCountRef.current = 0;
    setElapsedDisplayMs(0);
    setPhaseSamplesDisplay(0);
    guidedStageRef.current = 'idle';
    setGuidedStage('idle');
    seriesStepIndexRef.current = 0;
    setSeriesStepIndex(0);
    seqRef.current = 0;
    consecutiveFailuresRef.current = 0;
    samplesRef.current = [];
    setSamples([]);
    setTransitions([]);
    setLastErrorDetail(null);
    setConnectionDroppedDuringRun(false);
    setWifiGuardError(readBrowserWifiReadiness().reason);
  }, []);

  const testInfoEndpoint = useCallback(async () => {
    setIsTestingInfo(true);
    const res = await checkEsp32Info(configRef.current);
    setInfoStatus(res);
    if (res.ok) {
      syncRadioFromEsp32(
        res.channel ?? null,
        res.tx_power_dbm ?? null,
        res.tx_power_label ?? null
      );
      setWifiGuardError(null);
    }
    setIsTestingInfo(false);
  }, [syncRadioFromEsp32]);

  const applyEsp32TxPower = useCallback(
    async (dbm: number) => {
      setIsUpdatingPower(true);
      setRadioFeedback(null);
      const res = await setEsp32TxPower(configRef.current, dbm);
      if (res.ok) {
        syncRadioFromEsp32(
          res.channel ?? null,
          res.tx_power_dbm ?? dbm,
          res.tx_power_label ?? null
        );
        setRadioFeedback({
          ok: true,
          message: `Potência TX aplicada no ESP32: ${res.tx_power_label ?? `${res.tx_power_dbm ?? dbm} dBm`}`,
        });
      } else {
        setRadioFeedback({
          ok: false,
          message: res.errorMessage ?? 'Não foi possível aplicar a potência TX no ESP32.',
        });
      }
      setIsUpdatingPower(false);
    },
    [syncRadioFromEsp32]
  );

  const applyEsp32Channel = useCallback(
    async (ch: number) => {
      if (channelResumeTimerRef.current !== null) {
        window.clearTimeout(channelResumeTimerRef.current);
        channelResumeTimerRef.current = null;
      }

      const wasRunning = isRunningRef.current;
      if (wasRunning) {
        runEpochRef.current += 1;
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        if (activeRunStartedAtRef.current !== null) {
          accumulatedPhaseMsRef.current += performance.now() - activeRunStartedAtRef.current;
          activeRunStartedAtRef.current = null;
          setElapsedDisplayMs(accumulatedPhaseMsRef.current);
        }
      }

      setIsSwitchingChannel(true);
      setRadioFeedback({
        ok: true,
        message: `A enviar comando /channel?ch=${ch} ao ESP32…`,
      });

      const res = await setEsp32Channel(configRef.current, ch);

      if (res.ok) {
        const appliedCh = res.channel ?? ch;
        const appliedSpec = getWifiChannelSpec(appliedCh);
        const appliedPowerDbm = res.tx_power_dbm ?? rfContextRef.current.txPowerDbm;
        const appliedPowerLabel =
          res.tx_power_label ??
          (res.tx_power_dbm !== undefined ? `${res.tx_power_dbm} dBm` : rfContextRef.current.txPowerLabel);

        // Update ref synchronously so immediate 'reassociando' samples reflect the new channel & TX power
        rfContextRef.current = {
          ...rfContextRef.current,
          wifiChannel: appliedSpec.channel,
          nrfRange: appliedSpec.suggestedNrfRange,
          interfererModeActive: `Fisher-Yates ${appliedSpec.suggestedNrfRange}`,
          txPowerDbm: appliedPowerDbm,
          txPowerLabel: appliedPowerLabel,
        };
        syncRadioFromEsp32(appliedCh, res.tx_power_dbm ?? null, res.tx_power_label ?? null);

        if (wasRunning) {
          reassociatingUntilRef.current = performance.now() + 2500;
          setRadioFeedback({
            ok: true,
            message: `Canal ${appliedCh} aplicado no ESP32. Pausa de 2,5 s em /ping ("reassociando") para reassociação Wi-Fi…`,
          });
          isRunningRef.current = true;
          setIsRunning(true);
          setLoopGeneration((g) => g + 1);

          channelResumeTimerRef.current = window.setTimeout(() => {
            channelResumeTimerRef.current = null;
            reassociatingUntilRef.current = 0;
            consecutiveFailuresRef.current = 0;
            setIsSwitchingChannel(false);
            setRadioFeedback({
              ok: true,
              message: `Canal ${appliedCh} ativo e sondagem /ping retomada.`,
            });
            if (isRunningRef.current) {
              activeRunStartedAtRef.current = performance.now();
              setLoopGeneration((g) => g + 1);
            }
          }, 2500);
        } else {
          setRadioFeedback({
            ok: true,
            message: `Canal ${appliedCh} aplicado no ESP32. A aguardar 2,5 s pela reassociação Wi-Fi…`,
          });
          channelResumeTimerRef.current = window.setTimeout(() => {
            channelResumeTimerRef.current = null;
            reassociatingUntilRef.current = 0;
            setIsSwitchingChannel(false);
            setRadioFeedback({
              ok: true,
              message: `Canal Wi-Fi ${appliedCh} ativo no ESP32.`,
            });
          }, 2500);
        }
      } else {
        reassociatingUntilRef.current = 0;
        setIsSwitchingChannel(false);
        if (wasRunning && isRunningRef.current) {
          activeRunStartedAtRef.current = performance.now();
          setLoopGeneration((g) => g + 1);
        }
        setRadioFeedback({
          ok: false,
          message: res.errorMessage ?? 'Não foi possível alterar o canal no ESP32.',
        });
      }
    },
    [syncRadioFromEsp32]
  );

  const guidedProgress: GuidedProgress = useMemo(() => {
    const isTime = protocolConfig.limitType === 'time';
    const targetMs = Math.max(1000, protocolConfig.targetSeconds * 1000);
    const targetCount = Math.max(1, protocolConfig.targetSamples);

    let progressPct = 0;
    let remainingSeconds: number | null = null;
    let remainingSamples: number | null = null;

    if (guidedStage === 'awaiting_d2' || guidedStage === 'completed') {
      progressPct = 100;
      remainingSeconds = isTime ? 0 : null;
      remainingSamples = isTime ? null : 0;
    } else if (guidedStage === 'idle') {
      progressPct = 0;
      remainingSeconds = isTime ? protocolConfig.targetSeconds : null;
      remainingSamples = isTime ? null : protocolConfig.targetSamples;
    } else {
      if (isTime) {
        progressPct = Math.min(100, (elapsedDisplayMs / targetMs) * 100);
        remainingSeconds = Math.max(0, (targetMs - elapsedDisplayMs) / 1000);
      } else {
        progressPct = Math.min(100, (phaseSamplesDisplay / targetCount) * 100);
        remainingSamples = Math.max(0, targetCount - phaseSamplesDisplay);
      }
    }

    const isSeries = protocolConfig.protocolMode === 'series';
    const nextIdx =
      guidedStage === 'awaiting_d2'
        ? isSeries
          ? seriesStepIndex + 1
          : 1
        : null;
    const nextLbl =
      nextIdx !== null && isSeries
        ? formatSeriesStepLabel(nextIdx, protocolConfig.seriesLabels[nextIdx - 1])
        : null;

    return {
      stage: guidedStage,
      elapsedPhaseMs: elapsedDisplayMs,
      phaseSamplesCount: phaseSamplesDisplay,
      progressPct,
      remainingSeconds,
      remainingSamples,
      seriesCurrentStep: seriesStepIndex,
      seriesTotalSteps: isSeries ? protocolConfig.seriesStepCount : 1,
      nextStepIndex: nextIdx,
      nextStepLabel: nextLbl,
    };
  }, [guidedStage, elapsedDisplayMs, phaseSamplesDisplay, protocolConfig, seriesStepIndex]);

  const liveMetrics: LiveMetrics = useMemo(
    () => computeLiveMetrics(samples, config.intervalMs, isRunning, lastErrorDetail),
    [samples, config.intervalMs, isRunning, lastErrorDetail]
  );

  const baselineSummary = useMemo(
    () => computePhaseSummary(samples, 'SEM_INTERFERENCIA', config.intervalMs),
    [samples, config.intervalMs]
  );

  const interferenceSummary = useMemo(
    () => computePhaseSummary(samples, 'COM_INTERFERENCIA', config.intervalMs),
    [samples, config.intervalMs]
  );

  const seriesSummaries: SeriesStageSummary[] = useMemo(
    () => computeSeriesStageSummaries(samples, config.intervalMs),
    [samples, config.intervalMs]
  );

  return {
    config,
    setConfig,
    rfContext,
    setRfContext,
    protocolConfig,
    setProtocolConfig,
    setProtocolMode,
    setSeriesStepCount,
    setSeriesLabel,
    guidedProgress,
    confirmStartInterference,
    finishSeriesEarly,
    repeatCurrentOrLastStage,
    repeatFullTest,
    isRunning,
    toggleRunning,
    phase,
    switchPhase,
    samples,
    transitions,
    clearData,
    liveMetrics,
    baselineSummary,
    interferenceSummary,
    seriesSummaries,
    infoStatus,
    isTestingInfo,
    testInfoEndpoint,
    applyEsp32TxPower,
    applyEsp32Channel,
    isUpdatingPower,
    isSwitchingChannel,
    isCheckingWifi,
    isWifiUnavailable,
    wifiGuardError,
    connectionDroppedDuringRun,
    radioFeedback,
  };
}
