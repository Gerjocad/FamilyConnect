# Aufsteh-Ampel / Schlaflicht (ESP32 + 8×8-Matrix)

Ohne App, ohne WLAN: Die Matrix zeigt im Kreis einen **roten Mond**, einen **gelben Sonnenaufgang** (geht langsam
von unten auf) und die **ganze Sonne** (pulsiert sanft). Die **BOOT-Taste** auf dem ESP32 springt sofort zum
nächsten Bild. Der ganze Plan mit App-Anbindung steht in [docs/plaene/aufsteh-ampel.md](../../docs/plaene/aufsteh-ampel.md),
den Stand für einen eigenen Chat fasst [UEBERGABE.md](UEBERGABE.md) zusammen.

![Die drei Bilder](bilder.png)

## Verkabelung – 3 Kabel

![Verkabelung](verkabelung.png)

| Matrix | ESP32-S3-DevKitC-1 | ESP32-C3 SuperMini |
| --- | --- | --- |
| **V+** (oder „5V“, „VCC“) | 5V | 5V |
| **V-** (oder „GND“) | GND | GND |
| **IN** (oder „DIN“ – Eingang, nicht OUT/DOUT!) | GPIO 4 | GPIO 4 |

- Die Matrix hat zwei Anschlussseiten: **DIN** (Eingang) und **DOUT** (Ausgang zum nächsten Panel). Nur DIN benutzen –
  oft zeigt ein kleiner Pfeil auf der Platine *in* die Matrix hinein.
- Optional, aber gut: **330 Ω** in die Datenleitung und **1000 µF Elko** zwischen 5V und GND direkt an der Matrix
  (langes Bein = Plus an 5V).
- Strom über das USB-Kabel des ESP32 reicht – die Helligkeit ist im Programm auf ca. 15 % begrenzt.

## Mit der App (Zeiten und Helligkeit)

Seit Firmware 2.0 holt sich das Licht alle 20 Sekunden den Plan vom Server:

1. App → **Schlaflicht** (im Menü unter „Familie“, nur für Eltern) → **Neues Schlaflicht** anlegen.
2. Beim Licht unter „Gerät“ → **Per USB einrichten** (am PC in Chrome/Edge): Firmware aufspielen, dann WLAN-Name
   und -Passwort eingeben → **Auf das Licht übertragen**. Das Passwort geht nur über das USB-Kabel ans Licht.
3. In der App die Zeiten einstellen – **Mond ab**, **Sonnenaufgang ab**, **Sonne ganz oben**, **Licht aus** – getrennt
   für **Schultage** und **freie Tage** (Sa/So, Feiertage, Schulferien). Der Mond am Abend richtet sich nach dem
   nächsten Morgen (freitags gilt schon die Zeit für freie Tage).
4. **Helligkeit** für Sonne und Mond (Mond auf „aus“ = nachts dunkel). Mit den **Vorschau**-Knöpfen zeigt das Licht
   eine Minute lang Mond, Sonnenaufgang oder Sonne – so lässt sich die Helligkeit am Bett ausprobieren.

Ohne WLAN läuft das Licht mit dem zuletzt geladenen Plan weiter. Nach einem Stromausfall ohne WLAN kennt es die
Uhrzeit nicht und zeigt einen **blau blinkenden Punkt** oben rechts, bis es den Server wieder erreicht.
Ohne Einrichtung zeigt es zur Probe Mond → Sonnenaufgang → Sonne im Kreis. **BOOT-Taste:** Vorschau (jeder Druck
zeigt 15 s das nächste Bild).

## Aufspielen

**Am einfachsten im Browser** (ohne Programmier-Software): am PC in Chrome oder Edge die App öffnen →
**Familie & Profil → Geräte → Schlaflicht → „Firmware im Browser aufspielen“** (Adresse `/schlaflicht`).
ESP32 per USB-C anstecken, „ESP32 auswählen“ (Eintrag „USB JTAG/serial“), „Firmware aufspielen“ – fertig.
Die Datei dafür baut `firmware/web-firmware.sh` (→ `client/public/firmware/aufsteh-ampel/ampel-c3.bin`).

Oder wie bei der Musik-Box mit VS Code + PlatformIO:

```
cd hardware/aufsteh-ampel/firmware
pio run -e c3 -t upload      # ESP32-C3 SuperMini (auch die blaue „Plus“-Variante)
pio run -e s3 -t upload      # oder ESP32-S3-DevKitC-1
pio device monitor           # zeigt „🌙 Mond“, „🌅 Sonnenaufgang“, „☀️ Sonne“
```

Kein `config.h` nötig – es gibt kein WLAN-Passwort.

