# Folkbranch 1.13.0 · 2027-01-01

Ein Familienarchiv, schöner und sicherer.

### Tägliche Kopien auf einem Laufwerk deiner Wahl

- **Sieben geprüfte Stände.** Der Server kopiert das ganze Archiv samt Fotos einmal am Tag auf ein eingebundenes Laufwerk oder eine Freigabe. Er prüft jede Kopie, bevor er sie behält, und bewahrt die letzten sieben auf. Jeden Stand kannst du über den Einrichtungsbildschirm oder die Einstellungen wiederherstellen.
- **Fotos brauchen nur einmal Platz.** Ein unverändertes Foto wird für alle sieben Stände nur einmal gespeichert, auf jedem Laufwerk, auch bei FAT32 und exFAT, wo große Dateien in Teile aufgeteilt werden.
- **Ein Passwort, wenn du willst.** Schalte „Mit Passwort verschlüsseln“ ein, und ein gestohlenes Laufwerk ist unlesbar. Ein vergessenes Passwort lässt sich nicht wiederherstellen.

### Ein Stammbaum zum Gestalten und Drucken

- In großen Stammbäumen bleiben Personen beim schnellen Wechsel der Zoomrichtung sichtbar. Beim Wechsel zur Karte wird der Speicher für ausgeblendete Karten freigegeben.
- **Wähle, wie der Stammbaum aussieht**, und nutze die neuen Einstellungen zum Drucken und zum Speichern von Bildern.
- **Familiengesundheit im Genogramm.** Gesundheitsmarkierungen stehen in einer eigenen Gruppe: 15 gängige und 49 weitere, die du über die Suche in jeder Sprache findest. Leser sehen sie nie. Eine GEDCOM-Datei lässt sie weg, solange ein Bearbeiter nicht „Gesundheitsdaten einschließen“ einschaltet.

### Übersichtlichere Bildschirme

Porträts in der Liste „Beziehungen“ sind wieder rund. Der Hinweis auf eine vollständige Kopie steht nicht mehr über Menüs und Fenstern oder neben einem anderen Hinweis, und lange Hinweise zeigen fünf Zeilen, bevor sie abgeschnitten werden. Auswahlen wie zusammen, getrennt, geschieden und verwitwet sowie die Reiter der Legende bleiben in einer Zeile und lassen sich scrollen, wenn sie nicht passen. Bildunterschriften brechen um, statt abgeschnitten zu werden, und kein Wort wird getrennt. Einstellungs- und Kartenmenüs, Nutzungskacheln, Beschriftungen unter „Angaben“ und die Liste der Personen auf einem Foto zeigen Namen und Beschriftungen in jeder Sprache vollständig. Schaltflächen, die wie Links aussehen, sind nur unterstrichen, wenn du mit dem Zeiger darauf bist.

Hinweise im Genogramm erscheinen neben der richtigen Person. Große Stammbäume lassen sich auch mit Punktraster im Format A3 als PDF speichern.

### Aktualisierung

