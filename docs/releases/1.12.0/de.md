# Folkbranch 1.12.0 · 2026-12-24

Dein Stammbaum griffbereit. Auch offline.

### Auf dem Smartphone, Tablet und Computer

Tippe auf ein Porträt, um die Personenkarte zu öffnen. Zum Verschieben hältst du den Finger auf dem Porträt, bis sich die Karte anhebt, und ziehst sie an den neuen Platz. Wische seitwärts durch die Reiter. Lange Listen kannst du nach unten wegwischen.

Wenn du das Tablet drehst, verdecken sich die Fenster nicht mehr. Die Zeile, in der du schreibst, bleibt über der Tastatur sichtbar. Am Computer kannst du Text zum Formatieren markieren. Unter „Mehr“ kannst du Absätze verschieben, in Überschriften umwandeln oder mit einer Quelle versehen.

### Offline und bei langsamer Verbindung

Öffne vor der Fahrt den Stammbaum und warte, bis die Dateien bereit sind. Lass den Tab offen. Du kannst den Baum erkunden, bereits geöffnete Fenster nutzen und die Ansicht als PDF zum Drucken oder als PNG zum Teilen speichern.

Wenn du offline einen Namen korrigierst, lass den Tab offen, bis die Verbindung wieder da und die Änderung gespeichert ist. Fotos werden bei einem Ladefehler erneut angefordert. Fehlende Daten kannst du direkt im jeweiligen Fenster neu laden.

Um das Familienarchiv erneut zu öffnen oder die Seite neu zu laden, brauchst du Internet. Die vorbereitete Demo lässt sich auf demselben Gerät auch offline wieder öffnen. Beim Neuladen wird die Beispielfamilie zurückgesetzt.

### Weitere Änderungen an Stammbaum und Archiv

- Verwandte stehen im Stammbaum näher beieinander. Kürzere Linien machen die Zweige übersichtlicher und helfen, Kreuzungen in einfachen Stammbäumen zu vermeiden.
- Namen stehen über kompakten Daten. Tippe auf eine Genogramm-Markierung, um ihre Details zu sehen.
- Große Stammbäume laden zuerst sichtbare Porträts und reagieren beim Zoomen schneller.
- Die Suche zeigt zunächst die erste Bildschirmseite der Ergebnisse und lädt beim Scrollen weitere nach. Personenlisten zeigen Porträts und Jahreszahlen; du kannst nach Name, Geburtsname oder Jahr suchen.
- Der Verlauf zeigt, was sich geändert hat. Kleinere Benachrichtigungen lassen dich die beschriebene Änderung direkt rückgängig machen.
- Wähle aus 48 neuen Genogramm-Markierungen, darunter familiäre Bindungen, Stärken und Glaube.
- Exportiere deinen Stammbaum als GEDCOM 7.0 oder 5.5.1.
- Mit Bearbeitungsrechten können der KI-Chat und MCP jetzt zusätzliche Felder von Fakten sowie Quellen lesen und bearbeiten. Sensible Markierungen aus Personenkarten erhalten sie nicht.
- Du kannst Yandex ID unter Mein Konto wieder verknüpfen. Danke an `dpolyakov`.

### Aktualisierung

- Starte den Installer erneut oder führe `docker compose pull && docker compose up -d` in deinem bestehenden Compose-Verzeichnis aus. Behalte dasselbe Daten-Volume bei.
- Nutze bei einem Railway-Dienst mit dem fertigen Image die Schaltfläche zum Aktualisieren des Images in den Diensteinstellungen. Wenn Railway oder Render aus deinem Repository baut, aktualisiere zuerst deine Kopie.
- Diese Version enthält keine Datenbankmigration. Beim Aktualisieren von den Versionen 0.1.0 bis 1.11.0 bleiben alle Einträge erhalten.
- Ausgeblendete Ebenen des Stammbaums bleiben ausgeblendet. Wenn du Rollen in der Familie ausgeblendet hast, startet Verbindung zur Familie ebenfalls ausgeblendet. Wenn du Identität, Glaube, Name ausgeblendet hast, starten die neuen Ebenen Glaube und Religion sowie Sexualität und Geschlecht ausgeblendet. In den Ebenen kannst du sie wieder einschalten.
- Prüfe vor einem Zurückgehen auf eine frühere Version die Sichtbarkeit der Markierungen. Version 1.11.0 kann Lesern eine Markierung LGBTQ+ oder Transgender anzeigen, die zuvor für sie freigegeben war.

