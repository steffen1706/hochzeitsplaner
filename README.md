# Hochzeitsplaner

Installierbare Web-App (PWA) mit Dashboard, Kalender, To-dos samt Zeitachse, Notizen, Gästeliste und Budget. Ohne Build-Schritt und ohne Abhängigkeiten.

## Daten

Eingaben liegen im Browser des jeweiligen Geräts (localStorage und IndexedDB). Mit eingerichtetem Abgleich und Google-Anmeldung liegen sie zusätzlich in einem eigenen Firebase-Projekt. Dieses Repo enthält nur den Code. **Sicherungsdateien nie hier hochladen**, sie enthalten Gästenamen und Notizen im Klartext.

## Abgleich zwischen Geräten

1. Firebase-Projekt mit Firestore (Produktionsmodus) und Google-Anmeldung anlegen, die Adresse der App als autorisierte Domain eintragen.
2. `firestore.rules` in der Firebase-Konsole einfügen und **nur dort** die erlaubten Google-Adressen eintragen.
3. Die Web-Konfiguration in `firebase-config.js` eintragen. Sie ist kein Geheimnis.

## Lokal starten

```
python -m http.server 8765 --bind 127.0.0.1
```

Danach `http://localhost:8765` öffnen.
