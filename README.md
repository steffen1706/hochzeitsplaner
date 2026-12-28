# Hochzeitsplaner

Installierbare Web-App (PWA) mit Dashboard, Kalender, To-dos samt Zeitachse, Notizen, Gästeliste und Budget. Ohne Build-Schritt und ohne Abhängigkeiten.

## Daten

Alle Eingaben bleiben im Browser des jeweiligen Geräts (localStorage und IndexedDB). Dieses Repo enthält nur den Code. **Sicherungsdateien nie hier hochladen**, sie enthalten Gästenamen und Notizen im Klartext.

## Lokal starten

```
python -m http.server 8765 --bind 127.0.0.1
```

Danach `http://localhost:8765` öffnen.
