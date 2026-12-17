import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Wifi, X } from 'lucide-react';
import { WifiBand, WifiScanResponse } from '../core/wifiScanner';

interface WifiNetworksModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefresh: () => void;
  isScanning: boolean;
  scanData: WifiScanResponse | null;
  activeWifiChannel: number;
}

type BandFilter = 'ALL' | WifiBand;

function formatBandLabel(band: WifiBand): string {
  if (band === '2.4 GHz') return '2,4 GHz';
  return band;
}

export const WifiNetworksModal: React.FC<WifiNetworksModalProps> = ({
  isOpen,
  onClose,
  onRefresh,
  isScanning,
  scanData,
  activeWifiChannel,
}) => {
  const [bandFilter, setBandFilter] = useState<BandFilter>('ALL');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const counts = useMemo(() => {
    const list = scanData?.networks ?? [];
    return {
      total: list.length,
      b24: list.filter((n) => n.band === '2.4 GHz').length,
      b5: list.filter((n) => n.band === '5 GHz').length,
      b6: list.filter((n) => n.band === '6 GHz').length,
    };
  }, [scanData]);

  const filteredNetworks = useMemo(() => {
    const list = scanData?.networks ?? [];
    if (bandFilter === 'ALL') return list;
    return list.filter((n) => n.band === bandFilter);
  }, [scanData, bandFilter]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wifi-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" aria-hidden="true" />
              <h2
                id="wifi-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
              >
                Ligações Wi-Fi Disponíveis (Informativo)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consulta apenas de leitura do canal, banda e sinal das redes detetadas — sem ligação nem interação com as redes.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar lista Wi-Fi"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Refresh Strip */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filtrar por banda Wi-Fi"
            className="inline-flex flex-wrap items-center bg-slate-200/70 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            {(
              [
                { id: 'ALL', label: `Todas (${counts.total})` },
                { id: '2.4 GHz', label: `2,4 GHz (${counts.b24})` },
                { id: '5 GHz', label: `5 GHz (${counts.b5})` },
                { id: '6 GHz', label: `6 GHz (${counts.b6})` },
              ] as Array<{ id: BandFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBandFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  bandFilter === tab.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {scanData && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Atualizado: {new Date(scanData.scannedAtMs).toLocaleTimeString('pt-PT')}
              </span>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isScanning}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isScanning ? 'A ler redes…' : 'Atualizar Lista'}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {isScanning && !scanData && (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              A consultar as redes Wi-Fi disponíveis no dispositivo…
            </div>
          )}

          {scanData && !scanData.supported && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
              <div className="font-semibold">Leitura nativa indisponível no navegador</div>
              <p>{scanData.errorMessage}</p>
            </div>
          )}

          {scanData && scanData.supported && scanData.permissionDenied && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 space-y-1">
              <div className="font-semibold">Permissão necessária no Android</div>
              <p>
                Autorize a permissão de Localização / Dispositivos Wi-Fi Próximos para o Android devolver a lista real de canais e bandas Wi-Fi.
              </p>
            </div>
          )}

          {scanData && scanData.supported && scanData.wifiDisabled && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 space-y-1">
              <div className="font-semibold">Wi-Fi do telemóvel desligado</div>
              <p>Ligue o Wi-Fi do dispositivo e prima &ldquo;Atualizar Lista&rdquo; para listar os canais disponíveis.</p>
            </div>
          )}

          {scanData && scanData.supported && scanData.locationDisabled && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              <strong>Nota Android:</strong> Os serviços de Localização do telemóvel parecem estar desligados. Em várias versões do Android, o sistema devolve lista vazia até ativar a Localização.
            </div>
          )}

          {scanData && scanData.supported && scanData.scanThrottled && (
            <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
              O Android limitou temporariamente novas varreduras ativas; a mostrar o último registo em cache do sistema.
            </div>
          )}

          {scanData &&
            scanData.supported &&
            !scanData.permissionDenied &&
            !scanData.wifiDisabled &&
            filteredNetworks.length === 0 && (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                {counts.total === 0
                  ? 'Nenhuma rede Wi-Fi detetada neste momento.'
                  : `Nenhuma rede encontrada na banda selecionada (${bandFilter === 'ALL' ? 'Todas' : formatBandLabel(bandFilter)}).`}
              </div>
            )}

          {filteredNetworks.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-sans font-medium whitespace-nowrap">Rede (SSID)</th>
                    <th className="py-2 px-3 font-sans font-medium whitespace-nowrap">Banda</th>
                    <th className="py-2 px-3 font-medium text-right whitespace-nowrap">Canal</th>
                    <th className="py-2 px-3 font-medium text-right whitespace-nowrap">Frequência</th>
                    <th className="py-2 px-3 font-medium text-right whitespace-nowrap">Largura</th>
                    <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">RSSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredNetworks.map((net, idx) => {
                    const isSame24Ch =
                      net.band === '2.4 GHz' && net.channel === activeWifiChannel;
                    const isOverlapping24Ch =
                      net.band === '2.4 GHz' &&
                      net.channel !== null &&
                      Math.abs(net.channel - activeWifiChannel) <= 4;

                    return (
                      <tr
                        key={`${net.bssid || net.ssid}-${net.frequencyMhz}-${idx}`}
                        className={
                          net.isConnected
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/20 text-slate-900 dark:text-white'
                            : 'text-slate-800 dark:text-slate-200'
                        }
                      >
                        <td className="py-2.5 pr-3 font-sans">
                          <div className="font-semibold flex flex-wrap items-center gap-1.5">
                            <span className={net.hidden ? 'italic text-slate-400' : ''}>
                              {net.ssid}
                            </span>
                            {net.isConnected && (
                              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                · Ligada
                              </span>
                            )}
                          </div>
                          {net.bssid && (
                            <div className="text-[11px] font-mono text-slate-400">
                              {net.bssid}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-sans whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              net.band === '2.4 GHz'
                                ? 'text-cyan-700 dark:text-cyan-400'
                                : net.band === '5 GHz'
                                  ? 'text-indigo-700 dark:text-indigo-400'
                                  : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {formatBandLabel(net.band)}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className="font-semibold">
                            {net.channel !== null ? `Ch ${net.channel}` : '—'}
                          </span>
                          {isSame24Ch && (
                            <div className="text-[10px] font-sans text-amber-700 dark:text-amber-400">
                              Mesmo canal do ensaio
                            </div>
                          )}
                          {!isSame24Ch && isOverlapping24Ch && (
                            <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                              Sobrepõe Ch {activeWifiChannel}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {net.frequencyMhz > 0 ? `${net.frequencyMhz} MHz` : '—'}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {net.bandwidthMhz !== null ? `${net.bandwidthMhz} MHz` : '—'}
                        </td>

                        <td
                          className={`py-2.5 pl-3 text-right font-semibold whitespace-nowrap ${
                            net.rssiDbm >= -60
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : net.rssiDbm >= -75
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {net.rssiDbm} dBm
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
