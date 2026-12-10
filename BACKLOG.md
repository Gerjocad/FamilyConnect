# Projekte und Ideen – Stand 06.12.2026

Was gerade läuft, was gemerkt ist und was erst auf Zuruf umgesetzt wird. Neue Ideen kommen hier dazu,
erledigte wandern nach unten.

## In Arbeit

- **„Wo bist du?“ Stufe 2 – automatische Antwort** (v1.74, braucht die neue Android-App): Fragt ein Admin, antworten
  alle Handys automatisch; fragen Eltern ein Kind, antwortet dessen Handy automatisch. Das Handy braucht den Standort
  „Immer erlauben“; die Person bekommt jedes Mal „… hat deinen Standort abgerufen“. Klappt es nicht, kommt nach 45 s
  die normale Frage. Muss auf echten Handys getestet werden (auch Stufe 1 mit Adresse und Karte).
- **Musik über Home Assistant** – laut Nutzer „sind wir dabei“; im Repo ist dazu noch nichts gebaut.

## Gebaut, wartet auf dich

- **Aufsteh-Ampel** ([hardware/aufsteh-ampel](hardware/aufsteh-ampel/), Plan: [docs/plaene/aufsteh-ampel.md](docs/plaene/aufsteh-ampel.md))
  – ESP32 + 8×8-Matrix (roter Mond, gelber Sonnenaufgang, ganze Sonne). Firmware, Verkabelung und Gehäuse (07.11.)
  fertig; ESP32-C3 SuperMini ist da. **App-Anbindung gebaut (17.11.):** Zeiten Schultage/freie Tage,
  Helligkeit, Vorschau, Einrichten per USB – noch nicht auf echter Hardware getestet. 
- **Wandsensor** ([hardware/wandsensor](hardware/wandsensor/)) – Radar weckt das Wanddisplay, BH1750 schaltet den
  Dark Mode. Teile sind da (09.12.). Firmware 2.0: Aufspielen im Browser und Einrichten per USB in der App
  (Geräte → Wanddisplay → „Sensor per USB einrichten“). Noch nicht auf echter Hardware getestet.
- **Autos** (v2.7) – Reiter „Autos“ mit Wartungsplan, Serviceheft und Push-Erinnerungen. Wartet auf die genauen
  Daten (HSN/TSN, Erstzulassung, TÜV-Monat, letzter Service bei wie viel km). HSN/TSN-Suche lädt das
  KBA-Verzeichnis auf den Server (braucht `pdftotext`, kommt mit dem Update) – auf dem echten Server noch ungetestet. Die Push-Erinnerungen sind noch
  nicht auf echten Handys getestet.
- **Zahnputzkamera** ([docs/plaene/zahnputz-kamera.md](docs/plaene/zahnputz-kamera.md)) – Kamera + KI-Auswertung,
  ob geputzt wird, dazu Geräuscherkennung der elektrischen Zahnbürste. Firmware, sobald die Teile da sind (erst
  Geräusch, dann Kamera); App-Einbindung („Punkt 2“) später. Keine Bilder speichern oder verschicken – Auswertung
  nur auf dem Gerät.

## Noch zu testen (Liste für dich, Stand 06.12.)

Abhaken bzw. hier löschen, sobald es geklappt hat. Alles andere ist am PC/Browser getestet.

- [ ] **Google-Drive-Sicherung einrichten** – Anleitung [deploy/BACKUP.md](deploy/BACKUP.md); danach in der App
      „Sicherung“ prüfen, ob die nächtliche Sicherung durchläuft.
- [ ] **Schlaflicht/Aufsteh-Ampel auf echter Hardware** – ESP32-C3 + 8×8-Matrix (V+/V-/IN), per USB einrichten,
      Zeiten aus der App (Mond → Sonnenaufgang → Sonne), Helligkeit, Vorschau.
- [ ] **Gehäuse-Testdruck Schlaflicht** – neues Raster (Lochabstand senkrecht 8,33 mm), Streuscheibe, Schrauben seitlich.
- [ ] **„Wo bist du?“ automatische Antwort** auf echten Handys (Standort „Immer erlauben“).
- [ ] **Smart Home mit den echten Tuya-Lampen und -Steckdosen** – schalten, dimmen.
- [ ] **Punkte bestätigen (v2.4)** – kommt die Nachricht bei beiden Eltern an, wenn ein Kind abhakt? Bekommt das Kind Bescheid?
- [ ] **Wandsensor bauen und per App einrichten** – Display geht an/aus, Dark Mode bei Dunkelheit.
- [ ] **Wanddisplay auf dem Fire-Tablet** – neuer dunkler Look, Haushaltsgeld, „Einkauf eintragen“-Tastenfeld.
- [ ] **„Ich gehe einkaufen“ und Abendessen-Abstimmung** – kommen die Benachrichtigungen auf den Handys an?
- [ ] **Anmeldung (v1.94)** – Sperre nach 5 Fehlversuchen samt Nachricht an den Admin, Passwort vergeben,
      „Überall abmelden“, Registrieren mit Einladungscode – einmal mit einem Testkonto durchspielen.
