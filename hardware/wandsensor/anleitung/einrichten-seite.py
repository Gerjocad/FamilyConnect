#!/usr/bin/env python3
"""Fügt in Anleitung-Wandsensor.pdf die Seite „Einrichten per App“ als Seite 2 ein (Firmware 2.0).

Die alte Anleitung beschreibt das Aufspielen mit PlatformIO und config.h – das ist seit Firmware 2.0 nicht mehr
nötig. Mehrfach ausführen ist ok: eine schon vorhandene Einrichten-Seite wird ersetzt.
Aufruf: python3 hardware/wandsensor/anleitung/einrichten-seite.py
"""
import io
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

PDF = Path(__file__).resolve().parent.parent / 'Anleitung-Wandsensor.pdf'
MARK = 'Einrichten per App'

pdfmetrics.registerFont(TTFont('Sans', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('Sans-Bold', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'))
ACCENT = colors.HexColor('#e8590c')
h1 = ParagraphStyle('h1', fontName='Sans-Bold', fontSize=18, leading=23, textColor=ACCENT, spaceAfter=6)
h2 = ParagraphStyle('h2', fontName='Sans-Bold', fontSize=12.5, leading=16, spaceBefore=10, spaceAfter=4)
body = ParagraphStyle('body', fontName='Sans', fontSize=10, leading=14)
note = ParagraphStyle('note', parent=body, backColor=colors.HexColor('#fff4e6'), borderPadding=6, spaceBefore=6, spaceAfter=6)


def page():
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    steps = [
        ('1', 'Am <b>PC oder Laptop in Chrome oder Edge</b> die App öffnen und anmelden.'),
        ('2', '<b>Familie &amp; Profil → Geräte → Wanddisplay</b>: beim Display am Tablet auf '
              '<b>„Sensor per USB einrichten“</b> tippen.'),
        ('3', 'ESP32 per USB-C-Kabel an den PC stecken, <b>„ESP32 auswählen“</b> und den Eintrag mit '
              '„USB JTAG/serial“ wählen.'),
        ('4', '<b>„Firmware aufspielen“</b> – dauert ca. 30 Sekunden. Danach blinkt die blaue LED langsam '
              '(wartet auf Einrichtung).'),
        ('5', 'WLAN-Name und -Passwort eingeben, <b>„Auf den Sensor übertragen“</b>. Server und Display-Code '
              'kommen automatisch dazu.'),
        ('6', 'Die App zeigt: WLAN verbunden, Server meldet sich, Lichtsensor gefunden, Radar sieht jemanden. '
              'Ab jetzt leuchtet die blaue LED, solange jemand davorsteht.'),
    ]
    table = Table([[Paragraph(f'<b>{n}</b>', body), Paragraph(t, body)] for n, t in steps], colWidths=[10 * mm, None])
    table.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
                               ('TEXTCOLOR', (0, 0), (0, -1), ACCENT)]))
    story = [
        Paragraph(f'Neu: {MARK}', h1),
        Paragraph('Seit Firmware 2.0 brauchst du kein PlatformIO und keine Datei config.h mehr. Alles geht im '
                  'Browser – wie beim Schlaflicht.', body),
        Paragraph('Der Abschnitt „Firmware aufspielen“ weiter hinten (PlatformIO, config.h) gilt nicht mehr. '
                  'Teile, Verkabelung, Gehäuse, Aufhängen und Einstellungen bleiben gleich.', note),
        Paragraph('So geht es', h2),
        table,
        Paragraph('Gut zu wissen', h2),
        Paragraph('• Das WLAN-Passwort geht nur über das USB-Kabel an den ESP32 – es wird nicht an den Server '
                  'geschickt und nirgends in der App gespeichert.', body),
        Paragraph('• WLAN geändert oder neues Wanddisplay? Einfach Schritt 2–5 wiederholen. Neue Firmware '
                  'aufspielen geht genauso; WLAN und Code bleiben dabei erhalten.', body),
        Paragraph('• Ohne Lichtsensor geht es auch: Er wird automatisch erkannt. Fehlt er, kommt der Dark Mode '
                  'nach Uhrzeit (22–6 Uhr).', body),
        Paragraph('• Am Handy geht das Aufspielen nicht – nur Chrome/Edge am PC können per USB mit dem ESP32 '
                  'sprechen. Die App zeigt dann die Adresse zum Öffnen am PC.', body),
        Paragraph('• Die Firmware im Browser ist für den <b>ESP32-C3 SuperMini</b>. Für den ESP32-S3 weiterhin '
                  'mit PlatformIO aufspielen (pio run -e s3 -t upload) und dann ab Schritt 5 per App einrichten.', body),
        Paragraph('Status der blauen LED', h2),
        Paragraph('Langsam blinkend: noch nicht eingerichtet · schnell blinkend: verbindet mit dem WLAN · '
                  'an: jemand da · aus: niemand da', body),
    ]
    doc.build(story)
    return PdfReader(buf).pages[0]


reader = PdfReader(PDF)
pages = [p for p in reader.pages if MARK not in (p.extract_text() or '')]
writer = PdfWriter()
writer.add_page(pages[0])
writer.add_page(page())
for p in pages[1:]:
    writer.add_page(p)
with open(PDF, 'wb') as f:
    writer.write(f)
print(f'{PDF.name}: {len(writer.pages)} Seiten')