**ESP32-C3 SuperMini Plus** (blau, mit Keramik-Antenne und kleinem Antennenstecker): Die Anschlüsse sind am Rand
beschriftet – Matrix an **5V**, **G**/**GND** und **4**. Die externe Antenne wird nicht gebraucht. Klappt das
Aufspielen nicht: **BOOT** gedrückt halten, kurz **RST** drücken, BOOT loslassen, nochmal versuchen.

## Anpassen

In `firmware/include/einstellungen.h`:

| Einstellung | Wofür |
| --- | --- |
| `HELLIGKEIT`, `HELLIGKEIT_MOND` | Helligkeit (0–255) |
| `DAUER_MOND`, `DAUER_SONNENAUFGANG`, `DAUER_SONNE` | Sekunden je Bild |
| `SONNE_GRUEN` | 1 = ganze Sonne in Grün (Ampel: „darfst aufstehen“) |
| `ZICKZACK` | **Bild zerstückelt?** → auf 1 stellen (viele biegsame Matrizen laufen im Zickzack) |
| `SPIEGELN`, `KOPFUEBER` | Bild seitenverkehrt oder auf dem Kopf? |

Die Bilder selbst stehen oben in `firmware/src/main.cpp` als 8 Zeilen Text (`R` rot, `O` orange, `Y` gelb, `G` grün,
`.` aus) – einfach Zeichen ändern und neu aufspielen.

## Wenn etwas nicht geht

| Problem | Lösung |
| --- | --- |
| Gar nichts leuchtet | DIN statt DOUT? 5V wirklich an 5V (nicht 3V3)? GND verbunden? |
| Nur die erste LED flackert / Farben wild | GND gemeinsam? 330-Ω-Widerstand einsetzen, Kabel kürzer |
| Bild sieht zerhackt aus | `ZICKZACK 1` |
| Bild seitenverkehrt / oben-unten vertauscht | `SPIEGELN 1` bzw. `KOPFUEBER 1` |
| Upload klappt nicht (C3) | BOOT halten, RESET kurz drücken, BOOT loslassen, nochmal hochladen |

## Gehäuse (3D-Druck)

![Teile des Gehäuses](3d/vorschau.png)

Würfel 78 × 78 × 34 mm. Vorne leuchtet die Matrix durch eine eigene Streuscheibe (z. B. aus transparentem oder
weißem Filament); dahinter trennt ein Raster mit 64 Kammern die LEDs, damit Mond und Sonne aus klaren Punkten
bestehen. USB-C kommt oben heraus. Modell zum Anpassen: [3d/aufsteh-ampel.scad](3d/aufsteh-ampel.scad)
(Maße der Matrix: 65,5 × 66,5 mm, Löcher Ø 2,5 im Abstand 49 × 25 mm; LED-Abstand 8,17 mm waagerecht, 8,33 mm senkrecht).

| Datei | Was | Wie drucken |
| --- | --- | --- |
| [raster_test.stl](3d/raster_test.stl) | **Zuerst:** 4 mm flaches Raster zum Probieren | wie das Raster |
| [gehaeuse.stl](3d/gehaeuse.stl) | Gehäuse mit Rahmen vorne | Front nach unten, ohne Stützen, Farbe nach Wunsch |
| [streuscheibe.stl](3d/streuscheibe.stl) | Streuscheibe 1,2 mm | **transparent oder weiß**, flach, 100 % Füllung |
| [raster.stl](3d/raster.stl) | Raster mit 64 Kammern und 6 Schraubdomen | Kragen nach unten, ohne Stützen; gern schwarz oder grau |
| [rueckwand.stl](3d/rueckwand.stl) | Rückwand mit Halter für den ESP32-C3 SuperMini | glatte Seite nach unten |

**Test zuerst:** `raster_test.stl` auf die Matrix legen (Dome zur Platine) und einschalten. Sitzt jede LED mittig in
ihrem Kästchen und passen die Dome auf die Löcher? Dann das ganze Raster drucken. Sonst sag Bescheid, dann passe
ich den LED-Abstand im Modell an.

**Tipp für die Streuscheibe:** Transparentes Filament wird beim Drucken milchig – genau das streut das Licht schön.
Zu durchsichtig (man sieht die einzelnen LEDs)? Dann die Scheibe in Weiß drucken oder im Modell `scheibe` dicker
machen.

**Zusammenbau**

1. Kabel an die Matrix löten (5V, GND, DIN – siehe oben) und nach hinten führen.
2. Raster auf die LED-Seite der Matrix legen (Dome zu den Löchern) und mit **4–6 Schrauben M2 × 6** von hinten durch
   die Platine in die Dome schrauben – nur leicht anziehen.
3. Streuscheibe **von hinten** ins Gehäuse legen – sie fällt bis nach vorne in den Rahmen (innen ist alles frei).
4. Raster + Matrix dahinter einsetzen: der Kragen des Rasters rutscht in die Vertiefung und hält die Scheibe fest.
5. **Später für die App:** Berührungssensor TTP223 innen oben rechts in die dünne Stelle kleben (außen ist dort ein
   kleiner Punkt zum Antippen), Lichtsensor BH1750 innen oben links unter das kleine Loch kleben.
6. ESP32-C3 in den Halter der Rückwand legen, **USB-C nach oben** (zur Aussparung), mit einem Klecks Heißkleber
   sichern. Den Elko unten daneben legen.
7. Rückwand aufsetzen – ihre vier Stifte drücken die Matrix nach vorn – und mit **4 Schrauben M2 × 8** (Senkkopf)
   **seitlich** festschrauben: je zwei links und rechts durch die Gehäusewand in die Blöcke der Rückwand. Das
   USB-Kabel kommt oben heraus.

## Was die Punkte bedeuten (Firmware 2.2)

- **Links unten lila:** keine WLAN-Verbindung, das Licht versucht es (alle 30 Sekunden neu).
- **Links unten grün (10 Sekunden):** gerade mit dem WLAN verbunden.
- **Rechts oben blau blinkend:** WLAN ist da, aber die Uhrzeit/Zeiten vom Server fehlen noch.
- Bild um 180° drehen: Schalter in der App beim Schlaflicht (ab Firmware 2.1).
