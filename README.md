<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Folkbranch logo" width="96" height="96">
  </picture>
</p>

# Folkbranch: free, self-hosted family tree software

**Build your family tree, keep old photos together and save relatives' voice stories, in a private archive your family controls.**

Invite relatives by link. They look at the tree on a phone and send a story with one button, with nothing to install. Folkbranch is free, open source and runs on your own computer or server.

<div align="center">

[Website](https://folkbranch.com) · [Get started](#install) · [Watch the walkthrough](docs/images/demo.webp) · [Releases](https://github.com/danarkhipov/folkbranch/releases/latest)

README languages: **English** · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Català](README.ca.md) · [Polski](README.pl.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Help translate](docs/TRANSLATING.md)

</div>

**This is the official Folkbranch repository**, created and maintained by Daniel Arkhipov ([@danarkhipov](https://github.com/danarkhipov)). The official sources are [this repository](https://github.com/danarkhipov/folkbranch) and [folkbranch.com](https://folkbranch.com/); repositories of the same name under other accounts are copies.

![Five generations of the Folkbranch family tree with portraits, kinship labels, coloured relationship lines and a person card open on the Biography tab](docs/images/hero-en.png)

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

Want to read the script first? [`install.sh`](install.sh) is one plain shell script, and the [releases](https://github.com/danarkhipov/folkbranch/releases/latest) hold the archives and their checksums.

### 2. One command on a Linux server, so relatives can reach it

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

The native server installer requires systemd and reachable ports 80 and 443. HTTPS sets itself up and the app starts with the server. Add `--domain family.example.com` for your own domain. Tested in containers with 512 MB of memory, a restart included, on Ubuntu, Debian, AlmaLinux, Rocky, Fedora and Amazon Linux.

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

Backups, updates and servers: the [self-hosting guide](docs/SELF_HOSTING.md). It needs little memory: about 70 MB in our small test, near 130 MB with 1,000 people and 20 viewers at once.

![From the family tree to a biography, genogram markers and a relationship line, the map timeline and print preview](docs/images/demo.webp)

## A look inside

| The family on a map | A relative on a phone, asked for a story |
|:--|:--|
| ![The family on a map at one moment: people placed where they lived, with a timeline below](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="A phone showing a link a relative opened: one question, a big Start recording button" width="260"> |
| Press Play and people move between the places of their lives. Everyone in these pictures is invented. | No account and no app: one question, one button, and the story waits for your review. |


## Why families pick it

- **Relatives join with a link.** No password to remember. They see the chart labelled from where they stand: "your grandfather", "your aunt". After that they sign in with Google, email code, Telegram, Yandex ID or VK ID, whichever you switch on.
- **A grandmother can tell a story with one button.** Send her a link: no account, one big button, and her voice waits for your review before it joins the archive.
- **Relatives get a copy that needs nothing.** One file with the chart, cards and photos opens in any browser, with no server and no internet, and the living stay hidden.
- **The living stay private.** Readers, guests and read-only agents are not shown living relatives, or anyone and any story you choose to keep private. The server filters this, not the page; what someone typed into a page or a caption is shown as written.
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
- **Your archive.** Your files and photos stay with you. The server backs up the database daily. Download a full copy with photos in Settings. Only with the owner’s consent does the app send a [daily usage summary](docs/PRIVACY.md), without names, places or archive content.
- **Moving a tree.** Preview a file from [Gramps or webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON or plain text before you import it. Merge records with existing profiles or replace the tree. Export as GEDCOM 5.5.1.

<details>
<summary>All features</summary>

**The tree**
- All generations on one screen, with each relative labelled from the person you open.
- Add a relative from any side of a card, or drag a line between two people. Drag either end of a line to move it, or drag a child's handle onto a parent, or onto the dot between two parents, to change whose child they are.
- Unions and children drawn as in a genogram: unmarried partners dashed, a divorce two slashes, a separation one, and adopted, foster and step children each in their own style, with a legend on the chart.
- Genogram markers on people, from a catalogue of 176 or your own with any icon, colour or picture, each with years, a note and a source, and relationship lines between two people (40 kinds: close, cut off, in conflict, care and more). Draw a line by holding Alt and dragging between two people. Sensitive ones, family health among them, stay hidden from readers and out of GEDCOM files unless an editor includes them, and one legend explains the chart and the map.
- Chart layers: turn markers, lines, the legend, photos, years and kinship words on and off. Print and the picture carry the markers, the lines and the legend, and can carry a small boxed key.
- See how two people are related, and the path between them.
- An ancestor fan for anyone: the whole line in one picture.
- Places with what they were part of, their old names and a point on a map, so a search for a historical place name can find people associated with its later name.
- The family on a map, year by year: press Play and people move between the places of their lives, follow one person's whole route, or the line from an ancestor down to you. The map comes with the app, so it asks nothing of another server.
- A chronicle adds dated entries alongside the family map. Entries can include places, routes and changing regions.
- Family overview: the next birthdays and anniversaries with a month strip, the family at a glance (a decade chart, generations, surnames), places and archives, and a file for the calendar on a phone.
- Save views of a branch. Print the chart to PDF on one sheet or across several.
- Right-click the chart: on a person to open, add a parent, a spouse or a child, or delete; on an empty place to add someone there or load a file. Hover a person and their whole line lights up.

**A page for every relative**
- A notebook: one main page per person with the other pages inside it, a breadcrumb over a nested page, `@` for people and pages, and marks (unverified, source) in a paragraph's menu.
- A block editor with headings, photos in the text and links to other relatives, pages kept in a tree you can drag, a contents list and an index of all pages.
- Edit a page together and keep working offline: two or more people type in the same page, nothing typed is lost when the network drops, and it is saved by itself when the network returns.
- Saving you can trust: one indicator in the main bar, a Recovery list in Settings, and a page left open while the server updates keeps everything typed.
- A life in order, read from the card: birth, marriage, children, facts and death, and its places on a map.
- Disagreeing versions of a date or place, each with its source, so nothing is overwritten.
- Facts with fields of their own (a unit and rank for military service), and the people at an event in their roles: godparents, witnesses, a priest.
- Sources with the record number, the document's date, a transcription and the archive that keeps it.
- Tag people on photos, record voice stories, or type what someone told you.
- Print a person, or keep them as a PDF: life, family, facts, biography, stories and sources on a page or two.
- Find and merge duplicate cards, with undo.

**For the whole family**
- Ask for a story with up to five questions, from the card of the person it is about. The relative picks one, answers, and goes on to the next, and the recording waits on the card for you to accept.
- Owner, editor and reader roles. Readers suggest corrections for you to accept.
- The assistant slides in beside the chart, and can be turned off per person.
- Sign in with Google, email code, Telegram, Yandex ID or VK ID, each switched on in the settings with its steps on the screen. See [ways to sign in](docs/SIGN_IN.md).
- Keep a person who died, or a single story, from readers. Addresses and phones of the living are for editors only.
- A view-only link, with an optional password and an expiry date.
- Works in a browser on a phone or a computer. The interface is available in English, Spanish, Catalan and Russian, with Brazilian Portuguese, French, German, Italian, Ukrainian and Polish in beta. In the beta languages, relationship labels currently appear in English. [Help review a translation](docs/TRANSLATING.md). A short guide introduces the app on the first visit.

**Your data stays yours**
- One SQLite file and a folder of photos on your server. No telemetry, and closed to search engines. The one call the server makes by itself asks GitHub whether a newer release exists, when the owner opens the app (at most every 12 hours, or hourly while it gets no answer) and with nothing about your archive; `FOLKBRANCH_UPDATE_CHECK=off` stops it.
- Import GEDCOM 5.5.1 and 7.0, Gramps files (.gramps and Gramps XML), Excel, CSV, JSON and plain text: add to the family, merge with the people already there, or replace it all, and bring the photos together with the file. Export GEDCOM or a full copy of the archive. [Moving from Gramps or webtrees](docs/MOVING.md) is checked on their own kind of files.
- The server copies the database each day by itself, and the settings say when it last did.
- Bring in a research case from the [ex-USSR kinship skill](https://github.com/DenisSergeevitch/ex-ussr-kinship-research): what was proved goes on the chart, the rest stays a note.

**On this device, if you want it**
- Faces in photos are found and recognised from the ones you already tagged. A name appears only when you confirm it.
- Speech becomes text for stories and for talking to the assistant, with GigaAM for Russian or Whisper.
- The owner can connect a speech service so editors can choose to dictate with it. Audio is sent to the selected provider, whose retention policies apply.
- Face recognition and transcription can run locally. If an editor selects a configured cloud service, photos or audio are sent to that provider. See [AI and formats](docs/AI_AND_FORMATS.md).

![The whole family chart on one screen, with genogram markers beside the portraits, relationship lines between people and the legend open](docs/images/chart-en.png)

</details>

## How it compares

Folkbranch is for a family keeping its history together on a server of its own. [Gramps Web](https://www.grampsweb.org/) and [webtrees](https://webtrees.net/) are mature open source projects with more tools for research. MyHeritage, Ancestry and FamilySearch are services you go to for their record collections, and they are compared [further down](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Running it** | | | |
| What it takes | One command on Mac or Linux, no Docker. One process with SQLite, about 70 MB of memory¹ | Docker Compose: the app, Celery and Valkey, or paid hosting from Grampshub (from €4 a month) | PHP and a web server, with SQLite or another database |
| **The family** | | | |
| Relatives join | ✓ With a link, no password or email. Then Google, email code, Telegram, Yandex ID or VK ID, whichever you switch on | A password, or a sign-in service you set up | A user name and password |
| Read without an account | ✓ A link, with a password and an expiry if you want | ✗ Every reader signs in | ✓ Public pages, open to anyone |
| A relative tells a story | ✓ A link with your questions, one button to talk, no account. You review it first | Upload a recording made elsewhere | Upload a recording made elsewhere |
| A page for each person | ✓ Block editor, photos in the text, links to relatives | ✓ Formatted notes with images, and a blog | Notes, and an HTML block |
| Suggested edits wait for review | ✓ From readers and agents | ✗ Contributors add directly | ✓ Moderated edits, set per user |
| History and undo | ✓ Rolled back from the card, unless edited since | ✓ Changes compared and undone | Partly: history, and pending edits can be rejected |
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

¹ Our own measurement, under a 256 MB limit with 8 uploads, 40 page views and an import. We have not measured the others on the same work, so no figures are given for them.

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

This makes a key and connects the Claude Code or Codex it finds on your computer over MCP. For Cursor, Windsurf and others, the app gives the exact text to paste under **Settings → AI → MCP server and access tokens**.

Then ask your agent something like *"Find what is missing in the archive and suggest sources"*. Each proposed edit shows in words, and you accept or reject it. An optional assistant in the app uses your own key for OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek or Moonshot (Kimi). It lists the models the service really has, recommends cheap ones we tested ([results](docs/MODEL_BENCHMARK.md)), can keep to the newest of them by itself, and if the service takes a model away, another takes its place. Roles and tools are in the [agents guide](docs/AGENTS.md).

## FAQ

**Is it free?**
Yes, under AGPL-3.0. You pay only for your own server, if you use one. The optional assistant and cloud speech use your own keys with their providers, which you pay directly.

**Do I need my own server or technical skills?**
No. Your AI can install it on the computer you already use, or one command does it, and you open it in the browser. A server is only needed if relatives should reach the archive from anywhere, and the same command or your AI sets that up too.

**Can I move my tree from Ancestry, MyHeritage or Gramps?**
Yes, if the service exports GEDCOM. Folkbranch shows what the file holds before anything changes. GEDCOM carries people, links, events and sources, but not the photos themselves: drop the pictures together with the file and they are attached to the right people. See [moving from Gramps or webtrees](docs/MOVING.md).

**Who can see my family's data?**
People you invite can sign in. A valid view-only link also grants access to the content permitted by that link, including photos. The site is closed to search engines, and readers do not see living relatives.

**Does anything leave my server?**
The server checks GitHub for releases unless `FOLKBRANCH_UPDATE_CHECK=off`. Connecting an AI provider sends what the assistant reads to that provider, a photo or scan it looks at included. When selected, cloud speech sends audio to its provider, and cloud face recognition sends the photo and tagged faces. A local model downloads to the browser when requested, from Hugging Face (or its mirror hf-mirror.com) and unpkg.com or jsDelivr. With Telegram sign-in switched on, the sign-in page loads Telegram's script. The family map comes with the app. The Places screen can load a map from OpenStreetMap, which sees the area on screen and the address of your app.

**What does it need to run?**
A Mac or Linux computer, or a supported Linux server with systemd and 512 MB of memory. The app itself stayed near 130 MB in a test with a family of 1,000 and 20 concurrent viewers.

**How do I back it up?**
The server copies the database by itself each day and keeps the last seven, and before each update that changes it. Those copies are on the same disk, so also set up a **Daily full copy** to a mounted drive under **Settings → Data and backups** (seven verified dates with photos, optionally protected by a password), or download a full copy there, or run `./folkbranch backup`, and keep it elsewhere.

## Documentation

- [Translations](docs/TRANSLATING.md): review or improve a language
- [Moving from another app](docs/MOVING.md): GEDCOM and Gramps imports
- [Self-hosting](docs/SELF_HOSTING.md): install, servers, domains, Railway, backups, updates
- [Ways to sign in](docs/SIGN_IN.md): Google, email code, Telegram, Yandex ID and VK ID
- [Agents](docs/AGENTS.md): keys, roles, the assistant
- [Guide for agents](docs/AGENT_GUIDE.md): what an agent can do in an archive and how, tool by tool
- [AI and formats](docs/AI_AND_FORMATS.md): MCP tools, REST API, the text format, GEDCOM
- [Model tests](docs/MODEL_BENCHMARK.md): which assistant models were tried, and how they did
- [Architecture](docs/ARCHITECTURE.md): how it is built, and why
- [Releasing](docs/RELEASING.md): how a version is chosen and a release is cut
- [Roadmap](docs/ROADMAP.md) and [changelog](CHANGELOG.md)

## Contributing

```bash
pnpm install && pnpm dev
```

The app opens on http://localhost:3417 with its data in `./data`. `main` is what is released, and work goes to `develop`. See [CONTRIBUTING.md](CONTRIBUTING.md). Found a vulnerability? See [SECURITY.md](SECURITY.md). [Releasing](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## How to cite

Arkhipov, Daniel (2027). *Folkbranch* (version 1.13.0) [Software]. https://github.com/danarkhipov/folkbranch

Citation tools read [CITATION.cff](CITATION.cff). Authorship and the additional terms under AGPL section 7 are in [NOTICE](NOTICE); naming of forks is in [TRADEMARKS.md](TRADEMARKS.md).

Copyright © 2026 Daniel Arkhipov.

## License

[AGPL-3.0](LICENSE). Company and product names and logos in the app belong to their owners and only say which service is meant.
