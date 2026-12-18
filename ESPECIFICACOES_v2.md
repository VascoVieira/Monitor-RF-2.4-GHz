# Especificações Técnicas e Lista de Funcionalidades — Monitor RF 2,4 GHz (v2)

## Visão Geral do Experimento

O sistema mede em tempo real a degradação de um enlace Wi-Fi de 2,4 GHz causada por interferência RF controlada:

- **ESP32 (SoftAP — IP padrão `192.168.4.1`)**: Mantém o ponto de acesso e responde aos endpoints HTTP `/ping`, `/info`, `/power` e `/channel` com leitura fresca de `rssi` em toda chamada, canal ativo `ch`, potência numérica `tx_power_dbm` (para lógica e CSV) e rótulo `tx_power_label` (apenas para exibição na UI).
- **Arduino Nano + nRF24L01+**: Fonte de interferência RF controlada, executando varredura aleatória **Fisher-Yates** na faixa configurada (ex.: `27..47` para o canal 6), com ativação física pela chave `D2`.
- **Aplicação Android (Capacitor APK) e Web Local**: Estação de medição, controlo remoto do rádio ESP32, visualização temporal e em mostradores (*gauges*), comparação multi-etapa e exportação em CSV.

---

## 1. Arquitetura e Módulos

- **Modo de operação**: 100% local e offline sobre a rede Wi-Fi do SoftAP (`192.168.4.1`), disponível como APK Android (Capacitor) e aplicação web SPA.
- **Núcleo desacoplado (`src/core/`)**:
  - `src/core/rfTypes.ts`: Modelos e contratos de dados independentes da interface (`tx_power_dbm`, `tx_power_label` e estado `'reassociando'`).
  - `src/core/rfProbeClient.ts`: Motor de sondagem HTTP (`/ping`, `/info`, `/power` e `/channel`) com `AbortController`.
  - `src/core/rfMetrics.ts`: Cálculo de RTT, perda em janela deslizante/sessão, taxa útil (`pps` e `kbps`) e resumos por fase e por etapa da série, excluindo amostras `'reassociando'` das métricas de perda.
  - `src/core/rfCsv.ts`: Geração do CSV único, gravação direta na pasta `Documents` do Android e partilha via folha de sistema.
  - `src/core/wifiScanner.ts` + `scripts/android/WifiScannerPlugin.java`: Plugin nativo Android apenas de leitura para listar redes Wi-Fi disponíveis (SSID, banda, canal, frequência, largura e RSSI).

---

## 2. Protocolo, Controlo Remoto e Segurança de Ligação

- **Sondagem principal**: `GET http://192.168.4.1/ping?seq=<N>&t0=<MS>`
  - Campos editáveis para IP, porta, endpoint, modo HTTP (`cors-json` ou `no-cors`), intervalo (`50 ms` a `1000 ms`, padrão `150 ms`) e timeout (`100 ms` a `3000 ms`, padrão `500 ms`).
  - Devolve `ok`, `seq`, `t0`, `rx_count`, `rssi` (atualizado em toda chamada sem throttle), `uptime_ms`, `ch`, `tx_power_dbm` (número) e `tx_power_label` (string formatada).
  - Diagnóstico instantâneo via `GET /info` (`ssid`, `channel`, `band`, `ip`, `stations`, `rx_count`, `tx_power_dbm`, `tx_power_label` e `rssi`).
- **Controlo remoto do rádio ESP32**:
  - `GET /power?dbm=<valor>`: Ajuste remoto da potência TX (`-1` a `19.5 dBm`), devolvendo `tx_power_dbm`, `tx_power_label` e `ch`.
  - `GET /channel?ch=<1..13>`: Alteração imediata do canal Wi-Fi no ESP32 (`ok: true`, `ch`, `tx_power_dbm`, `tx_power_label`). Ao receber `ok: true`, a app suspende o polling de `/ping` por ~2500 ms e regista amostras com `status: "reassociando"` no gráfico temporal e na coluna `status` do CSV (sem contar como perda de pacote).
  - Sincronização automática do canal e da potência numérica (`tx_power_dbm`) gravados no CSV e do rótulo (`tx_power_label`) exibido na UI.