### Sicherheit

- **Nur für Bearbeiter.** Leser sehen die Markierungen LGBTQ+ und Transgender nicht mehr, selbst wenn ein Bearbeiter zuvor «Auch Leser» gewählt hatte. Dieselbe Einschränkung gilt für alle Markierungen in Sexualität und Geschlecht, einschließlich eigener, sowie für die Markierung Zeugen Jehovas.
- Der Server filtert diese Markierungen aus schreibgeschützten Ansichten heraus und lehnt Anfragen ab, sie für Leser freizugeben. Der Eigentümer muss die eingebauten Markierungen zu Sexualität und Geschlecht in den Einstellungen aktivieren, bevor Bearbeiter sie verwenden können.
- **Sicherheit der Abhängigkeiten.** Vite wurde wegen eines Sicherheitshinweises von 8.3.5 auf 8.3.7 aktualisiert. Die Ausnahme für `GHSA-fc5q-39xc-vjpf` wurde entfernt. Eine tägliche Abhängigkeitsprüfung meldet nun hohe und kritische Schwachstellen.

### Hinzugefügt

- **48 neue Markierungen erhöhen die Gesamtzahl auf 128.** Sie decken Glaube, Sexualität und Geschlecht, familiäre Bindungen, persönliche Stärken, Gesundheit und Herkunft ab — zum Beispiel Familientraditionen bewahren, Verwandte aufnehmen, mit Diabetes leben und die Muttersprache bewahren.
- Drei neue Gruppen helfen beim Finden von Markierungen nach Thema: Stärken, Glaube und Religion sowie Sexualität und Geschlecht.
- **Export als GEDCOM 7.0** ist zusätzlich zu 5.5.1 verfügbar. Quellenangaben verweisen auf Quelleneinträge, und in Namen und Notizen bleiben wörtliche `@`-Zeichen erhalten.
- Foto-Uploads zeigen den Fortschritt und eine Schaltfläche «Abbrechen». Schließe die Personenkarte, um den Upload in einer Benachrichtigung weiterzuverfolgen.
- Im Verlauf kannst du die geänderten Absätze einer Biografie vergleichen.

### Geändert

