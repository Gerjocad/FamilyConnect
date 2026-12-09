# Wandsensor fürs Wanddisplay

Kleiner ESP32 neben dem Fire-Tablet: Der Radar HLK-LD2402 erkennt Menschen – auch wenn sie still stehen. Kommt jemand, geht die Wandanzeige (`/wand`) an. Ist niemand da, wird sie nach der
eingestellten Zeit schwarz. Wird es dunkel, schaltet sie in den Dark Mode.

**Bauanleitung mit Teileliste, Verkabelungsplan und allen Schritten:** [Anleitung-Wandsensor.pdf](Anleitung-Wandsensor.pdf)

| Ordner | Inhalt |
| --- | --- |
| `3d/` | `wandsensor.scad` (OpenSCAD, Parameter `board` = c3/s3) und fertige STL-Dateien |
| `firmware/` | PlatformIO-Projekt, Umgebungen `c3` (ESP32-C3 SuperMini) und `s3` (ESP32-S3-DevKitC-1). Feineinstellungen in `include/einstellungen.h`; `web-firmware.sh` baut die Datei fürs Aufspielen im Browser |
| `anleitung/` | `einrichten-seite.py` fügt die Seite „Einrichten per App“ ins PDF ein |

## Einrichten (Firmware 2.0)

Am PC in Chrome/Edge: **Familie & Profil → Geräte → Wanddisplay → „Sensor per USB einrichten“**. Dort Firmware
aufspielen und WLAN übertragen – Server und Display-Code kommen automatisch dazu. Das WLAN-Passwort geht nur über
das USB-Kabel an den ESP32. Kein `config.h` mehr nötig.

Blaue LED: langsam blinkend = nicht eingerichtet · schnell blinkend = verbindet · an = jemand da.

## Kurz: Verkabelung

| Sensor-Pin | ESP32-C3 SuperMini | ESP32-S3-DevKitC-1 |
| --- | --- | --- |
| BH1750 VCC / GND / SDA / SCL | 3V3 / GND / 6 / 7 | 3V3 / GND / 8 / 9 |
| Radar HLK-LD2402 VCC / GND / OUT | 3V3 / GND / 3 | 3V3 / GND / 4 |

## Server

Der Sensor meldet sich mit dem Code des Wanddisplays: `POST /api/wall/<code>/sensor {"present": true, "lux": 12.5}`.
Ruhezeit und Dark-Mode-Schwelle stellt man in der App unter **Familie & Profil → Geräte → Wanddisplay** ein.