- **Proteção Wi-Fi e resiliência sob interferência forte**:
  - **Bloqueio de arranque**: Impede iniciar um novo ensaio se o Wi-Fi do telemóvel estiver desligado, em dados móveis ou sem ligação ao SoftAP do ESP32 (`/info`).
  - **Continuação em queda de ligação**: Se a ligação Wi-Fi cair durante o ensaio por interferência próxima ou de alta potência, o teste continua em execução a registar as perdas/timeouts até concluir a etapa.
  - **Opção de repetição**: Botões para repetir apenas a etapa/fase atual (preservando o Baseline e etapas anteriores) ou repetir o ensaio completo.

---

## 3. Modos de Ensaio e Lista Informativa de Redes Wi-Fi

- **Guiado (2 Fases)**: Baseline (`SEM INTERFERÊNCIA`) seguido de pausa de confirmação para ligar a chave `D2` e executar a Fase 2 (`COM INTERFERÊNCIA`) com a mesma meta de tempo (`s`) ou sondagens.
- **Série (1 Baseline + N Etapas)**: Recolhe um Baseline inicial único e permite definir `2..12` etapas subsequentes com etiquetas livres (ex.: distância ou potência), pausa entre etapas, conclusão antecipada da série e tabela comparativa direta (`SeriesComparisonTable`).
- **Livre (Manual)**: Alternância manual instantânea entre `SEM INTERFERÊNCIA` e `COM INTERFERÊNCIA`, com opção de repetir o ensaio.
- **Lista informativa de redes Wi-Fi (`Redes Wi-Fi`)**:
  - Modal apenas de leitura (sem ligação nem alteração de redes) que lista no APK Android as redes detetadas com SSID, BSSID, banda (`2,4 GHz`, `5 GHz`, `6 GHz`), canal, frequência (`MHz`), largura de banda e RSSI (`dBm`), com filtro por banda e aviso de sobreposição face ao canal do ensaio.

---

## 4. Métricas, Visualização e Exportação CSV

- **Indicadores em tempo real**: RTT (atual, médio, mínimo e pico máximo), perda em janela configurável (`50` ou `100` pacotes) e acumulada, taxa útil (`pps` e `kbps`), `rx_count` do ESP32 e medidor real de **RSSI (dBm)** sem ajuste manual.
- **Vistas**:
  - **Monitor em Tempo Real**: Gráfico temporal (`RTT` + `% perda` + marcas de transição/erros), barra de sobreposição espetral Wi-Fi vs. nRF24L01+, cartões comparativos Baseline vs. Interferência, tabela comparativa da série e registo de pacotes recentes.
  - **Dashboard (Gauges)**: Mostradores analógicos/digitais para acompanhamento visual rápido.
- **Exportação CSV única**:
  - No APK Android, grava primeiro diretamente em `Documents/rf_24ghz_ch<canal>_<data>.csv` e abre de seguida a folha de partilha; no navegador web efetua transferência direta.
  - Colunas exportadas:

```text
timestamp_iso,seq,fase_experimento,etapa_teste,canal_wifi,tx_power_dbm,modo_interferidor,rtt_ms,status,perda_janela_pct,rssi_dbm,rx_count_esp32
```

---

## 5. Resumo Atualizado (v2)

| Componente / Funcionalidade | Estado Atual |
|---|---|
| Execução | APK Android (Capacitor) e Web SPA local ligada ao SoftAP `192.168.4.1` |
| Controlo ESP32 | `/ping`, `/info`, `/power` e `/channel` com sincronização automática de estado |
| Modos de protocolo | Guiado (2 Fases), Série (`1 Baseline + N Etapas`), Livre (Manual) |
| Proteção e repetição | Bloqueio sem Wi-Fi no arranque; continuação em queda sob interferência + repetição por etapa ou completa |
| Inspeção Wi-Fi | Lista informativa (só leitura) por banda (`2,4 / 5 / 6 GHz`), canal e RSSI no APK Android |
| Visualização | Monitor temporal, barra de sobreposição espetral, Dashboard (Gauges), tabela comparativa da série |
| Exportação CSV | Ficheiro único gravado em `Documents` (Android) com `etapa_teste`, `tx_power_dbm` e `canal_wifi` real |
