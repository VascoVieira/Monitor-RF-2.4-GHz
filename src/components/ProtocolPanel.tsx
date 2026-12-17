import React from 'react';
import { CheckCircle2, Clock, Download, Gauge, Hash, Play, RotateCcw } from 'lucide-react';
import {
  GuidedProgress,
  PhaseSummary,
  ProtocolConfig,
  ProtocolLimitType,
  ProtocolMode,
} from '../core/rfTypes';

interface ProtocolPanelProps {
  protocolConfig: ProtocolConfig;
  setProtocolConfig: React.Dispatch<React.SetStateAction<ProtocolConfig>>;
  setProtocolMode: (mode: ProtocolMode) => void;
  setSeriesStepCount: (count: number) => void;
  setSeriesLabel: (index: number, label: string) => void;
  guidedProgress: GuidedProgress;
  isRunning: boolean;
  onConfirmStartInterference: () => void;
  onFinishSeriesEarly: () => void;
  onReset: () => void;
  onOpenDashboard: () => void;
  onExportCsv: () => void;
  onRepeatStage: () => void;
  onRepeatFullTest: () => void;
  baselineSummary: PhaseSummary;
  interferenceSummary: PhaseSummary;
  isCheckingWifi?: boolean;
  isWifiUnavailable?: boolean;
  hasSamples?: boolean;
  connectionDroppedDuringRun?: boolean;
}

const TIME_PRESETS = [15, 30, 60];
const SAMPLE_PRESETS = [100, 200, 400];

