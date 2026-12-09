// FamilyConnect Wandsensor
// Sitzt neben dem Wanddisplay (Fire-Tablet) und meldet dem Server:
//   – ob jemand davor steht (Radar HLK-LD2402, Ausgang „OUT“ – erkennt Menschen auch, wenn sie still stehen)
//   – wie hell es ist (BH1750, optional – wird automatisch erkannt)
// Der Server weckt damit das Display bzw. schickt es in den Ruhemodus und schaltet den Dark Mode.
//
// Einrichten per USB aus der App (Familie & Profil → Geräte → Wanddisplay → „Sensor per USB einrichten“),
// Zeilen mit 115200 Baud:
//   fc:set ssid=…  ·  fc:set pass=…  ·  fc:set server=https://…  ·  fc:set code=…  ·  fc:connect  ·  fc:status
//   fc:restart  ·  fc:reset
// Das WLAN-Passwort bleibt nur auf dem ESP32 (Flash), es geht nie an den Server.
//
// Verkabelung (siehe Anleitung):
//                      ESP32-C3 SuperMini     ESP32-S3-DevKitC-1
//   BH1750  SDA        GPIO 6                 GPIO 8
//   BH1750  SCL        GPIO 7                 GPIO 9
//   Radar   OUT        GPIO 3                 GPIO 4
//   BH1750 VCC → 3V3 · ADDR offen lassen · Radar VCC → 3V3 · alle GND zusammen
#include <Arduino.h>
#include <BH1750.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <Wire.h>
#include "einstellungen.h"

#define FIRMWARE_VERSION "2.0"

// --- Pins ---------------------------------------------------------------------------------
#if defined(BOARD_C3)
constexpr uint8_t PIN_SDA = 6;
constexpr uint8_t PIN_SCL = 7;
constexpr uint8_t PIN_PRESENCE = 3;
constexpr uint8_t PIN_LED = 8;  // blaue LED, leuchtet bei LOW
#else
constexpr uint8_t PIN_SDA = 8;
constexpr uint8_t PIN_SCL = 9;
constexpr uint8_t PIN_PRESENCE = 4;
#ifndef RGB_LED_PIN
#define RGB_LED_PIN 48  // Board-Version 1.1: 38
#endif
#endif

constexpr uint32_t LUX_EVERY_MS = 5000;       // Lichtsensor so oft lesen
constexpr uint32_t HEARTBEAT_MS = 60000;      // spätestens dann wieder melden (Server vergisst den Sensor nach 10 min)
constexpr uint32_t WIFI_RETRY_MS = 30000;     // WLAN weg: so oft neu versuchen
constexpr float LUX_MIN_STEP = 2.0;           // kleine Schwankungen im Dunkeln ignorieren

BH1750 lightMeter;
bool lightOk = false;
Preferences prefs;

// --- Einstellungen (bleiben nach dem Ausschalten erhalten) -----------------------------------
struct Config {
  String ssid, pass, server, code;
} cfg;

void loadConfig() {
  prefs.begin("wandsensor", true);
  cfg.ssid = prefs.getString("ssid", "");
  cfg.pass = prefs.getString("pass", "");
  cfg.server = prefs.getString("server", "");
  cfg.code = prefs.getString("code", "");
  prefs.end();
}

bool configured() { return cfg.ssid.length() && cfg.server.length() && cfg.code.length(); }

// --- Status-LED ---------------------------------------------------------------------------
// Nicht eingerichtet: langsam blinken · verbindet: schnell blinken · danach: an, solange jemand da ist
void led(bool on) {
#if defined(BOARD_C3)
  digitalWrite(PIN_LED, on ? LOW : HIGH);
#else
  neopixelWrite(RGB_LED_PIN, 0, on ? 30 : 0, 0);
#endif
}

// --- WLAN ---------------------------------------------------------------------------------
bool connectNow = true;
uint32_t lastWifiTry = 0;

void wlan() {
  if (WiFi.status() == WL_CONNECTED || !cfg.ssid.length()) return;
  if (!connectNow && millis() - lastWifiTry < WIFI_RETRY_MS) return;
  connectNow = false;
  Serial.printf("Verbinde mit WLAN „%s“ …\n", cfg.ssid.c_str());
  WiFi.mode(WIFI_STA);
  WiFi.begin(cfg.ssid.c_str(), cfg.pass.c_str());
  for (int i = 0; i < 60 && WiFi.status() != WL_CONNECTED; i++) {
    led(i % 2);
    delay(250);
  }
  led(false);
  lastWifiTry = millis();
  if (WiFi.status() == WL_CONNECTED) Serial.printf("Verbunden, IP %s\n", WiFi.localIP().toString().c_str());
  else Serial.println("WLAN nicht erreicht – neuer Versuch in 30 s");
}

// --- Server -------------------------------------------------------------------------------
// Hinweis: Das Zertifikat wird nicht geprüft (setInsecure), damit es ohne Zertifikatspflege läuft –
// der Display-Code erlaubt nur das Ansehen der Wandanzeige und das Melden des Sensors.
int lastAnswer = 0;  // letzte Antwort des Servers (200 = ok, 404 = Code unbekannt, 0 = nicht erreicht)

bool send(const String &body) {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiClientSecure tls;
  tls.setInsecure();
  HTTPClient http;
  http.setTimeout(8000);
  String server = cfg.server;
  while (server.endsWith("/")) server.remove(server.length() - 1);
  if (!http.begin(tls, server + "/api/wall/" + cfg.code + "/sensor")) return false;
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(body);
  http.end();
  lastAnswer = code > 0 ? code : 0;
  Serial.printf("%s → %d\n", body.c_str(), code);
  if (code == 404) Serial.println("Unbekannter Code – in der App ein Wanddisplay anlegen und den Sensor neu einrichten");
  return code == 200;
}

