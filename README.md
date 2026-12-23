<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Folkbranch logo" width="96" height="96">
  </picture>
</p>

# Folkbranch: free, self-hosted family tree software

Official sources are [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) and [folkbranch.com](https://folkbranch.com/). Repositories of the same name under other accounts are copies. Check the version tag in [Releases](https://github.com/danarkhipov/folkbranch/releases) and compare the downloaded archive’s SHA-256 with the accompanying `.sha256` file.

**Build your family tree, keep old photos together and save relatives' voice stories, in a private archive your family controls.**

Invite relatives by link. They look at the tree on a phone and send a story with one button, with nothing to install. Folkbranch is free, open source and runs on your own computer or server.

<div align="center">

[Website](https://folkbranch.com) · [Get started](#install) · [Watch the walkthrough](docs/images/demo.gif) · [Releases](https://github.com/danarkhipov/folkbranch/releases/latest)

README languages: **English** · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Català](README.ca.md) · [Polski](README.pl.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Help translate](docs/TRANSLATING.md)

</div>

![The Folkbranch family tree: relatives labelled from one person, with genogram markers beside the portraits and relationship lines between people, and the person's card open on its Genogram tab](docs/images/hero-en.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Build the family tree | Collect the stories | Keep your history |
|:--|:--|:--|
| Generations, relationships and portraits, with genogram markers and relationship lines, and the places where relatives lived, on one screen or on a map year by year. | Send a relative a link with your questions. They tap Record, you review the story before it joins the archive. | Biographies, scanned documents, sources and photos in one SQLite file and a folder you own, with a history of changes. |

**Jump to:** [Install](#install) · [Features](#features) · [Compare](#how-it-compares) · [What it does not do](#what-it-does-not-do) · [AI agents](#ai-agents) · [FAQ](#faq)

## Install

One person in the family keeps the archive and installs it. Relatives only open a link in a browser. During setup you can choose to load a fictional family to explore.

### 1. One command on a Mac or Linux computer

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

No Docker and no Node needed: it brings its own. It prints a link; open it, name your family, and load the invented demo family if you want to look around first.

Want to read the script first? [`install.sh`](install.sh) is short, and the [releases](https://github.com/danarkhipov/folkbranch/releases/latest) hold the archives and their checksums.

### 2. One command on a Linux server, so relatives can reach it

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

The native server installer requires systemd and reachable ports 80 and 443. HTTPS sets itself up and the app starts with the server. Add `--domain family.example.com` for your own domain. Tested on Ubuntu, Debian, AlmaLinux, Rocky, Fedora and Amazon Linux, through a reboot, with 512 MB of memory.

### 3. Or ask your AI to install it (Claude Code, Codex, Cursor)

Paste this line into your agent:

```text
Install Folkbranch for me by following https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

It reads the open install guide in this repository, asks whether to install on this computer or on a server, installs, opens the archive and connects itself. It stops before anything that needs your password or money.

In **Claude Code** you can also add the plugin, then ask *"Install Folkbranch"*:

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Other ways: Docker, Windows, Railway and other hosts</summary>

- With Docker on a server: `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` runs the image with automatic HTTPS.
- Windows: an archive and an installer, `install.ps1`, are built and started on a Windows build server with every release, but nobody has tried them on a real Windows computer yet. Docker is the sure way there.
- Railway, Render, Fly.io and other hosts, one page each: [deploying](docs/DEPLOY.md).

</details>

Backups, updates and servers: the [self-hosting guide](docs/SELF_HOSTING.md).

![Opening a relative's card, marking him with a marker, drawing a relationship line on the chart, seeing both in history, and the family on a map](docs/images/demo.gif)

## A look inside

| The family on a map | A relative on a phone, asked for a story |
|:--|:--|
| ![The family on a map at one moment: people placed where they lived, with a timeline below](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="A phone showing a link a relative opened: one question, a big Start recording button" width="260"> |
| Press Play and people move between the places of their lives. Everyone in these pictures is invented. | No account and no app: one question, one button, and the story waits for your review. |


## Why families pick it

- **Relatives join with a link.** No password to remember. They see the chart labelled from where they stand: "your grandfather", "your aunt". After that they sign in with Google, email code, Telegram, Yandex ID or VK ID, whichever you switch on.
- **A grandmother can tell a story with one button.** Send her a link: no account, one big button, and her voice waits for your review before it joins the archive.
- **Relatives get a copy that needs nothing.** One file with the chart, cards and photos opens in any browser, with no server and no internet, and the living stay hidden.
- **The living stay private.** Readers, guests and read-only agents never see living relatives, or anyone and any story you choose to keep private. The server enforces it, not the page.
- **Mark what a family carries, the way a genogram does.** Markers on people and lines for how two people get on, with their own privacy rules, and one legend that explains them.
- **Write a page together.** Two or more people can type in the same page and see each other's cursors, and nothing typed is lost when the network drops.
- Open **Change history** on a relative’s profile to see who changed a date. Select **Undo** where available. Each version keeps its source.

## Features

- **Family tree.** Choose a person to see how everyone is related to them. Show just ancestors or descendants, open a fan chart or trace the path between two people. Save a view to return to it later.
- **Printing.** Save the tree as an image or PDF. Once the print tools have loaded, you can do this offline.
- **Dates and places.** Add birthdays and anniversaries to your phone calendar. Follow one person or several generations on the map year by year. Search for Tsaritsyn to find Volgograd.
- **Genogram.** Add symbols beside portraits and lines for close ties or conflicts. A legend explains the tree and map. Readers can’t see private marks.
- **Biography.** Give school, work and family their own pages. Insert photos and use `@` to link to relatives and pages. Offline edits sync when you reconnect.
- **Events and sources.** Record wedding witnesses or godparents. Keep conflicting dates with their sources. Print a profile or save it as a PDF.
- **For the whole family.** Ask for a story with up to five questions, from the card of the person it is about. The relative picks one, answers, and goes on to the next, and the recording waits on the card for you to accept. Owner, editor and reader roles. Readers suggest corrections for you to accept. The assistant slides in beside the chart, and can be turned off per person. Sign in with Google, email code, Telegram, Yandex ID or VK ID, each switched on in the settings with its steps on the screen. See [ways to sign in](docs/SIGN_IN.md). Keep a person who died, or a single story, from readers. Addresses and phones of the living are for editors only. A view-only link, with an optional password and an expiry date. Works in a browser on a phone or a computer. The interface is available in English, Spanish, Catalan and Russian, with Brazilian Portuguese, French, German, Italian, Ukrainian and Polish in beta. In the beta languages, relationship labels currently appear in English. [Help review a translation](docs/TRANSLATING.md). A short guide introduces the app on the first visit.
- **Your archive.** Your files and photos stay with you. The server backs up the database daily. Download a full copy with photos in Settings. Only with the owner’s consent does the app send a [daily usage summary](docs/PRIVACY.md), without names, places or archive content.
- **Moving a tree.** Preview a file from [Gramps or webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON or plain text before you import it. Merge records with existing profiles or replace the tree. Export as GEDCOM 5.5.1.
- **On this device, if you want it.** Faces in photos are found and recognised from the ones you already tagged. A name appears only when you confirm it. Speech becomes text for stories and for talking to the assistant, with GigaAM for Russian or Whisper. The owner can connect a speech service so editors can choose to dictate with it. Audio is sent to the selected provider, whose retention policies apply. Face recognition and transcription can run locally. If an editor selects a configured cloud service, photos or audio are sent to that provider. See [AI and formats](docs/AI_AND_FORMATS.md).

## How it compares

Folkbranch is for a family keeping its history together on a server of its own. [Gramps Web](https://www.grampsweb.org/) and [webtrees](https://webtrees.net/) are mature open source projects with more tools for research. MyHeritage, Ancestry and FamilySearch are services you go to for their record collections, and they are compared [further down](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Running it** | | | |
| What it takes | One command on Mac or Linux, without Docker. The archive stays on your computer or server | Docker Compose: the app, Celery and Valkey, or paid hosting from Grampshub (from €4 a month) | PHP and a web server, with SQLite or another database |
| **The family** | | | |
| Relatives join | ✓ With a link, no password or email. Then Google, email code, Telegram, Yandex ID or VK ID, whichever you switch on | A password, or a sign-in service you set up | A user name and password |
| Read without an account | ✓ A link, with a password and an expiry if you want | ✗ Every reader signs in | ✓ Public pages, open to anyone |
| A relative tells a story | ✓ A link with your questions, one button to talk, no account. You review it first | Upload a recording made elsewhere | Upload a recording made elsewhere |
| A page for each person | ✓ Block editor, photos in the text, links to relatives | ✓ Formatted notes with images, and a blog | Notes, and an HTML block |
| Suggested edits wait for review | ✓ From readers and agents | ✗ Contributors add directly | ✓ Moderated edits, set per user |
| History and undo | ✓ Change history on each card, with undo for supported edits | ✓ Changes compared and undone | Partly: history, and pending edits can be rejected |
| The living kept private | ✓ On the server, along with anyone or any story you choose | ✓ Private marks on records | ✓ Privacy rules, per person and by relationship |
| A copy that needs nothing | ✓ One HTML file with the chart, cards and photos, the living left out | Reports in PDF and HTML | Reports in PDF and HTML |
| **AI, on your terms** | | | |
| AI agents over MCP | ✓ Built in. Edits wait for review by default; owners can grant direct-write access | A third-party server, reads and writes | A third-party module, writes are moderated |
| An assistant in the app | ✓ Reads and edits after you confirm. Your key or a local model | ✓ Answers questions, and proposes edits you apply with one click when the admin turns that on. Your key or a local model | ✗ |
| Faces in photos | ✓ Found and matched locally or with a configured cloud service. You confirm each name | ✓ Found on the server, named by hand | Tagged by hand, with a module |
| Speech to text | ✓ On your device: GigaAM for Russian, Whisper for others, or a speech service you pay for | ✗ | ✗ |
| **Where they go further** | | | |
| Charts | Whole family on one screen, or a person's ancestors or descendants. Ancestor fan, relationship path, PDF | ✓ Ancestors, descendants, hourglass, fan, relationships | ✓ Fan, hourglass, relationships and more |
| Reports and books | The chart and a person's page in PDF. The assistant drafts a life story from the sources, for you to review | ✓ Many reports | ✓ Many reports |
| Maps and timelines | ✓ The family on a map through the years, people moving between the places of their lives, and each life's places in order. That map comes with the app; the Places map shows once this device allows OpenStreetMap | ✓ Maps and timelines | ✓ Maps and timelines |
| Reading documents | ✓ The assistant reads scans, handwriting included, and proposes what they show with the document as the source. Needs a model that sees pictures | ✓ Text from scans (OCR) on the server. The assistant can also read a screenshot of a source and propose records, when the admin enables a model that sees pictures | ✗ |
| DNA | ✗ | ✓ Matches, chromosome browser, Y-DNA | Stores DNA notes only |

Checked on 6 December 2026 against the code and official documentation: Gramps Web 26.11.3 with its API 3.26, and webtrees 2.2.6. Third-party servers and modules are named as such. "—" means we have not checked, not that it is missing. Each project's own documentation is the authority.

**Choose Gramps Web** if you use Gramps Desktop, need DNA or many kinds of reports, or want someone to host it for you (Grampshub, a separate paid service).
**Choose webtrees** if you publish your research for others, need fine access rules, several trees, modules or many languages.
**Choose Folkbranch** if the archive is for the family: running on a small machine in one command, relatives joining from their phones without passwords, and agent edits reviewed by default.

### And the big services

MyHeritage, Ancestry and FamilySearch hold billions of records, DNA tests and other people's trees. Folkbranch has none of that. They also do more for families than is often thought:

- **Without an account.** Ancestry's *Ask someone for info* lets anyone send facts or photos by a link, for the owner to accept. A MyHeritage family site can be public to guests, with the living hidden.
- **Voice.** MyHeritage MyStories records in the browser and writes the words down. FamilySearch records up to five minutes in the browser, Ancestry in its app.
- **AI.** MyHeritage GAIA, out since 4 November 2026, finds records and lets you choose what goes into the tree. FamilySearch and Ancestry suggest relatives and records for you to accept, and MyHeritage and Ancestry read handwritten documents.

What differs is where the archive lives and who decides. Here it is your server, your relatives join without accounts with a service, face and speech processing can run on the device, and agent edits are reviewed by default. The two go together: research there, export GEDCOM, and keep the family's archive here.

## What it does not do

On purpose, because it needs what a family server does not have:

- **No record collections or hints.** They take billions of scanned records and licences. Search them on FamilySearch or Ancestry, or let an agent do it through third-party MCP servers for them.
- **No DNA.** It needs a lab test and holds the most sensitive data there is. Gramps Web does it well.
- **No world tree and no matching with strangers.** It needs millions of users, and this archive is closed to search engines and to strangers by design.
- **No hosted version.** You run it yourself, at home or on a server.
- **No photo animation.** It does not help a family keep its history, and it puts words in the mouths of the dead.

Not yet, and maybe later:

- No reports beyond the chart and a person's page in PDF. A family book is on the [roadmap](docs/ROADMAP.md).
- One tree per install. The interface is in English, Russian, Spanish and Catalan, and in six more languages as beta machine translations.
- No sync with desktop programs, and no plugins.

## AI agents

```bash
cd ~/folkbranch && ./folkbranch connect
```

This makes a key and connects the Claude Code or Codex it finds on your computer over MCP. For Cursor, Windsurf and others, the app gives the exact text to paste under **Settings → Outside programs**.

Each proposed edit shows in words, and you accept or reject it. An optional assistant in the app uses your own key for OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek or Moonshot (Kimi). It lists the models the service really has, recommends cheap ones we tested ([results](docs/MODEL_BENCHMARK.md)), can keep to the newest of them by itself, and if the service takes a model away, another takes its place. Roles and tools are in the [agents guide](docs/AGENTS.md).

## FAQ

**Is it free?**
Yes, under AGPL-3.0. You pay only for your own server, if you use one. The optional assistant and cloud speech use your own keys with their providers, which you pay directly.

**Do I need my own server or technical skills?**
No. Your AI can install it on the computer you already use, or one command does it, and you open it in the browser. A server is only needed if relatives should reach the archive from anywhere, and the same command or your AI sets that up too.

**Can I move my tree from Ancestry, MyHeritage or Gramps?**
Yes, if the service exports GEDCOM. Review the file before importing it. GEDCOM includes people, relationships and events. Pages and photos stay out of the file. Drop the photos in with it to link them to the right people. A full Folkbranch backup includes everything.

**Who can see my family's data?**
People you invite can sign in. A valid view-only link also grants access to the content permitted by that link, including photos. The site is closed to search engines, and readers do not see living relatives.

**Does anything leave my server?**
The server checks GitHub for releases unless `FOLKBRANCH_UPDATE_CHECK=off`. Only with the owner’s consent does the app send a [daily usage summary](docs/PRIVACY.md), without names, places or archive content. Connecting an AI provider sends what the assistant reads to that provider. When selected, cloud speech sends audio to its provider, and cloud face recognition sends the photo and tagged faces. A local model downloads to the browser when requested. The family map comes with the app. The Places screen can load a map from OpenStreetMap, which sees the area on screen.

**What does it need to run?**
A Mac or Linux computer, or a supported Linux server with systemd and 512 MB of memory.

**How do I back it up?**
The server copies the database by itself each day and keeps the last seven, and before each update that changes it. Those copies are on the same disk, so also download a full copy under **Settings → Data and backups**, or run `./folkbranch backup`, and keep it elsewhere.

## Contributing

```bash
pnpm install && pnpm dev
```

The app opens on http://localhost:3417 with its data in `./data`. `main` is what is released, and work goes to `develop`. See [CONTRIBUTING.md](CONTRIBUTING.md). Found a vulnerability? See [SECURITY.md](SECURITY.md). [Releasing](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## How to cite

Arkhipov, Daniel (2026). *Folkbranch* (version 1.11.0, December 13) [Software]. [Official release](https://github.com/danarkhipov/folkbranch/releases/tag/v1.11.0).

Use [CITATION.cff](CITATION.cff) for citation tools. If you used another release, cite its tag and date.

## License

See [NOTICE](NOTICE) for the additional terms under AGPL section 7 and [TRADEMARKS.md](TRADEMARKS.md) for naming forks.

[AGPL-3.0](LICENSE). Company and product names and logos in the app belong to their owners and only say which service is meant.
