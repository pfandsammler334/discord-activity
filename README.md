# Discord Activity

Eine Desktop-App für eine eigene Discord-Rich-Presence – mit Bild, Überschrift, Untertext und optionalem Link-Button. Verfügbar für Windows und Linux.

> **Voraussetzung:** Für eigene Rich-Presence-Bilder verlangt Discord eine Application-ID. Die App führt dich beim ersten Start durch die kostenlose Einrichtung. Du brauchst weder einen Bot noch ein Bot-Token; deine Anwendung muss nicht veröffentlicht werden.

## Installer herunterladen

Öffne den Bereich **Releases** dieses Repositorys und lade den Installer für dein Betriebssystem herunter:

- **Windows:** `Discord-Activity-Setup-...exe`
- **Linux:** `.AppImage` (portable) oder `.deb` (Debian/Ubuntu)

Nach der Installation die Discord-Desktop-App und anschließend Discord Activity öffnen.
Die App prüft automatisch auf neue Releases und lädt Updates herunter. Unter Linux funktioniert das automatische Update mit dem **AppImage**; `.deb`-Installationen werden über den Paketmanager aktualisiert. Version 1.0.3 ist die erste Version mit Auto-Update und muss einmal manuell installiert werden.

Windows-Dateien enthalten `pfandsammler334` als Herausgeber-Metadaten. Für die verifizierte Herausgeberanzeige in der Windows-Sicherheitsabfrage wäre zusätzlich ein Code-Signing-Zertifikat erforderlich.

## Erste Einrichtung

Beim ersten Start zeigt die App eine Anleitung. Kurz zusammengefasst:

1. Im [Discord Developer Portal](https://discord.com/developers/applications) kostenlos eine Anwendung erstellen.
2. Unter **General Information** die **Application ID** kopieren und in der App eintragen.
3. Unter **Rich Presence → Art Assets** ein Bild hochladen und seinen Asset-Namen in der App eintragen.
4. Überschrift, Untertext und optional Button-Link setzen, dann **Aktivität starten** anklicken.

Die lokale Bildauswahl ist eine Vorschau. Discord zeigt das Bild aus den hochgeladenen Art Assets an.

Der Name der Discord-Anwendung bleibt der Aktivitätstitel. Überschrift, Untertext, Bild und Link erscheinen in der vollständigen Profil-Aktivitätskarte; die kompakte Statuszeile kann nur den App-Namen zeigen. Der Link wird sowohl als Rich-Presence-Button als auch als anklickbarer Link auf der Überschrift gesendet.
Discord zeigt Rich-Presence-Buttons im eigenen Profil nicht immer an. Bitte die Aktivität von einem Freund aus prüfen lassen.

Während eine Aktivität läuft, werden Änderungen automatisch gesendet. **Änderungen übernehmen** sendet die aktuellen Felder zusätzlich erneut an Discord.

## Datenschutz

Die Einstellungen werden lokal auf deinem Gerät gespeichert. Die App benötigt deine Discord-Zugangsdaten nicht. Die Verbindung zur Discord-Desktop-App erfolgt über Discords lokale Rich-Presence-Schnittstelle.

## Entwickler

Installer werden automatisch für Windows und Linux gebaut. Änderungen auf `main` erzeugen Test-Artefakte; ein Tag im Format `v1.0.0` erstellt ein GitHub Release mit den Windows- und Linux-Installern.
