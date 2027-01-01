<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Logo di Folkbranch" width="96" height="96">
  </picture>
</p>

# Folkbranch: albero genealogico gratuito, da installare sul proprio server

Le fonti ufficiali sono [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) e [folkbranch.com](https://folkbranch.com/). I repository omonimi di altri account sono copie. Controlla il tag in [Releases](https://github.com/danarkhipov/folkbranch/releases) e confronta il valore SHA-256 dell’archivio con il file `.sha256` allegato.

**Costruisci il tuo albero genealogico, tieni insieme le vecchie foto e conserva i racconti a voce dei parenti, in un archivio privato che la tua famiglia controlla.**

Invita i parenti con un link. Guardano l'albero dal telefono e inviano un racconto con un solo pulsante, senza installare nulla. Folkbranch è gratuito, open source e gira sul tuo computer o sul tuo server.

<div align="center">

[Sito web](https://folkbranch.com) · [Inizia](#install) · [Guarda la dimostrazione](docs/images/demo.webp) · [Versioni](https://github.com/danarkhipov/folkbranch/releases/latest)

Lingue del README: [English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Català](README.ca.md) · [Polski](README.pl.md) · **Italiano** · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Aiutaci a tradurre](docs/TRANSLATING.md)

</div>

![L'albero genealogico di Folkbranch: i parenti indicati a partire da una persona, con i marcatori del genogramma accanto ai ritratti e le linee di relazione tra le persone, e la scheda della persona aperta sulla sezione Biografia](docs/images/hero-it.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Costruisci l'albero | Raccogli i racconti | Conserva la tua storia |
|:--|:--|:--|
| Generazioni, parentele e ritratti, con marcatori del genogramma e linee di relazione, e i luoghi in cui hanno vissuto i parenti, su un solo schermo o su una mappa anno per anno. | Invia a un parente un link con le tue domande. Tocca Registra e tu rivedi il racconto prima che entri nell'archivio. | Biografie, documenti scansionati, fonti e foto in un unico file SQLite e in una cartella che sono tuoi, con la cronologia delle modifiche. |

**Vai a:** [Installazione](#install) · [Funzioni](#features) · [Confronto](#how-it-compares) · [Cosa non fa](#what-it-does-not-do) · [Agenti AI](#ai-agents) · [Domande frequenti](#faq)

<a id="install"></a>
## Installazione

Una persona della famiglia tiene l'archivio e lo installa. I parenti si limitano ad aprire un link nel browser. Durante la configurazione puoi scegliere di caricare una famiglia fittizia per dare un'occhiata.

### 1. Un comando su un computer Mac o Linux

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

Non servono né Docker né Node: porta con sé il necessario. Stampa un link; aprilo, dai un nome alla tua famiglia e, se vuoi, carica prima la famiglia inventata per curiosare.

Vuoi leggere prima lo script? [`install.sh`](install.sh) è un unico, normale script di shell, e nelle [versioni](https://github.com/danarkhipov/folkbranch/releases/latest) trovi gli archivi con i loro checksum.

### 2. Un comando su un server Linux, così i parenti possono raggiungerlo

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

L'installazione nativa sul server richiede systemd e le porte 80 e 443 raggiungibili. HTTPS si configura da solo e l'app parte insieme al server. Aggiungi `--domain family.example.com` per usare un tuo dominio. Provato in container con 512 MB di memoria, riavvio compreso, su Ubuntu, Debian, AlmaLinux, Rocky, Fedora e Amazon Linux.

### 3. Oppure chiedi alla tua AI di installarlo (Claude Code, Codex, Cursor)

Incolla questa riga nel tuo agente:

```text
Installa Folkbranch https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

Legge la guida di installazione aperta in questo repository, ti chiede se installare su questo computer o su un server, installa, apre l'archivio e si collega da solo. Si ferma prima di qualsiasi passaggio che richieda la tua password o del denaro.

In **Claude Code** puoi anche aggiungere il plugin e poi chiedere *"Installa Folkbranch"*:

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Altri modi: Docker, Windows, Railway e altri hosting</summary>

- Con Docker su un server: `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` avvia l'immagine con HTTPS automatico.
- Windows: a ogni versione vengono creati un archivio e un programma di installazione, `install.ps1`, che vengono avviati su un server di build Windows, ma nessuno li ha ancora provati su un vero computer Windows. Con Docker si va sul sicuro.
- Railway, Render, Fly.io e altri hosting, una pagina ciascuno: [distribuzione](docs/DEPLOY.md).

</details>

Backup, aggiornamenti e server: la [guida all'auto-ospitazione](docs/SELF_HOSTING.md). Richiede poca memoria: circa 70 MB nella nostra piccola prova, quasi 130 MB con 1.000 persone e 20 lettori insieme.

![Albero genealogico, biografia, simboli e linea di relazione nel genogramma, mappa con cronologia e anteprima di stampa](docs/images/demo.webp)

## Uno sguardo all'interno

| La famiglia su una mappa | Un parente al telefono, a cui è stato chiesto un racconto |
|:--|:--|
| ![La famiglia su una mappa in un dato momento: le persone collocate dove vivevano, con una linea del tempo sotto](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="Un telefono che mostra un link aperto da un parente: una domanda e un grande pulsante Inizia la registrazione" width="260"> |
| Premi Riproduci e le persone si spostano tra i luoghi della loro vita. Tutte le persone in queste immagini sono inventate. | Nessun account e nessuna app: una domanda, un pulsante, e il racconto aspetta la tua revisione. |


## Perché le famiglie lo scelgono

- **I parenti entrano con un link.** Nessuna password da ricordare. Vedono il grafico indicato a partire da dove si trovano: "tuo nonno", "tua zia". Dopo di che accedono con Google, codice via email, Telegram, Yandex ID o VK ID, quello che attivi tu.
- **Una nonna può raccontare una storia con un solo pulsante.** Mandale un link: nessun account, un grande pulsante, e la sua voce aspetta la tua revisione prima di entrare nell'archivio.
- **I parenti ricevono una copia che non richiede nulla.** Un solo file con il grafico, le schede e le foto si apre in qualsiasi browser, senza server e senza internet, e le persone in vita restano nascoste.
- **Le persone in vita restano private.** Lettori, ospiti e agenti in sola lettura non ricevono i parenti in vita, né chiunque o qualunque racconto tu scelga di tenere riservato. Il filtro lo fa il server, non la pagina; ciò che qualcuno ha scritto in una pagina o in una didascalia è mostrato così com'è.
- **Segna ciò che una famiglia si porta dietro, come in un genogramma.** Marcatori sulle persone e linee per come due persone vanno d'accordo, con regole di privacy proprie e un'unica legenda che li spiega.
- **Scrivi una pagina insieme.** Due o più persone possono scrivere nella stessa pagina e vedersi i cursori a vicenda, e nulla di ciò che è stato scritto va perso se la rete cade.
- Apri **Cronologia delle modifiche** nella scheda per vedere chi ha cambiato una data. Se compare **Annulla**, puoi ripristinare il dato precedente. Ogni versione conserva la sua fonte.

<a id="features"></a>
## Funzioni

- **Albero genealogico.** Scegli una persona per vedere i rapporti di parentela. Mostra solo gli antenati o i discendenti, apri il ventaglio o segui il percorso tra due persone. Salva la vista per ritrovarla.
- **Stampa.** Salva l’albero come immagine o PDF. Dopo aver caricato gli strumenti di stampa puoi farlo anche senza connessione.
- **Date e luoghi.** Aggiungi compleanni e anniversari al calendario del telefono. Segui sulla mappa una persona o più generazioni anno per anno. Cercando Caricyn trovi Volgograd.
- **Genogramma.** Accanto ai ritratti puoi inserire simboli e tracciare linee per indicare legami stretti o conflitti. La legenda spiega l’albero e la mappa. I lettori non vedono i segni privati.
- **Biografia.** Dedica pagine allo studio, al lavoro e alla famiglia. Inserisci foto e usa `@` per collegare parenti e pagine. Le modifiche si sincronizzano quando torna la connessione.
- **Eventi e fonti.** Annota i testimoni di nozze o i padrini e le madrine. Conserva le date discordanti con le rispettive fonti. Stampa la scheda o salvala in PDF.
- **Il tuo archivio.** I dati e le foto restano con te. Il server copia il database ogni giorno. Nelle impostazioni puoi scaricare una copia completa con le foto. Solo con il consenso del proprietario viene inviato un [riepilogo giornaliero dell’uso](docs/PRIVACY.md), senza nomi, luoghi o contenuti dell’archivio.
- **Importazione ed esportazione.** Controlla i dati di [Gramps o webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON o testo semplice prima di importarli. Unisci i dati alle schede esistenti o sostituisci l’albero. Esporta in GEDCOM 5.5.1.
- **Su questo dispositivo, se vuoi.** I volti nelle foto vengono trovati e riconosciuti a partire da quelli che hai già taggato. Un nome compare solo quando lo confermi. Il parlato diventa testo per i racconti e per parlare con l'assistente, con GigaAM per il russo o con Whisper. Il proprietario può collegare un servizio vocale perché gli editor possano scegliere di dettare con esso. L'audio viene inviato al fornitore selezionato, di cui valgono le politiche di conservazione dei dati. Il riconoscimento dei volti e la trascrizione possono funzionare in locale. Se un editor sceglie un servizio cloud configurato, le foto o l'audio vengono inviati a quel fornitore. Vedi [AI e formati](docs/AI_AND_FORMATS.md).

<details>
<summary>Tutte le funzioni</summary>

**L'albero**
- Tutte le generazioni su un solo schermo, con ogni parente indicato a partire dalla persona che apri.
- Aggiungi un parente da qualsiasi lato di una scheda, oppure trascina una linea tra due persone. Trascina una delle estremità di una linea per spostarla, oppure trascina la maniglia di un figlio su un genitore, o sul punto tra due genitori, per cambiare di chi è figlio.
- Unioni e figli disegnati come in un genogramma: i partner non sposati con il tratteggio, un divorzio con due barre, una separazione con una, e i figli adottivi, in affido e acquisiti ciascuno con il proprio stile, con una legenda sul grafico.
- Marcatori del genogramma sulle persone, da un catalogo di 176 o personalizzati con qualsiasi icona, colore o immagine, ciascuno con anni, una nota e una fonte, e linee di relazione tra due persone (40 tipi: stretta, interrotta, di conflitto, di cura e altre). Disegna una linea tenendo premuto Alt e trascinando tra due persone. Quelli delicati, tra cui la salute della famiglia, restano nascosti ai lettori e fuori dai file GEDCOM a meno che un editor non li includa, e un'unica legenda spiega il grafico e la mappa.
- Livelli del grafico: attiva e disattiva marcatori, linee, legenda, foto, anni e termini di parentela. La stampa e l'immagine riportano i marcatori, le linee e la legenda, e possono includere una piccola legenda in un riquadro.
- Scopri come sono imparentate due persone e il percorso che le collega.
- Un ventaglio degli antenati per chiunque: tutta la linea in un'unica immagine.
- Luoghi con ciò di cui facevano parte, i loro vecchi nomi e un punto su una mappa, così la ricerca di un nome storico di luogo può trovare le persone associate al suo nome successivo.
- La famiglia su una mappa, anno per anno: premi Riproduci e le persone si spostano tra i luoghi della loro vita; segui l'intero percorso di una persona, o la linea da un antenato fino a te. La mappa è inclusa nell'app, quindi non chiede nulla a un altro server.
- Una cronaca aggiunge voci datate accanto alla mappa della famiglia. Le voci possono includere luoghi, percorsi e regioni che cambiano.
- Date e numeri: compleanni e anniversari dei prossimi due mesi, la famiglia in cifre e un file per il calendario del telefono.
- Salva le viste di un ramo. Stampa il grafico in PDF su un solo foglio o su più fogli.
- Clic destro sul grafico: su una persona per aprirla, aggiungere un genitore, un coniuge o un figlio, oppure eliminarla; su uno spazio vuoto per aggiungere qualcuno lì o caricare un file. Passa il cursore su una persona e tutta la sua linea si illumina.

**Una pagina per ogni parente**
- Un quaderno: una pagina principale per persona con le altre pagine al suo interno, un percorso di navigazione sopra una pagina annidata, `@` per persone e pagine, e segni (non verificato, fonte) nel menu di un paragrafo.
- Un editor a blocchi con titoli, foto nel testo e link ad altri parenti, pagine tenute in un albero che puoi trascinare, un indice dei contenuti e un indice di tutte le pagine.
- Modifica una pagina insieme ad altri e continua a lavorare offline: due o più persone scrivono nella stessa pagina, nulla di ciò che è stato scritto va perso se la rete cade, e tutto si salva da solo quando la rete torna.
- Un salvataggio di cui fidarti: un indicatore nella barra principale, un elenco di Recupero nelle Impostazioni, e una pagina lasciata aperta mentre il server si aggiorna conserva tutto ciò che è stato scritto.
- Una vita in ordine, letta dalla scheda: nascita, matrimonio, figli, fatti e morte, e i suoi luoghi su una mappa.
- Versioni discordanti di una data o di un luogo, ciascuna con la sua fonte, così nulla viene sovrascritto.
- Fatti con campi propri (un reparto e un grado per il servizio militare) e le persone presenti a un evento nei loro ruoli: padrini, testimoni, un sacerdote.
- Fonti con il numero del registro, la data del documento, una trascrizione e l'archivio che lo conserva.
- Tagga le persone nelle foto, registra racconti a voce o scrivi ciò che qualcuno ti ha raccontato.
- Stampa una persona, o conservala in PDF: vita, famiglia, fatti, biografia, racconti e fonti in una pagina o due.
- Trova e unisci le schede duplicate, con possibilità di annullare.

**Per tutta la famiglia**
- Chiedi un racconto con fino a cinque domande, dalla scheda della persona di cui si parla. Il parente ne sceglie una, risponde e passa alla successiva, e la registrazione aspetta sulla scheda che tu la accetti.
- Ruoli di proprietario, editor e lettore. I lettori suggeriscono correzioni che tu puoi accettare.
- L'assistente si apre accanto al grafico e si può disattivare per ciascuna persona.
- Accedi con Google, codice via email, Telegram, Yandex ID o VK ID, ciascuno attivato nelle impostazioni con i passaggi mostrati sullo schermo. Vedi [modi di accedere](docs/SIGN_IN.md).
- Nascondi ai lettori una persona deceduta, o un singolo racconto. Indirizzi e telefoni delle persone in vita sono visibili solo agli editor.
- Un link di sola visualizzazione, con una password facoltativa e una data di scadenza.
- Funziona nel browser di un telefono o di un computer. L'interfaccia è disponibile in inglese, spagnolo, catalano e russo, con portoghese brasiliano, francese, tedesco, italiano, ucraino e polacco in versione beta. Nelle lingue beta, per ora le etichette di parentela compaiono in inglese. [Aiuta a rivedere una traduzione](docs/TRANSLATING.md). Una breve guida presenta l'app alla prima visita.

**I tuoi dati restano tuoi**
- Un solo file SQLite e una cartella di foto sul tuo server. Nessuna telemetria, e chiuso ai motori di ricerca. L'unica chiamata che il server fa da solo chiede a GitHub se esiste una versione più recente, quando il proprietario apre l'app (al massimo ogni 12 ore, o ogni ora finché non riceve risposta) e senza nulla sul tuo archivio; `FOLKBRANCH_UPDATE_CHECK=off` la ferma.
- Importa GEDCOM 5.5.1 e 7.0, file Gramps (.gramps e Gramps XML), Excel, CSV, JSON e testo semplice: aggiungi alla famiglia, unisci alle persone già presenti o sostituisci tutto, e porta le foto insieme al file. Esporta GEDCOM o una copia completa dell'archivio. [Passare da Gramps o webtrees](docs/MOVING.md) è verificato su file del loro tipo.
- Il server copia il database ogni giorno da solo, e le impostazioni indicano quando l'ha fatto l'ultima volta.
- Porta una ricerca dalla [skill sulla parentela nell'ex URSS](https://github.com/DenisSergeevitch/ex-ussr-kinship-research): ciò che è stato dimostrato va sul grafico, il resto rimane una nota.

**Su questo dispositivo, se vuoi**
- I volti nelle foto vengono trovati e riconosciuti a partire da quelli che hai già taggato. Un nome compare solo quando lo confermi.
- Il parlato diventa testo per i racconti e per parlare con l'assistente, con GigaAM per il russo o con Whisper.
- Il proprietario può collegare un servizio vocale perché gli editor possano scegliere di dettare con esso. L'audio viene inviato al fornitore selezionato, di cui valgono le politiche di conservazione dei dati.
- Il riconoscimento dei volti e la trascrizione possono funzionare in locale. Se un editor sceglie un servizio cloud configurato, le foto o l'audio vengono inviati a quel fornitore. Vedi [AI e formati](docs/AI_AND_FORMATS.md).

![L'intero grafico della famiglia su un solo schermo, con i marcatori del genogramma accanto ai ritratti, le linee di relazione tra le persone e la legenda aperta](docs/images/chart-en.png)

</details>

<a id="how-it-compares"></a>
## Confronto

Folkbranch è pensato per una famiglia che custodisce la propria storia insieme su un server proprio. [Gramps Web](https://www.grampsweb.org/) e [webtrees](https://webtrees.net/) sono progetti open source maturi, con più strumenti per la ricerca. MyHeritage, Ancestry e FamilySearch sono servizi a cui ci si rivolge per le loro raccolte di documenti, e sono confrontati [più sotto](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Come si fa girare** | | | |
| Cosa serve | Un comando su Mac o Linux, senza Docker. Un solo processo con SQLite, circa 70 MB di memoria¹ | Docker Compose: l'app, Celery e Valkey, oppure hosting a pagamento di Grampshub (da 4 € al mese) | PHP e un server web, con SQLite o un altro database |
| **La famiglia** | | | |
| I parenti entrano | ✓ Con un link, senza password né email. Poi Google, codice via email, Telegram, Yandex ID o VK ID, quello che attivi | Una password, o un servizio di accesso che configuri | Un nome utente e una password |
| Lettura senza account | ✓ Un link, con password e scadenza se vuoi | ✗ Ogni lettore accede | ✓ Pagine pubbliche, aperte a chiunque |
| Un parente racconta una storia | ✓ Un link con le tue domande, un pulsante per parlare, nessun account. La rivedi prima tu | Carica una registrazione fatta altrove | Carica una registrazione fatta altrove |
| Una pagina per ogni persona | ✓ Editor a blocchi, foto nel testo, link ai parenti | ✓ Note formattate con immagini, e un blog | Note e un blocco HTML |
| Le modifiche suggerite aspettano la revisione | ✓ Da lettori e agenti | ✗ I collaboratori aggiungono direttamente | ✓ Modifiche moderate, impostate per utente |
| Cronologia e annullamento | ✓ Annullabile dalla scheda, se non modificata dopo | ✓ Modifiche confrontate e annullate | In parte: cronologia, e le modifiche in sospeso si possono respingere |
| Le persone in vita restano private | ✓ Sul server, insieme a chiunque o qualunque racconto tu scelga | ✓ Indicatori di riservatezza sui record | ✓ Regole di privacy, per persona e per parentela |
| Una copia che non richiede nulla | ✓ Un file HTML con il grafico, le schede e le foto, senza le persone in vita | Rapporti in PDF e HTML | Rapporti in PDF e HTML |
| **AI, alle tue condizioni** | | | |
| Agenti AI tramite MCP | ✓ Integrato. Le modifiche aspettano la revisione per impostazione predefinita; i proprietari possono concedere la scrittura diretta | Un server di terze parti, legge e scrive | Un modulo di terze parti, le scritture sono moderate |
| Un assistente nell'app | ✓ Legge e modifica dopo la tua conferma. La tua chiave o un modello locale | ✓ Risponde alle domande e propone modifiche che applichi con un clic quando l'amministratore lo attiva. La tua chiave o un modello locale | ✗ |
| Volti nelle foto | ✓ Trovati e abbinati in locale o con un servizio cloud configurato. Confermi tu ogni nome | ✓ Trovati sul server, nominati a mano | Taggati a mano, con un modulo |
| Da voce a testo | ✓ Sul tuo dispositivo: GigaAM per il russo, Whisper per le altre lingue, o un servizio vocale che paghi | ✗ | ✗ |
| **Dove vanno oltre** | | | |
| Grafici | L'intera famiglia su un solo schermo, o gli antenati o i discendenti di una persona. Ventaglio degli antenati, percorso di parentela, PDF | ✓ Antenati, discendenti, clessidra, ventaglio, parentele | ✓ Ventaglio, clessidra, parentele e altro |
| Rapporti e libri | Il grafico e la pagina di una persona in PDF. L'assistente prepara una bozza di biografia dalle fonti, che rivedi tu | ✓ Molti rapporti | ✓ Molti rapporti |
| Mappe e linee del tempo | ✓ La famiglia su una mappa attraverso gli anni, con le persone che si spostano tra i luoghi della loro vita, e i luoghi di ogni vita in ordine. Quella mappa è inclusa nell'app; la mappa dei Luoghi compare quando questo dispositivo consente OpenStreetMap | ✓ Mappe e linee del tempo | ✓ Mappe e linee del tempo |
| Lettura dei documenti | ✓ L'assistente legge le scansioni, anche i manoscritti, e propone ciò che mostrano con il documento come fonte. Serve un modello che veda le immagini | ✓ Testo dalle scansioni (OCR) sul server. L'assistente può anche leggere lo screenshot di una fonte e proporre record, quando l'amministratore abilita un modello che veda le immagini | ✗ |
| DNA | ✗ | ✓ Corrispondenze, browser dei cromosomi, Y-DNA | Conserva solo note sul DNA |

Verificato il 6 dicembre 2026 sul codice e sulla documentazione ufficiale: Gramps Web 26.11.3 con la sua API 3.26, e webtrees 2.2.6. I server e i moduli di terze parti sono indicati come tali. "—" significa che non abbiamo verificato, non che manchi. Fa fede la documentazione di ciascun progetto.

¹ Una nostra misurazione, con un limite di 256 MB, 8 caricamenti, 40 visualizzazioni di pagina e un'importazione. Non abbiamo misurato gli altri sullo stesso lavoro, quindi non ne indichiamo i valori.

**Scegli Gramps Web** se usi Gramps Desktop, ti serve il DNA o molti tipi di rapporti, o vuoi che qualcuno lo ospiti per te (Grampshub, un servizio a pagamento a parte).
**Scegli webtrees** se pubblichi le tue ricerche per altri, ti servono regole di accesso fini, più alberi, moduli o molte lingue.
**Scegli Folkbranch** se l'archivio è per la famiglia: gira su una piccola macchina con un solo comando, i parenti entrano dal telefono senza password e le modifiche degli agenti vengono riviste per impostazione predefinita.

<a id="and-the-big-services"></a>
### E i grandi servizi

MyHeritage, Ancestry e FamilySearch custodiscono miliardi di documenti, test del DNA e alberi di altre persone. Folkbranch non ha nulla di tutto questo. Ma fanno anche per le famiglie più di quanto si pensi:

- **Senza un account.** *Ask someone for info* di Ancestry permette a chiunque di inviare dati o foto con un link, perché il proprietario li accetti. Un sito di famiglia MyHeritage può essere pubblico per gli ospiti, con le persone in vita nascoste.
- **Voce.** MyStories di MyHeritage registra nel browser e trascrive le parole. FamilySearch registra fino a cinque minuti nel browser, Ancestry nella sua app.
- **AI.** GAIA di MyHeritage, uscito il 4 novembre 2026, trova documenti e ti lascia scegliere cosa entra nell'albero. FamilySearch e Ancestry suggeriscono parenti e documenti da accettare, e MyHeritage e Ancestry leggono documenti manoscritti.

Ciò che cambia è dove vive l'archivio e chi decide. Qui è il tuo server, i tuoi parenti entrano senza un account presso un servizio, l'elaborazione di volti e voce può avvenire sul dispositivo e le modifiche degli agenti vengono riviste per impostazione predefinita. Le due cose vanno insieme: fai le ricerche là, esporta in GEDCOM e tieni qui l'archivio della famiglia.

<a id="what-it-does-not-do"></a>
## Cosa non fa

Di proposito, perché richiede ciò che un server di famiglia non ha:

- **Nessuna raccolta di documenti né suggerimenti.** Richiedono miliardi di documenti scansionati e licenze. Cercali su FamilySearch o Ancestry, oppure lascia che lo faccia un agente tramite server MCP di terze parti.
- **Nessun DNA.** Serve un test di laboratorio e contiene i dati più sensibili che esistano. Gramps Web lo fa bene.
- **Nessun albero mondiale e nessun abbinamento con sconosciuti.** Servono milioni di utenti, e questo archivio è chiuso ai motori di ricerca e agli estranei per scelta di progetto.
- **Nessuna versione ospitata.** Lo fai girare tu, a casa o su un server.
- **Nessuna animazione delle foto.** Non aiuta una famiglia a conservare la propria storia, e mette parole in bocca ai morti.

Non ancora, e forse più avanti:

- Nessun rapporto oltre al grafico e alla pagina di una persona in PDF. Un libro di famiglia è nella [tabella di marcia](docs/ROADMAP.md).
- Un albero per installazione. L'interfaccia è in inglese, russo, spagnolo e catalano, e in altre sei lingue come traduzioni automatiche in beta.
- Nessuna sincronizzazione con i programmi desktop, e nessun plugin.

<a id="ai-agents"></a>
## Agenti AI

```bash
cd ~/folkbranch && ./folkbranch connect
```

Crea una chiave e collega tramite MCP il Claude Code o il Codex che trova sul tuo computer. Per Cursor, Windsurf e altri, l'app fornisce il testo esatto da incollare in **Impostazioni → AI → Server MCP e token di accesso**.

Poi chiedi al tuo agente qualcosa come *"Trova cosa manca nell'archivio e suggerisci delle fonti"*. Ogni modifica proposta viene mostrata a parole, e tu la accetti o la respingi. Un assistente facoltativo nell'app usa la tua chiave per OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek o Moonshot (Kimi). Elenca i modelli che il servizio ha davvero, consiglia quelli economici che abbiamo provato ([risultati](docs/MODEL_BENCHMARK.md)), può restare da solo sul più recente tra questi e, se il servizio ritira un modello, ne subentra un altro. Ruoli e strumenti sono nella [guida agli agenti](docs/AGENTS.md).

<a id="faq"></a>
## Domande frequenti

**È gratuito?**
Sì, con licenza AGPL-3.0. Paghi solo il tuo server, se ne usi uno. L'assistente facoltativo e la trascrizione vocale in cloud usano le tue chiavi presso i rispettivi fornitori, che paghi direttamente.

**Mi serve un server mio o competenze tecniche?**
No. La tua AI può installarlo sul computer che usi già, oppure basta un comando, e lo apri nel browser. Un server serve solo se i parenti devono raggiungere l'archivio da qualsiasi luogo, e anche questo lo configurano lo stesso comando o la tua AI.

**Posso portare il mio albero da Ancestry, MyHeritage o Gramps?**
Sì, se il servizio esporta in GEDCOM. Folkbranch mostra cosa contiene il file prima che cambi qualcosa. GEDCOM contiene persone, legami, eventi e fonti, ma non le foto vere e proprie: trascina le immagini insieme al file e verranno collegate alle persone giuste. Vedi [passare da Gramps o webtrees](docs/MOVING.md).

**Chi può vedere i dati della mia famiglia?**
Possono accedere le persone che inviti. Anche un link di sola visualizzazione valido dà accesso ai contenuti che quel link consente, foto comprese. Il sito è chiuso ai motori di ricerca, e i lettori non vedono i parenti in vita.

**Qualcosa esce dal mio server?**
Il server controlla su GitHub se ci sono nuove versioni, a meno che sia impostato `FOLKBRANCH_UPDATE_CHECK=off`. Collegare un fornitore di IA gli invia ciò che l'assistente legge, compresa una foto o una scansione che guarda. Quando è selezionata, la trascrizione vocale in cloud invia l'audio al suo fornitore, e il riconoscimento dei volti in cloud invia la foto e i volti taggati. Un modello locale viene scaricato nel browser su richiesta, da Hugging Face (o dal suo mirror hf-mirror.com) e da unpkg.com o jsDelivr. Se l'accesso con Telegram è attivo, la pagina di accesso carica lo script di Telegram. La mappa della famiglia è inclusa nell'app. La schermata Luoghi può caricare una mappa da OpenStreetMap, che vede l'area mostrata sullo schermo e l'indirizzo della tua app.

**Cosa serve per farlo girare?**
Un computer Mac o Linux, oppure un server Linux supportato con systemd e 512 MB di memoria. L'app è rimasta intorno ai 130 MB in una prova con una famiglia di 1.000 persone e 20 visitatori contemporanei.

**Come faccio il backup?**
Il server copia il database da solo ogni giorno e conserva le ultime sette copie, e anche prima di ogni aggiornamento che lo modifica. Quelle copie sono sullo stesso disco, quindi imposta anche una **Copia completa giornaliera** su un disco montato da **Impostazioni → Dati e backup** (sette date verificate con le foto, se vuoi protette da una password), oppure scarica lì una copia completa, oppure esegui `./folkbranch backup`, e conservala altrove.

## Documentazione

- [Traduzioni](docs/TRANSLATING.md): rivedi o migliora una lingua
- [Passare da un'altra app](docs/MOVING.md): importazioni da GEDCOM e Gramps
- [Auto-ospitazione](docs/SELF_HOSTING.md): installazione, server, domini, Railway, backup, aggiornamenti
- [Modi di accedere](docs/SIGN_IN.md): Google, codice via email, Telegram, Yandex ID e VK ID
- [Agenti](docs/AGENTS.md): chiavi, ruoli, l'assistente
- [AI e formati](docs/AI_AND_FORMATS.md): strumenti MCP, API REST, il formato testuale, GEDCOM
- [Prove sui modelli](docs/MODEL_BENCHMARK.md): quali modelli di assistente sono stati provati e come sono andati
- [Architettura](docs/ARCHITECTURE.md): come è fatto, e perché
- [Rilasci](docs/RELEASING.md): come si sceglie una versione e si pubblica un rilascio
- [Tabella di marcia](docs/ROADMAP.md) e [registro delle modifiche](CHANGELOG.md)

## Contribuire

```bash
pnpm install && pnpm dev
```

L'app si apre su http://localhost:3417 con i dati in `./data`. `main` è ciò che viene rilasciato, e il lavoro va su `develop`. Vedi [CONTRIBUTING.md](CONTRIBUTING.md). Hai trovato una vulnerabilità? Vedi [SECURITY.md](SECURITY.md). [Rilasci](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## Come citare Folkbranch

Arkhipov, Daniel (2027-01-01). *Folkbranch* 1.13.0. [Versione ufficiale](https://github.com/danarkhipov/folkbranch/releases/tag/v1.13.0).

Per i programmi di gestione bibliografica usa [CITATION.cff](CITATION.cff). Per altre versioni indica il tag e la data di pubblicazione.

## Licenza

Consulta [NOTICE](NOTICE) per le condizioni aggiuntive della sezione 7 della AGPL e [TRADEMARKS.md](TRADEMARKS.md) per la scelta del nome dei progetti derivati.

[AGPL-3.0](LICENSE). I nomi di aziende e prodotti e i loghi nell'app appartengono ai rispettivi proprietari e indicano soltanto a quale servizio ci si riferisce.
