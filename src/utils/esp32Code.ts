export const ESP32_SOFTAP_CODE = `/*
 * ESP32 SoftAP — Servidor HTTP leve para Monitor RF 2,4 GHz (v2)
 * Endpoints:
 *   GET /ping?seq=N&t0=MS -> devolve JSON com seq, t0 e rx_count
 *   GET /info             -> devolve estado do AP (canal, estações, rx_count)
 */

#include <WiFi.h>
#include <WebServer.h>
#include <esp_wifi.h>

const char* AP_SSID     = "LAB_RF_24GHZ";
const char* AP_PASSWORD = "labrf1234"; // mínimo 8 caracteres (ou "" para rede aberta)
const int   WIFI_CH     = 6;           // Canal Wi-Fi 6 (~2437 MHz)

WebServer server(80);
volatile unsigned long rxCount = 0;

int getFirstStationRssi() {
  wifi_sta_list_t staList;
  if (esp_wifi_ap_get_sta_list(&staList) == ESP_OK && staList.num > 0) {
    return staList.sta[0].rssi;
  }
  return 0;
}

void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate");
}

void handlePing() {
  rxCount++;
  String seq = server.hasArg("seq") ? server.arg("seq") : "0";
  String t0  = server.hasArg("t0")  ? server.arg("t0")  : "0";
  int staRssi = getFirstStationRssi();

  sendCorsHeaders();

  String payload = "{";
  payload += "\\"ok\\":true,";
  payload += "\\"seq\\":" + seq + ",";
  payload += "\\"t0\\":" + t0 + ",";
  payload += "\\"rx_count\\":" + String(rxCount) + ",";
  if (staRssi < 0) payload += "\\"rssi\\":" + String(staRssi) + ",";
  payload += "\\"uptime_ms\\":" + String(millis()) + ",";
  payload += "\\"stations\\":" + String(WiFi.softAPgetStationNum()) + ",";
  payload += "\\"channel\\":" + String(WIFI_CH);
  payload += "}";

  server.send(200, "application/json", payload);
}

void handleInfo() {
  sendCorsHeaders();
  int staRssi = getFirstStationRssi();

  String payload = "{";
  payload += "\\"ok\\":true,";
  payload += "\\"channel\\":" + String(WIFI_CH) + ",";
  payload += "\\"stations\\":" + String(WiFi.softAPgetStationNum()) + ",";
  if (staRssi < 0) payload += "\\"rssi\\":" + String(staRssi) + ",";
  payload += "\\"rx_count\\":" + String(rxCount) + ",";
  payload += "\\"uptime_ms\\":" + String(millis());
  payload += "}";

  server.send(200, "application/json", payload);
}

void handleOptions() {
  sendCorsHeaders();
  server.send(204);
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_AP);

  // SoftAP num canal fixo (IP padrão: 192.168.4.1)
  WiFi.softAP(AP_SSID, AP_PASSWORD, WIFI_CH, 0, 4);
  delay(100);

  Serial.print("SoftAP ativo no canal ");
  Serial.print(WIFI_CH);
  Serial.print(" | IP: ");
  Serial.println(WiFi.softAPIP());

  server.on("/ping", HTTP_GET, handlePing);
  server.on("/ping", HTTP_OPTIONS, handleOptions);
  server.on("/info", HTTP_GET, handleInfo);
  server.on("/info", HTTP_OPTIONS, handleOptions);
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
