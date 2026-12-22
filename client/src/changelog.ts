// Änderungsverlauf für die Seite „Neuigkeiten“ (Familie & Profil → Neuigkeiten).
// Bei jeder Änderung oben einen Eintrag ergänzen – neueste Version zuerst.
// `apk: true` markiert Versionen, für die das App-Update (neue APK) nötig ist.

export interface ChangelogEntry {
  version: string;
  date: string; // JJJJ-MM-TT
  title: string;
  changes: string[];
  apk?: boolean;
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.9',
    date: '2026-12-22',
    title: 'Finanzen: Überweisung ganz oben, Platz am Breitbild',
    changes: [
      'Ganz oben: „Mit dem Gehalt von Dezember überweisen – für Januar“ mit dem Betrag für jeden und Haken „überwiesen“; mit Pfeilen durch die Monate',
      'Extrakonten bekommen das Geld jetzt vom gemeinsamen Konto: kein automatischer Vorschlag mehr, den Betrag trägst du am Monatsende ein – „Bleibt frei“ bei dir wird nicht mehr gekürzt',
      'Statt der Jahresübersicht „Die nächsten Monate“: 4 Monate, mit Pfeilen monatsweise weiter; Export weiter fürs ganze Jahr',
      'Auf sehr breiten Bildschirmen wird die ganze Breite genutzt: Übersicht und Monate nebeneinander, die Karten lückenlos auf Spalten verteilt',
    ],
  },
  {
    version: '2.8.2',
    date: '2026-12-15',
    title: 'Übungen: falsche Aufgaben kommen wieder',
    changes: [
      'Aufgaben, die ein Kind falsch gelöst hat, werden gesammelt und in die nächste Übung im selben Fach zufällig dazwischengemischt – so lange, bis sie richtig gelöst sind',
      'Beim Zuweisen steht, wie viele es sind; abschalten mit einem Haken',
      'Eltern sehen in der Auswertung 🔁 bei Wiederholungen, das Kind merkt nichts',
      'Behoben: Bei Auswahl-Aufgaben wie „1/2“ und „−1/2“ wurde manchmal die falsche Lösung gespeichert',
    ],
  },
  {
    version: '2.8.1',
    date: '2026-12-15',
    title: 'Übungen aus dem Chat einfügen',
    changes: [
      '„Selbst eintragen“ hat jetzt ein Textfeld: Aufgaben, die Claude im Chat geschrieben hat, einfach hineinkopieren – Frage, Art, Lösung, Tipp und Erklärung werden automatisch erkannt',
      'Funktioniert ohne KI-Schlüssel auf dem Server',
    ],
  },
  {
    version: '2.8',
    date: '2026-12-14',
    title: 'Neu: Übungen für die Kinder',
    changes: [
      'Neuer Bereich „Übungen“: Eltern wünschen sich Fach, Klasse und Thema – Claude stellt die Aufgaben zusammen (oder selbst schreiben)',
      'Vor dem Zuweisen lässt sich jede Aufgabe prüfen und ändern',
      'Mathe-Vorschläge für die 7. Klasse: rationale Zahlen (Plus & Minus, Mal & Geteilt, Zahlengerade, Brüche ↔ Dezimal, Klammern, Textaufgaben)',
      'Kinder lösen am Handy Aufgabe für Aufgabe: zwei Versuche, beim zweiten ein Tipp, danach Lösung mit Erklärung – Antworten wie −3/4, −0,75 oder −6/8 werden alle erkannt',
      'Pro richtiger Antwort gibt es automatisch Punkte; Eltern bekommen eine Nachricht, wenn die Übung fertig ist',
    ],
  },
  {
    version: '2.7.2',
    date: '2026-12-10',
    title: 'Autos: mehr Wartungspunkte',
    changes: [
      'Neue Punkte mit Richtwerten: Klimaservice, Wintercheck, Bremsbeläge, Bremsscheiben, neue Reifen, 12-Volt-Batterie, Luftfilter, Kühlmittel, Stoßdämpfer, Verbandkasten, Versicherung vergleichen (30.11.) – Diesel zusätzlich Kraftstofffilter, Mercedes Getriebeöl',
      'Punkte ohne Datum stehen gesammelt unter „Noch offen: wann zuletzt gemacht?“',
      'Schnellwahl „Noch nie gemacht“ (gerechnet ab Erstzulassung und 0 km) oder „Weiß ich nicht – ab heute rechnen“',
      'Bei schon angelegten Autos: „＋ Empfohlene Punkte ergänzen“',
    ],
  },
  {
    version: '2.7.1',
    date: '2026-12-10',
    title: 'Autos: Suche nach HSN/TSN',
    changes: [
      'Beim Anlegen oder Bearbeiten eines Autos: HSN (Fahrzeugschein Feld 2.1) und TSN (Feld 2.2) eintragen → Marke, Modell, kW/PS, Hubraum und Kraftstoff werden ausgefüllt',
      'Quelle ist das Typen-Verzeichnis des Kraftfahrt-Bundesamts; der Server lädt es beim ersten Suchen selbst (kann einmalig etwas dauern)',
      'Diesel bekommen keinen Punkt „Zündkerzen“, Elektroautos auch keinen „Zahnriemen“',
    ],
  },
  {
    version: '2.7',
    date: '2026-12-10',
    title: 'Neu: Autos mit Wartungsplan',
    changes: [
      'Neuer Reiter „Autos“ (nur Eltern, unter Zuhause): Autos anlegen, Kilometerstand eintragen',
      'Wartungsplan mit Richtwerten je Marke (Ford, Mercedes): Inspektion bzw. Service A/B, TÜV, Bremsflüssigkeit, Reifenwechsel, Zündkerzen, Zahnriemen – alles änderbar',
      'Erst nach dem ersten Kilometerstand wird gerechnet: fällig bei x km oder bis Datum – was zuerst kommt; die km pro Jahr lernt die App aus euren Einträgen',
      'Serviceheft: „Erledigt“ mit Datum, Kilometerstand, Kosten und Notiz – auch freie Einträge wie Reparaturen',
      'Erinnerung per Push an die Eltern, wenn etwas bald ansteht oder überfällig ist, und einmal im Monat an den Kilometerstand',
    ],
  },
  {
    version: '2.6.1',
    date: '2026-12-10',
    title: 'Übersicht: Termine wieder der Reihe nach',
    changes: [
      '„Die nächsten 7 Tage“: Tage stehen in der richtigen Reihenfolge, kein Tag mehr doppelt – im Tag erst Ganztägiges, dann nach Uhrzeit',
      'Termine wie „Papa Urlaub“ fallen auch hier weg, wenn der Urlaub schon eingetragen ist',
    ],
  },
  {
    version: '2.6',
    date: '2026-12-09',
    title: 'Einkaufszettel als Text einfügen',
    changes: [
      'In jeder Liste: „📋 Ganze Liste als Text einfügen“ – eine Zeile pro Artikel, z. B. aus WhatsApp kopiert',
      'Mengen werden erkannt: „4 Margarine“, „2 300g Milch“ → Milch · 2 × 300 g, „4mal 2 Kiwis“ → Kiwis · 4 × 2, „Milch 2x“, „Eier (10)“',
      'Vorher siehst du eine Vorschau; mehrere Zeilen direkt ins Eingabefeld einfügen öffnet sie automatisch',
    ],
  },
  {
    version: '2.5',
    date: '2026-12-09',
    title: 'Kalender: Symbole für Feiertage, Feste und Geburtstage',
    changes: [
      'Feiertage, Feste und Geburtstage haben jetzt ein Symbol – auch in der Handy-Ansicht (🎄 🐣 🇩🇪 🎂 …)',
      'Neu im Kalender: Heiligabend, Silvester, Advent, Nikolaus, Fasching, Muttertag, Halloween, St. Martin …',
      'Und die islamischen Feste: 🍬 Ramazan Bayramı, 🐑 Kurban Bayramı, 🌙 Ramadan, Kandil-Nächte – auch auf dem Wanddisplay',
      'Ein- und ausschaltbar unter Einstellungen → Kalender & Wetter',
      'Ist ein Urlaub eingetragen, erscheint ein Termin wie „Papa Urlaub“ nicht noch einmal zusätzlich',
    ],
  },
  {
    version: '2.4',
    date: '2026-12-09',
    title: 'Punkte: Eltern bestätigen',
    changes: [
      'Hakt ein Kind eine Aufgabe, Gewohnheit oder einen Dienst selbst ab, bekommen beide Eltern eine Nachricht',
      'Die Punkte zählen erst, wenn einer von euch auf der Punkte-Seite ✓ bestätigt – oder ✕ ablehnt; „Alle bestätigen“ geht auch',
      'Das Kind sieht, was noch wartet, und bekommt Bescheid, wenn bestätigt wurde',
      'Haken Eltern für ein Kind ab, zählt es sofort. Abschaltbar in den Punkte-Einstellungen',
    ],
  },
  {
    version: '2.3',
    date: '2026-12-09',
    title: 'Wandsensor per USB einrichten',
    changes: [
      'Familie & Profil → Geräte → Wanddisplay: neuer Link „Sensor per USB einrichten“',
      'Firmware im Browser aufspielen und WLAN übertragen – wie beim Schlaflicht, ohne PC-Programm',
      'Die App zeigt danach, ob WLAN, Server, Lichtsensor und Radar funktionieren',
    ],
  },
  {
    version: '2.2',
    date: '2026-12-08',
    title: 'Einkäufe nachträglich bearbeiten',
    changes: [
      'In der Einkaufsliste eines Budgets hat jeder Einkauf einen ✏️-Knopf',
      'Dort lassen sich Betrag, Notiz, Datum und Budget ändern – oder der Einkauf nachträglich aufteilen (z. B. 10 € davon auf Klamotten)',
      'Löschen geht jetzt auch über diesen Dialog',
    ],
  },
  {
    version: '2.1',
    date: '2026-12-08',
    title: 'Einkauf aufteilen',
    changes: [
      'Beim Einkauf eintragen gibt es „＋ Position abziehen“: z. B. 60 € bei Lidl, davon 10 € auf das Klamotten-Budget',
      'Eine Position kann auch auf „kein Budget“ gehen – dann zählt sie nirgends mit',
      'Darunter steht sofort, wie viel noch aufs eigentliche Budget geht',
    ],
  },
  {
    version: '2.0',
    date: '2026-12-08',
    title: 'Budgets: Rest aufs Sparkonto oder in den nächsten Monat',
    changes: [
      'Pro Budget wählbar, was am Monatsende übrig ist: 🐷 aufs Sparkonto – erst nach deiner Bestätigung („Überweisung bestätigen“) – oder ➡️ in den nächsten Monat mitnehmen',
      'Mitnehmen: 10 € übrig im Dezember → im Januar 10 € mehr; wer überzieht, hat im nächsten Monat entsprechend weniger',
      'Der Übertrag zählt überall mit: Finanzen, Übersicht und Wanddisplay',
    ],
  },
  {
    version: '1.99',
    date: '2026-12-08',
    title: 'Finanzen: eigene Extrakonten fürs Ersparte',
    changes: [
      'Neue Karte „Meine Extrakonten“ – z. B. Extrakonto 1 und 2, nur für dich sichtbar',
      'Je Konto: jeden Monat einen festen Betrag oder alles, was bei dir frei bleibt; der Betrag lässt sich vor dem Abhaken ändern',
      'Abhaken „überwiesen“ zählt den Kontostand hoch (Startstand einstellbar); in der Übersicht steht „Aufs Extrakonto“ und was danach frei bleibt',
    ],
  },
  {
    version: '1.98',
    date: '2026-12-07',
    title: 'Schlaflicht: WLAN-Anzeige',
    changes: [
      'Firmware 2.2: Ein Punkt links unten leuchtet lila, solange das Licht kein WLAN hat, und nach dem Verbinden 10 Sekunden grün (per USB neu aufspielen, WLAN und Code bleiben erhalten)',
    ],
  },
  {
    version: '1.97',
    date: '2026-12-07',
    title: 'Schlaflicht: Bild drehen',
    changes: [
      'Neuer Schalter „Bild um 180° drehen“ beim Schlaflicht – braucht einmal die neue Firmware 2.1 (per USB aufspielen, WLAN und Code bleiben erhalten)',
      'Admins können bei einem Mitglied auch einzelne angemeldete Geräte abmelden (🗑 neben dem Gerät)',
    ],
  },
  {
    version: '1.96',
    date: '2026-12-06',
    title: 'Offline nutzen',
    changes: [
      'Ohne Internet öffnet sich die App mit dem zuletzt geladenen Stand – Einkaufsliste, Listen, Termine, Aufgaben, Essensplan, Dienste, Schule u. a.',
      'Abhaken, Hinzufügen, Ändern und Löschen geht auch offline: Die Änderungen warten und werden automatisch gesendet, sobald wieder Verbindung besteht',
      'Oben zeigt ein Hinweis „📴 Offline“ und wie viele Änderungen noch warten',
    ],
  },
  {
    version: '1.95',
    date: '2026-12-06',
    title: 'Neu: Schule – Stundenplan und Klassenarbeiten',
    changes: [
      'Menü „Schule“: Stundenplan pro Kind zum Antippen und Ausfüllen (gleiche Stunde an mehreren Tagen auf einmal), mit Raum und Lehrkraft; heute und die laufende Stunde sind hervorgehoben',
      'Eltern stellen die Zeiten der Stunden ein (🕗 Zeiten)',
      'Klassenarbeiten, Tests und Referate mit Thema eintragen – erscheinen im Kalender; Erinnerung 3 Tage vorher zum Lernen und am Vortag',
      'Noten nachtragen, Schnitt pro Fach',
      'Neue Karte auf der Übersicht: Stundenplan für heute/morgen und anstehende Arbeiten – erscheint, sobald etwas eingetragen ist (verschieben/ausblenden über „Übersicht anpassen“)',
    ],
  },
  {
    version: '1.94',
    date: '2026-12-06',
    title: 'Mehr Sicherheit bei der Anmeldung',
    changes: [
      'Nach 5 falschen Passwörtern wird ein Konto gesperrt – ein Admin gibt es in den Einstellungen (Mitglied bearbeiten) wieder frei und bekommt eine Nachricht',
      'Admins können einem Mitglied ein neues Passwort geben und sehen, auf welchen Geräten es angemeldet ist („Überall abmelden“)',
      'Registrieren geht nur noch mit dem Einladungscode der Familie – man ist danach gleich in der Familie',
      'Eigenes Passwort ändern unter Einstellungen → „Passwort ändern“',
    ],
  },
  {
    version: '1.93',
    date: '2026-12-02',
    title: 'Finanzen: neue Reihenfolge bei „Gleich viel übrig“',
    changes: [
      'Erst wird von beiden Einkommen zusammen alles Geteilte abgezogen und der Rest halbiert – danach zieht jeder ab, was er allein zahlt. Eigene Ausgaben zahlt der andere also nicht mehr mit.',
    ],
  },
  {
    version: '1.92',
    date: '2026-12-01',
    title: 'Finanzen: immer „Gleich viel übrig“',
    changes: [
      'Die Aufteilung ist fest „Gleich viel übrig“ – beide behalten nach eigenen Ausgaben und Überweisung gleich viel',
      'Ausgaben vom eigenen Konto: nur noch 🤝 „Teilen wir uns“ oder 👤 „Zahle ich allein“ (bisherige „feste Kosten“ zählen jetzt als „Teilen wir uns“)',
    ],
  },
  {
    version: '1.91',
    date: '2026-12-01',
    title: 'Finanzen: Übersicht ganz oben, eigene Budgets, klarere Begriffe',
    changes: [
      'Ganz oben für alle drei Konten: was kommt rein, was wird fest abgebucht, was wird überwiesen und was bleibt frei verfügbar',
      'Eigene Budgets anlegen (z. B. Drogerie, Freizeit) – aufgebaut wie Lebensmittel, auch am Wanddisplay',
      'Klarere Namen: 🤝 Teilen wir uns · 📌 Zahle ich allein – feste Kosten · 👤 Zahle ich allein – aus meinem freien Geld',
    ],
  },
  {
    version: '1.90',
    date: '2026-12-01',
    title: 'Finanzen: klar, wovon was abgebucht wird',
    changes: [
      'Beim Anlegen: „Abgebucht von“ gemeinsames oder privates Konto',
      'Ausgaben vom privaten Konto zählen wählbar als 🏠 Familienkosten (werden geteilt, wer sie selbst zahlt, überweist weniger), 📌 eigene Fixkosten (z. B. Altersvorsorge – vorab abgezogen) oder 👤 private Ausgabe',
      'Bei jeder Person: Einkommen − fest verplant − private Ausgaben − Anteil Familienkosten = frei verfügbar',
    ],
  },
  {
    version: '1.89',
    date: '2026-12-01',
    title: 'Finanzen: Einträge verschieben',
    changes: [
      'Admins können Einnahmen und Ausgaben auf ein anderes Konto verschieben, z. B. vom eigenen aufs gemeinsame Konto – auf Wunsch erst ab einem bestimmten Monat',
    ],
  },
  {
    version: '1.88',
    date: '2026-11-29',
    title: 'Morgen-Nachricht, Ich gehe einkaufen, Abendessen-Umfrage',
    changes: [
      'Einkaufsliste: „🛒 Ich gehe einkaufen“ – alle bekommen Bescheid und können noch etwas dazuschreiben; neue Einträge kommen beim Einkäufer als Nachricht an',
      'Abendessen-Umfrage (Admins schalten sie ein): ist nichts geplant, fragt die App nachmittags alle – das Ergebnis kommt in den Essensplan',
      'Morgen-Nachricht (Test, nur Admins): jeden Morgen dein Tag als Push – Termine, Dienste, Aufgaben, Essen, Wetter, Haushaltsgeld',
      'Für Admins: Übersicht, wer welche Bereiche der App wie oft nutzt (ohne Inhalte)',
    ],
  },
  {
    version: '1.87',
    date: '2026-11-29',
    title: 'Finanzen: Zahlung in Raten',
    changes: [
      'Neue Zahlungsart „in Raten“: jede Rate mit Datum und Betrag (z. B. Klarna 17.12. 46 €, 17.01. 46 €, 17.02. 23 €) – jede Rate zählt in ihrem Monat',
      'Gesamtbetrag lässt sich automatisch gleichmäßig auf Monate verteilen; „Rate 2 von 3 · danach noch 23 €“ und Raten in „Größere Abbuchungen“',
    ],
  },
  {
    version: '1.86',
    date: '2026-11-29',
    title: 'Einkauf am Wanddisplay eintragen',
    changes: [
      'Wanddisplay: Knopf „Einkauf eintragen“ beim Haushaltsgeld – Betrag eintippen, Laden und wer eingekauft hat antippen, fertig',
      'Finanzen: Die Einkäufe stehen jetzt auch beim gemeinsamen Konto unter dem Haushaltsgeld (ausgegeben, übrig, Liste)',
    ],
  },
  {
    version: '1.85',
    date: '2026-11-29',
    title: 'Haushaltsgeld auf dem Wanddisplay',
    changes: [
      'Das Wanddisplay zeigt links, wie viel Haushaltsgeld diesen Monat noch übrig ist – mit Balken, aktualisiert sich sofort nach jedem Einkauf',
    ],
  },
  {
    version: '1.84',
    date: '2026-11-29',
    title: 'Haushaltsgeld auf der Übersicht, Finanzen am PC',
    changes: [
      'Übersicht: Karte „Haushaltsgeld“ – wie viel vom Budget noch übrig ist (mit „pro Tag“) und Einkauf direkt eintragen (nur Eltern)',
      'Finanzen am PC: mehrspaltig, Jahresübersicht mit allen 12 Monaten, Grafik „Wofür geht das gemeinsame Geld drauf?“ und Export als Tabelle für Excel',
    ],
  },
  {
    version: '1.83',
    date: '2026-11-29',
    title: 'Finanzen ausgebaut',
    changes: [
      'Beträge mit „gilt ab“ und „endet nach“: z. B. Mieterhöhung ab April – frühere Monate bleiben richtig; Einträge lassen sich ab einem Monat beenden',
      'Halbjährliche Zahlungen und Abbuchungsmonat: neue Karte „Größere Abbuchungen“ zeigt, wann was abgebucht wird',
      'Neue Aufteilung „Gleich viel übrig“: beide behalten nach Ausgaben und Überweisung gleich viel',
      'Überweisung pro Monat abhaken; Hinweis „Dauerauftrag anpassen“, wenn sich der Betrag ändert',
      'Haushaltsgeld: Budget festlegen, Einkäufe eintragen – was übrig bleibt, kommt aufs Sparkonto (zum Abhaken)',
    ],
  },
  {
    version: '1.82',
    date: '2026-11-26',
    title: 'Google Kalender in der App',
    changes: [
      'Familie & Profil → Kalender verbinden: eigene Google-Kalender (z. B. „Familie“ und „Privat“) in der App anzeigen',
      'Pro Kalender festlegen, wer die Termine sieht: nur ich, die ganze Familie oder ausgewählte Personen',
      'Die App gleicht alle 15 Minuten ab; die Termine sind mit 📅 markiert und werden im Google Kalender geändert',
      'Private Kalender erscheinen nicht auf dem Wanddisplay',
    ],
  },
  {
    version: '1.81',
    date: '2026-11-17',
    title: 'Schlaflicht mit Zeiten aus der App',
    changes: [
      'Neuer Bereich „Schlaflicht“ (für Eltern): Mond ab, Sonnenaufgang ab, Sonne ganz oben und Licht aus – getrennt für Schultage und freie Tage',
      'Wochenende, Feiertage und Schulferien gelten automatisch als freie Tage (abschaltbar)',
      'Helligkeit für Sonne und Mond einstellbar (Mond auch ganz aus) – mit einer Minute Vorschau direkt am Licht',
      'Einrichten per USB im Browser: Firmware aufspielen, WLAN und Gerätecode übertragen',
    ],
  },
  {
    version: '1.80',
    date: '2026-11-16',
    title: 'Schlaflicht im Browser aufspielen',
    changes: [
      'Familie & Profil → Geräte → Schlaflicht: Firmware für den ESP32-C3 SuperMini direkt im Browser aufspielen (am PC in Chrome/Edge), mit Anschlussplan',
    ],
  },
  {
    version: '1.79',
    date: '2026-11-16',
    title: 'Sicherung in Google Drive',
    changes: [
      'Der Server sichert jede Nacht alle Daten und Fotos – auf Wunsch zusätzlich in dein Google Drive (Einrichtung: deploy/BACKUP.md)',
      'Unter Familie & Profil → App & Server → Sicherung: wann zuletzt gesichert wurde, und „Jetzt sichern“',
      'Klappt die Sicherung nicht, bekommen Admins eine Nachricht',
    ],
  },
  {
    version: '1.78',
    date: '2026-11-08',
    title: 'Aufgeräumtes Menü und eigene Übersicht',
    changes: [
      'Menü in Gruppen (Essen, Familie, Zuhause, Freizeit, Anfragen & Feedback) – Gruppen lassen sich zuklappen',
      '„Familie & Profil“ steht jetzt unten im Menü bei deinem Namen',
      'Übersicht anpassen: oben auf „Anpassen“ tippen, Karten ein- und ausblenden und umsortieren – jeder für sich',
      'Neue Karte „Smart Home“ auf der Übersicht: Lampen und Steckdosen mit einem Tipp schalten',
    ],
  },
  {
    version: '1.77',
    date: '2026-11-07',
    title: 'Smart Home: Lampen und Steckdosen schalten',
    changes: [
      'Neuer Bereich „Smart Home“ im Menü: Tuya-Lampen und -Steckdosen an- und ausschalten, Lampen dimmen',
      'Knopf „Alle Lichter aus“',
      'Admins wählen unter Familie & Profil → Geräte aus, welche Geräte erscheinen – schalten darf jeder in der Familie alles',
    ],
  },
  {
    version: '1.76',
    date: '2026-11-06',
    title: 'Neues Aussehen fürs Wanddisplay',
    changes: [
      'Wanddisplay im dunklen Look mit farbigen Kacheln: Heute, Morgen und Wetter auf einen Blick',
      'Links Uhr und alle Familienmitglieder mit der Zahl ihrer heutigen Termine, darunter das Raumklima',
      'Unten Temperatur-Verlauf der nächsten Stunden (blau = Regen wahrscheinlich), Ringe für erledigte Termine, Regen und Luftfeuchte sowie die Pinnwand',
      'Eigene Kürzel werden jetzt auch auf dem Wanddisplay gezeigt',
    ],
  },
  {
    version: '1.75',
    date: '2026-11-04',
    title: 'Beschwerden weiterleiten',
    changes: [
      'Wer eine Beschwerde geschrieben hat, kann sie unter „Von mir“ mit „Weiterleiten“ an jemand anderen schicken – solange sie offen ist',
      'Die neue Person bekommt eine Nachricht; im Verlauf steht „Weitergeleitet von … an …“',
    ],
  },
  {
    version: '1.74',
    date: '2026-11-03',
    title: '„Wo bist du?“ antwortet automatisch',
    apk: true,
    changes: [
      'Fragt ein Admin, schickt jedes Handy den Standort automatisch – fragen Eltern ein Kind, antwortet dessen Handy automatisch',
      'Wer abgefragt wurde, bekommt jedes Mal die Nachricht „… hat deinen Standort abgerufen“',
      'Dafür braucht die Android-App den Standort „Immer erlauben“ (Knopf „Jetzt erlauben“ in der Karte „Wo bist du?“); sonst kommt nach kurzer Zeit die normale Frage',
      'Die Testfunktionen sind aus „Familie & Profil“ verschwunden – alles ist für alle freigegeben',
    ],
  },
  {
    version: '1.73',
    date: '2026-11-03',
    title: 'Musik-Box: Einrichten über beide USB-Buchsen',
    changes: [
      'Musik-Box-Firmware 2.1 antwortet an beiden USB-C-Buchsen des ESP32 – WLAN und Code kommen jetzt an, egal wo das Kabel steckt',
      'Die Box verbindet sich nach dem Übertragen sofort mit dem WLAN, ohne Neustart',
      'Behoben: Absturz der Einrichtungsseite beim Aufspielen in neueren Chrome-Versionen',
    ],
  },
  {
    version: '1.72',
    date: '2026-11-03',
    title: 'Musik-Box im Browser aufspielen und einrichten',
    changes: [
      'Musik → Musik-Box → „Per USB einrichten“: am PC in Chrome oder Edge die Firmware aufspielen – ohne Programme zu installieren',
      'WLAN-Name und Passwort eintippen, Server und Box-Code kommen automatisch dazu; das Passwort geht nur über das USB-Kabel an die Box',
      'Danach zeigt die Seite, ob die Box im WLAN ist und der Kartenleser gefunden wurde',
    ],
  },
  {
    version: '1.71',
    date: '2026-11-02',
    title: 'Finanzen: einmalige Zahlungen',
    changes: [
      'Bei „Wie oft“ gibt es jetzt „einmalig“ mit Monat – z. B. Urlaub im Juli, Klassenfahrt, Autoreparatur',
      'Oben lässt sich der Monat wechseln (‹ November 2026 ›): Überweisungen, Summen und was übrig bleibt werden für genau diesen Monat berechnet',
      'Einmalige Zahlungen späterer Monate stehen als Hinweis unter der Liste',
    ],
  },
  {
    version: '1.70',
    date: '2026-11-02',
    title: 'Eigene Kürzel im runden Bild',
    changes: [
      'Familie & Profil → Mein Profil: eigenes Kürzel (bis 3 Zeichen) statt nur dem Anfangsbuchstaben – praktisch, wenn zwei mit „S“ anfangen',
      'Admins können das Kürzel bei jedem Mitglied über den Stift in der Mitgliederliste ändern',
      'Das Kürzel erscheint überall in der App und auf dem Wanddisplay; leer lassen = automatisch aus dem Namen',
    ],
  },
  {
    version: '1.69',
    date: '2026-11-01',
    title: '„Wo bist du?“ schickt immer den genauen Standort',
    changes: [
      'Antworten geht nur noch mit Standort – die kurzen Sätze („Komme gleich“, „Hol mich bitte ab“ …) gibt es weiter als Nachricht dazu',
      'Wer gefragt hat, sieht die Adresse (Straße, Hausnummer, Ort), die Karte und die Genauigkeit – auch direkt auf der Übersicht und in der Benachrichtigung',
      '„Nicht jetzt“ bleibt möglich: Niemand wird ohne Zustimmung geortet',
    ],
  },
  {
    version: '1.68',
    date: '2026-11-01',
    title: 'Punkte und „Wo bist du?“ für alle',
    changes: [
      '„Wo bist du?“ steht jetzt für die ganze Familie auf der Übersicht: Person antippen – sie entscheidet selbst, ob sie ihren Standort schickt',
      'Punkte & Belohnungen sind keine Testfunktion mehr: Eltern sehen „Punkte“ im Menü und schalten es dort ein, danach sehen es auch die Kinder',
    ],
  },
  {
    version: '1.67',
    date: '2026-11-01',
    title: 'Neuer Bereich: Finanzen',
    changes: [
      'Nur für Eltern und Admins: Einkommen und eigene Ausgaben je Person, dazu Ausgaben und Einnahmen (z. B. Kindergeld) des gemeinsamen Kontos – monatlich, vierteljährlich oder jährlich',
      'Die App rechnet aus, wer monatlich wie viel aufs gemeinsame Konto überweist: nach Einkommen, nach dem, was übrig bleibt, oder mit eigenen Prozenten',
      'Manuelle Beträge je Person (+ zahlt mehr / − zahlt weniger) kommen obendrauf; fehlt dadurch Geld auf dem Konto, zeigt die App das an',
      'Eigene Ausgaben lassen sich als privat markieren – die sieht dann nur man selbst',
    ],
  },
  {
    version: '1.66',
    date: '2026-11-01',
    title: 'Familien-Umfrage: Essen und Ausflüge abstimmen',
    changes: [
      'Startseite: „Umfrage starten“ – Essen oder Ausflug wählen, Tag aussuchen, Antworten eintragen (bei Essen mit Vorschlägen aus den Rezepten)',
      'Haben alle abgestimmt und eine Antwort liegt vorne, wird das Ergebnis automatisch eingetragen: Essen in den Essensplan, Ausflüge als Termin in den Kalender (ganztägig oder mit Uhrzeit)',
      'Wer gefragt hat (oder die Eltern) kann die Umfrage auch vorher beenden; bei Gleichstand wählt man die Antwort aus',
      'Alle bekommen eine Nachricht mit dem Ergebnis; die Umfrage steht auch auf der Pinnwand',
    ],
  },
  {
    version: '1.65',
    date: '2026-10-29',
    title: 'Chat bleibt beim Verschieben erhalten',
    changes: [
      'Wird ein Termin auf einen anderen Tag gelegt, wandern die Kommentare mit und stehen unter dem aufklappbaren Punkt „Alter Chat“',
      'Auch bei Serien: verschiebt man die ganze Serie, rückt der Chat jedes Tages mit; ändert man nur einen Tag, nimmt dieser seinen Chat mit',
      'Kommentare von Terminen, die schon früher verschoben wurden, tauchen jetzt auch wieder als „Alter Chat“ auf',
    ],
  },
  {
    version: '1.64',
    date: '2026-10-29',
    title: 'Termine absagen statt löschen',
    changes: [
      'Im Termin gibt es jetzt „Absagen“: der Termin bleibt durchgestrichen im Kalender stehen (auch auf dem Wanddisplay), bei Serien wahlweise nur dieser Tag oder alle',
      'Mit „Findet doch statt“ lässt sich die Absage zurücknehmen; die Beteiligten bekommen jeweils eine Nachricht',
      'Für abgesagte Termine kommt keine Erinnerung mehr',
      'Startseite: Termine lassen sich direkt antippen und öffnen sich im Kalender',
    ],
  },
  {
    version: '1.63',
    date: '2026-10-29',
    title: '„Du bist dran“ kommt jetzt immer',
    changes: [
      'Tic-Tac-Toe, Vier gewinnt und Schiffe versenken: die Nachricht „Du bist dran“ kommt bei jedem Zug – auch wenn der andere schnell geantwortet hat (vorher erst nach einer Minute Pause)',
      'Ist die App gerade offen, zeigt das Handy die Nachricht nicht an – beim Spielen piept es also nicht dauernd',
    ],
  },
  {
    version: '1.62',
    date: '2026-10-29',
    title: 'Kniffel online zu dritt, zu viert …',
    changes: [
      'Kniffel → „Online einladen“: 1–5 Leute aus der Familie einladen, jeder spielt auf seinem Handy',
      'Alle sehen live, was gewürfelt wird; wer dran ist, bekommt eine Nachricht',
      'Gewürfelt wird auf dem Server – Ergebnisse kommen am Ende automatisch in die Bestenliste',
      'Laufende Kniffel-Spiele stehen unter Spiele → Laufende Partien',
    ],
  },
  {
    version: '1.61',
    date: '2026-10-29',
    title: 'Kniffel und Schiffe versenken',
    changes: [
      '🎲 Kniffel: 1–6 Spieler reihum auf einem Handy (Familie und Gäste), Würfel festhalten, Spielblatt mit Vorschau der Punkte, Bonus ab 63 – mit Familien-Bestenliste',
      '🚢 Schiffe versenken: gegen den Computer oder online gegen jemanden aus der Familie; Flotte zufällig aufstellen, Treffer = nochmal schießen, versenkte Schiffe werden aufgedeckt',
      'Online bleiben die Schiffe des Gegners auf dem Server verborgen – kein Schummeln möglich',
    ],
  },
  {
    version: '1.60',
    date: '2026-10-28',
    title: 'Spiele',
    changes: [
      'Neu im Menü: Spiele',
      '❌⭕ Tic-Tac-Toe und 🔴🟡 Vier gewinnt – zu zweit auf einem Handy, gegen den Computer (leicht/schwer) oder online gegen jemanden aus der Familie, jeder auf seinem Handy',
      'Online: Herausforderung per Nachricht, Züge erscheinen sofort beim anderen, Revanche mit einem Tipp',
      '🃏 Memory mit Tieren, Essen oder Sport – Bestenliste der Familie',
      '🔤 Wörter raten – mit Wörtern vom Computer oder einem eigenen Wort für die anderen',
    ],
  },
  {
    version: '1.59',
    date: '2026-10-26',
    title: 'Testfunktionen: „Wo bist du?“ und Punkte & Belohnungen',
    changes: [
      'Familie & Profil → Testfunktionen (nur Admins): neue Bereiche erst allein ausprobieren, später für die Familie freigeben',
      '📍 Wo bist du?: auf der Übersicht eine Person antippen – sie bekommt eine Nachricht und schickt ihren Standort, eine kurze Antwort oder „Nicht jetzt“; Anzeige mit Karte und „bei 🏫 Schule“, nach 24 Stunden gelöscht',
      '⭐ Punkte: Kinder sammeln automatisch für Aufgaben, Gewohnheiten und Dienste; Bonus/Abzug mit Grund; Belohnungen einlösen mit Ja/Nein der Eltern',
    ],
  },
  {
    version: '1.58',
    date: '2026-10-25',
    title: 'Logos übersichtlicher',
    changes: [
      'Kalender → Logos: Erklärung oben auf einen Satz gekürzt',
      'Gegner-Logos („nur zusammen mit“) stehen eingeklappt unter dem Logo, zu dem sie gehören – antippen zum Aufklappen',
    ],
  },
  {
    version: '1.57',
    date: '2026-10-25',
    title: 'Formel 1 im Kalender',
    changes: [
      'Familie & Profil → Kalender & Wetter: „🏁 Formel 1“ einschalten',
      'Rennsonntage erscheinen im Kalender mit 🏁 – beim Antippen: Grand Prix mit Flagge, Startzeit (deutsche Zeit), Strecke, Qualifying und Sprint-Wochenende',
      'Auf der Übersicht steht ab einer Woche vorher, wann das nächste Rennen ist; auf dem Wanddisplay am Renntag und am Vortag',
    ],
  },
  {
    version: '1.56',
    date: '2026-10-25',
    title: 'Alle Gegner-Logos auf einmal',
    changes: [
      'Kalender → + → Logos → beim Verein „⚽ Gegner-Logos suchen“: findet alle Gegner – aus deinen Terminen, der ganzen Liga und den Europapokal-/Pokalspielen',
      'Liste zum Abwählen, eigene Gegner lassen sich ergänzen',
      'Danach fragt die App Verein für Verein, welches Logo rein soll (Liga-Wappen und weitere Treffer) – antippen, überspringen oder beenden',
      'Jedes Logo wird gleich als „nur zusammen mit“ dem Verein gespeichert',
    ],
  },
  {
    version: '1.55',
    date: '2026-10-25',
    title: 'Monat wechseln durch Wischen',
    changes: [
      'Kalender: im Monat nach links wischen = nächster Monat, nach rechts = vorheriger – mit kurzer Schiebe-Animation',
      'Im Monatskalender öffnet Wischen vom linken Rand nicht mehr das Menü',
    ],
  },
  {
    version: '1.54',
    date: '2026-10-25',
    title: 'Logos ändern',
    changes: [
      'Kalender → + → Logos: mit dem Stift ein vorhandenes Logo ändern – Stichwort, „Nur zusammen mit“, Wanddisplay und Bild (auch über die Logo-Suche)',
    ],
  },
  {
    version: '1.53',
    date: '2026-10-25',
    title: 'Logos suchen statt Datei suchen',
    changes: [
      'Kalender → + → Logos → „Logo suchen“: Vereinswappen und Bilder aus Wikipedia direkt in der App finden, antippen = übernehmen',
      '„Bei Google suchen“ öffnet die Google-Bildersuche; dort „Bildadresse kopieren“ und in der App einfügen – der Server lädt das Bild',
      'Eigene Datei geht weiterhin',
    ],
  },
  {
    version: '1.52',
    date: '2026-10-25',
    title: 'Spieltag groß auf dem Wanddisplay',
    changes: [
      'Kalender → + → Logos: bei einem Logo „Groß auf dem Wanddisplay“ einschalten (z. B. Fenerbahçe)',
      'Spielt Fenerbahçe heute oder morgen, zeigt das Wanddisplay das Spiel groß mit beiden Wappen, Uhrzeit und Ort',
      'Am Spieltag mit Countdown („noch 2 Std. 40 Min.“), während des Spiels „Läuft gerade“',
    ],
  },
  {
    version: '1.51',
    date: '2026-10-25',
    title: 'Beide Wappen bei Spielen',
    changes: [
      'Kalender → + → Logos: neues Feld „Nur zusammen mit“ – z. B. „Galatasaray“ nur zusammen mit „Fenerbahçe“',
      'Bei „Fenerbahçe – Galatasaray“ stehen beide Wappen nebeneinander, in der Reihenfolge des Titels (Heim zuerst)',
      'Spiele ohne Fenerbahçe (z. B. „Galatasaray – Beşiktaş“) bekommen kein Wappen',
      'Gilt in Kalender, Übersicht und auf dem Wanddisplay',
    ],
  },
  {
    version: '1.50',
    date: '2026-10-25',
    title: 'Orte: keine falschen „losgegangen“-Meldungen mehr',
    changes: [
      '„Losgegangen“ kommt erst, wenn man 5 Minuten wirklich weg ist – springt das GPS im Haus kurz aus dem Kreis und zurück, gibt es weder „losgegangen“ noch „angekommen“',
      'Die Meldung zeigt trotzdem die Uhrzeit, zu der man tatsächlich losgegangen ist',
      'Auf dem Handy gilt jetzt für jeden Ort mindestens ein Radius von 100 m (darunter meldet Android unzuverlässig)',
    ],
  },
  {
    version: '1.49',
    date: '2026-10-24',
    title: 'Wanddisplay mit Näherungs- und Lichtsensor',
    changes: [
      'Wanddisplay: mit einem kleinen Sensor (ESP32 + Radar + Lichtsensor) geht die Anzeige an, wenn jemand davorsteht – auch wenn man still steht, und wird schwarz, wenn niemand da ist',
      'Wird es dunkel, wechselt das Wanddisplay von selbst in den Dark Mode',
      'Familie & Profil → Geräte → Wanddisplay: Sensorstand sehen, Ruhezeit und Dark-Mode-Helligkeit einstellen',
      'Bauanleitung, 3D-Druckdateien und Software liegen im Ordner hardware/wandsensor',
    ],
  },
  {
    version: '1.48',
    date: '2026-10-24',
    title: 'Musik-Box zum Selberbauen',
    changes: [
      'Musik → Musik-Box: Code für die selbstgebaute Box mit Kartenleser (ESP32) – Karte rein = Playlist läuft, Karte raus = Pause, wieder rein = weiter',
      'Drehknopf an der Box für die Lautstärke, Tasten für Titel vor/zurück',
      'Musik → „Cover für die Karten ausdrucken“: Spotify-Cover in Originalgröße (62 × 62 mm) zum Aufkleben',
      'Bauanleitung, 3D-Druckdateien und Software liegen im Ordner hardware/musikbox',
    ],
  },
  {
    version: '1.47',
    date: '2026-10-23',
    title: 'Musik mit Spotify',
    changes: [
      'Neu im Menü: Musik – ein Admin verbindet einmal Spotify (Premium), Eltern legen Musik-Karten für Playlists an',
      'Antippen einer Karte startet die Playlist auf dem Lautsprecher, z. B. dem Google Home; Pause, Weiter und Lautstärke direkt in der App',
      'Jede Karte lässt sich auf einen NFC-Aufkleber schreiben: Handy dranhalten → die Musik läuft',
      'Lautsprecher automatisch (das zuletzt aktive Gerät) oder fest wählbar',
    ],
  },
  {
    version: '1.46',
    date: '2026-10-22',
    title: 'Ein NFC-Aufkleber für alle',
    changes: [
      'Haben mehrere Personen eine Gewohnheit mit gleichem Namen (z. B. „Duschen“), reicht ein Aufkleber: jeder hakt damit seine eigene ab',
      'Groß-/Kleinschreibung und Emojis im Namen sind dabei egal; in der Gewohnheit steht, für wen der Aufkleber noch gilt',
    ],
  },
  {
    version: '1.45',
    date: '2026-10-22',
    title: 'Pinnwand: Kommentare und Reaktionen',
    changes: [
      'Unter jedem Beitrag reagieren mit 8 Smileys: 👍 ❤️ 😂 😮 😢 😡 🎉 🙏 – nochmal tippen nimmt die Reaktion zurück',
      'Beiträge kommentieren; wer den Beitrag geschrieben oder schon kommentiert hat, bekommt Bescheid',
      'Neue Kommentare und Reaktionen auf deine Beiträge erscheinen auch in der 🔔-Glocke',
    ],
  },
  {
    version: '1.44',
    date: '2026-10-21',
    title: 'Erledigte Erinnerungen verschwinden',
    changes: [
      'Hakst du eine Gewohnheit ab (z. B. per NFC-Aufkleber), verschwindet die Erinnerung dazu von selbst aus den Benachrichtigungen',
      'Genauso bei erledigten Aufgaben und Diensten – auch wenn sie auf einem anderen Gerät abgehakt wurden',
    ],
  },
  {
    version: '1.43',
    date: '2026-10-21',
    title: 'Übersicht: Wo ist wer?',
    changes: [
      'Neue Karte auf der Übersicht: wer gerade an welchem Ort ist („🏫 Schule · seit 7:52“) und wer unterwegs ist („unterwegs seit 13:10 · von Schule“)',
      'Erscheint nur, wenn jemand sein Ankommen teilt; aktualisiert sich live',
    ],
  },
  {
    version: '1.42',
    date: '2026-10-21',
    title: 'Ausgeliehen: Erinnerung frei wählbar',
    changes: [
      'Bei jeder Ausleihe wählbar, wie früh erinnert wird: nur am Tag, 1, 2, 3, 5 Tage oder 1 Woche vorher (um 17 Uhr, dazu immer am Rückgabetag um 7 Uhr)',
      'Die letzte Auswahl wird für die nächste Ausleihe übernommen',
    ],
  },
  {
    version: '1.41',
    date: '2026-10-21',
    title: 'Orte auf der Karte',
    changes: [
      'Orte werden auf einer Karte gezeigt – mit Kreis für den Radius, in dem „angekommen“ gilt',
      'Ort festlegen per Adresssuche, Antippen der Karte oder Verschieben des Symbols; der Kreis wächst live mit dem Radius',
      'Schnellwahl für den Radius: 50 m (Haus), 100 m, 150 m (Schule), 250 m (Gelände)',
      'Übersichtlicher in drei Schritten: Orte · Teile ich mein Ankommen? · Worüber möchte ich Bescheid bekommen?',
      'Je Person und Ort zwei große Schalter „Ankommen“ und „Losgehen“, Zeitfenster per Antippen („Nur Mo–Fr“, „Nur von … bis …“) und ein Satz zur Kontrolle; speichert von selbst',
    ],
  },
  {
    version: '1.40',
    date: '2026-10-21',
    title: 'Orte: angekommen & losgegangen',
    apk: true,
    changes: [
      'Familie & Profil → Orte & Ankommen: Eltern legen Orte an (Zuhause, Schule, Arbeit …) – Adresse suchen oder „Ich bin gerade hier“, Radius 50 m',
      'Jeder entscheidet selbst, ob er seine Ankunft/Abfahrt teilt – geteilt wird nur „angekommen/losgegangen“, nie der genaue Standort oder Weg',
      'Jeder wählt selbst, worüber er Bescheid bekommt: je Person und Ort Ankommen und/oder Losgehen, auf Wunsch nur Mo–Fr oder zu bestimmten Uhrzeiten',
      'Android meldet das stromsparend selbst (meist 1–3 Minuten Verzögerung); „angekommen“ erst nach 2 Minuten vor Ort, gleiche Meldung höchstens alle 10 Minuten',
      'Familie & Profil ist jetzt übersichtlicher: Bereiche zum Aufklappen, am Computer zweispaltig',
    ],
  },
  {
    version: '1.39',
    date: '2026-10-21',
    title: 'Kontakte: Adresse öffnet Google Maps',
    changes: [
      'Adresse bei Kontakten jetzt mehrzeilig (Straße, PLZ Ort)',
      'Antippen der Adresse oder des 📍-Knopfs öffnet sie in Google Maps – am Handy direkt in der Maps-App',
    ],
  },
  {
    version: '1.38',
    date: '2026-10-21',
    title: 'Ausgeliehen – Bücher mit Rückgabedatum',
    changes: [
      'Neu im Menü: Ausgeliehen – Bücher (oder anderes) mit Rückgabedatum, Woher und für wen eintragen',
      'Der Rückgabetag steht mit 📚 im Kalender; „Verlängert“ schiebt ihn um 3 Wochen, „Zurückgegeben“ hakt ab',
      'Erinnerung am Vortag um 17 Uhr und am Tag selbst um 7 Uhr; auf der Übersicht steht, was heute/morgen fällig oder überfällig ist',
      'Kinder können ihre eigenen Ausleihen selbst eintragen und abhaken; das Wanddisplay zeigt Rückgaben ebenfalls',
    ],
  },
  {
    version: '1.37',
    date: '2026-10-21',
    title: 'Kommentare bei Beschwerden',
    changes: [
      'Unter jeder Beschwerde „Kommentieren“ – Absender, Empfänger und Eltern können darüber schreiben, auch nach dem Erledigen',
      'Neue Kommentare kommen als Benachrichtigung und in der 🔔-Glocke',
    ],
  },
  {
    version: '1.36',
    date: '2026-10-20',
    title: 'Wanddisplay',
    changes: [
      'Eigene Anzeige fürs Tablet an der Wand: Uhr, Datum, Wetter mit Hinweisen, Termine heute und morgen (mit Logos, Geburtstagen, Ferien, Urlaub), Raumklima und Pinnwand',
      'Läuft auch im Browser alter Tablets wie dem Fire 7 – ohne App und ohne Anmeldung, aktualisiert sich live',
      'Einrichten: Familie & Profil → Wanddisplay → Code erstellen, am Tablet „/wand“ öffnen und den Code eintippen; jederzeit wieder entfernbar',
      'Nachts (22–6 Uhr) wird die Anzeige dunkel',
      'Hält den Bildschirm selbst wach, wo der Browser das kann (z. B. Silk 108)',
      'Vollbild ohne Adressleiste: einmal aufs Display tippen; oder über „Zum Startbildschirm hinzufügen“ direkt im Vollbild starten',
      'Die App selbst funktioniert jetzt auch in Browsern ohne color-mix (Urlaubsfarben, Leisten)',
    ],
  },
  {
    version: '1.35',
    date: '2026-10-20',
    title: 'Wunschliste und Wetter',
    changes: [
      'Neu im Menü: Wünsche – jeder trägt ein, was er sich wünscht (mit Link, Preis und Notizen), Eltern auch für die Kinder',
      'Bei den anderen „🎁 Ich besorge das“ antippen, damit nichts doppelt gekauft wird – der Wünschende sieht das nie',
      'Bei Geburtstagen gibt es einen Sprung zur Wunschliste der Person',
      'Wetter auf der Übersicht: heute und morgen, mit Hinweisen wie „Regen ab 15 Uhr“, Regen bei einem Termin oder „Morgen früh Regen – Regenjacke bereitlegen“',
      'Den Ort fürs Wetter wählt ein Admin unter Familie & Profil',
    ],
  },
  {
    version: '1.34',
    date: '2026-10-20',
    title: 'Raumklima: mehr Thermometer werden erkannt',
    changes: [
      'Liest Werte jetzt auch über weitere Tuya-Schnittstellen und erkennt abweichende Namen der Messwerte',
      'Einstellungen → Raumklima: „Werte testen“ zeigt, was das Thermometer meldet – mit Tipp, falls gar nichts kommt',
    ],
  },
  {
    version: '1.33',
    date: '2026-10-20',
    title: 'NFC-Aufkleber direkt in der App beschreiben',
    apk: true,
    changes: [
      'Gewohnheit öffnen → „Auf NFC-Aufkleber schreiben“ → Aufkleber an die Handy-Rückseite halten → kurzes Vibrieren, fertig – „NFC Tools“ braucht es nicht mehr',
      'Klare Hinweise, wenn NFC aus ist, der Aufkleber schreibgeschützt oder zu klein ist; zu früh weggezogen → einfach nochmal dranhalten',
      'Bereits beschriebene Aufkleber lassen sich überschreiben',
    ],
  },
  {
    version: '1.32',
    date: '2026-10-20',
    title: 'Benachrichtigung bei Markierung im Termin',
    changes: [
      'Trägt dich jemand bei einem Termin ein, bekommst du eine Benachrichtigung „… hat dich bei einem Termin eingetragen“ – auch wenn du später dazugenommen wirst',
      'Die Markierung erscheint auch in der Glocke; Antippen öffnet direkt den Termin im Kalender',
    ],
  },
  {
    version: '1.31',
    date: '2026-10-20',
    title: 'Neuigkeiten-Glocke',
    changes: [
      'Oben neben dem Profil: 🔔 mit Zahl, sobald andere etwas geschrieben haben – Kommentare, Pinnwand, Beschwerden und Anfragen an dich',
      'Antippen eines Eintrags springt direkt hin; bei Kommentaren öffnet sich gleich der Termin im Kalender',
    ],
  },
  {
    version: '1.30',
    date: '2026-10-20',
    title: 'Kommentare, Geburtstage & Mitglieder ohne Handy',
    changes: [
      'Termine haben Kommentare: im Termin unten schreiben; im Kalender zeigt eine kleine Sprechblase am Tag, dass es Kommentare gibt',
      'Wer beim Termin dabei ist (oder alle), bekommt eine Nachricht zum neuen Kommentar',
      'Geburtstage: „+ Geburtstag“ für Oma, Freunde & Co., die nicht in der App sind (wird auch bei den Kontakten gespeichert)',
      'Familie & Profil (Admins): „Mitglied ohne Handy“ hinzufügen – z. B. für jüngere Kinder; später „Zugang einrichten“, wenn das Handy da ist',
    ],
  },
  {
    version: '1.29',
    date: '2026-10-20',
    title: 'Beschwerden: Foto direkt aufnehmen',
    changes: [
      'Beim Foto gibt es jetzt zwei Knöpfe: „Foto machen“ öffnet direkt die Kamera, „Auswählen“ die Galerie',
    ],
  },
  {
    version: '1.28',
    date: '2026-10-20',
    title: 'Aufgeräumter Kalender',
    changes: [
      'Termin, Urlaub, Kalender importieren und Logos stecken jetzt im „+“ oben in der Leiste',
      'Der Monat ist größer und hat mehr Platz',
      'Die Tagesliste erscheint erst, wenn du einen Tag antippst; nochmal antippen blendet sie wieder aus',
      'Logos an Terminen sind größer',
    ],
  },
  {
    version: '1.27',
    date: '2026-10-20',
    title: 'Logos im Kalender',
    changes: [
      'Kalender → „Logos“: Stichwort + Bild hinterlegen, z. B. „Fenerbahçe“ mit dem Vereinslogo',
      'Jeder Termin mit dem Stichwort im Titel zeigt das Logo klein – im Monat, in der Tagesliste und auf der Übersicht (auf dem Handy statt des Punkts)',
      'Groß-/Kleinschreibung und türkische Sonderzeichen sind egal: „Fenerbahce“ findet auch „Fenerbahçe“',
    ],
  },
  {
    version: '1.26',
    date: '2026-10-20',
    title: 'Server-Update per Knopfdruck',
    changes: [
      'Familie & Profil → Server (nur Admins): zeigt den installierten Stand und ob es auf GitHub etwas Neueres gibt',
      '„Server jetzt aktualisieren“ startet das Update sofort – ohne Computer und SSH; danach „App neu laden“',
      'Schlägt der Bau oder ein Test fehl, läuft die bisherige Version weiter und die App zeigt das an',
    ],
  },
  {
    version: '1.25',
    date: '2026-10-20',
    title: 'Kalender importieren',
    changes: [
      'Kalender: „Kalender importieren (.ics)“ – z. B. den Spielplan deines Vereins mit allen Anstoßzeiten (auch aus anderen Zeitzonen richtig umgerechnet)',
      'Eine neuere Datei mit gleichem Namen aktualisiert verschobene Termine statt sie doppelt anzulegen; ein importierter Kalender lässt sich dort auch komplett wieder entfernen',
      'Statt einer Nachricht je Termin gibt es nur eine: „… hat 34 Termine aus Fenerbahçe eingetragen“',
    ],
  },
  {
    version: '1.24',
    date: '2026-10-20',
    title: 'Urlaub im Kalender',
    changes: [
      'Kalender: „Urlaub“ eintragen – Zeitraum, wer fährt und eine Farbe; die Tage werden leicht eingefärbt wie die Schulferien',
      'Überschneiden sich Ferien und Urlaube, teilt sich das Feld: zwei Hälften, drei Drittel …',
      'Antippen eines Tages zeigt den Urlaub darunter; von dort lässt er sich ändern oder löschen',
    ],
  },
  {
    version: '1.23',
    date: '2026-10-20',
    title: 'Abfallkalender importieren',
    changes: [
      'Dienste: „Abfallkalender importieren (.ics)“ – je Abfallart ein Dienst mit den genauen Abholtagen, auch wenn Feiertage einen Termin verschieben',
      'Bei der Übernahme wählst du, wer der Reihe nach rausstellt und wann erinnert wird; ein neuer Kalender ersetzt die alten Termine',
    ],
  },
  {
    version: '1.22',
    date: '2026-10-19',
    title: 'Raumklima',
    changes: [
      'Tuya-Thermometer (Smart Life) auf der Übersicht: Temperatur und Luftfeuchtigkeit je Raum',
      'Admins wählen unter Familie & Profil → Thermometer, welche Geräte angezeigt werden, vergeben Namen und Grenzwerte',
      'Warnung per Push an die Eltern, wenn es zu warm, zu kalt, zu feucht oder zu trocken ist oder die Batterie schwächelt',
      'Geräteliste über das verknüpfte Smart-Life-Konto; notfalls lässt sich ein Thermometer über seine Device ID eintragen',
    ],
  },
  {
    version: '1.21',
    date: '2026-10-19',
    title: 'Einkaufsliste, Dienste, Geburtstage, Ferien, Abstimmungen',
    changes: [
      'Pinnwand: Abstimmungen mit 2–6 Antworten („Pizza oder Burger?“) – Ergebnis live mit Balken und wer was gewählt hat, auch auf der Übersicht',
      'Neu: „Geburtstage“ – mit Countdown, Alter, Erinnerung eine Woche vorher und am Tag; Geburtstag im Profil eintragen (Eltern auch für die Kinder), bei Kontakten ebenfalls',
      'Geschenkideen pro Person mit „gekauft“-Haken – die beschenkte Person sieht sie nicht',
      'Ferien und Feiertage eures Bundeslands im Kalender und auf der Übersicht (Bundesland wählt der Admin unter Familie & Profil)',
      'Neu: „Dienste“ im Menü – z. B. Müllabfuhr: Abholtag, Rhythmus (jede Woche, alle 2 Wochen …) und wer der Reihe nach dran ist',
      'Erinnerung am Vorabend um 19 Uhr (oder morgens) an die Person, die dran ist; abhaken und Termine tauschen per Tipp',
      'Die Übersicht zeigt die Dienste von heute und morgen',
      'Jede Familie hat jetzt eine feste „Einkaufsliste“ – immer ganz oben, kann nicht gelöscht oder umbenannt werden',
      'Einkaufslisten sortieren nach Warengruppe (Obst & Gemüse, Kühlregal, Drogerie …), Reihenfolge oder A–Z',
      'Die Warengruppe wird automatisch erkannt und lässt sich per Tipp auf den Eintrag ändern – dort auch Name und Menge bearbeiten',
    ],
  },
  {
    version: '1.20',
    date: '2026-10-19',
    title: 'Anfragen',
    changes: [
      'Neuer Bereich „Anfragen“ im Menü: „Darf ich mich mit Tim treffen?“, „Haben wir Samstag frei?“ – mit Thema, optional Tag und Uhrzeit, an eine bestimmte Person',
      'Die Person bekommt eine Push-Nachricht und antwortet mit Ja (Notiz), Nein (Begründung) oder einem Gegenvorschlag mit anderem Tag oder anderer Uhrzeit',
      'Gegenvorschläge kann man annehmen oder ablehnen, offene Anfragen zurückziehen',
      'Genehmigte Anfragen mit Termin landen per Tipp im Kalender',
      'Was auf dich wartet, zeigt die Übersicht und ein Zähler im Menü; Eltern sehen unter „Alle“ jede Anfrage',
    ],
  },
  {
    version: '1.19',
    date: '2026-10-19',
    title: 'Gewohnheiten mit NFC-Aufkleber',
    changes: [
      'Hängt ein NFC-Aufkleber an einer Gewohnheit, haken Kinder sie nur noch per Aufkleber ab – statt des Hakens sehen sie das NFC-Symbol',
      'Die Verknüpfung entsteht automatisch beim ersten Abhaken per Aufkleber und lässt sich im Bearbeiten-Fenster auch von Hand einschalten',
      'Neu: „Aufkleber lösen“ – der alte Aufkleber funktioniert dann nicht mehr und alle können wieder per Klick abhaken',
      'Eltern und Admins können weiterhin jederzeit per Klick abhaken',
    ],
  },
  {
    version: '1.18',
    date: '2026-10-19',
    title: 'Menü zum Reinziehen',
    changes: [
      'Neues Seitenmenü auf dem Handy: vom linken Rand nach rechts wischen oder oben links auf ☰ tippen',
      'Alle Bereiche an einem Ort – Gewohnheiten, Essensplan, Rezepte, Kontakte, Beschwerden, Feedback und Familie & Profil',
      'Wegwischen nach links, daneben tippen oder die Zurück-Taste schließen es wieder',
      'Offene Beschwerden an dich zeigt ein roter Punkt am Menü-Symbol',
    ],
  },
  {
    version: '1.17',
    date: '2026-10-19',
    title: 'Beschwerden',
    changes: [
      'Neue Seite „Beschwerden“ (Lautsprecher-Symbol oben): Foto und kurzer Text an eine bestimmte Person',
      'Die Person bekommt eine Push-Nachricht und einen Hinweis auf der Übersicht, kann antworten und die Beschwerde erledigen',
      'Sichtbar nur für Absender, Empfänger und Eltern – Eltern sehen unter „Alle“ jede Beschwerde',
    ],
  },
  {
    version: '1.16',
    date: '2026-10-19',
    title: 'App-Farben',
    changes: [
      'Sechs Farbschemata für die ganze App: Sonne, Ozean, Wald, Beere, Lavendel und Lagune – unter Familie & Profil, jeweils hell und dunkel',
      'Die Farbe gilt pro Person und folgt dir auf alle Geräte; auch das App-Symbol oben passt sich an',
      '„Meine Farbe“ auf 6 gut unterscheidbare Farben reduziert',
      'Eltern und Kinder sehen unter Familie & Profil nur noch ihr Profil – Einladungscode, Mitglieder und weitere Gruppen verwaltet der Admin',
    ],
  },
  {
    version: '1.15',
    date: '2026-10-19',
    title: 'Rollen: Admin, Eltern, Kinder',
    changes: [
      'Drei Rollen: Admins dürfen alles und verwalten die Familie, Eltern dürfen alle Inhalte bearbeiten, Kinder dürfen alles sehen',
      'Kinder legen Aufgaben nur für sich an und haken fremde Aufgaben nur ab, wenn sie ihnen oder allen gehören',
      'Kinder ändern nur eigene Termine und Listen; Termine anderer öffnen sich nur zum Ansehen; Gewohnheiten legen Eltern an',
      'Essensplan, Rezepte, Kontakte, Einkaufslisten und Pinnwand stehen allen offen',
      'Familie & Profil: Admins vergeben Rollen und entfernen Mitglieder; neue Mitglieder starten als Kind, bisherige Mitglieder sind jetzt Eltern',
    ],
  },
  {
    version: '1.14',
    date: '2026-10-19',
    title: 'Essensplan neu gestaltet',
    changes: [
      'Neue, übersichtliche Wochenansicht: jeder Tag eine Karte untereinander, links das Datum, rechts Frühstück, Mittag und Abend',
      'Heute ist farbig hervorgehoben, vergangene Tage sind blasser; beim Öffnen springt die Seite zum heutigen Tag',
      'Gerichte aus Rezepten zeigen ein kleines Bild; „Diese Woche“ führt aus anderen Wochen zurück',
      'Wochenauswahl mittig und ohne Wochentage: „19. Oktober – 25. Oktober“',
      'Beide Pfeile sehen gleich aus; Knöpfe bleiben nach dem Antippen nicht mehr grau hinterlegt',
    ],
  },
  {
    version: '1.13',
    date: '2026-10-18',
    title: 'Rezepte suchen und einplanen',
    changes: [
      'Essensplan: neuer Reiter „Suchen“ – Gericht eingeben und passende Rezepte mit Bild aus EatSmarter, Küchengötter und Emmi kocht einfach auswählen (in der App auch Chefkoch)',
      'Ein gewähltes Rezept aus dem Netz wird automatisch in deinen Rezepten gespeichert',
      'Rezeptseite: Knopf „In den Essensplan“ mit Tag und Mahlzeit; ein belegter Platz wird ersetzt',
    ],
  },
  {
    version: '1.12',
    date: '2026-10-18',
    title: 'Rezepte im Essensplan',
    changes: [
      'Beim Plus im Essensplan lässt sich direkt ein gespeichertes Rezept auswählen – oder wie bisher selbst etwas eintragen',
      'Aus dem Essensplan mit „Rezept öffnen“ direkt zum Rezept springen',
      '„Zutaten übernehmen“ nimmt bei Rezepten die Zutaten samt Mengen auf die Einkaufsliste',
    ],
  },
  {
    version: '1.11',
    date: '2026-10-18',
    title: 'Rezepte',
    changes: [
      'Neuer Bereich „Rezepte“ (Kochmützen-Symbol oben): Rezepte mit Bild, Zutaten und Zubereitung speichern',
      'Link einfügen, z. B. von Chefkoch, Lecker oder Kitchen Stories – Titel, Zutaten, Schritte und Bild werden automatisch übernommen',
      'Mit KI-Schlüssel auf dem Server: auch Seiten ohne Rezept-Daten und eingefügter Text werden ausgelesen',
      'Zutat antippen setzt sie auf die Einkaufsliste – oder alle fehlenden auf einmal; was schon draufsteht, ist abgehakt',
      'Portionen umrechnen: Mengen passen sich an, auch auf der Einkaufsliste',
      'Beim Kochen Arbeitsschritte antippen, um sie abzuhaken',
    ],
  },
  {
    version: '1.10',
    date: '2026-10-18',
    title: 'Updates ohne Neustart',
    changes: [
      'Kommt die App aus dem Hintergrund zurück und gibt es eine neue Version, lädt sie sich automatisch neu – Wegwischen ist nicht mehr nötig',
      'Server-Update: zu knapp eingestellte Tests behoben, die das Update auf dem Server blockiert haben',
    ],
  },
  {
    version: '1.9',
    date: '2026-10-18',
    title: 'Neuigkeiten',
    changes: [
      'Neue Seite „Neuigkeiten“ unter Familie & Profil: Was sich von Version zu Version geändert hat',
      'Hinweis „Neu“, solange du die neueste Version noch nicht angesehen hast',
      'Beim Wechsel auf eine andere Seite beginnt sie jetzt immer oben',
    ],
  },
  {
    version: '1.8',
    date: '2026-10-18',
    title: 'Zurück-Taste, neue Leiste und Feedback',
    changes: [
      'Android-Zurück-Taste führt von jedem Bildschirm zur Übersicht (offene Fenster werden zuerst geschlossen)',
      'Untere Leiste mit großem, rundem Übersicht-Knopf in der Mitte',
      'Neuer Bereich „Feedback“: Fehler und Wünsche melden, mit bis zu 5 Screenshots',
      'Übersicht: ganze Karten antippbar statt „Alle“-Links',
    ],
  },
  {
    version: '1.7',
    date: '2026-10-18',
    title: 'Aufgaben zuweisen',
    changes: [
      '„Wer erledigt es?“ direkt unter dem Eingabefeld für neue Aufgaben',
      'Schnelleingabe bei Aufgaben und Listen: beim schnellen Weitertippen geht nichts mehr verloren',
    ],
  },
  {
    version: '1.6',
    date: '2026-10-18',
    title: 'Automatische Updates',
    changes: [
      'Die App lädt ihre Oberfläche vom Server – Neuerungen kommen ohne neue APK',
      'Hinweis „Neue App-Version – Installieren“, wenn doch einmal eine neue APK nötig ist',
      'Der Server aktualisiert sich jede Nacht selbst',
      'Seite „Keine Verbindung“, wenn der Server nicht erreichbar ist',
    ],
    apk: true,
  },
  {
    version: '1.5',
    date: '2026-10-18',
    title: 'Gewohnheiten mit NFC-Aufklebern',
    changes: [
      'Neuer Bereich „Gewohnheiten“, z. B. „Duschen alle 2 Tage“ – mit Serie 🔥 und Wochenpunkten',
      'Abhaken per NFC-Aufkleber: Handy daranhalten, fertig',
      'Erinnerung zur eingestellten Uhrzeit, wenn eine Gewohnheit fällig ist',
      'Eltern (Admins) können für Kinder abhaken',
    ],
    apk: true,
  },
  {
    version: '1.4',
    date: '2026-10-18',
    title: 'Push-Benachrichtigungen',
    changes: [
      'Nachricht aufs Handy bei neuen Pinnwand-Beiträgen, Terminen, zugewiesenen Aufgaben und Listeneinträgen',
      'Mehrere Listeneinträge kurz hintereinander kommen als eine Nachricht',
    ],
    apk: true,
  },
  {
    version: '1.3',
    date: '2026-10-17',
    title: 'Serientermine, wiederkehrende Aufgaben und Erinnerungen',
    changes: [
      'Bei Serienterminen nur einen Termin ändern oder löschen – oder alle folgenden',
      'Wiederkehrende Aufgaben springen beim Abhaken zum nächsten Termin',
      'Erinnerungen vor Terminen und am Fälligkeitstag eigener Aufgaben',
    ],
    apk: true,
  },
  {
    version: '1.2',
    date: '2026-10-17',
    title: 'Immer online',
    changes: [
      'FamilyConnect läuft rund um die Uhr auf einem eigenen Server – der PC muss nicht mehr an sein',
      'Server-Adresse ist in der App fest eingebaut',
      'Kein endloser Ladebildschirm mehr, wenn der Server nicht erreichbar ist',
    ],
    apk: true,
  },
  {
    version: '1.1',
    date: '2026-10-16',
    title: 'Android-App',
    changes: ['FamilyConnect als App zum Installieren auf Android-Handys'],
    apk: true,
  },
  {
    version: '1.0',
    date: '2026-10-16',
    title: 'Erste Version',
    changes: [
      'Gemeinsamer Kalender, Einkaufs- und To-do-Listen, Aufgaben, Pinnwand, Essensplan und Kontakte',
      'Familie gründen und per Einladungscode beitreten',
      'Änderungen erscheinen sofort bei allen',
    ],
  },
];

export const CURRENT_VERSION = CHANGELOG[0].version;

const SEEN_KEY = 'familyconnect.seenVersion';

export function hasUnseenChanges(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== CURRENT_VERSION;
  } catch {
    return false;
  }
}

export function markChangesSeen() {
  try {
    localStorage.setItem(SEEN_KEY, CURRENT_VERSION);
  } catch {
    // egal
  }
}