export const ProtocolPanel: React.FC<ProtocolPanelProps> = ({
  protocolConfig,
  setProtocolConfig,
  setProtocolMode,
  setSeriesStepCount,
  setSeriesLabel,
  guidedProgress,
  isRunning,
  onConfirmStartInterference,
  onFinishSeriesEarly,
  onReset,
  onOpenDashboard,
  onExportCsv,
  onRepeatStage,
  onRepeatFullTest,
  baselineSummary,
  interferenceSummary,
  isCheckingWifi = false,
  isWifiUnavailable = false,
  hasSamples = false,
  connectionDroppedDuringRun = false,
}) => {
  const {
    protocolMode,
    limitType,
    targetSeconds,
    targetSamples,
    seriesStepCount,
    seriesLabels,
  } = protocolConfig;
  const {
    stage,
    progressPct,
    remainingSeconds,
    remainingSamples,
    phaseSamplesCount,
    seriesCurrentStep,
    seriesTotalSteps,
    nextStepIndex,
    nextStepLabel,
  } = guidedProgress;

  const isStandardizedMode = protocolMode === 'guided' || protocolMode === 'series';
  const isLocked =
    isStandardizedMode &&
    (stage === 'running_baseline' || stage === 'awaiting_d2' || stage === 'running_interference');

  const activeSeriesLabel =
    protocolMode === 'series' && seriesCurrentStep > 0
      ? seriesLabels[seriesCurrentStep - 1]?.trim() || `Etapa ${seriesCurrentStep}`
      : null;

  return (
    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
      {/* Protocol Mode & Standardization Settings */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Modo do protocolo de ensaio"
            className="inline-flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            {(
              [
                { id: 'guided', label: 'Guiado (2 Fases)' },
                { id: 'series', label: 'Série (1 Baseline + N)' },
                { id: 'free', label: 'Livre (Manual)' },
              ] as Array<{ id: ProtocolMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setProtocolMode(m.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  protocolMode === m.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {isStandardizedMode && (
            <div
              role="group"
              aria-label="Critério de duração por etapa"
              className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              {(
                [
                  { id: 'time', label: 'Por Tempo (s)', icon: Clock },
                  { id: 'samples', label: 'Por Sondagens', icon: Hash },
                ] as Array<{
                  id: ProtocolLimitType;
                  label: string;
                  icon: React.FC<{ className?: string }>;
                }>
              ).map((crit) => {
                const Icon = crit.icon;
                return (
                  <button
                    key={crit.id}
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      setProtocolConfig((prev) => ({ ...prev, limitType: crit.id }))
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      limitType === crit.id
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{crit.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {isStandardizedMode && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Meta por etapa:
            </span>
            {limitType === 'time' ? (
              <>
                <div className="inline-flex items-center gap-1">
                  {TIME_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setProtocolConfig((prev) => ({ ...prev, targetSeconds: sec }))
                      }
                      className={`px-2.5 py-1.5 text-xs font-mono font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        targetSeconds === sec
                          ? 'bg-cyan-600 border-cyan-600 text-white dark:bg-cyan-500 dark:border-cyan-500 dark:text-slate-950'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="number"
                    min={5}
                    max={600}
                    disabled={isLocked}
                    value={targetSeconds}
                    onChange={(e) =>
                      setProtocolConfig((prev) => ({
                        ...prev,
                        targetSeconds: Math.max(5, Math.min(600, Number(e.target.value) || 30)),
                      }))
                    }
                    aria-label="Segundos por etapa"
                    className="w-16 px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  />
                  <span className="font-mono">s</span>
                </label>
              </>
            ) : (
              <>
                <div className="inline-flex items-center gap-1">
                  {SAMPLE_PRESETS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setProtocolConfig((prev) => ({ ...prev, targetSamples: cnt }))
                      }
                      className={`px-2.5 py-1.5 text-xs font-mono font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        targetSamples === cnt
                          ? 'bg-cyan-600 border-cyan-600 text-white dark:bg-cyan-500 dark:border-cyan-500 dark:text-slate-950'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    step={10}
                    disabled={isLocked}
                    value={targetSamples}
                    onChange={(e) =>
                      setProtocolConfig((prev) => ({
                        ...prev,
                        targetSamples: Math.max(
                          10,
                          Math.min(5000, Number(e.target.value) || 200)
                        ),
                      }))
                    }
                    aria-label="Sondagens por etapa"
                    className="w-20 px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  />
                  <span className="font-mono">pct</span>
                </label>
              </>
            )}
          </div>
        )}
      </div>

      {/* Series Configuration: Number of Tests (N) & Free-Text Labels */}
      {protocolMode === 'series' && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Configuração da Série (1 Baseline Partilhado + {seriesStepCount} Etapas)
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Defina o número de testes após o Baseline e identifique cada etapa (potência, distância ou nota livre)
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Testes após Baseline:</span>
              <input
                type="number"
                min={2}
                max={12}
                disabled={isRunning}
                value={seriesStepCount}
                onChange={(e) => setSeriesStepCount(Number(e.target.value))}
                aria-label="Número de etapas de interferência"
                className="w-16 min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {seriesLabels.slice(0, seriesStepCount).map((lbl, idx) => {
              const stepNum = idx + 1;
              const isPastOrCurrent =
                stage !== 'idle' &&
                stage !== 'completed' &&
                stepNum <= seriesCurrentStep;
              return (
                <label
                  key={stepNum}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                >
                  <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                    #{stepNum}
                  </span>
                  <input
                    type="text"
                    value={lbl}
                    disabled={isPastOrCurrent}
                    onChange={(e) => setSeriesLabel(idx, e.target.value)}
                    placeholder={`ex.: 20 cm / PA_MAX`}
                    className="w-full min-h-[32px] text-xs bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Guided / Series Stage Status */}
      {isStandardizedMode && (stage === 'running_baseline' || stage === 'running_interference') && (
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`font-semibold ${
                stage === 'running_baseline'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {protocolMode === 'series'
                ? stage === 'running_baseline'
                  ? `Baseline Inicial (0/${seriesTotalSteps}) · SEM INTERFERÊNCIA`
                  : `Etapa ${seriesCurrentStep}/${seriesTotalSteps} · ${activeSeriesLabel} (COM INTERFERÊNCIA)`
                : stage === 'running_baseline'
                  ? 'Fase 1/2 · SEM INTERFERÊNCIA (Baseline)'
                  : 'Fase 2/2 · COM INTERFERÊNCIA (Ativo)'}
              {!isRunning ? ' (Em pausa)' : ''}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200 font-semibold">
                {limitType === 'time' && remainingSeconds !== null
                  ? `${remainingSeconds.toFixed(1)} s restantes · ${phaseSamplesCount} pct`
                  : `${remainingSamples ?? 0} pct restantes (${phaseSamplesCount}/${targetSamples})`}
              </span>
              <button
                type="button"
                onClick={onRepeatStage}
                className="min-h-[34px] px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>
                  {stage === 'running_baseline'
                    ? 'Repetir Baseline'
                    : protocolMode === 'series'
                      ? `Repetir Etapa ${seriesCurrentStep}`
                      : 'Repetir Fase 2'}
                </span>
              </button>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-150 ${
                stage === 'running_baseline'
                  ? 'bg-emerald-600 dark:bg-emerald-500'
                  : 'bg-amber-600 dark:bg-amber-500'
              }`}
              style={{ width: `${Math.max(2, Math.min(100, progressPct))}%` }}
            />
          </div>

          {connectionDroppedDuringRun && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              Ligação Wi-Fi instável/caída nesta etapa — o teste continua a registar perdas até concluir e pode repetir a etapa se necessário.
            </p>
          )}
        </div>
      )}

      {/* Transition Pause Prompt (Guided D2 or Series Step Transition) */}
      {isStandardizedMode && stage === 'awaiting_d2' && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-amber-900 dark:text-amber-200">
                {protocolMode === 'series'
                  ? seriesCurrentStep === 0
                    ? `Baseline concluído — A aguardar Etapa 1/${seriesTotalSteps}`
                    : `Etapa ${seriesCurrentStep}/${seriesTotalSteps} concluída — Preparar Etapa ${nextStepIndex}/${seriesTotalSteps}`
                  : 'Fase 1 (Baseline) concluída — A aguardar ativação da chave D2'}
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                {protocolMode === 'series'
                  ? `Ajuste a chave D2, potência ou distância para a ${nextStepLabel ?? `Etapa ${nextStepIndex}`} (${
                      limitType === 'time' ? `${targetSeconds} s` : `${targetSamples} sondagens`
                    }).`
                  : `Ligue agora a chave D2 no Arduino Nano + nRF24L01+ e prima o botão abaixo para iniciar a Fase 2 com a mesma meta (${
                      limitType === 'time' ? `${targetSeconds} s` : `${targetSamples} sondagens`
                    }).`}
              </p>
              {connectionDroppedDuringRun && (
                <p className="text-xs font-medium text-rose-700 dark:text-rose-300 mt-1">
                  Ocorreu queda de ligação na etapa anterior — pode repetir essa etapa antes de avançar.
                </p>
              )}
            </div>
            <div className="font-mono tabular-nums text-xs text-amber-800 dark:text-amber-300 shrink-0">
              Baseline: {baselineSummary.total} amostras
            </div>
          </div>

          {protocolMode === 'series' && nextStepIndex !== null && (
            <label className="block">
              <span className="block text-xs font-medium text-amber-900 dark:text-amber-200 mb-1">
                Etiqueta da Etapa {nextStepIndex}/{seriesTotalSteps} (potência / distância / nota)
              </span>
              <input
                type="text"
                value={seriesLabels[nextStepIndex - 1] ?? ''}
                onChange={(e) => setSeriesLabel(nextStepIndex - 1, e.target.value)}
                placeholder="ex.: 50 cm · PA_MAX"
                className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </label>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={isCheckingWifi}
              onClick={onConfirmStartInterference}
              className="min-h-[48px] flex-1 min-w-[200px] px-4 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>
                {isCheckingWifi
                  ? 'A verificar Wi-Fi…'
                  : protocolMode === 'series'
                    ? `Iniciar Etapa ${nextStepIndex}/${seriesTotalSteps}`
                    : 'Iniciar Fase 2 (Com Interferência)'}
              </span>
            </button>

            <button
              type="button"
              onClick={onRepeatStage}
              className="min-h-[48px] px-4 py-2.5 rounded-lg border border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 hover:bg-amber-100/70 dark:hover:bg-amber-950/60 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {seriesCurrentStep === 0
                  ? 'Repetir Baseline'
                  : `Repetir Etapa ${seriesCurrentStep}`}
              </span>
            </button>

            {protocolMode === 'series' && seriesCurrentStep >= 1 && (
              <button
                type="button"
                onClick={onFinishSeriesEarly}
                className="min-h-[48px] px-4 py-2.5 rounded-lg border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Concluir Série</span>
              </button>
            )}

            <button
              type="button"
              onClick={onReset}
              className="min-h-[48px] px-4 py-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-950/60 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancelar / Repor</span>
            </button>
          </div>
        </div>
      )}

      {/* Completion Banner */}
      {isStandardizedMode && stage === 'completed' && (
        <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/25 border border-emerald-300 dark:border-emerald-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>
                {protocolMode === 'series'
                  ? `Série Concluída (Baseline + ${seriesCurrentStep} etapas)`
                  : 'Ensaio Padronizado Concluído'}
              </span>
            </div>
            <div className="font-mono tabular-nums text-xs text-emerald-800 dark:text-emerald-300">
              Baseline: {baselineSummary.total} pct · Com Interferência: {interferenceSummary.total} pct
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(protocolMode === 'guided' || seriesCurrentStep >= 1) && (
              <button
                type="button"
                onClick={onRepeatStage}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {protocolMode === 'series'
                    ? `Repetir Etapa ${seriesCurrentStep}`
                    : 'Repetir Fase 2'}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={isCheckingWifi || isWifiUnavailable}
              onClick={onRepeatFullTest}
              className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Repetir Ensaio Completo</span>
            </button>

            {protocolMode === 'series' ? (
              <a
                href="#tabela-serie"
                className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ver Tabela Comparativa</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ver Dashboard (Gauges)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExportCsv}
              className="min-h-[42px] px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/60 dark:hover:bg-emerald-950/60 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportar CSV Único</span>
            </button>
          </div>
        </div>
      )}

      {/* Free Mode Repeat Bar */}
      {protocolMode === 'free' && hasSamples && (
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-600 dark:text-slate-300">
            {connectionDroppedDuringRun
              ? 'Ligação Wi-Fi instável/caída durante o ensaio — pode continuar a recolher ou repetir do início.'
              : 'Modo livre em curso/registado — pode repetir o ensaio mantendo a configuração atual.'}
          </span>
          <button
            type="button"
            onClick={onRepeatStage}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Repetir Teste</span>
          </button>
        </div>
      )}
    </div>
  );
};
