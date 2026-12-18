export const ESP32_SOFTAP_CODE = `/*
 * ESP32 SoftAP — Servidor HTTP para Monitor RF 2,4 GHz (v2 corrigido)
 * Endpoints:
 *   GET /ping?seq=N&t0=MS -> ok, seq, t0, rx_count, rssi, uptime_ms, ch, tx_power_dbm, tx_power_label
 *   GET /info             -> ssid, channel, band, ip, stations, rssi, rx_count, tx_power_dbm, tx_power_label
 *   GET /power?dbm=<val>  -> ajusta potência TX (-1..19.5 dBm) em tempo real
 *   GET /channel?ch=1..13 -> altera o canal do SoftAP em tempo real
 */

#include <WiFi.h>
#include <WebServer.h>
#include <esp_wifi.h>

const char* AP_SSID = "LabRF_24GHz_AP";
const char* AP_PASS = "labrf12345"; // Mínimo 8 caracteres para WPA2
const uint16_t HTTP_PORT = 80;

int canalAtual = 6; // Canal 6 (~2437 MHz) -> ~canais 27..47 no nRF24L01+
WebServer server(HTTP_PORT);

volatile uint32_t totalPingsRecebidos = 0;
wifi_power_t potenciaAtual = WIFI_POWER_5dBm;
float potenciaDbmAtual = 5.0f;
String potenciaTextoAtual = "5 dBm";

// Lê o RSSI real da estação ligada (0 se nenhuma estação, ou leitura indisponível)
int obterRssiEstacao() {
  wifi_sta_list_t staList;
  if (esp_wifi_ap_get_sta_list(&staList) == ESP_OK && staList.num > 0) {
    return staList.sta[0].rssi;
  }
  return 0;
}

void configurarHeadersCORS() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate");
}

void aplicarPotenciaTX(float dbm, wifi_power_t &nivelOut, String &textoOut, float &dbmOut) {
  if (dbm <= -1.0f)      { nivelOut = WIFI_POWER_MINUS_1dBm; textoOut = "-1 dBm";   dbmOut = -1.0f; }
  else if (dbm <= 2.0f)  { nivelOut = WIFI_POWER_2dBm;       textoOut = "2 dBm";    dbmOut = 2.0f; }
  else if (dbm <= 5.0f)  { nivelOut = WIFI_POWER_5dBm;       textoOut = "5 dBm";    dbmOut = 5.0f; }
  else if (dbm <= 7.0f)  { nivelOut = WIFI_POWER_7dBm;       textoOut = "7 dBm";    dbmOut = 7.0f; }
  else if (dbm <= 8.5f)  { nivelOut = WIFI_POWER_8_5dBm;     textoOut = "8.5 dBm";  dbmOut = 8.5f; }
  else if (dbm <= 11.0f) { nivelOut = WIFI_POWER_11dBm;      textoOut = "11 dBm";   dbmOut = 11.0f; }
  else if (dbm <= 13.0f) { nivelOut = WIFI_POWER_13dBm;      textoOut = "13 dBm";   dbmOut = 13.0f; }
  else if (dbm <= 15.0f) { nivelOut = WIFI_POWER_15dBm;      textoOut = "15 dBm";   dbmOut = 15.0f; }
  else if (dbm <= 17.0f) { nivelOut = WIFI_POWER_17dBm;      textoOut = "17 dBm";   dbmOut = 17.0f; }
  else if (dbm <= 18.5f) { nivelOut = WIFI_POWER_18_5dBm;    textoOut = "18.5 dBm"; dbmOut = 18.5f; }
  else                   { nivelOut = WIFI_POWER_19_5dBm;    textoOut = "19.5 dBm"; dbmOut = 19.5f; }

  WiFi.setTxPower(nivelOut);
  potenciaAtual = nivelOut;
  potenciaTextoAtual = textoOut;
  potenciaDbmAtual = dbmOut;
}

bool aplicarCanalWiFi(int novoCanal) {
  if (novoCanal < 1 || novoCanal > 13) {
    return false;
  }
  esp_err_t err = esp_wifi_set_channel((uint8_t)novoCanal, WIFI_SECOND_CHAN_NONE);
  if (err == ESP_OK) {
    canalAtual = novoCanal;
    return true;
  }
  return false;
}

void handlePing() {
  totalPingsRecebidos++;
  String seqStr = server.hasArg("seq") ? server.arg("seq") : "0";
  String t0Str  = server.hasArg("t0")  ? server.arg("t0")  : "0";

  int staRssi = obterRssiEstacao();

  configurarHeadersCORS();

  String payload = "{";
  payload += "\\"ok\\":true,";
  payload += "\\"seq\\":" + seqStr + ",";
  payload += "\\"t0\\":" + t0Str + ",";
  payload += "\\"rx_count\\":" + String(totalPingsRecebidos) + ",";
  if (staRssi < 0) payload += "\\"rssi\\":" + String(staRssi) + ",";
  payload += "\\"uptime_ms\\":" + String(millis()) + ",";
  payload += "\\"ch\\":" + String(canalAtual) + ",";
  payload += "\\"tx_power_dbm\\":" + String(potenciaDbmAtual, 1) + ",";
  payload += "\\"tx_power_label\\":\\"" + potenciaTextoAtual + "\\"";
  payload += "}";

  server.send(200, "application/json", payload);
}

void handleInfo() {
  configurarHeadersCORS();
  int staRssi = obterRssiEstacao();

  String payload = "{";
  payload += "\\"ssid\\":\\"" + String(AP_SSID) + "\\",";
  payload += "\\"channel\\":" + String(canalAtual) + ",";
  payload += "\\"band\\":\\"2.4GHz\\",";
  payload += "\\"ip\\":\\"" + WiFi.softAPIP().toString() + "\\",";
  payload += "\\"stations\\":" + String(WiFi.softAPgetStationNum()) + ",";
  if (staRssi < 0) payload += "\\"rssi\\":" + String(staRssi) + ",";
  payload += "\\"rx_count\\":" + String(totalPingsRecebidos) + ",";
  payload += "\\"tx_power_dbm\\":" + String(potenciaDbmAtual, 1) + ",";
  payload += "\\"tx_power_label\\":\\"" + potenciaTextoAtual + "\\"";
  payload += "}";

  server.send(200, "application/json", payload);
}

void handlePower() {
  configurarHeadersCORS();
  if (!server.hasArg("dbm")) {
    server.send(400, "application/json",
      "{\\"ok\\":false,\\"error\\":\\"informe ?dbm=-1|2|5|7|8.5|11|13|15|17|18.5|19.5\\"}");
    return;
  }

  float dbm = server.arg("dbm").toFloat();
  wifi_power_t novoNivel;
  String nivelTexto;
  float dbmAplicado;
  aplicarPotenciaTX(dbm, novoNivel, nivelTexto, dbmAplicado);

  String payload = "{";
  payload += "\\"ok\\":true,";
  payload += "\\"tx_power_dbm\\":" + String(dbmAplicado, 1) + ",";
  payload += "\\"tx_power_label\\":\\"" + nivelTexto + "\\",";
  payload += "\\"ch\\":" + String(canalAtual);
  payload += "}";

  Serial.print("Potencia TX alterada para: ");
  Serial.println(nivelTexto);
  server.send(200, "application/json", payload);
}

void handleChannel() {
  configurarHeadersCORS();
  if (!server.hasArg("ch")) {
    server.send(400, "application/json",
      "{\\"ok\\":false,\\"error\\":\\"informe ?ch=1..13\\"}");
    return;
  }

  int chDesejado = server.arg("ch").toInt();
  if (chDesejado < 1 || chDesejado > 13) {
    server.send(400, "application/json",
      "{\\"ok\\":false,\\"error\\":\\"canal fora do intervalo 1..13\\"}");
    return;
  }

  bool ok = aplicarCanalWiFi(chDesejado);
  String payload = "{";
  payload += "\\"ok\\":" + String(ok ? "true" : "false") + ",";
  payload += "\\"ch\\":" + String(canalAtual) + ",";
  payload += "\\"tx_power_dbm\\":" + String(potenciaDbmAtual, 1) + ",";
  payload += "\\"tx_power_label\\":\\"" + potenciaTextoAtual + "\\"";
  payload += "}";

  Serial.print("Canal Wi-Fi alterado para: ");
  Serial.println(canalAtual);
  server.send(ok ? 200 : 500, "application/json", payload);
}

void handleOptions() {
  configurarHeadersCORS();
  server.send(204);
}

void handleNotFound() {
  configurarHeadersCORS();
  server.send(404, "application/json", "{\\"ok\\":false,\\"error\\":\\"not_found\\"}");
}

void setup() {
  Serial.begin(115200);
  delay(300);

  WiFi.mode(WIFI_AP);
  WiFi.setSleep(false);

  IPAddress localIP(192, 168, 4, 1);
  IPAddress gateway(192, 168, 4, 1);
  IPAddress subnet(255, 255, 255, 0);
  WiFi.softAPConfig(localIP, gateway, subnet);

  bool iniciado = WiFi.softAP(AP_SSID, AP_PASS, canalAtual, 0, 4);
  if (!iniciado) {
    Serial.println("Falha ao iniciar SoftAP!");
  } else {
    wifi_power_t nivelInicial;
    String textoInicial;
    float dbmInicial;
    aplicarPotenciaTX(5.0f, nivelInicial, textoInicial, dbmInicial);
    Serial.print("SoftAP ativo no canal ");
    Serial.print(canalAtual);
    Serial.print(" | IP: ");
    Serial.print(WiFi.softAPIP());
    Serial.print(" | TX: ");
    Serial.println(potenciaTextoAtual);
  }

  server.on("/ping", HTTP_GET, handlePing);
  server.on("/ping", HTTP_OPTIONS, handleOptions);
  server.on("/info", HTTP_GET, handleInfo);
  server.on("/info", HTTP_OPTIONS, handleOptions);
  server.on("/power", HTTP_GET, handlePower);
  server.on("/power", HTTP_OPTIONS, handleOptions);
  server.on("/channel", HTTP_GET, handleChannel);
  server.on("/channel", HTTP_OPTIONS, handleOptions);
  server.onNotFound(handleNotFound);

  server.begin();
}

void loop() {
  server.handleClient();
}
`;