- **Anordnung des Stammbaums.** Kinder sitzen näher an der Mitte der Linie ihrer Eltern. Das Layout hält Zweige zusammen und reduziert Knicke in den Verbindungslinien. In komplexen Familien kann es weiterhin zu Kreuzungen kommen.
- Namen und Daten stehen in getrennten Zeilen. Kurze Daten halten Beschriftungen kompakt, und die Personenkarte zeigt alle vollständigen Angaben.
- Der Stammbaum lädt sichtbare Porträts gebündelt. Bei großen Familien wird die Reihenfolge in einem Hintergrundprozess berechnet, und der Stammbaum wird in kleineren Schritten gezeichnet.
- Porträts liegen in fünf Größen von 32 bis 512 Pixeln vor. Beim Heranzoomen bleibt das aktuelle Bild stehen, bis ein schärferes bereit ist.
- Der Ladebildschirm zeigt den aktuellen Schritt und einen Fortschrittsbalken. Sobald der Stammbaum geöffnet ist, lädt die App weitere Bereiche im Hintergrund.
- Die Suche zeigt zunächst die erste Bildschirmseite der Ergebnisse und lädt beim Scrollen weitere nach. Personenlisten zeigen Porträts und Jahreszahlen; du kannst nach Name, Geburtsname oder Jahr suchen.
- **Navigation auf dem Smartphone.** Die untere Leiste enthält Suchen, Wen anzeigen, den Assistenten, Prüfung und Mehr. Das Menü «Mehr» zeigt den Speicherstatus und führt zu Über Folkbranch.
- Menüs und kleine Karten bleiben innerhalb des Bildschirms. Das Öffnen eines anderen Menüs schließt das vorherige. Auf Touchscreens kannst du durch die Tabs wischen, um die außerhalb des Rands zu erreichen.
- **Bearbeitung.** Das Blockmenü bündelt alle Absatzaktionen. Auf dem Smartphone kannst du die Seitenliste öffnen, mit verschachtelten Seiten arbeiten und zum Text zurückkehren, ohne deine Stelle zu verlieren.
- Unter „Angaben“ findest du Daten, Orte, Quellen und unterschiedliche Darstellungen desselben Ereignisses. Auf Smartphone und Tablet wähle Bearbeiten, um die Grunddaten zu ändern.
- Der Verlauf nennt das geänderte Feld und legt die Aktionen in ein Menü pro Zeile. Benachrichtigungen nehmen auf schmalen Bildschirmen weniger Platz ein.
- **Markierungsgruppen.** Verbindungsglied der Familie und Friedensstifter wurden nach Verbindung zur Familie verschoben. Geistlicher und Glaubenswechsel wechselten nach Glaube und Religion. LGBTQ+ und Transgender wechselten nach Sexualität und Geschlecht.
- Identität, Glaube, Name heißt jetzt Herkunft, Sprache, Name. Bestehende Markierungen bleiben auf ihren Personenkarten.

### Behoben

