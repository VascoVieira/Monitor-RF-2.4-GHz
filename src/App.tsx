import React, { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  Gauge,
  Moon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sun,
  Wifi,
} from 'lucide-react';
import { ComparisonCards } from './components/ComparisonCards';
import { Esp32GuideSection } from './components/Esp32GuideSection';
import { GaugesDashboard } from './components/GaugesDashboard';
import { ProtocolPanel } from './components/ProtocolPanel';
import { RecentPacketsTable } from './components/RecentPacketsTable';
import { SeriesComparisonTable } from './components/SeriesComparisonTable';
import { SignalStrengthMeter } from './components/SignalStrengthMeter';
import { SpectralOverlapBar } from './components/SpectralOverlapBar';
import { TelemetryChart } from './components/TelemetryChart';
import { WifiNetworksModal } from './components/WifiNetworksModal';
import { downloadCsvFile } from './core/rfCsv';
import { ESP32_TX_POWER_LEVELS_DBM } from './core/rfProbeClient';
import { HttpFetchMode } from './core/rfTypes';
import { scanNearbyWifiNetworks, WifiScanResponse } from './core/wifiScanner';
import { useRfMonitor } from './hooks/useRfMonitor';
import { getWifiChannelSpec, WIFI_CHANNELS_24GHZ } from './utils/rfChannels';

type WorkspaceTab = 'monitor' | 'dashboard';

