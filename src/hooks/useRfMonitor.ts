import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeLiveMetrics,
  computePhaseSummary,
  computeWindowLossPct,
} from '../core/rfMetrics';
import { checkEsp32Info, pingEsp32 } from '../core/rfProbeClient';
import {
  Esp32InfoResult,
  InterferencePhase,
  LiveMetrics,
  PhaseTransition,
  ProbeConfig,
  ProbeSample,
  RfContext,
} from '../core/rfTypes';

const MAX_STORED_SAMPLES = 4000;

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
  rssiDbm: -54,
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

  const [isRunning, setIsRunning] = useState(false);
  const [phase, setPhase] = useState<InterferencePhase>('SEM_INTERFERENCIA');
  const [samples, setSamples] = useState<ProbeSample[]>([]);
  const [transitions, setTransitions] = useState<PhaseTransition[]>([]);
  const [lastErrorDetail, setLastErrorDetail] = useState<string | null>(null);
  const [infoStatus, setInfoStatus] = useState<Esp32InfoResult | null>(null);
  const [isTestingInfo, setIsTestingInfo] = useState(false);

  const seqRef = useRef(0);
  const configRef = useRef(config);
  const rfContextRef = useRef(rfContext);
  const phaseRef = useRef(phase);
  const samplesRef = useRef<ProbeSample[]>(samples);
  const isRunningRef = useRef(isRunning);
  const timerRef = useRef<number | null>(null);

  configRef.current = config;
  rfContextRef.current = rfContext;
  phaseRef.current = phase;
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

      const tickStart = performance.now();
      seqRef.current += 1;
      const currentSeq = seqRef.current;
      const t0Ms = Date.now();
      const cfg = configRef.current;
      const ctx = rfContextRef.current;
      const currentPhase = phaseRef.current;

      const result = await pingEsp32(cfg, currentSeq, t0Ms);

      if (cancelled || !isRunningRef.current) return;

      const interfererMode =
        currentPhase === 'COM_INTERFERENCIA'
          ? ctx.interfererModeActive.trim() || `Fisher-Yates ${ctx.nrfRange}`
          : ctx.interfererModeBaseline.trim() || 'Pausa';

      appendSample({
        seq: currentSeq,
        timestampMs: t0Ms,
        timestampIso: new Date(t0Ms).toISOString(),
        phase: currentPhase,
        wifiChannel: ctx.wifiChannel,
        nrfRange: ctx.nrfRange,
        interfererMode,
        rttMs: result.rttMs,
        status: result.status,
        rssiDbm: ctx.rssiDbm,
        rxCountEsp32: result.rxCountEsp32,
        payloadBytes: result.payloadBytes,
      });

      setLastErrorDetail(result.errorDetail);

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
  }, [isRunning, appendSample]);

  const toggleRunning = useCallback(() => {
    setIsRunning((prev) => !prev);
  }, []);

  const switchPhase = useCallback((nextPhase: InterferencePhase) => {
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
    setPhase(nextPhase);
  }, []);

  const clearData = useCallback(() => {
    seqRef.current = 0;
    setSamples([]);
    setTransitions([]);
    setLastErrorDetail(null);
  }, []);

  const testInfoEndpoint = useCallback(async () => {
    setIsTestingInfo(true);
    const res = await checkEsp32Info(configRef.current);
    setInfoStatus(res);
    setIsTestingInfo(false);
  }, []);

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
  };
}