- **Smartphones und Tablets.** Auf den Bildschirmen für Anmeldung, Einladung, Einrichtung und Aufnahme von Erzählungen lässt sich bis zur letzten Schaltfläche scrollen.
- Das Drehen eines Tablets lässt Seitenleisten nicht mehr übereinander liegen. Auf schmaleren Bildschirmen schließt das Öffnen von Verlauf, Prüfung oder dem Assistenten die anderen Bereiche.
- Ein einzelnes Tippen öffnet eine Personenkarte. Wischen über ein Porträt blendet nicht mehr die Bearbeitungsschaltflächen ein.
- Lange Namen überlagern keine Tabs mehr. Im Querformat scrollt die Karte als Ganzes, sodass Name und ausgewählter Tab nach einer Suche erreichbar bleiben.
- Die Fotoansicht und das Fenster für den Dateiimport passen auf ein quer gehaltenes Smartphone. Auch bei langen Bildunterschriften bleibt «Schließen» erreichbar.
- Der Assistent lässt keinen zweiten Abstand mehr über seinem Titel. Beim Öffnen eines Fensters aus «Mehr» bleibt das Menü nicht mehr darunter sichtbar.
- Auf kleineren Bildschirmen lässt die Zeitleiste der Karte Platz für die Personenkarte. Benachrichtigungen überdecken keine Kartensteuerelemente mehr.
- **Editor.** Die Tablet-Tastatur verdeckt nicht mehr die Zeile, in der du tippst. Die Werkzeugleiste für markierten Text bricht in eine zweite Zeile um, sodass Links, Quellen und Rückgängig erreichbar bleiben.
- Lange Seitentitel brechen natürlicher um. Hohe Seitenmenüs lassen sich scrollen, und eine umbenannte Seite behält ihren neuen Namen in der Liste.
- **Stammbaum und Fotos.** Porträts und Verbindungslinien erscheinen gemeinsam. Verschieben oder Zoomen direkt nach dem Öffnen eines großen Stammbaums hinterlässt keine Lücken mehr anstelle von Gesichtern.
- Linien bleiben beim Herauszoomen sichtbar. Das Punktraster folgt dem Stammbaum beim Zoomen, auch in Safari.
- Beziehungshinweise bleiben am Rand des Stammbaums im sichtbaren Bereich. Daten von Markierungen bleiben zusammen und die Schaltfläche zum Schließen bleibt erreichbar.
- Fehlt ein Porträt, wird eine Silhouette gezeigt. Nach einem vorübergehenden Verbindungsfehler wird automatisch erneut versucht, das Foto zu laden.
- Fotos in Biografien reservieren beim Laden ihren Platz, sodass der Text nicht springt. Die Fotoansicht hält ihre Bedienelemente ruhig und bietet einen neuen Versuch an, wenn das Bild nicht geladen werden konnte.
- **Laden.** Ein fehlgeschlagener Download zeigt im betroffenen Fenster eine Schaltfläche für einen neuen Versuch. Er löst keine falsche Update-Meldung und keine leere Demo mehr aus.
- Fotos, Erzählungen und Verlauf unterscheiden zwischen Laden, leerer Liste und fehlgeschlagener Anfrage. Ein langsamer Foto-Upload zeigt nicht mehr zu früh einen Speicherfehler an.
- Suchergebnisse nennen das passende Feld in deiner Sprache. Der Importverlauf verwendet bei einem einzelnen Eintrag «1 Person».
- **Rückgängig und Wiederholen.** Ctrl+Z oder ⌘Z macht jetzt jeweils genau eine Änderung rückgängig. Direktes Drücken nach einer Bearbeitung springt nicht mehr zu einer früheren Änderung zurück.
- Rückgängig in einer Benachrichtigung macht genau die dort genannte Änderung rückgängig, auch wenn du inzwischen etwas anderes bearbeitet hast.
- Änderungen an verschiedenen Feldern einer Karte haben eigene Rückgängig-Schritte. Wiederholen kann mehrere rückgängig gemachte Änderungen in der richtigen Reihenfolge wiederherstellen.
- Das Verschieben einer Karte und das Zurücksetzen von Positionen erscheinen im Verlauf. Rückgängig stellt die Positionen sofort wieder her.
- **Anmeldung.** Das Verknüpfen von Yandex ID funktioniert wieder, wenn du es ausdrücklich unter Mein Konto auswählst.
- **Updates.** Die Einstellungen zeigen, wie du zur vorherigen Version zurückkehrst. Startet ein Update nicht, gibt der Installer den Befehl zum Zurückgehen aus.
- Die Update-Anleitung unterscheidet zwischen fertigen Railway-Images und Repository-Builds, nennt für Windows einen PowerShell-Befehl und zeigt einen einzigen Befehl für Docker Compose.
- Die Download-Zeit zählt nicht mehr zum Neustart-Timeout. Das Installieren einer neueren Version als der angekündigten wirkt nicht mehr wie ein fehlgeschlagenes Update.
- Ein Update-Hinweis verlinkt ausschließlich über HTTPS auf die Versionshinweise.

### Kompatibilität

- **GEDCOM-API.** `GET /api/v1/gedcom/export` liefert standardmäßig weiterhin 5.5.1. Mit `?version=7.0` lässt sich GEDCOM 7.0 anfordern. Der Dateiname lautet nun `family-5.5.1.ged` oder `family-7.0.ged` statt `family.ged`. Der Header `X-Export-Size` nennt die Dateigröße in Byte.
- **Archiv-Backups.** Backups aus den Versionen 0.6.0 bis 1.11.0 lassen sich in 1.12.0 wiederherstellen. Die Versionen 1.10.0 und 1.11.0 können ebenfalls ein mit 1.12.0 erstelltes Backup öffnen.
- **Ältere Versionen.** Version 1.11.0 kennt die 48 neuen Markierungen nicht. Sie bleiben gespeichert, aber in 1.11.0 lässt sich die Markierungsliste einer Karte, die eine davon enthält, nicht bearbeiten.