export default function App() {
  const {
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
  } = useRfMonitor();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('monitor');
  const [selectedRemotePower, setSelectedRemotePower] = useState<number>(rfContext.txPowerDbm);
  const [selectedRemoteChannel, setSelectedRemoteChannel] = useState<number>(rfContext.wifiChannel);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [isWifiModalOpen, setIsWifiModalOpen] = useState(false);
  const [isScanningWifiList, setIsScanningWifiList] = useState(false);
  const [wifiScanData, setWifiScanData] = useState<WifiScanResponse | null>(null);

  const refreshWifiNetworks = async () => {
    setIsScanningWifiList(true);
    const result = await scanNearbyWifiNetworks();
    setWifiScanData(result);
    setIsScanningWifiList(false);
  };

  const handleOpenWifiNetworks = () => {
    setIsWifiModalOpen(true);
    void refreshWifiNetworks();
  };

  useEffect(() => {
    setSelectedRemotePower(rfContext.txPowerDbm);
  }, [rfContext.txPowerDbm]);

  useEffect(() => {
    setSelectedRemoteChannel(rfContext.wifiChannel);
  }, [rfContext.wifiChannel]);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rf_monitor_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('rf_monitor_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const handleChannelChange = (channel: number) => {
    const spec = getWifiChannelSpec(channel);
    setRfContext((prev) => ({
      ...prev,
      wifiChannel: spec.channel,
      nrfRange: spec.suggestedNrfRange,
      interfererModeActive: `Fisher-Yates ${spec.suggestedNrfRange}`,
    }));
  };

  const handleExportCsv = async () => {
    if (samples.length === 0) return;
    const res = await downloadCsvFile(samples, rfContext.wifiChannel);
    setExportNotice(res.locationLabel);
    window.setTimeout(() => {
      setExportNotice((curr) => (curr === res.locationLabel ? null : curr));
    }, 6000);
  };

  const activeSpec = getWifiChannelSpec(rfContext.wifiChannel);

  const rssiSource: 'esp32-ping' | 'esp32-info' | 'none' =
    liveMetrics.latestEsp32RssiDbm !== null
      ? 'esp32-ping'
      : infoStatus?.ok && infoStatus.rssiDbm !== undefined
        ? 'esp32-info'
        : 'none';

  const effectiveRssiDbm: number | null =
    rssiSource === 'esp32-ping'
      ? liveMetrics.latestEsp32RssiDbm
      : rssiSource === 'esp32-info'
        ? infoStatus?.rssiDbm ?? null
        : null;

  const effectiveTxPowerDbm =
    liveMetrics.latestEsp32TxPowerDbm ??
    (infoStatus?.ok ? infoStatus.tx_power_dbm : undefined) ??
    rfContext.txPowerDbm;

  const effectiveTxPowerLabel =
    liveMetrics.latestEsp32TxPowerLabel ??
    (infoStatus?.ok ? infoStatus.tx_power_label : undefined) ??
    rfContext.txPowerLabel ??
    `${effectiveTxPowerDbm} dBm`;

  const effectiveEsp32Channel =
    liveMetrics.latestEsp32Channel ??
    (infoStatus?.ok ? infoStatus.channel : undefined) ??
    activeSpec.channel;

  const effectiveSpec = getWifiChannelSpec(effectiveEsp32Channel);

  const isFreshStart =
    protocolConfig.protocolMode === 'free'
      ? samples.length === 0
      : guidedProgress.stage === 'idle' || guidedProgress.stage === 'completed';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B0E17] text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Monitor RF 2.4 GHz
          </a>

          <nav
            aria-label="Secções principais"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <button
              type="button"
              onClick={() => setActiveTab('monitor')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'monitor' ? 'text-slate-900 dark:text-white underline underline-offset-4' : ''
              }`}
            >
              Monitor
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'dashboard' ? 'text-slate-900 dark:text-white underline underline-offset-4' : ''
              }`}
            >
              Dashboard Gauges
            </button>
            <a
              href="#configuracao"
              onClick={() => setActiveTab('monitor')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Configuração
            </a>
            <a
              href="#codigo-esp32"
              onClick={() => setActiveTab('monitor')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Código ESP32
            </a>
          </nav>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={samples.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
        {/* Bench Control Console */}
        <section
          aria-label="Controlos do experimento"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span
                  className={
                    isRunning
                      ? isWifiUnavailable
                        ? 'font-semibold text-amber-700 dark:text-amber-400'
                        : 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : isWifiUnavailable
                        ? 'font-semibold text-rose-600 dark:text-rose-400'
                        : 'font-medium text-slate-600 dark:text-slate-300'
                  }
                >
                  {isRunning
                    ? isWifiUnavailable
                      ? '● Sondagem ativa (Wi-Fi caído)'
                      : '● Sondagem ativa'
                    : isWifiUnavailable
                      ? '○ Wi-Fi desligado'
                      : '○ Em pausa'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  ESP32 SoftAP {config.ip}
                  {config.port !== 80 ? `:${config.port}` : ''}
                  {config.endpoint}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Canal Wi-Fi {effectiveSpec.channel} ({effectiveSpec.centerMhz} MHz)
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">TX {effectiveTxPowerLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  RSSI {effectiveRssiDbm !== null ? `${effectiveRssiDbm} dBm` : '—'}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                Estação de Medição ESP32 SoftAP vs. nRF24L01+ (Fisher-Yates)
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleOpenWifiNetworks}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wifi className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                <span>Redes Wi-Fi</span>
              </button>

              <button
                type="button"
                onClick={testInfoEndpoint}
                disabled={isTestingInfo || isSwitchingChannel}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isTestingInfo ? 'A testar /info…' : 'Testar /info'}
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((prev) => !prev)}
                aria-label={darkMode ? 'Ativar tema claro' : 'Ativar tema escuro'}
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {exportNotice && (
            <div className="p-3 rounded-lg border text-xs font-mono bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
              {exportNotice}
            </div>
          )}

          {infoStatus && (
            <div
              className={`p-3 rounded-lg border text-xs font-mono tabular-nums ${
                infoStatus.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              }`}
            >
              {infoStatus.ok ? (
                <span>
                  /info OK ({infoStatus.rttMs?.toFixed(1)} ms)
                  {infoStatus.ssid ? ` · SSID: ${infoStatus.ssid}` : ''}
                  {infoStatus.band ? ` (${infoStatus.band})` : ''}
                  {infoStatus.channel !== undefined ? ` · Canal AP: ${infoStatus.channel}` : ''}
                  {infoStatus.tx_power_label ? ` · TX: ${infoStatus.tx_power_label}` : ''}
                  {infoStatus.stations !== undefined ? ` · Estações: ${infoStatus.stations}` : ''}
                  {infoStatus.rxCount !== undefined ? ` · rx_count: ${infoStatus.rxCount}` : ''}
                  {infoStatus.rssiDbm !== undefined ? ` · rssi: ${infoStatus.rssiDbm} dBm` : ''}
                </span>
              ) : (
                <span>/info falhou: {infoStatus.errorMessage}</span>
              )}
            </div>
          )}

          {/* Remote ESP32 Radio Controls (/power & /channel) */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Controlo Remoto do Rádio ESP32
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Estado sincronizado: Canal {effectiveSpec.channel} ({effectiveSpec.centerMhz} MHz) · TX {effectiveTxPowerLabel}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex items-stretch gap-2">
                <label className="flex-1">
                  <span className="sr-only">Potência TX do ESP32 (dBm)</span>
                  <select
                    value={selectedRemotePower}
                    onChange={(e) => setSelectedRemotePower(Number(e.target.value))}
                    disabled={isUpdatingPower || isSwitchingChannel}
                    className="w-full min-h-[44px] px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500 disabled:opacity-50"
                  >
                    {ESP32_TX_POWER_LEVELS_DBM.map((dbm) => (
                      <option key={dbm} value={dbm}>
                        Potência TX: {dbm} dBm
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => applyEsp32TxPower(selectedRemotePower)}
                  disabled={isUpdatingPower || isSwitchingChannel}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isUpdatingPower ? 'A aplicar…' : 'Aplicar /power'}
                </button>
              </div>

              <div className="flex items-stretch gap-2">
                <label className="flex-1">
                  <span className="sr-only">Canal Wi-Fi do ESP32</span>
                  <select
                    value={selectedRemoteChannel}
                    onChange={(e) => setSelectedRemoteChannel(Number(e.target.value))}
                    disabled={isSwitchingChannel || isUpdatingPower}
                    className="w-full min-h-[44px] px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500 disabled:opacity-50"
                  >
                    {WIFI_CHANNELS_24GHZ.map((c) => (
                      <option key={c.channel} value={c.channel}>
                        Canal {c.channel} ({c.centerMhz} MHz) · nRF {c.suggestedNrfRange}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => applyEsp32Channel(selectedRemoteChannel)}
                  disabled={isSwitchingChannel || isUpdatingPower}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSwitchingChannel ? 'A reassociar…' : 'Aplicar /channel'}
                </button>
              </div>
            </div>

            {radioFeedback && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs font-mono ${
                  radioFeedback.ok
                    ? 'bg-cyan-50 dark:bg-cyan-950/30 border-cyan-200 dark:border-cyan-800 text-cyan-900 dark:text-cyan-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                }`}
              >
                {radioFeedback.message}
              </div>
            )}
          </div>

          {/* Protocol Standardization Controls (Guided, Series 1+N, or Free) */}
          <ProtocolPanel
            protocolConfig={protocolConfig}
            setProtocolConfig={setProtocolConfig}
            setProtocolMode={setProtocolMode}
            setSeriesStepCount={setSeriesStepCount}
            setSeriesLabel={setSeriesLabel}
            guidedProgress={guidedProgress}
            isRunning={isRunning}
            onConfirmStartInterference={confirmStartInterference}
            onFinishSeriesEarly={finishSeriesEarly}
            onReset={clearData}
            onOpenDashboard={() => setActiveTab('dashboard')}
            onExportCsv={handleExportCsv}
            onRepeatStage={repeatCurrentOrLastStage}
            onRepeatFullTest={repeatFullTest}
            baselineSummary={baselineSummary}
            interferenceSummary={interferenceSummary}
            isCheckingWifi={isCheckingWifi}
            isWifiUnavailable={isWifiUnavailable}
            hasSamples={samples.length > 0}
            connectionDroppedDuringRun={connectionDroppedDuringRun}
          />

          {/* Primary Touch-Friendly Action & Phase Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={toggleRunning}
                disabled={
                  isSwitchingChannel ||
                  isCheckingWifi ||
                  (!isRunning && isFreshStart && isWifiUnavailable) ||
                  ((protocolConfig.protocolMode === 'guided' ||
                    protocolConfig.protocolMode === 'series') &&
                    guidedProgress.stage === 'awaiting_d2')
                }
                className={`min-h-[52px] px-4 py-3 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isRunning
                    ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white'
                    : 'bg-cyan-600 text-white hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400'
                }`}
              >
                {isRunning ? (
                  <>
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    <span>Pausar Teste</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {isCheckingWifi
                        ? 'A verificar Wi-Fi…'
                        : isFreshStart && isWifiUnavailable
                          ? 'Sem Wi-Fi'
                          : isSwitchingChannel
                            ? 'A reassociar canal…'
                            : protocolConfig.protocolMode === 'series'
                              ? guidedProgress.stage === 'running_baseline' ||
                                guidedProgress.stage === 'running_interference'
                                ? 'Retomar Etapa'
                                : guidedProgress.stage === 'awaiting_d2'
                                  ? `A aguardar Etapa ${guidedProgress.nextStepIndex}`
                                  : 'Iniciar Série'
                              : protocolConfig.protocolMode === 'guided'
                                ? guidedProgress.stage === 'running_baseline' ||
                                  guidedProgress.stage === 'running_interference'
                                  ? 'Retomar Fase'
                                  : guidedProgress.stage === 'awaiting_d2'
                                    ? 'A aguardar D2'
                                    : 'Iniciar Guiado'
                                : 'Iniciar Teste'}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={clearData}
                className="min-h-[52px] px-4 py-3 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Limpar Dados</span>
              </button>
            </div>

            <div
              role="group"
              aria-label="Estado do experimento de interferência"
              className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
            >
              <button
                type="button"
                disabled={protocolConfig.protocolMode !== 'free'}
                onClick={() => switchPhase('SEM_INTERFERENCIA')}
                title={
                  protocolConfig.protocolMode !== 'free'
                    ? 'Nos modos Guiado e Série a fase avança automaticamente após confirmação.'
                    : undefined
                }
                className={`min-h-[48px] px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default ${
                  phase === 'SEM_INTERFERENCIA'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-900/60 disabled:opacity-50'
                }`}
              >
                <Wifi className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>SEM INTERFERÊNCIA (Baseline)</span>
              </button>

              <button
                type="button"
                disabled={protocolConfig.protocolMode !== 'free'}
                onClick={() => switchPhase('COM_INTERFERENCIA')}
                title={
                  protocolConfig.protocolMode !== 'free'
                    ? 'Nos modos Guiado e Série a fase avança automaticamente após confirmação.'
                    : undefined
                }
                className={`min-h-[48px] px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default ${
                  phase === 'COM_INTERFERENCIA'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-900/60 disabled:opacity-50'
                }`}
              >
                <Radio className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>COM INTERFERÊNCIA (Ativo)</span>
              </button>
            </div>
          </div>

          {wifiGuardError && (
            <div
              role="alert"
              className={`p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                isRunning || connectionDroppedDuringRun
                  ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              }`}
            >
              <span>
                <strong>
                  {isRunning || connectionDroppedDuringRun ? 'Queda de ligação:' : 'Bloqueio Wi-Fi:'}
                </strong>{' '}
                {wifiGuardError}
              </span>
              {connectionDroppedDuringRun && (
                <button
                  type="button"
                  onClick={repeatCurrentOrLastStage}
                  className="min-h-[34px] px-3 py-1 rounded-md border border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 hover:bg-amber-100/70 dark:hover:bg-amber-950/60 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Repetir Etapa</span>
                </button>
              )}
            </div>
          )}

          {!wifiGuardError && connectionDroppedDuringRun && (
            <div
              role="status"
              className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                <strong>Queda de ligação detetada:</strong> Perda consecutiva de pacotes durante a interferência — o ensaio continua a registar perdas e pode repetir a etapa.
              </span>
              <button
                type="button"
                onClick={repeatCurrentOrLastStage}
                className="min-h-[34px] px-3 py-1 rounded-md border border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 hover:bg-amber-100/70 dark:hover:bg-amber-950/60 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Repetir Etapa</span>
              </button>
            </div>
          )}

          {liveMetrics.lastErrorDetail && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
              <strong>Diagnóstico ESP32:</strong> {liveMetrics.lastErrorDetail}
            </div>
          )}
        </section>

        {/* View Tab Switcher (Monitor vs Dashboard Gauges) */}
        <div
          role="tablist"
          aria-label="Vistas da estação de medição"
          className="grid grid-cols-2 gap-2 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'monitor'}
            onClick={() => setActiveTab('monitor')}
            className={`min-h-[46px] px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'monitor'
                ? 'bg-slate-900 text-white dark:bg-cyan-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Activity className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Monitor em Tempo Real</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dashboard'}
            onClick={() => setActiveTab('dashboard')}
            className={`min-h-[46px] px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'dashboard'
                ? 'bg-slate-900 text-white dark:bg-cyan-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Gauge className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Dashboard (Gauges)</span>
          </button>
        </div>

        {activeTab === 'dashboard' ? (
          <GaugesDashboard
            liveMetrics={liveMetrics}
            baseline={baselineSummary}
            interference={interferenceSummary}
            config={config}
            rssiDbm={effectiveRssiDbm}
            rssiSource={rssiSource}
            wifiChannel={activeSpec.channel}
            centerMhz={activeSpec.centerMhz}
          />
        ) : (
          <>
            {/* Live Telemetry KPI Strip */}
            <section
              aria-label="Indicadores em tempo real"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
            >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              RTT Atual
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {liveMetrics.currentRttMs !== null ? liveMetrics.currentRttMs.toFixed(1) : '—'}
              <span className="text-xs font-normal text-slate-400 ml-1.5">ms</span>
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
              Mín: {liveMetrics.minRttMs !== null ? `${liveMetrics.minRttMs.toFixed(1)} ms` : '—'} ·{' '}
              {liveMetrics.lastStatus ?? 'A aguardar'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              RTT Médio / Pico
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {liveMetrics.avgRttMs !== null ? liveMetrics.avgRttMs.toFixed(1) : '—'}
              <span className="text-xs font-normal text-slate-400 ml-1.5">ms</span>
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
              Pico: {liveMetrics.maxRttMs !== null ? `${liveMetrics.maxRttMs.toFixed(1)} ms` : '—'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Perda (Janela {config.windowSize})
            </div>
            <div
              className={`mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-bold ${
                liveMetrics.windowLossPct >= 10
                  ? 'text-rose-600 dark:text-rose-400'
                  : liveMetrics.windowLossPct > 2
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {liveMetrics.totalSent > 0 ? liveMetrics.windowLossPct.toFixed(1) : '—'}
              <span className="text-xs font-normal text-slate-400 ml-1.5">%</span>
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
              Sessão acum.: {liveMetrics.totalSent > 0 ? `${liveMetrics.sessionLossPct.toFixed(1)}%` : '—'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Taxa Útil / ESP32 RX
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white flex items-baseline">
              <span>{liveMetrics.packetsPerSec.toFixed(1)}</span>
              <span className="text-xs font-normal text-slate-400 ml-1.5">pps</span>
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 inline-flex flex-wrap items-center gap-1">
              <Activity className="w-3 h-3" aria-hidden="true" />
              <span>
                {liveMetrics.goodputKbps.toFixed(1)} kbps · rx_esp32:{' '}
                {liveMetrics.latestRxCountEsp32 ?? '—'}
              </span>
            </div>
          </div>
        </section>

        {/* Live Real Wi-Fi Signal Strength Meter */}
        <SignalStrengthMeter
          rssiDbm={effectiveRssiDbm}
          source={rssiSource}
          wifiChannel={activeSpec.channel}
          centerMhz={activeSpec.centerMhz}
          compact
        />

        {/* Main Time-Series Visualization */}
        <TelemetryChart
          samples={samples}
          transitions={transitions}
          timeoutMs={config.timeoutMs}
          windowSize={config.windowSize}
          currentPhase={phase}
        />

        {/* Side-by-Side Comparison */}
        <ComparisonCards
          baseline={baselineSummary}
          interference={interferenceSummary}
        />

        {/* Multi-Stage Series Comparison Table (Shared Baseline vs. Steps 1..N) */}
        {(protocolConfig.protocolMode === 'series' || seriesSummaries.length > 2) && (
          <SeriesComparisonTable
            stages={seriesSummaries}
            onExportCsv={handleExportCsv}
          />
        )}

        {/* Probe & RF Parameter Configuration */}
        <section
          id="configuracao"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-5"
        >
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
              Parâmetros de Sondagem e Contexto RF (2,4 GHz)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Configure o endereço do ESP32 SoftAP, temporização e metadados da sessão para registo no CSV
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 pb-2">
                Ligação ESP32 SoftAP e Temporização
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block sm:col-span-2">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    IP do ESP32
                  </span>
                  <input
                    type="text"
                    value={config.ip}
                    onChange={(e) => setConfig((prev) => ({ ...prev, ip: e.target.value }))}
                    placeholder="192.168.4.1"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Porta HTTP
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={config.port}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        port: Math.max(1, Math.min(65535, Number(e.target.value) || 80)),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Endpoint de Sondagem
                  </span>
                  <input
                    type="text"
                    value={config.endpoint}
                    onChange={(e) => setConfig((prev) => ({ ...prev, endpoint: e.target.value }))}
                    placeholder="/ping"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Modo Pedido HTTP
                  </span>
                  <select
                    value={config.httpMode}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        httpMode: e.target.value as HttpFetchMode,
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    <option value="cors-json">CORS + JSON seq/rx_count (Recomendado)</option>
                    <option value="no-cors">Modo no-cors (sem cabeçalhos CORS)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Intervalo: <strong className="font-mono">{config.intervalMs} ms</strong>
                  </span>
                  <input
                    type="range"
                    min={50}
                    max={1000}
                    step={10}
                    value={config.intervalMs}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, intervalMs: Number(e.target.value) }))
                    }
                    className="w-full accent-cyan-600 cursor-pointer mt-2"
                  />
                  <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-0.5">
                    <span>50 ms</span>
                    <span>1000 ms</span>
                  </div>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Timeout (ms)
                  </span>
                  <input
                    type="number"
                    min={100}
                    max={3000}
                    step={50}
                    value={config.timeoutMs}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        timeoutMs: Math.max(100, Math.min(3000, Number(e.target.value) || 500)),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </label>

                <div className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Janela de Perda
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    {([50, 100] as const).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, windowSize: w }))}
                        className={`py-1.5 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                          config.windowSize === w
                            ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {w} pct
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 pb-2">
                Canal Wi-Fi e Interferidor nRF24L01+
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Canal Wi-Fi do AP (2,4 GHz)
                  </span>
                  <select
                    value={rfContext.wifiChannel}
                    onChange={(e) => handleChannelChange(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    {WIFI_CHANNELS_24GHZ.map((c) => (
                      <option key={c.channel} value={c.channel}>
                        Canal {c.channel} ({c.centerMhz} MHz) — nRF {c.suggestedNrfRange}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Faixa nRF24L01+ (0..125)
                  </span>
                  <input
                    type="text"
                    value={rfContext.nrfRange}
                    onChange={(e) =>
                      setRfContext((prev) => ({ ...prev, nrfRange: e.target.value }))
                    }
                    placeholder="27..47"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Modo Interferidor (Ativo)
                  </span>
                  <input
                    type="text"
                    value={rfContext.interfererModeActive}
                    onChange={(e) =>
                      setRfContext((prev) => ({
                        ...prev,
                        interfererModeActive: e.target.value,
                      }))
                    }
                    placeholder="Fisher-Yates 27..47"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Modo em Baseline
                  </span>
                  <input
                    type="text"
                    value={rfContext.interfererModeBaseline}
                    onChange={(e) =>
                      setRfContext((prev) => ({
                        ...prev,
                        interfererModeBaseline: e.target.value,
                      }))
                    }
                    placeholder="Pausa"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </label>
              </div>

              <SpectralOverlapBar
                wifiChannel={rfContext.wifiChannel}
                nrfRange={rfContext.nrfRange}
              />
            </div>
          </div>
        </section>

        {/* Recent Packet Log */}
        <RecentPacketsTable samples={samples} />

        {/* Collapsible ESP32 & nRF24L01+ Code (Hidden by default) */}
        <Esp32GuideSection />
          </>
        )}
      </main>

      <WifiNetworksModal
        isOpen={isWifiModalOpen}
        onClose={() => setIsWifiModalOpen(false)}
        onRefresh={() => void refreshWifiNetworks()}
        isScanning={isScanningWifiList}
        scanData={wifiScanData}
        activeWifiChannel={effectiveSpec.channel}
      />
    </div>
  );
}