export const ARDUINO_NRF24_INTERFERER_CODE = `/*
 * Arduino Nano + nRF24L01+ — Fonte de Interferência Fisher-Yates (2,4 GHz)
 * Requer biblioteca RF24 (TMRh20)
 * Varredura baralhada (Fisher-Yates) nos canais 27..47 (~2427..2447 MHz)
 * Controlo de ativação por chave física no pino D2 (INPUT_PULLUP -> GND para ativar)
 */

#include <SPI.h>
#include <RF24.h>

// Pinos CE e CSN no Arduino Nano
RF24 radio(9, 10);

const uint8_t NRF_CH_MIN = 27; // 2427 MHz
const uint8_t NRF_CH_MAX = 47; // 2447 MHz
const uint8_t NUM_CH     = NRF_CH_MAX - NRF_CH_MIN + 1; // 21 canais
const uint8_t SWITCH_PIN = 2;  // D2 ligado ao GND quando chave ativa

uint8_t channels[NUM_CH];
uint8_t payload[32];

void shuffleFisherYates() {
  for (uint8_t i = NUM_CH - 1; i > 0; i--) {
    uint8_t j = random(0, i + 1);
    uint8_t tmp = channels[i];
    channels[i] = channels[j];
    channels[j] = tmp;
  }
}

void setup() {
  pinMode(SWITCH_PIN, INPUT_PULLUP);
  randomSeed(analogRead(A0));

  for (uint8_t i = 0; i < NUM_CH; i++) {
    channels[i] = NRF_CH_MIN + i;
  }
  for (uint8_t i = 0; i < 32; i++) {
    payload[i] = 0xAA;
  }

  radio.begin();
  radio.setAutoAck(false);
  radio.setPALevel(RF24_PA_MAX);
  radio.setDataRate(RF24_2MBPS);
  radio.setRetries(0, 0);
  radio.stopListening();
}

void loop() {
  if (digitalRead(SWITCH_PIN) == LOW) {
    shuffleFisherYates();
    for (uint8_t i = 0; i < NUM_CH; i++) {
      if (digitalRead(SWITCH_PIN) != LOW) break;
      radio.setChannel(channels[i]);
      radio.writeFast(&payload, sizeof(payload));
      radio.txStandBy();
    }
  } else {
    delay(20);
  }
}
`;