// --- Zustand --------------------------------------------------------------------------------
bool present = false;
bool sentPresent = false;
bool sentOnce = false;
uint32_t lastSeen = 0;
float lux = -1;
float sentLux = -1;
uint32_t lastLuxRead = 0;
uint32_t lastSend = 0;
uint32_t retryAt = 0;

bool detected() { return digitalRead(PIN_PRESENCE) == (PRESENCE_ACTIVE_HIGH ? HIGH : LOW); }

bool luxChanged() {
  if (lux < 0) return false;
  if (sentLux < 0) return true;
  float diff = fabsf(lux - sentLux);
  return diff >= LUX_MIN_STEP && diff >= sentLux * LUX_CHANGE_PERCENT / 100.0f;
}

// --- Einrichten über USB (Zeilen „fc:…“) -----------------------------------------------------
void printStatus() {
  bool wifi = WiFi.status() == WL_CONNECTED;
  Serial.printf("fc:status {\"version\":\"%s\",\"device\":\"wall-sensor\",\"ssid\":\"%s\",\"pass\":%s,\"server\":\"%s\",\"code\":\"%s\","
                "\"wifi\":%s,\"ip\":\"%s\",\"answer\":%d,\"present\":%s,\"light\":%s,\"lux\":%.1f}\n",
                FIRMWARE_VERSION, cfg.ssid.c_str(), cfg.pass.length() ? "true" : "false", cfg.server.c_str(), cfg.code.c_str(),
                wifi ? "true" : "false", wifi ? WiFi.localIP().toString().c_str() : "", lastAnswer,
                present ? "true" : "false", lightOk ? "true" : "false", lux);
}

void handleLine(String line) {
  line.trim();
  if (!line.startsWith("fc:")) return;
  line = line.substring(3);
  if (line == "status") return printStatus();
  if (line == "connect") {
    WiFi.disconnect();
    connectNow = true;
    sentOnce = false;  // gleich neu melden
    retryAt = 0;
    lastAnswer = 0;
    Serial.println("fc:ok connect");
    return;
  }
  if (line == "restart") {
    Serial.println("fc:ok restart");
    delay(200);
    ESP.restart();
  }
  if (line == "reset") {
    prefs.begin("wandsensor", false);
    prefs.clear();
    prefs.end();
    Serial.println("fc:ok reset");
    delay(200);
    ESP.restart();
  }
  if (!line.startsWith("set ")) {
    Serial.println("fc:err unbekannter Befehl");
    return;
  }
  int eq = line.indexOf('=');
  if (eq < 0) {
    Serial.println("fc:err ohne =");
    return;
  }
  String key = line.substring(4, eq), value = line.substring(eq + 1);
  if (key != "ssid" && key != "pass" && key != "server" && key != "code") {
    Serial.printf("fc:err %s\n", key.c_str());
    return;
  }
  prefs.begin("wandsensor", false);
  prefs.putString(key.c_str(), value);
  prefs.end();
  loadConfig();
  Serial.printf("fc:ok %s\n", key.c_str());
}

String eingabe;
void readLines() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (eingabe.length()) handleLine(eingabe);
      eingabe = "";
    } else if (eingabe.length() < 200) {
      eingabe += c;
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.printf("\nFamilyConnect Wandsensor %s\n", FIRMWARE_VERSION);
#if defined(BOARD_C3)
  pinMode(PIN_LED, OUTPUT);
#endif
  led(false);
  pinMode(PIN_PRESENCE, INPUT_PULLDOWN);
  Wire.begin(PIN_SDA, PIN_SCL);
  lightOk = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  Serial.println(lightOk ? "Lichtsensor BH1750 gefunden" : "Kein Lichtsensor (BH1750) – Dark Mode dann nach Uhrzeit");
  loadConfig();
  if (!configured()) Serial.println("Noch nicht eingerichtet – in der App „Sensor per USB einrichten“ wählen");
}

void loop() {
  readLines();
  uint32_t now = millis();

  // Anwesenheit: „weg“ erst, wenn der Radar PRESENCE_HOLD_S lang niemanden mehr sieht
  if (detected()) {
    if (!present) Serial.println("👁 jemand da");
    lastSeen = now;
    present = true;
  } else if (present && now - lastSeen > PRESENCE_HOLD_S * 1000UL) {
    present = false;
    Serial.println("💤 niemand da");
  }

  if (!configured()) {
    led((now / 1000) % 2);  // langsam blinken: wartet auf Einrichtung
    delay(50);
    return;
  }
  led(present);
  wlan();

  if (lightOk && now - lastLuxRead >= LUX_EVERY_MS) {
    lastLuxRead = now;
    float value = lightMeter.readLightLevel();
    if (value >= 0) lux = value;
  }

  bool presenceChanged = !sentOnce || present != sentPresent;
  if (WiFi.status() == WL_CONNECTED && (presenceChanged || luxChanged() || now - lastSend >= HEARTBEAT_MS) &&
      (int32_t)(now - retryAt) >= 0) {
    String body = "{\"present\":" + String(present ? "true" : "false");
    if (lux >= 0) body += ",\"lux\":" + String(lux, 1);
    body += "}";
    if (send(body)) {
      sentOnce = true;
      sentPresent = present;
      if (lux >= 0) sentLux = lux;
    } else {
      retryAt = now + 10000;  // nach Fehlern nicht ununterbrochen senden
    }
    lastSend = now;
  }
  delay(50);
}
