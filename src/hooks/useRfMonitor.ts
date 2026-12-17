import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeLiveMetrics,
  computePhaseSummary,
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
};

const DEFAULT_PROTOCOL: ProtocolConfig = {
  protocolMode: 'guided',
  limitType: 'time',
  targetSeconds: 30,
  targetSamples: 200,
};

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
      if (saved) return { ...DEFAULT_PROTOCOL, ...JSON.parse(saved) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PROTOCOL;
  });

  const [isRunning, setIsRunning] = useState(false);
  const [phase, setPhase] = useState<InterferencePhase>('SEM_INTERFERENCIA');
  const [guidedStage, setGuidedStage] = useState<GuidedStage>('idle');
  const [elapsedDisplayMs, setElapsedDisplayMs] = useState(0);
  const [phaseSamplesDisplay, setPhaseSamplesDisplay] = useState(0);

  const [samples, setSamples] = useState<ProbeSample[]>([]);
  const [transitions, setTransitions] = useState<PhaseTransition[]>([]);
  const [lastErrorDetail, setLastErrorDetail] = useState<string | null>(null);
  const [infoStatus, setInfoStatus] = useState<Esp32InfoResult | null>(null);
  const [isTestingInfo, setIsTestingInfo] = useState(false);
  const [isUpdatingPower, setIsUpdatingPower] = useState(false);
  const [isSwitchingChannel, setIsSwitchingChannel] = useState(false);
  const [radioFeedback, setRadioFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const seqRef = useRef(0);
  const configRef = useRef(config);
  const rfContextRef = useRef(rfContext);
  const protocolConfigRef = useRef(protocolConfig);
  const phaseRef = useRef(phase);
  const guidedStageRef = useRef(guidedStage);
  const samplesRef = useRef<ProbeSample[]>(samples);
  const isRunningRef = useRef(isRunning);
  const timerRef = useRef<number | null>(null);
  const channelResumeTimerRef = useRef<number | null>(null);

  // Accurate active-time & sample counters per guided phase
  const accumulatedPhaseMsRef = useRef(0);
  const activeRunStartedAtRef = useRef<number | null>(null);
  const phaseSamplesCountRef = useRef(0);

  configRef.current = config;
  rfContextRef.current = rfContext;
  protocolConfigRef.current = protocolConfig;
  phaseRef.current = phase;
  guidedStageRef.current = guidedStage;
  samplesRef.current = samples;
  isRunningRef.current = isRunning;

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
    (ch?: number | null, txPowerDbm?: number | null) => {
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
          changed = true;
        }
        return changed ? next : prev;
      });
    },
    []
  );

  const getActiveElapsedMs = useCallback(() => {
    if (activeRunStartedAtRef.current === null) {
      return accumulatedPhaseMsRef.current;
    }
    return accumulatedPhaseMsRef.current + (performance.now() - activeRunStartedAtRef.current);
  }, []);

  const finishCurrentGuidedStage = useCallback(() => {
    const stage = guidedStageRef.current;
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
      guidedStageRef.current = 'completed';
      setGuidedStage('completed');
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

  // High-resolution timer for guided progress & time-limit completion
  useEffect(() => {
    if (!isRunning || protocolConfig.protocolMode !== 'guided') {
      return;
    }

    const tickInterval = window.setInterval(() => {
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

      const proto = protocolConfigRef.current;
      if (proto.protocolMode === 'guided') {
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

      const result = await pingEsp32(cfg, currentSeq, t0Ms);

      if (cancelled || !isRunningRef.current) return;

      if (result.status === 'OK') {
        syncRadioFromEsp32(result.esp32Channel, result.esp32TxPowerDbm);
      }

      const effectiveChannel = result.esp32Channel ?? ctx.wifiChannel;
      const effectiveTxPower = result.esp32TxPowerDbm ?? ctx.txPowerDbm;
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
        wifiChannel: effectiveChannel,
        txPowerDbm: effectiveTxPower,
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

      if (protocolConfigRef.current.protocolMode === 'guided') {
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
  }, [isRunning, appendSample, finishCurrentGuidedStage, getActiveElapsedMs, syncRadioFromEsp32]);

  const toggleRunning = useCallback(() => {
    if (protocolConfigRef.current.protocolMode === 'free') {
      setIsRunning((prev) => !prev);
      return;
    }

    // Guided mode start / pause / resume
    if (isRunningRef.current) {
      if (activeRunStartedAtRef.current !== null) {
        accumulatedPhaseMsRef.current += performance.now() - activeRunStartedAtRef.current;
        activeRunStartedAtRef.current = null;
        setElapsedDisplayMs(accumulatedPhaseMsRef.current);
      }
      setIsRunning(false);
      return;
    }

    const stage = guidedStageRef.current;
    if (stage === 'awaiting_d2') {
      // Require explicit D2 confirmation button to advance from pause
      return;
    }

    if (stage === 'idle' || stage === 'completed') {
      seqRef.current = 0;
      setSamples([]);
      setTransitions([]);
      setLastErrorDetail(null);
      phaseRef.current = 'SEM_INTERFERENCIA';
      setPhase('SEM_INTERFERENCIA');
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
    activeRunStartedAtRef.current = performance.now();
    setIsRunning(true);
  }, []);

  const confirmStartInterference = useCallback(() => {
    if (guidedStageRef.current !== 'awaiting_d2') return;

    const currentSeq = seqRef.current;
    const now = Date.now();
    setTransitions((prev) => [
      ...prev,
      {
        seq: currentSeq + 1,
        timestampMs: now,
        from: 'SEM_INTERFERENCIA',
        to: 'COM_INTERFERENCIA',
      },
    ]);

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

  const switchPhase = useCallback((nextPhase: InterferencePhase) => {
    if (protocolConfigRef.current.protocolMode === 'guided') {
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
    accumulatedPhaseMsRef.current = 0;
    phaseSamplesCountRef.current = 0;
    setElapsedDisplayMs(0);
    setPhaseSamplesDisplay(0);
    setProtocolConfig((prev) => ({ ...prev, protocolMode: mode }));
  }, []);

  const clearData = useCallback(() => {
    if (channelResumeTimerRef.current !== null) {
      window.clearTimeout(channelResumeTimerRef.current);
      channelResumeTimerRef.current = null;
    }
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
    seqRef.current = 0;
    setSamples([]);
    setTransitions([]);
    setLastErrorDetail(null);
  }, []);

  const testInfoEndpoint = useCallback(async () => {
    setIsTestingInfo(true);
    const res = await checkEsp32Info(configRef.current);
    setInfoStatus(res);
    if (res.ok) {
      syncRadioFromEsp32(res.channel ?? null, res.txPowerDbm ?? null);
    }
    setIsTestingInfo(false);
  }, [syncRadioFromEsp32]);

  const applyEsp32TxPower = useCallback(
    async (dbm: number) => {
      setIsUpdatingPower(true);
      setRadioFeedback(null);
      const res = await setEsp32TxPower(configRef.current, dbm);
      if (res.ok) {
        syncRadioFromEsp32(res.channel ?? null, res.txPowerDbm ?? dbm);
        setRadioFeedback({
          ok: true,
          message: `Potência TX aplicada no ESP32: ${res.txPowerText ?? `${dbm} dBm`}`,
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
        if (activeRunStartedAtRef.current !== null) {
          accumulatedPhaseMsRef.current += performance.now() - activeRunStartedAtRef.current;
          activeRunStartedAtRef.current = null;
          setElapsedDisplayMs(accumulatedPhaseMsRef.current);
        }
        isRunningRef.current = false;
        setIsRunning(false);
      }

      setIsSwitchingChannel(true);
      setRadioFeedback({
        ok: true,
        message: `A enviar comando /channel?ch=${ch} ao ESP32…`,
      });

      const res = await setEsp32Channel(configRef.current, ch);

      if (res.ok) {
        const appliedCh = res.channel ?? ch;
        syncRadioFromEsp32(appliedCh, res.txPowerDbm ?? null);

        if (wasRunning) {
          setRadioFeedback({
            ok: true,
            message: `Canal ${appliedCh} aplicado no ESP32. Pausa de 2,5 s para reassociação Wi-Fi antes de retomar sondagem…`,
          });
          channelResumeTimerRef.current = window.setTimeout(() => {
            channelResumeTimerRef.current = null;
            setIsSwitchingChannel(false);
            setRadioFeedback({
              ok: true,
              message: `Canal ${appliedCh} ativo e sondagem retomada.`,
            });
            activeRunStartedAtRef.current = performance.now();
            isRunningRef.current = true;
            setIsRunning(true);
          }, 2500);
        } else {
          setRadioFeedback({
            ok: true,
            message: `Canal ${appliedCh} aplicado no ESP32. A aguardar 2,5 s pela reassociação Wi-Fi…`,
          });
          channelResumeTimerRef.current = window.setTimeout(() => {
            channelResumeTimerRef.current = null;
            setIsSwitchingChannel(false);
            setRadioFeedback({
              ok: true,
              message: `Canal Wi-Fi ${appliedCh} ativo no ESP32.`,
            });
          }, 2500);
        }
      } else {
        setIsSwitchingChannel(false);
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

    return {
      stage: guidedStage,
      elapsedPhaseMs: elapsedDisplayMs,
      phaseSamplesCount: phaseSamplesDisplay,
      progressPct,
      remainingSeconds,
      remainingSamples,
    };
  }, [guidedStage, elapsedDisplayMs, phaseSamplesDisplay, protocolConfig]);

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

  return {
    config,
    setConfig,
    rfContext,
    setRfContext,
    protocolConfig,
    setProtocolConfig,
    setProtocolMode,
    guidedProgress,
    confirmStartInterference,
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
    infoStatus,
    isTestingInfo,
    testInfoEndpoint,
    applyEsp32TxPower,
    applyEsp32Channel,
    isUpdatingPower,
    isSwitchingChannel,
    radioFeedback,
  };
}
