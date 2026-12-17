# Especificações Técnicas da Aplicação — Monitor RF 2,4 GHz (v2)

## Visão Geral do Experimento

O sistema mede em tempo real a degradação de um enlace Wi-Fi de 2,4 GHz causada por interferência RF controlada no mesmo canal:

- **ESP32 (SoftAP — IP padrão `192.168.4.1`)**: Dedicado a manter o ponto de acesso e responder aos endpoints HTTP `/ping`, `/info`, `/power` e `/channel`.
- **Arduino Nano + nRF24L01+**: Fonte de interferência RF controlada, executando varredura aleatória **Fisher-Yates** nos canais `27..47` (~2427..2447 MHz), com ativação controlada por chave física no pino `D2`.
- **Telemóvel / Navegador Web Local**: Estação de medição, visualização temporal, comparação de fases e exportação de registos em CSV.

---

## 1. Arquitetura e Compatibilidade

- **Modo de operação**: Aplicação web local (*single-page*, HTML/CSS/JS compilada) aberta diretamente no navegador do telemóvel ligado ao SoftAP do ESP32 (`192.168.4.1`), 100% funcional offline sem internet ou serviços externos.
- **Modularidade para futura versão PC**:
  - `src/core/rfTypes.ts`: Modelos e contratos de dados independentes de UI.
  - `src/core/rfProbeClient.ts`: Motor de sondagem HTTP (`/ping`, `/info`, `/power` e `/channel`) com `AbortController`.
  - `src/core/rfMetrics.ts`: Cálculo puro de RTT, perda em janela deslizante/sessão, taxa útil (`pps` e `kbps`) e resumos comparativos por fase.
  - `src/core/rfCsv.ts`: Serialização e formatação de ficheiros CSV.

---

## 2. Protocolo e Ciclo de Sondagem

- **Alvo padrão**: `http://192.168.4.1/ping?seq=<N>&t0=<MS>`
  - Campo editável para IP, porta e endpoint do ESP32.
  - Teste rápido de conectividade via `GET /info` (devolve `ssid`, `channel`, `band`, `ip`, `stations`, `rx_count` e `tx_power`).
  - Controlo remoto do rádio via `GET /power?dbm=<val>` e `GET /channel?ch=<1..13>` (com pausa automática de ~2,5 s para reassociação Wi-Fi ao mudar de canal).
- **Parâmetros configuráveis**:
  - **Intervalo de envio**: padrão `150 ms` (faixa configurável de `50 ms` a `1000 ms`).
  - **Timeout por requisição**: padrão `500 ms` (implementado com `AbortController` para impedir acumulação de pedidos pendentes em canais degradados).
- **Contabilização de respostas**:
  - Resposta válida dentro do timeout com `seq` correspondente: calcula `RTT = t_chegada - t_envio` (em ms via `performance.now()`), incrementa pacotes recebidos e atualiza `rx_count_esp32` quando presente no JSON.
  - Timeout ou erro de rede: regista estado `TIMEOUT` ou `ERRO` e contabiliza na taxa de perda.

---

## 3. Métricas e Estados do Experimento

- **Indicadores numéricos em tempo real**:
  - **RTT (ms)**: atual, médio e pico máximo.
  - **Perda de pacotes (%)**: janela móvel configurável (ex.: últimas `50` ou `100` sondagens) e acumulada da sessão.
  - **Débito / Taxa útil**: pacotes válidos por segundo (`pps`) e taxa útil aproximada (`kbps` / `KB/s`) calculada a partir dos bytes das sondagens válidas.
  - **Metadados da sessão (entrada manual/configuração)**:
    - Canal Wi-Fi do AP (ex.: `6`) e potência TX (`dBm`).
    - Faixa / modo do interferidor (ex.: `Fisher-Yates 27..47` quando ativo, `Pausa` em baseline).
    - RSSI real da ligação Wi-Fi em `dBm` (quando reportado pelo ESP32 em `/ping` ou `/info`).
- **Marcação de fase com um toque**:
  - Alternância explícita entre `SEM INTERFERÊNCIA (Baseline)` e `COM INTERFERÊNCIA (Ativo)`.
  - Insere marcadores visuais no gráfico no instante exato da troca e separa estatísticas por fase.

---

## 4. Visualização e Exportação (CSV)

- **Gráfico temporal (Time Series)**: Evolução contínua de RTT (ms) e Perda de pacotes (%), com destaque visual das faixas onde a interferência está ativa e marcas de pacotes perdidos (`×`).
- **Resumo comparativo**: Cartões lado a lado contrastando Baseline vs. Interferência (`RTT médio`, `RTT máximo`, `% perda` e `pps`).
- **Exportação CSV local**: Geração instantânea de ficheiro `.csv` com as colunas:

```text
timestamp_iso,seq,fase_experimento,etapa_teste,canal_wifi,tx_power_dbm,modo_interferidor,rtt_ms,status,perda_janela_pct,rssi_dbm,rx_count_esp32
```

---

## 5. Resumo das Especificações (v2)

| Componente / Requisito | Definição Atualizada |
|---|---|
| Ambiente de execução | Navegador no telemóvel ligado ao SoftAP do ESP32 (`192.168.4.1`), 100% offline |
| Comunicação | Sondagens `GET /ping?seq=...&t0=...` e verificação `GET /info` com `AbortController` (timeout padrão `500 ms`) |
| Métricas principais | RTT (atual, médio, máx.), % perda (janela + total), `pps` / débito (`kbps`), RSSI real Wi-Fi (`dBm`), `rx_count_esp32` |
| Controlo de ensaio | Iniciar/Pausar, Limpar, alternar Baseline / Interferência com marcadores visuais |
| Exportação | Download local em `.csv` etiquetado por fase e parâmetros do ensaio |
| Evolução futura (PC) | Núcleo de recolha e exportação em `src/core/` desacoplado da interface React |
