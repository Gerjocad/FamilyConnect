#pragma once
// Feineinstellungen – WLAN, Server und Code kommen per USB aus der App (nicht hier eintragen).

// So lange gilt nach der letzten Erkennung noch „jemand da“ – überbrückt kurze Aussetzer des Radars
// (das Display schläft danach erst nach der Zeit aus der App ein)
#define PRESENCE_HOLD_S 5
// 1 = Radar-Ausgang OUT ist HIGH, wenn jemand da ist (Standard beim HLK-LD2402) · 0 = umgekehrt
#define PRESENCE_ACTIVE_HIGH 1
// Lichtsensor: Wert senden, wenn er sich um so viel Prozent ändert (Dark Mode schaltet der Server)
#define LUX_CHANGE_PERCENT 20