- [ ] **Offline in der Android-App (v1.96)** – Flugmodus an, App öffnen: kommt die Einkaufsliste (statt
      „Keine Verbindung“)? Etwas abhaken, Flugmodus aus – kommt es bei den anderen an? (Im Browser getestet; ob die
      Android-WebView die Oberfläche offline zwischenspeichert, ist noch offen. Vorher die App einmal mit Netz öffnen.)
- [ ] **Schule (v1.95)** – Erinnerung an Klassenarbeiten (3 Tage vorher und am Vortag um 17 Uhr) auf dem Handy.
- Termin: **Tuya-Testzugang läuft ca. Mai 2027 ab** (für 6 Monate verlängert) – dann erneut verlängern
  ([deploy/TUYA.md](deploy/TUYA.md)).

## Gemerkt – erst auf Zuruf umsetzen

- **„Bitte lüften“-Lampe** – kommt noch: WS2812B-Ring leuchtet blau, solange die Luftfeuchte des Tuya-Thermometers
  über dem Grenzwert liegt (Werte/Grenzen aus dem Raumklima der App), geht nach dem Lüften wieder aus.
- **Wochenplan-Assistent** für den Essensplan – als Nächstes vormerken.
- **Taschengeld-Konto** – Idee muss noch ausgearbeitet werden (Kontostand je Kind, wöchentliche Gutschrift,
  Ausgaben, evtl. Verbindung zu Punkten).
- **Familien-Dokumente** (Impfpass, Versicherungskarten, WLAN …) – nur mit echter Sicherheit: Dateien verschlüsselt
  auf dem Server, Zugriff nur für Eltern, PIN/zweite Bestätigung, kein Vorschaubild im Cache.
- **„Wo bist du?“: Karte direkt auf der Übersicht oder Familienkarte** (wer ist gerade wo) – erstmal nicht, merken.
- **Finanzen: Sparziel** – erstmal nicht, merken.

## Verworfen

- Familien-Station (rundes Display, RFID-Anhänger) – Idee nicht mehr gewollt
- Müllabfuhr automatisch aus dem ICS-Kalender – nicht benötigt (Dienste gibt es manuell)
- Barcode-Scanner für die Einkaufsliste – nicht benötigt
- iPhone-App – kein iPhone in der Familie

## Erledigt (Auswahl)

Feste Einkaufsliste mit Warengruppen · Dienste mit Rotation · Geburtstage mit Geschenkideen · Abstimmungen und
Familien-Umfrage (Essen → Essensplan, Ausflug → Kalender) · Ferien & Feiertage · Tuya-Raumklima (läuft) ·
Server-Update per Knopf · Google Kalender verbinden (mit Sichtbarkeit pro Kalender) · Smart Home (Tuya-Lampen und -Steckdosen schalten) · neues Wanddisplay · NFC-Aufkleber in der App beschreiben · Wunschliste · Wetter · Wanddisplay fürs Fire 7 mit
Fenerbahçe-Banner · Kalender: Logos (auch beide Wappen), Gegner-Assistent, Formel 1, Wischen, Termine absagen, Chat
bleibt beim Verschieben · Ausgeliehen · Orte mit „angekommen/losgegangen“ (Fehlmeldungen behoben) · Musik über
Spotify mit NFC-Karten · **Musik-Box** fertig gebaut und in Betrieb (07.11., [hardware/musikbox](hardware/musikbox/)) · Spiele (Tic-Tac-Toe, Vier gewinnt, Memory, Wörter raten, Kniffel online, Schiffe versenken;
„Du bist dran“ kommt) · Punkte & Belohnungen · „Wo bist du?“ mit Adresse und Karte · Finanzen (Aufteilung aufs
gemeinsame Konto, einmalige Zahlungen) · eigene Kürzel im Profilbild · Testfunktionen aufgelöst (alles freigegeben) · Anmeldung abgesichert (Sperre, Passwort durch Admin, Einladungscode, Geräte abmelden) · Schule: Stundenplan & Klassenarbeiten · Offline-Nutzung