- Starte den Installer erneut oder führe `docker compose pull && docker compose up -d` in deinem bestehenden Compose-Verzeichnis aus. Behalte dasselbe Daten-Volume bei.
- Nutze bei einem Railway-Dienst mit dem fertigen Image die Schaltfläche zum Aktualisieren des Images in den Diensteinstellungen. Wenn Railway oder Render aus deinem Repository baut, aktualisiere zuerst deine Kopie.
- Du kannst direkt von den Versionen 0.1.0 bis 1.12.0 aktualisieren.
- Tägliche Kopien sind ausgeschaltet, bis der Eigentümer sie einrichtet. Setze `FOLKBRANCH_BACKUP_ROOT` auf einen Ordner auf einem eingebundenen Laufwerk und wähle dann Einstellungen → Daten und Sicherungen → Tägliche vollständige Kopie. Bei Docker bindest du einen eigenen Ordner unter `/backups` ein. Bei Railway braucht das ein zweites persistentes Volume. Siehe [Self-Hosting](docs/SELF_HOSTING.md#backups).
- GEDCOM-Dateien lassen Gesundheitsmarkierungen jetzt weg. Schalte im Exportdialog „Gesundheitsdaten einschließen“ ein, um sie wieder aufzunehmen.
- Kopiere vor dem Update den ganzen Datenordner (Datenbank und Fotos).
- Um zu 1.12.0 zurückzukehren, installiere es über dieselben Daten. Alles bleibt erhalten. Version 1.12.0 kennt die 48 neuen Gesundheitsmarkierungen nicht: Sie bleiben gespeichert, aber die Markierungsliste einer Karte, die eine davon enthält, lässt sich nicht bearbeiten. Entferne sie daher zuerst, wenn du zurückgehen willst. Version 1.12.0 ignoriert das Aussehen des Stammbaums und den Zeitplan der täglichen Kopien und kann die täglichen Kopien nicht wiederherstellen. Siehe Kompatibilität.

### Sicherheit

- **Lebende Personen bleiben verborgen.** Ein AI-Agent kann eine Person nicht mehr als nicht lebend markieren, wenn die Karte keinen Tod enthält und die Geburt weniger als 110 Jahre zurückliegt. Dadurch wären Name und Geburtsjahr für Leser sichtbar geworden.
- **Gesundheitsmarkierungen bleiben auch beim Agentenzugriff privat.** Die Stammbaumdaten, die ein Schlüssel erhält, lassen Gesundheits-, sensible und nur für Bearbeiter bestimmte Markierungen aus, wie es die Agentenwerkzeuge schon taten.
- Anfragen zu Anmeldung, Freigabe und Links zu Erzählungen mit unbekannter oder sehr großer Datenmenge werden abgelehnt, bevor sie gelesen werden.

### Hinzugefügt

- **Tägliche vollständige Kopie** auf ein Laufwerk oder eine Freigabe, die du einbindest, mit sieben geprüften Ständen, gemeinsamem Speicher für unveränderte Dateien, in 1-GiB-Teile aufgeteilten Dateien für FAT32, einem optionalen Passwort und einem Hinweis in der App, bis eine Kopie existiert. Siehe [Self-Hosting](docs/SELF_HOSTING.md#backups).
- **Wiederherstellung aus einer täglichen Kopie.** Wähle den datierten Ordner auf deinem Computer und einen Stand. Es werden nur die Dateien hochgeladen, die dieser Stand braucht. Ein Geheimnis des alten Servers ist nicht nötig, nur das Passwort, falls du eines gesetzt hast.
- **Gesundheitsmarkierungen im Genogramm.** Eine Gruppe Gesundheit mit 15 gängigen Markierungen und 49 weiteren über die Suche, die Herz und Gefäße, Lunge, Knochen und Gelenke, Immunsystem und Allergien, Psyche und Entwicklung sowie Gewohnheiten abdecken. Die Suche versteht Namen in allen zehn Sprachen der App.
- **Gesundheitsdaten einschließen** im GEDCOM-Exportdialog. Standardmäßig ist es ausgeschaltet.

### Geändert

- Das Aussehen des Stammbaums und die neuen Einstellungen für Druck und Bild sind für alle eingeschaltet.
- Der Reiter Genogramm listet die Markierungen nach Gruppen.

### Behoben

- **Fotos werden beim Start nicht mehr gelöscht**, wenn die Datenbank leer oder älter als die danebenliegenden Fotodateien ist, zum Beispiel nachdem eine ältere `family.db` zurückgespielt wurde. Dateien, auf die kein Eintrag verweist, werden in `media-orphans` im Datenordner verschoben, von der App nie gelöscht und von selbst zurückgeholt, sobald eine Datenbank verwendet wird, die sie kennt.
- Porträts in der Liste „Beziehungen“ sind wieder rund.
- Hinweise verdecken keine Menüs und Fenster mehr. Ein langer Hinweis zeigt fünf Zeilen.
- Wörter werden in Bildunterschriften, Menüs, Nutzungskacheln, Beschriftungen unter „Angaben“ und der Liste der Personen auf einem Foto nicht mehr abgeschnitten oder getrennt. Ein langer Name endet in einer Ellipse, wo die Spalte schmal ist, und der vollständige Name steht im Tooltip.
- Auswahlzeilen und die Reiter der Legende bleiben in einer Zeile.
- Auf dem Smartphone steht der Hinweis „bearbeitet gerade“ am Ende der Seitenzeile statt über ihrer letzten Schaltfläche.
- Der Tastaturfokus-Rahmen an der Werkzeugleiste des Stammbaums bleibt innerhalb der Leiste.
- Links, die wie Schaltflächen aussehen, sind nur unter dem Zeiger unterstrichen.
- Seitenleisten sind nicht mehr durchsichtig. Die Einrichtungsschritte reagieren auf einen Klick, und die Seite „nicht gefunden“ sieht aus wie die anderen Linkseiten.
- „Vor Lesern ausblenden“ sagt jetzt, wer betroffen ist: Nur Bearbeiter sehen die Person, und Personen mit einem Ansichtslink sehen sie nicht.

### Kompatibilität

- Vor dem Hinzufügen der Tabelle `assistant_chats` für Gespräche mit dem Assistenten sichert Folkbranch die Datenbank unter `backups/before-migration`. Kopieren Sie vor dem Update zusätzlich den gesamten Datenordner mit den Fotos.
- **Ältere Versionen.** 1.12.0 öffnet einen Datenordner, den 1.13.0 benutzt hat, und funktioniert weiter. Die 48 neuen Gesundheitsmarkierungen erkennt es nicht: Sie bleiben gespeichert (der Verlauf zeigt sie als „?“), aber die Markierungsliste einer Karte, die eine davon enthält, lässt sich in 1.12.0 nicht bearbeiten. Entferne sie vorher in 1.13.0, wenn du zurückgehen willst. Das in 1.13.0 gewählte Aussehen des Stammbaums bleibt gespeichert und wird von 1.12.0 ignoriert. Die geplanten vollständigen Kopien enden, ihre Einstellungsdatei `full-backup.json` bleibt unverändert im Datenordner.
- **Archivkopien.** Eine in 1.13.0 unter Einstellungen heruntergeladene Kopie lässt sich in 1.12.0 wiederherstellen, und Kopien der Versionen 0.6.0 bis 1.12.0 lassen sich in 1.13.0 wiederherstellen. Die Ordner der täglichen vollständigen Kopie kann nur 1.13.0 und später wiederherstellen.
- **GEDCOM.** Dieselbe Familie wird jetzt standardmäßig ohne Gesundheitsmarkierungen exportiert; zuvor nahm 1.12.0 sie auf.
- **Fotos.** 1.12.0 und ältere Versionen löschen beim Start Fotodateien, für die die Datenbank keinen Eintrag hat (zum Beispiel nachdem du eine ältere `family.db` zurückgespielt hast). 1.13.0 legt sie stattdessen beiseite.
