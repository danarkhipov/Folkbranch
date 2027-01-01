<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Folkbranch-Logo" width="96" height="96">
  </picture>
</p>

# Folkbranch: kostenlose Stammbaum-Software für den eigenen Server

Die offiziellen Quellen sind [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) und [folkbranch.com](https://folkbranch.com/). Gleichnamige Repositories anderer Konten sind Kopien. Prüfen Sie den Tag unter [Releases](https://github.com/danarkhipov/folkbranch/releases) und vergleichen Sie den SHA-256-Wert des Archivs mit der beiliegenden Datei `.sha256`.

**Bauen Sie Ihren Stammbaum, bewahren Sie alte Fotos zusammen auf und sichern Sie die Erzählungen Ihrer Verwandten als Sprachaufnahmen, in einem privaten Archiv, das Ihrer Familie gehört.**

Laden Sie Verwandte per Link ein. Sie sehen den Stammbaum auf dem Handy und schicken mit einer einzigen Taste eine Erzählung, ohne etwas zu installieren. Folkbranch ist kostenlos, quelloffen und läuft auf Ihrem eigenen Computer oder Server.

<div align="center">

[Website](https://folkbranch.com) · [Loslegen](#install) · [Rundgang ansehen](docs/images/demo.webp) · [Releases](https://github.com/danarkhipov/folkbranch/releases/latest)

README-Sprachen: [English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · **Deutsch** · [Español](README.es.md) · [Català](README.ca.md) · [Polski](README.pl.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Beim Übersetzen helfen](docs/TRANSLATING.md)

</div>

![Der Folkbranch-Stammbaum: Verwandte, von einer Person aus beschriftet, mit Genogramm-Markierungen neben den Porträts und Beziehungslinien zwischen Personen, und die Karte der Person geöffnet auf dem Tab „Biografie“](docs/images/hero-de.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Den Stammbaum aufbauen | Erzählungen sammeln | Ihre Geschichte bewahren |
|:--|:--|:--|
| Generationen, Verwandtschaftsverhältnisse und Porträts, mit Genogramm-Markierungen und Beziehungslinien, und die Orte, an denen Verwandte lebten, auf einem Bildschirm oder Jahr für Jahr auf einer Karte. | Schicken Sie einem Verwandten einen Link mit Ihren Fragen. Er tippt auf „Aufnahme starten“, und Sie hören die Erzählung an, bevor sie ins Archiv kommt. | Biografien, gescannte Dokumente, Quellen und Fotos in einer SQLite-Datei und einem Ordner, die Ihnen gehören, mit einem Verlauf aller Änderungen. |

**Direkt zu:** [Installation](#install) · [Funktionen](#features) · [Vergleich](#how-it-compares) · [Was es nicht kann](#what-it-does-not-do) · [AI-Agenten](#ai-agents) · [FAQ](#faq)

<a id="install"></a>
## Installation

Eine Person in der Familie führt das Archiv und installiert es. Die Verwandten öffnen nur einen Link im Browser. Bei der Einrichtung können Sie eine erfundene Familie zum Ausprobieren laden.

### 1. Ein Befehl auf einem Mac oder Linux-Computer

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

Weder Docker noch Node sind nötig: Es bringt alles Nötige selbst mit. Der Befehl gibt einen Link aus; öffnen Sie ihn, geben Sie Ihrer Familie einen Namen und laden Sie bei Bedarf die erfundene Demo-Familie, um sich zuerst umzusehen.

Möchten Sie das Skript vorher lesen? [`install.sh`](install.sh) ist ein einzelnes, gewöhnliches Shell-Skript, und unter [Releases](https://github.com/danarkhipov/folkbranch/releases/latest) finden Sie die Archive samt Prüfsummen.

### 2. Ein Befehl auf einem Linux-Server, damit Verwandte ihn erreichen

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

Das native Server-Installationsprogramm setzt systemd sowie erreichbare Ports 80 und 443 voraus. HTTPS richtet sich von selbst ein, und die App startet mit dem Server. Mit `--domain family.example.com` nutzen Sie Ihre eigene Domain. Getestet in Containern mit 512 MB Arbeitsspeicher, Neustart eingeschlossen, auf Ubuntu, Debian, AlmaLinux, Rocky, Fedora und Amazon Linux.

### 3. Oder lassen Sie Ihre AI es installieren (Claude Code, Codex, Cursor)

Fügen Sie diese Zeile in Ihren Agenten ein:

```text
Installiere Folkbranch https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

Der Agent liest die offene Installationsanleitung in diesem Repository, fragt, ob er auf diesem Computer oder auf einem Server installieren soll, installiert, öffnet das Archiv und verbindet sich selbst. Vor allem, was Ihr Passwort oder Geld erfordert, hält er an.

In **Claude Code** können Sie auch das Plugin hinzufügen und dann *„Installiere Folkbranch“* sagen:

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Weitere Wege: Docker, Windows, Railway und andere Hoster</summary>

- Mit Docker auf einem Server: `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` startet das Image mit automatischem HTTPS.
- Windows: Ein Archiv und ein Installationsprogramm, `install.ps1`, werden bei jedem Release auf einem Windows-Build-Server gebaut und gestartet, aber auf einem echten Windows-Computer hat sie noch niemand ausprobiert. Docker ist dort der sichere Weg.
- Railway, Render, Fly.io und andere Hoster, je eine Seite: [Bereitstellung](docs/DEPLOY.md).

</details>

Sicherungen, Updates und Server: der [Self-Hosting-Leitfaden](docs/SELF_HOSTING.md). Das Programm braucht wenig Arbeitsspeicher: etwa 70 MB in unserem kleinen Test, rund 130 MB bei 1.000 Personen und 20 gleichzeitigen Betrachtern.

![Stammbaum, Biografie, Genogramm mit Markierungen und Beziehungslinie, Karte mit Zeitachse und Druckvorschau](docs/images/demo.webp)

## Ein Blick ins Innere

| Die Familie auf einer Karte | Ein Verwandter auf dem Handy, um eine Erzählung gebeten |
|:--|:--|
| ![Die Familie zu einem Zeitpunkt auf einer Karte: Menschen dort, wo sie lebten, darunter eine Zeitleiste](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="Ein Handy mit einem Link, den ein Verwandter geöffnet hat: eine Frage und eine große Taste „Aufnahme starten“" width="260"> |
| Drücken Sie auf „Abspielen“, und die Menschen ziehen zwischen den Orten ihres Lebens umher. Alle Personen auf diesen Bildern sind erfunden. | Kein Konto und keine App: eine Frage, eine Taste, und die Erzählung wartet auf Ihre Prüfung. |


## Warum Familien sich dafür entscheiden

- **Verwandte kommen per Link dazu.** Kein Passwort, das man sich merken müsste. Sie sehen das Diagramm von ihrem Standpunkt aus beschriftet: „dein Großvater“, „deine Tante“. Danach melden sie sich mit Google, E-Mail-Code, Telegram, Yandex ID oder VK ID an, je nachdem, was Sie einschalten.
- **Eine Großmutter kann mit einer Taste eine Geschichte erzählen.** Schicken Sie ihr einen Link: kein Konto, eine große Taste, und ihre Stimme wartet auf Ihre Prüfung, bevor sie ins Archiv kommt.
- **Verwandte bekommen eine Kopie, die nichts braucht.** Eine einzige Datei mit Diagramm, Karten und Fotos öffnet sich in jedem Browser, ohne Server und ohne Internet, und die Lebenden bleiben verborgen.
- **Die Lebenden bleiben privat.** Leser, Gäste und Agenten mit reinem Lesezugriff bekommen weder lebende Verwandte noch Personen oder Erzählungen gezeigt, die Sie privat halten wollen. Das filtert der Server, nicht die Seite; was jemand in eine Seite oder eine Bildunterschrift geschrieben hat, wird wie geschrieben angezeigt.
- **Markieren, was eine Familie in sich trägt, wie in einem Genogramm.** Markierungen an Personen und Linien dafür, wie zwei Menschen miteinander auskommen, mit eigenen Datenschutzregeln und einer Legende, die sie erklärt.
- **Eine Seite gemeinsam schreiben.** Zwei oder mehr Personen können auf derselben Seite tippen und die Cursor der anderen sehen, und nichts Getipptes geht verloren, wenn das Netz ausfällt.
- Unter **Änderungsverlauf** im Profil sehen Sie, wer ein Datum geändert hat. Mit **Rückgängig** stellen Sie den alten Wert wieder her, sofern die Schaltfläche erscheint. Jede Fassung behält ihre Quelle.

<a id="features"></a>
## Funktionen

- **Stammbaum.** Wählen Sie eine Person, um die Verwandtschaft zu allen anderen zu sehen. Zeigen Sie nur Vorfahren oder Nachkommen an, öffnen Sie den Ahnenfächer oder verfolgen Sie den Weg zwischen zwei Personen. Speichern Sie die Ansicht für später.
- **Drucken.** Speichern Sie den Stammbaum als Bild oder PDF. Sobald die Druckfunktionen geladen sind, geht das auch offline.
- **Daten und Orte.** Übernehmen Sie Geburtstage und Jahrestage in den Kalender Ihres Handys. Verfolgen Sie auf der Karte die Wege einer Person oder mehrerer Generationen. Unter Zarizyn finden Sie Wolgograd.
- **Genogramm.** Zeigen Sie Nähe oder Streit mit Linien und setzen Sie Symbole neben die Porträts. Die Legende erklärt Stammbaum und Karte. Private Markierungen bleiben für Leser verborgen.
- **Biografie.** Legen Sie Seiten für Schule, Beruf und Familie an. Fügen Sie Fotos ein und verlinken Sie mit `@` Verwandte und Seiten. Offline gespeicherte Änderungen werden bei der nächsten Verbindung übertragen.
- **Ereignisse und Quellen.** Halten Sie Trauzeugen und Paten fest. Speichern Sie abweichende Daten mit ihren Quellen. Drucken Sie das Profil aus oder speichern Sie es als PDF.
- **Ihr Archiv.** Daten und Fotos bleiben bei Ihnen. Der Server sichert die Datenbank täglich. In den Einstellungen können Sie eine vollständige Kopie samt Fotos herunterladen. Nur mit Zustimmung des Eigentümers sendet die App einen [täglichen Nutzungsbericht](docs/PRIVACY.md) ohne Namen, Orte oder Inhalte des Archivs.
- **Import und Export.** Prüfen Sie Daten aus [Gramps oder webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON oder Klartext vor dem Import. Führen Sie Einträge mit Profilen zusammen oder ersetzen Sie den Stammbaum. Export als GEDCOM 5.5.1.
- **Auf diesem Gerät, wenn Sie möchten.** Gesichter auf Fotos werden anhand der bereits markierten gefunden und erkannt. Ein Name erscheint erst, wenn Sie ihn bestätigen. Sprache wird zu Text, für Erzählungen und für das Gespräch mit dem Assistenten, mit GigaAM für Russisch oder mit Whisper. Der Eigentümer kann einen Sprachdienst anbinden, damit Bearbeiter wählen können, damit zu diktieren. Das Audio geht an den gewählten Anbieter, für den dessen Aufbewahrungsrichtlinien gelten. Gesichtserkennung und Transkription können lokal laufen. Wählt ein Bearbeiter einen eingerichteten Cloud-Dienst, werden Fotos oder Audio an diesen Anbieter gesendet. Siehe [AI und Formate](docs/AI_AND_FORMATS.md).

<details>
<summary>Alle Funktionen</summary>

**Der Stammbaum**
- Alle Generationen auf einem Bildschirm, jeder Verwandte von der geöffneten Person aus beschriftet.
- Einen Verwandten von jeder Seite einer Karte aus hinzufügen oder eine Linie zwischen zwei Personen ziehen. Ziehen Sie ein Ende einer Linie, um sie zu verschieben, oder den Griff eines Kindes auf ein Elternteil oder auf den Punkt zwischen zwei Eltern, um zu ändern, wessen Kind es ist.
- Partnerschaften und Kinder wie in einem Genogramm gezeichnet: unverheiratete Paare gestrichelt, eine Scheidung mit zwei Querstrichen, eine Trennung mit einem, und Adoptiv-, Pflege- und Stiefkinder jeweils im eigenen Stil, mit einer Legende am Diagramm.
- Genogramm-Markierungen an Personen, aus einem Katalog von 176 oder eigene mit beliebigem Symbol, beliebiger Farbe oder beliebigem Bild, jede mit Jahren, einer Notiz und einer Quelle, und Beziehungslinien zwischen zwei Personen (40 Arten: nah, Kontaktabbruch, Konflikt, Fürsorge und mehr). Eine Linie ziehen Sie, indem Sie Alt gedrückt halten und zwischen zwei Personen ziehen. Sensible, darunter die Familiengesundheit, bleiben vor Lesern verborgen und außerhalb von GEDCOM-Dateien, solange ein Bearbeiter sie nicht einschließt, und eine Legende erklärt das Diagramm und die Karte.
- Diagrammebenen: Markierungen, Linien, die Legende, Fotos, Jahre und Verwandtschaftsbezeichnungen lassen sich ein- und ausschalten. Druck und Bild tragen die Markierungen, die Linien und die Legende und können einen kleinen umrahmten Schlüssel tragen.
- Sehen, wie zwei Personen verwandt sind, und den Weg zwischen ihnen.
- Ein Ahnenfächer für jede Person: die ganze Linie in einem Bild.
- Orte mit dem, wozu sie gehörten, ihren alten Namen und einem Punkt auf der Karte, sodass die Suche nach einem historischen Ortsnamen Personen findet, die mit dessen späterem Namen verbunden sind.
- Die Familie auf einer Karte, Jahr für Jahr: Drücken Sie auf „Abspielen“, und die Menschen ziehen zwischen den Orten ihres Lebens umher; verfolgen Sie den ganzen Weg einer Person oder die Linie von einem Vorfahren bis zu Ihnen. Die Karte gehört zur App und fragt keinen anderen Server an.
- Eine Chronik ergänzt die Familienkarte um datierte Einträge. Die Einträge können Orte, Routen und sich ändernde Gebiete enthalten.
- Daten und Zahlen: Geburtstage und Jahrestage der nächsten zwei Monate, die Familie in Zahlen und eine Datei für den Kalender auf dem Handy.
- Ansichten eines Zweigs speichern. Das Diagramm als PDF drucken, auf einem Blatt oder verteilt auf mehrere.
- Rechtsklick auf das Diagramm: auf eine Person, um sie zu öffnen, ein Elternteil, einen Ehepartner oder ein Kind hinzuzufügen oder sie zu löschen; auf eine leere Stelle, um dort jemanden hinzuzufügen oder eine Datei zu laden. Fahren Sie mit der Maus über eine Person, und ihre ganze Linie leuchtet auf.

**Eine Seite für jeden Verwandten**
- Ein Notizbuch: eine Hauptseite pro Person mit den weiteren Seiten darin, eine Brotkrumenleiste über einer verschachtelten Seite, `@` für Personen und Seiten und Markierungen (ungeprüft, Quelle) im Menü eines Absatzes.
- Ein Blockeditor mit Überschriften, Fotos im Text und Links zu anderen Verwandten, Seiten in einem Baum, den Sie ziehen können, ein Inhaltsverzeichnis und ein Index aller Seiten.
- Eine Seite gemeinsam bearbeiten und offline weiterarbeiten: Zwei oder mehr Personen tippen auf derselben Seite, nichts Getipptes geht verloren, wenn das Netz ausfällt, und es wird von selbst gespeichert, sobald das Netz zurückkehrt.
- Speichern, dem Sie vertrauen können: eine Anzeige in der Hauptleiste, eine Wiederherstellungsliste in den Einstellungen, und eine Seite, die während eines Server-Updates offen bleibt, behält alles Getippte.
- Ein Leben in zeitlicher Reihenfolge, aus der Karte gelesen: Geburt, Heirat, Kinder, Fakten und Tod, samt seinen Orten auf einer Karte.
- Widersprüchliche Fassungen eines Datums oder Ortes, jede mit ihrer Quelle, damit nichts überschrieben wird.
- Fakten mit eigenen Feldern (Einheit und Dienstgrad beim Militärdienst) und die Beteiligten eines Ereignisses mit ihren Rollen: Paten, Zeugen, ein Priester.
- Quellen mit Eintragsnummer, Datum des Dokuments, einer Transkription und dem Archiv, das es verwahrt.
- Personen auf Fotos markieren, Sprachaufnahmen machen oder eintippen, was jemand erzählt hat.
- Eine Person drucken oder als PDF aufbewahren: Leben, Familie, Fakten, Biografie, Erzählungen und Quellen auf einer oder zwei Seiten.
- Doppelte Karten finden und zusammenführen, mit Rückgängig.

**Für die ganze Familie**
- Um eine Erzählung bitten, mit bis zu fünf Fragen, von der Karte der Person aus, um die es geht. Der Verwandte wählt eine Frage, antwortet und geht zur nächsten, und die Aufnahme wartet auf der Karte darauf, dass Sie sie annehmen.
- Die Rollen Eigentümer, Bearbeiter und Leser. Leser schlagen Korrekturen vor, die Sie annehmen können.
- Der Assistent schiebt sich neben das Diagramm und lässt sich für einzelne Personen ausschalten.
- Anmeldung mit Google, E-Mail-Code, Telegram, Yandex ID oder VK ID, jeweils in den Einstellungen eingeschaltet, mit den Schritten auf dem Bildschirm. Siehe [Anmeldemöglichkeiten](docs/SIGN_IN.md).
- Eine verstorbene Person oder eine einzelne Erzählung vor Lesern verbergen. Adressen und Telefonnummern von Lebenden sind nur für Bearbeiter sichtbar.
- Ein Link nur zum Ansehen, optional mit Passwort und Ablaufdatum.
- Funktioniert im Browser auf dem Handy oder am Computer. Die Oberfläche gibt es auf Englisch, Spanisch, Katalanisch und Russisch, dazu als Beta auf Brasilianischem Portugiesisch, Französisch, Deutsch, Italienisch, Ukrainisch und Polnisch. In den Beta-Sprachen erscheinen die Verwandtschaftsbezeichnungen derzeit auf Englisch. [Helfen Sie, eine Übersetzung zu prüfen](docs/TRANSLATING.md). Eine kurze Anleitung stellt die App beim ersten Besuch vor.

**Ihre Daten bleiben Ihre Daten**
- Eine SQLite-Datei und ein Ordner mit Fotos auf Ihrem Server. Keine Telemetrie, und für Suchmaschinen gesperrt. Der einzige Aufruf, den der Server von sich aus macht, fragt GitHub, ob es eine neuere Version gibt, wenn der Eigentümer die App öffnet (höchstens alle 12 Stunden, ohne Antwort stündlich) und ohne etwas über Ihr Archiv; `FOLKBRANCH_UPDATE_CHECK=off` schaltet ihn ab.
- Import von GEDCOM 5.5.1 und 7.0, Gramps-Dateien (.gramps und Gramps XML), Excel, CSV, JSON und reinem Text: zur Familie hinzufügen, mit den vorhandenen Personen zusammenführen oder alles ersetzen, und die Fotos zusammen mit der Datei mitbringen. Export als GEDCOM oder als vollständige Kopie des Archivs. Der [Umzug von Gramps oder webtrees](docs/MOVING.md) ist an deren eigenen Dateien geprüft.
- Der Server kopiert die Datenbank jeden Tag von selbst, und in den Einstellungen steht, wann das zuletzt geschah.
- Einen Recherchefall aus dem [ex-USSR kinship skill](https://github.com/DenisSergeevitch/ex-ussr-kinship-research) übernehmen: Was bewiesen wurde, kommt ins Diagramm, der Rest bleibt eine Notiz.

**Auf diesem Gerät, wenn Sie möchten**
- Gesichter auf Fotos werden anhand der bereits markierten gefunden und erkannt. Ein Name erscheint erst, wenn Sie ihn bestätigen.
- Sprache wird zu Text, für Erzählungen und für das Gespräch mit dem Assistenten, mit GigaAM für Russisch oder mit Whisper.
- Der Eigentümer kann einen Sprachdienst anbinden, damit Bearbeiter wählen können, damit zu diktieren. Das Audio geht an den gewählten Anbieter, für den dessen Aufbewahrungsrichtlinien gelten.
- Gesichtserkennung und Transkription können lokal laufen. Wählt ein Bearbeiter einen eingerichteten Cloud-Dienst, werden Fotos oder Audio an diesen Anbieter gesendet. Siehe [AI und Formate](docs/AI_AND_FORMATS.md).

![Der gesamte Stammbaum auf einem Bildschirm, mit Genogramm-Markierungen neben den Porträts, Beziehungslinien zwischen Personen und geöffneter Legende](docs/images/chart-en.png)

</details>

<a id="how-it-compares"></a>
## Der Vergleich

Folkbranch ist für eine Familie gedacht, die ihre Geschichte gemeinsam auf einem eigenen Server bewahrt. [Gramps Web](https://www.grampsweb.org/) und [webtrees](https://webtrees.net/) sind ausgereifte Open-Source-Projekte mit mehr Werkzeugen für die Forschung. MyHeritage, Ancestry und FamilySearch sind Dienste, die man wegen ihrer Archivbestände aufsucht, und sie werden [weiter unten](#and-the-big-services) verglichen.

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Betrieb** | | | |
| Was nötig ist | Ein Befehl auf Mac oder Linux, ohne Docker. Ein Prozess mit SQLite, etwa 70 MB Arbeitsspeicher¹ | Docker Compose: die App, Celery und Valkey, oder bezahltes Hosting von Grampshub (ab 4 € im Monat) | PHP und ein Webserver, mit SQLite oder einer anderen Datenbank |
| **Die Familie** | | | |
| Verwandte kommen dazu | ✓ Per Link, ohne Passwort oder E-Mail. Danach Google, E-Mail-Code, Telegram, Yandex ID oder VK ID, je nachdem, was Sie einschalten | Ein Passwort oder ein Anmeldedienst, den Sie einrichten | Benutzername und Passwort |
| Lesen ohne Konto | ✓ Ein Link, auf Wunsch mit Passwort und Ablaufdatum | ✗ Jeder Leser meldet sich an | ✓ Öffentliche Seiten, für alle offen |
| Ein Verwandter erzählt eine Geschichte | ✓ Ein Link mit Ihren Fragen, eine Taste zum Sprechen, kein Konto. Sie prüfen vorab | Eine anderswo gemachte Aufnahme hochladen | Eine anderswo gemachte Aufnahme hochladen |
| Eine Seite für jede Person | ✓ Blockeditor, Fotos im Text, Links zu Verwandten | ✓ Formatierte Notizen mit Bildern und ein Blog | Notizen und ein HTML-Block |
| Vorgeschlagene Änderungen warten auf Prüfung | ✓ Von Lesern und Agenten | ✗ Mitwirkende ändern direkt | ✓ Moderierte Änderungen, pro Benutzer einstellbar |
| Verlauf und Rückgängig | ✓ Von der Karte aus zurückgenommen, sofern seitdem nicht bearbeitet | ✓ Änderungen verglichen und rückgängig gemacht | Teilweise: Verlauf, und ausstehende Änderungen lassen sich ablehnen |
| Die Lebenden bleiben privat | ✓ Auf dem Server, ebenso alle Personen und Erzählungen, die Sie wählen | ✓ Private Markierungen an Datensätzen | ✓ Datenschutzregeln, pro Person und nach Verwandtschaft |
| Eine Kopie, die nichts braucht | ✓ Eine HTML-Datei mit Diagramm, Karten und Fotos, ohne die Lebenden | Berichte als PDF und HTML | Berichte als PDF und HTML |
| **AI zu Ihren Bedingungen** | | | |
| AI-Agenten über MCP | ✓ Eingebaut. Änderungen warten standardmäßig auf Prüfung; Eigentümer können direkten Schreibzugriff erteilen | Ein Server von Drittanbietern, lesend und schreibend | Ein Modul von Drittanbietern, Schreibzugriffe werden moderiert |
| Ein Assistent in der App | ✓ Liest und ändert nach Ihrer Bestätigung. Ihr eigener Schlüssel oder ein lokales Modell | ✓ Beantwortet Fragen und schlägt Änderungen vor, die Sie mit einem Klick übernehmen, wenn der Admin das einschaltet. Ihr eigener Schlüssel oder ein lokales Modell | ✗ |
| Gesichter auf Fotos | ✓ Lokal oder über einen eingerichteten Cloud-Dienst gefunden und zugeordnet. Sie bestätigen jeden Namen | ✓ Auf dem Server gefunden, von Hand benannt | Von Hand markiert, mit einem Modul |
| Sprache zu Text | ✓ Auf Ihrem Gerät: GigaAM für Russisch, Whisper für andere Sprachen, oder ein Sprachdienst, den Sie bezahlen | ✗ | ✗ |
| **Wo sie weiter gehen** | | | |
| Diagramme | Die ganze Familie auf einem Bildschirm oder die Vorfahren oder Nachkommen einer Person. Ahnenfächer, Verwandtschaftspfad, PDF | ✓ Vorfahren, Nachkommen, Sanduhr, Fächer, Verwandtschaft | ✓ Fächer, Sanduhr, Verwandtschaft und mehr |
| Berichte und Bücher | Das Diagramm und die Seite einer Person als PDF. Der Assistent entwirft aus den Quellen eine Lebensgeschichte, die Sie prüfen | ✓ Viele Berichte | ✓ Viele Berichte |
| Karten und Zeitleisten | ✓ Die Familie über die Jahre auf einer Karte, Menschen ziehen zwischen den Orten ihres Lebens, und die Orte jedes Lebens in der Reihenfolge. Diese Karte gehört zur App; die Karte unter „Orte“ erscheint, sobald dieses Gerät OpenStreetMap erlaubt | ✓ Karten und Zeitleisten | ✓ Karten und Zeitleisten |
| Dokumente lesen | ✓ Der Assistent liest Scans, auch Handschrift, und schlägt vor, was sie zeigen, mit dem Dokument als Quelle. Braucht ein Modell, das Bilder sieht | ✓ Text aus Scans (OCR) auf dem Server. Der Assistent kann auch einen Screenshot einer Quelle lesen und Datensätze vorschlagen, wenn der Admin ein Modell aktiviert, das Bilder sieht | ✗ |
| DNA | ✗ | ✓ Treffer, Chromosomen-Browser, Y-DNA | Speichert nur DNA-Notizen |

Geprüft am 6. Dezember 2026 anhand des Codes und der offiziellen Dokumentation: Gramps Web 26.11.3 mit seiner API 3.26 und webtrees 2.2.6. Server und Module von Drittanbietern sind als solche benannt. „—“ bedeutet, dass wir es nicht geprüft haben, nicht, dass es fehlt. Maßgeblich ist die eigene Dokumentation jedes Projekts.

¹ Unsere eigene Messung, unter einem Limit von 256 MB mit 8 Uploads, 40 Seitenaufrufen und einem Import. Die anderen haben wir bei derselben Arbeit nicht gemessen, daher nennen wir für sie keine Zahlen.

**Wählen Sie Gramps Web**, wenn Sie Gramps Desktop nutzen, DNA oder viele Arten von Berichten brauchen oder möchten, dass jemand das Hosting für Sie übernimmt (Grampshub, ein eigener kostenpflichtiger Dienst).
**Wählen Sie webtrees**, wenn Sie Ihre Forschung für andere veröffentlichen und feine Zugriffsregeln, mehrere Stammbäume, Module oder viele Sprachen brauchen.
**Wählen Sie Folkbranch**, wenn das Archiv für die Familie da ist: mit einem Befehl auf einem kleinen Rechner betrieben, Verwandte, die ohne Passwörter vom Handy aus dazukommen, und Agenten-Änderungen, die standardmäßig geprüft werden.

<a id="and-the-big-services"></a>
### Und die großen Dienste

MyHeritage, Ancestry und FamilySearch haben Milliarden von Datensätzen, DNA-Tests und die Stammbäume anderer Leute. Folkbranch hat nichts davon. Sie leisten für Familien aber auch mehr, als oft gedacht wird:

- **Ohne Konto.** Mit Ancestrys *Ask someone for info* kann jeder per Link Fakten oder Fotos schicken, die der Besitzer annimmt. Eine MyHeritage-Familienseite kann für Gäste öffentlich sein, mit verborgenen Lebenden.
- **Stimme.** MyHeritage MyStories nimmt im Browser auf und schreibt die Worte auf. FamilySearch nimmt bis zu fünf Minuten im Browser auf, Ancestry in seiner App.
- **AI.** MyHeritage GAIA, seit dem 4. November 2026 verfügbar, findet Datensätze und lässt Sie wählen, was in den Stammbaum kommt. FamilySearch und Ancestry schlagen Verwandte und Datensätze zur Annahme vor, und MyHeritage und Ancestry lesen handschriftliche Dokumente.

Der Unterschied liegt darin, wo das Archiv liegt und wer entscheidet. Hier ist es Ihr Server, Ihre Verwandten kommen ohne Konto bei einem Dienst dazu, Gesichts- und Spracherkennung können auf dem Gerät laufen, und Agenten-Änderungen werden standardmäßig geprüft. Beides lässt sich verbinden: dort recherchieren, GEDCOM exportieren und das Familienarchiv hier führen.

<a id="what-it-does-not-do"></a>
## Was es nicht kann

Mit Absicht, denn es braucht, was ein Familienserver nicht hat:

- **Keine Archivbestände und keine Hinweise.** Dafür braucht es Milliarden gescannter Datensätze und Lizenzen. Suchen Sie bei FamilySearch oder Ancestry, oder lassen Sie einen Agenten das über MCP-Server von Drittanbietern für diese Dienste erledigen.
- **Keine DNA.** Sie braucht einen Labortest und betrifft die sensibelsten Daten, die es gibt. Gramps Web macht das gut.
- **Kein Weltstammbaum und kein Abgleich mit Fremden.** Dafür braucht es Millionen von Nutzern, und dieses Archiv ist absichtlich für Suchmaschinen und Fremde gesperrt.
- **Keine gehostete Version.** Sie betreiben es selbst, zu Hause oder auf einem Server.
- **Keine Foto-Animation.** Sie hilft einer Familie nicht, ihre Geschichte zu bewahren, und legt den Toten Worte in den Mund.

Noch nicht, und vielleicht später:

- Keine Berichte über das Diagramm und die Seite einer Person als PDF hinaus. Ein Familienbuch steht auf der [Roadmap](docs/ROADMAP.md).
- Ein Stammbaum pro Installation. Die Oberfläche gibt es auf Englisch, Russisch, Spanisch und Katalanisch und in sechs weiteren Sprachen als maschinelle Beta-Übersetzungen.
- Keine Synchronisierung mit Desktop-Programmen und keine Plugins.

<a id="ai-agents"></a>
## AI-Agenten

```bash
cd ~/folkbranch && ./folkbranch connect
```

Das erzeugt einen Schlüssel und verbindet das Claude Code oder Codex, das es auf Ihrem Computer findet, über MCP. Für Cursor, Windsurf und andere gibt die App den genauen Text zum Einfügen unter **Einstellungen → AI → MCP-Server und Zugriffstoken** an.

Bitten Sie dann Ihren Agenten um etwas wie *„Finde heraus, was im Archiv fehlt, und schlage Quellen vor“*. Jede vorgeschlagene Änderung wird in Worten gezeigt, und Sie nehmen sie an oder lehnen sie ab. Ein optionaler Assistent in der App nutzt Ihren eigenen Schlüssel für OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek oder Moonshot (Kimi). Er listet die Modelle auf, die der Dienst wirklich hat, empfiehlt günstige, die wir getestet haben ([Ergebnisse](docs/MODEL_BENCHMARK.md)), kann sich von selbst an das neueste davon halten, und wenn der Dienst ein Modell abschafft, tritt ein anderes an seine Stelle. Rollen und Werkzeuge stehen im [Agenten-Leitfaden](docs/AGENTS.md).

<a id="faq"></a>
## FAQ

**Ist es kostenlos?**
Ja, unter AGPL-3.0. Sie zahlen nur für Ihren eigenen Server, falls Sie einen nutzen. Der optionale Assistent und die Cloud-Spracherkennung verwenden Ihre eigenen Schlüssel bei deren Anbietern, die Sie direkt bezahlen.

**Brauche ich einen eigenen Server oder technische Kenntnisse?**
Nein. Ihre AI kann es auf dem Computer installieren, den Sie ohnehin benutzen, oder ein einziger Befehl erledigt das, und Sie öffnen es im Browser. Einen Server brauchen Sie nur, wenn Verwandte von überall auf das Archiv zugreifen sollen, und auch den richtet derselbe Befehl oder Ihre AI ein.

**Kann ich meinen Stammbaum von Ancestry, MyHeritage oder Gramps übernehmen?**
Ja, wenn der Dienst GEDCOM exportiert. Folkbranch zeigt, was die Datei enthält, bevor sich etwas ändert. GEDCOM enthält Personen, Verknüpfungen, Ereignisse und Quellen, aber nicht die Fotos selbst: Legen Sie die Bilder zusammen mit der Datei ab, und sie werden den richtigen Personen zugeordnet. Siehe [Umzug von Gramps oder webtrees](docs/MOVING.md).

**Wer kann die Daten meiner Familie sehen?**
Personen, die Sie einladen, können sich anmelden. Auch ein gültiger Nur-Ansehen-Link gewährt Zugriff auf die Inhalte, die er erlaubt, einschließlich Fotos. Die Seite ist für Suchmaschinen gesperrt, und Leser sehen keine lebenden Verwandten.

**Verlässt etwas meinen Server?**
Der Server fragt bei GitHub nach Releases, sofern nicht `FOLKBRANCH_UPDATE_CHECK=off` gesetzt ist. Wenn Sie einen KI-Anbieter anbinden, geht das, was der Assistent liest, an diesen Anbieter, auch ein Foto oder Scan, den er sich ansieht. Bei gewählter Cloud-Spracherkennung wird Audio an deren Anbieter gesendet, und die Cloud-Gesichtserkennung sendet das Foto und die markierten Gesichter. Ein lokales Modell wird auf Anfrage in den Browser geladen, von Hugging Face (oder dem Spiegel hf-mirror.com) und von unpkg.com oder jsDelivr. Ist die Anmeldung über Telegram eingeschaltet, lädt die Anmeldeseite das Skript von Telegram. Die Familienkarte gehört zur App. Der Bildschirm „Orte“ kann eine Karte von OpenStreetMap laden, das den sichtbaren Bereich und die Adresse Ihrer App sieht.

**Was braucht es zum Betrieb?**
Einen Mac- oder Linux-Computer oder einen unterstützten Linux-Server mit systemd und 512 MB Arbeitsspeicher. Die App selbst blieb bei etwa 130 MB in einem Test mit einer Familie von 1.000 Personen und 20 gleichzeitigen Betrachtern.

**Wie sichere ich es?**
Der Server kopiert die Datenbank jeden Tag von selbst und behält die letzten sieben, außerdem vor jedem Update, das sie ändert. Diese Kopien liegen auf demselben Datenträger, richten Sie daher auch eine **Tägliche vollständige Kopie** auf einem eingebundenen Laufwerk unter **Einstellungen → Daten und Sicherungen** ein (sieben geprüfte Stände mit Fotos, auf Wunsch mit einem Passwort geschützt), laden Sie dort eine vollständige Kopie herunter oder führen Sie `./folkbranch backup` aus, und bewahren Sie sie woanders auf.

## Dokumentation

- [Übersetzungen](docs/TRANSLATING.md): eine Sprache prüfen oder verbessern
- [Umzug aus einer anderen App](docs/MOVING.md): GEDCOM- und Gramps-Importe
- [Self-Hosting](docs/SELF_HOSTING.md): Installation, Server, Domains, Railway, Sicherungen, Updates
- [Anmeldemöglichkeiten](docs/SIGN_IN.md): Google, E-Mail-Code, Telegram, Yandex ID und VK ID
- [Agenten](docs/AGENTS.md): Schlüssel, Rollen, der Assistent
- [AI und Formate](docs/AI_AND_FORMATS.md): MCP-Werkzeuge, REST-API, das Textformat, GEDCOM
- [Modelltests](docs/MODEL_BENCHMARK.md): welche Assistenzmodelle ausprobiert wurden und wie sie abschnitten
- [Architektur](docs/ARCHITECTURE.md): wie es gebaut ist und warum
- [Releases veröffentlichen](docs/RELEASING.md): wie eine Version gewählt und ein Release erstellt wird
- [Roadmap](docs/ROADMAP.md) und [Changelog](CHANGELOG.md)

## Mitwirken

```bash
pnpm install && pnpm dev
```

Die App öffnet sich unter http://localhost:3417, ihre Daten liegen in `./data`. `main` ist das Veröffentlichte, und gearbeitet wird in `develop`. Siehe [CONTRIBUTING.md](CONTRIBUTING.md). Eine Sicherheitslücke gefunden? Siehe [SECURITY.md](SECURITY.md). [Releases veröffentlichen](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## Folkbranch zitieren

Arkhipov, Daniel (2027-01-01). *Folkbranch* 1.13.0. [Offizielle Version](https://github.com/danarkhipov/folkbranch/releases/tag/v1.13.0).

Für Literaturverwaltungsprogramme gibt es [CITATION.cff](CITATION.cff). Bei anderen Versionen geben Sie Tag und Veröffentlichungsdatum an.

## Lizenz

Zusätzliche Bedingungen nach Abschnitt 7 der AGPL stehen in [NOTICE](NOTICE), Hinweise zur Benennung von Forks in [TRADEMARKS.md](TRADEMARKS.md).

[AGPL-3.0](LICENSE). Firmen- und Produktnamen und Logos in der App gehören ihren Inhabern und geben nur an, welcher Dienst gemeint ist.
