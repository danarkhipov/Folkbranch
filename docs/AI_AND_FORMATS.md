# AI, API and formats

An AI agent can connect to the app and change everything in it: upload, delete, change links. You can also paste text in the graph format, and it turns into cards.

## One set of operations, three ways in

All the logic lives in one operations layer. The app, the REST API and MCP call the same thing, so permissions and history work the same everywhere.

## MCP

What an agent can do and how to use each part is written once, in [AGENT_GUIDE.md](AGENT_GUIDE.md). Over MCP, in the assistant and at `GET /api/v1/guide?topic=…` the same text comes from `describe_app`, one section at a time.

Built into the app at `/api/mcp` (stateless Streamable HTTP, official TypeScript SDK). Nothing separate to deploy. Access is by token only.

Connecting Claude Code:

```bash
claude mcp add --transport http folkbranch https://your.domain/api/mcp --header "Authorization: Bearer fb_..."
```

Clients that need OAuth, such as claude.ai connectors, are not supported yet: the client has to be able to send a header.

Reading: `describe_app` (the guide, by `topic`: overview, people, sources, media, pages, genogram, map, charts, history, privacy, import, operations, limits; documentation only, no archive data, so every role may call it), `search_people`, `get_person`, `get_people`, `get_relatives`, `count_relatives`, `how_related`, `list_pages`, `get_page`, `list_photos`, `list_places`, `export_text`, `preview_text`, `export_gedcom`, `preview_gedcom`, `get_history`, `my_proposals`, `list_markers`, `list_tie_kinds`, `list_chronicle`.

Writing (not listed for a read-only token): `create_person`, `update_person`, `delete_person`, `add_relation`, `update_relation`, `move_relation`, `set_parents`, `remove_relation`, `remove_parent_links`, `create_page`, `update_page`, `move_page`, `duplicate_page`, `delete_page`, `upload_photo`, `update_photo`, `delete_photo`, `tag_photo`, `untag_photo`, `set_avatar`, `create_place`, `update_place`, `import_text`, `import_gedcom`, `undo`, `update_people` and `add_fact_to_people` (whole sets as one change, reviewed unless the owner explicitly trusts a direct token with bulk edits).

`set_parents` `{childId, parentIds}` makes one or two people the parents of a child as one change: `[a]` leaves the child with that parent only, `[a, b]` with both. Missing links are added, any other parent link is removed whatever its kind, and a link that stays keeps its kind (an adopted or step parent is not turned into a birth parent). Unions are not touched. It is the same operation as dragging a child's handle onto a parent or onto a couple's dot on the chart; one undo takes it back. When a parent would be dropped, a program's call is met as removing a link is: it waits for a person, or the assistant asks. API: `POST /api/v1/relations/set-parents`.

Agents read and write pages in Markdown: a mention is `[@Name](person:ID)`, a photo is `![caption](/api/v1/media/ID/file?size=medium)`. Blocks Markdown cannot express, such as tables, are visible only with `raw: true`, and new text replaces the whole page.

### What an agent can do, and what stays on the screen

The assistant and MCP are built from one list of tools (`lib/ops/tools.ts`), so a feature added to the app reaches both. A test (`tests/parity.test.ts`) fails when an operation or an API route has no tool and no reason on its short list. Besides the tools above:

- **Story links:** `list_story_requests` (who each waits for, expiry, recordings waiting; never the link), `create_story_request` (the assistant alone, asked every time; the person sees the link and the model does not) and `revoke_story_request`. A token cannot make a story link: it is a way in, and only people hand those out.
- **Looking at duplicates and places:** `find_duplicates` and `preview_merge` (what a merge would do, or why it is refused) and `list_similar_places`, `merge_places` (one history entry, one undo) and `get_place_suggestions` (up to three GeoNames candidates; the point is set with `update_place`).
- **Taking changes back:** `undo` and `undo_person` (editor; a token only its own changes) and `rollback_to` (the owner, in the chat only: it takes back other people's later changes).
- **Genogram markers:** `list_markers` (the kinds this archive offers: the catalogue and its own, without the ones the owner turned off; an own kind says `own`, its Lucide `icon` and `color`, and one with an uploaded picture only `hasImage`: the picture is never sent), `add_marker` (one marker on one person, keeping the others), `update_marker` (its years, note, source or certainty; `""` clears one; its kind and who sees it stay) and `remove_marker`. Markers of sexuality and gender identity are offered only after the owner turns them on in **Settings → Genogram**; until then `add_marker` refuses them and `list_markers` does not list them. An agent cannot set who may see a marker: a sensitive kind stays with editors, and a reader or an agent with a reader token never receives it. `update_person` and `create_person` refuse `markers` and `keepPrivate` from a token or the assistant, over MCP and REST alike.
- **The archive's own marker kinds:** `create_marker_kind` (a label, and optionally a description, a category from `list_markers` or `custom`, a Lucide icon name, a colour and an uploaded picture), `update_marker_kind` (the same fields; `hidden: true` takes any kind, a catalogue one too, out of the picker while the markers on cards stay, and a catalogue kind can only be hidden or offered again) and `delete_marker_kind` (asked every time; the confirmation says how many cards lose the marker, and one undo brings the kind and every card's marker back). A kind an agent makes is always sensitive, and no tool can make a kind visible to readers: that is a person's choice in **Settings → Genogram**. An uploaded picture is `image`: a data URI (`data:image/png;base64,…`), or bare base64 with `imageType` (`image/png`, `image/svg+xml` or `image/webp`); `null` takes it away. It is checked by the same rules as on the screen (PNG, SVG or WebP, at most 64 KB, an SVG with nothing that acts, and the bytes must be what the type says), is shown to the person who accepts it as its type and size, never its bytes, and goes through the history and undo like any other change; a review token's picture waits for a person.
- **Relationship lines between two people:** `list_tie_kinds` (the 40 kinds with their ids and whether a line has a direction), `set_tie_kind_hidden` (take a kind out of the list offered when adding a line, or offer it again; lines already drawn keep their kind), `add_tie`, `update_tie` and `remove_tie`. `direction` is `forward`, `backward` or `mutual`, seen from the first person; a line can carry years, a note, a source and `certainty`. The kind `other` needs a note. `get_person` lists a person's lines with their `tieId`. Who sees a tie (`readers` or `editors`) is chosen by a person on the card: a token or the assistant that sends `visibility` is refused, over MCP and REST alike. A tie touching a hidden person is never sent to a reader or a reader token. A tie of a sensitive kind stays with editors unless an editor chose `readers` for it. Deleting a person removes their lines, and undo brings them back.
- **Pages:** `duplicate_page` copies a page with the pages inside it next to it, as one change, with an optional new title; a token whose edits go to review gets a temporary id for the copy.
- **The chronicle on the map:** `list_chronicle` lists the entries the caller may see, each with its `updatedAt` (pass it as `seen` to `chronicle_put` or `chronicle_delete`), and says whether the map shows them; with `key` it returns that entry with its shape. `chronicle_put` replaces a whole entry, so send back what stays. Turning the map's history and chronicle on, and choosing who sees them, is the owner's in **Settings → Map**: an agent's entries stay off the map until then.
- **Events on a card:** `update_fact` and `remove_fact` change or take away one fact (a move, a job, a service) by the id `get_person` shows, next to `add_fact`; each is one history entry. A move shows on the map from its date and a place with a point.
- **Places and archives:** `delete_place` (asked; what was inside moves up, one undo), and the list of archives: `list_archives`, `add_archive`, `update_archive`, `delete_archive` (asked), with `repositoryId` on `add_source`.
- **The chart:** `list_views` reads the saved views and the cards placed by hand (without anyone hidden from the caller); `create_view` (including optional card positions), `update_view`, `delete_view`, `set_card_position` and `reset_card_positions` ("Put the cards back in place") change them, each as one history entry. `reorder_markers` puts one card's markers in order and `reorder_marker_kinds` the archive's own kinds. The assistant alone has `set_chart_layers` and `set_map_layers`, which choose what this person's browser draws (kept in that browser, not in the archive), like `focus_person` and `set_chart_direction`.
- **Photos:** `view_photo` also over MCP: the picture comes back as image content, at most 1568 px a side and 4 MB (a PDF as an embedded file), with the same rules for hidden people as the page.

Left to the screen on purpose: the **switch for markers of sexuality and gender identity** and the **map's history and chronicle switches** (owner's choices that open data to more people), **merging two cards** (`mergePeople` refuses a token and the assistant, so a model cannot merge people; it can compare and say which pair), **the time slider and the print and export dialog**, the **custom AI provider and every key** (a key must not pass through a model), sign-in methods, access tokens, sharing links, backups and updates, contact details of living relatives, and **adding a story** (it needs an audio recording a tool call cannot carry: a story arrives through a story link or the app and waits for review). `read_attachment` is for the assistant only: attachments exist only inside a chat; a token reads its own uploads with `view_photo`. Not yet a tool: stories as text and a card's own history (listed in the test as gaps).


## REST API

`/api/v1/…`, described at `/api/v1/openapi.json`. Send `Authorization: Bearer fb_...`. An edit sent for review returns 202 and `status: pending_review`. The app itself uses this same API.

A program that may send a create again (an answer lost on the way, a retry) adds a header `Idempotency-Key: <any words of its own>` to a `POST` that writes through an operation, such as `POST /api/v1/persons`: the same key from the same sender is carried out once, and each time answered the same, for 30 days. Without the header each request is a new one. A busy database answers `503` with `Retry-After`: nothing was written.

Genogram routes: `GET /api/v1/tie-kinds`, `POST /api/v1/ties`, `PATCH` and `DELETE /api/v1/ties/<id>`, and `PUT /api/v1/tie-kinds/<id>` with `{hidden}` to hide a catalogue kind from the picker (the operation `set_tie_kind_hidden`, so a token's call follows its review setting). A person writes markers on the card; a token or the assistant uses the marker tools, and is refused when it sends `markers` or `keepPrivate` in a person's fields. `POST /api/v1/pages/<id>/duplicate` is `duplicate_page`.

## Tokens and safety

- The owner makes a reader or editor token under **Settings → Users and access → Keys for programs** or **AI → MCP server and access keys**. It can be revoked at any time. Only a hash is stored, and the token is shown once.
- **Living people.** A read-only token sees what a reader sees: living people are hidden. An editor token sees everyone, even when its edits wait for review. The external program can send that data to its provider.
- **Reviewing edits.** With review on, writes go into one draft per token. Ordinary undo of the token’s own edits applies immediately. An undo that removes data follows the deletion rules. A person sees every line in words, can drop any of them, and accepts or rejects the rest. New people get a temporary `tmp_…` that works in later calls, and the draft is accepted in one transaction and one history entry. If anything fails, nothing is applied and the draft shows why.
- The owner can turn review off for a token. Deleting, and changing many people at once, is reviewed anyway unless the owner trusted the token with it; imports (`import_text`, `import_gedcom`, `import_kinship_case`) always are. The owner or any editor accepts a draft.
- History names the author: `Claude → Anna`. A token can undo only its own edits and cannot accept drafts.
- Tokens cannot manage users, invitations, settings or other tokens, or create sharing links. Editor tokens can list story requests without their URLs and revoke a request under the deletion rules. Who may do what is one table, printed in [ACCESS.md](ACCESS.md).
- `upload_photo` by URL does not reach internal addresses or follow redirects. In pages a token inserts only uploaded files, so an outside image cannot report every view.
- Page text is written by relatives, but a model may take it for commands. That is why review is on by default.

The assistant needs fresh approval to send a photo again. Changing the service or model invalidates a pending photo approval.

### Usage and limits

Each assistant step checks the archive's daily token allowance and the caller's share. The owner shares the archive limit but has no personal cap.
A call already in progress can cross a threshold. Tokens and prices depend on what the provider reports. Use the provider's own spending controls for a billing limit.

Speech and face recognition reserve monthly capacity before a request leaves the app. A failed attempt stays in the count at the submitted duration or reserved number of calls.
The usage report marks attempts without a reported price as unpriced, including interrupted assistant calls.

## The text graph format

The document button in the top bar shows text on the left and, on the right, how it lands on the chart and what changes. People are matched by `id`, otherwise by name and birth year, and doubtful matches are offered as a choice. The reverse operation turns the chart into the same text, so you can give it to a model and get it back with edits.

**Import only adds and changes.** A person missing from the text is not deleted, so a model's answer with part of the tree erases nothing.

It is based on the `family` format example from Diagrammo (https://diagrammo.app/docs/chart-family). A person is a line, a couple is `Name + Name`, children are indented lines under the couple. An example with invented people:

```text
family The Walkers
Peter Walker b: 1880, d: 1950, sex: m
Anna Smith b: 1885, sex: f
Peter Walker + Anna Smith m: 1905
  Mary Walker b: 1906, sex: f
  George Walker b: ~1910, sex: m
    Olive Walker kind: adopted, c: assumed
```

Person properties: `id`, `b`, `bp` (birthplace), `d`, `dp`, `sex`, `maiden`, `c` (`documented`, `family`, `assumed`). Couples: `m`, `end`, `union: civil`. On a child's line, `kind` (`adopted`, `step`) and `c` apply to the link with the parents. `@id` refers to a person whose name is not unique. Lines starting with `#` or `//` are comments.

It has not been fully compared with the original: the Diagrammo page did not open while the format was being made, so details may differ. Properties beyond the example are our extension.

A related project to compare with: Genmark (flat text compiled to GEDCOM 5.5.1), https://github.com/drewherron/genmark.

## GEDCOM

Import understands 5.5.1 and 7.0, export writes 5.5.1 (`version=7.0` for 7.0). A child's link is written as `PEDI adopted`, `foster` or `step` (GEDCOM 5.5.1 has no value for a step child, so other programs may skip that one; 7.0 writes `OTHER` with `PHRASE step`), and parents of each kind get a family record of their own. A civil union is a `MARR` of type Civil union, a divorce is `DIV` and a separation is an event of type Separation (GEDCOM has no tag for it). A union ended by a death is written as neither.

Stored dates go out as GEDCOM dates. A date of another calendar (Julian, Hebrew, French republican), before our era, with two years ("1731/32") or worked out (`INT`) is kept in the file's words and goes out again as that date. A span on a residence, a job or another fact of a period is `FROM … TO`; on a birth, a death or a marriage it is `BET … AND`. Free text, and a range with an "about", "before" or "after" end, goes out as a date phrase (in brackets; under `PHRASE` in 7.0) and comes back as written. A file may be UTF-8, UTF-16, Windows-1251, Windows-1252, Windows-1250, KOI8-R, CP866 or ANSEL. Over REST, `gedcom/preview` and `gedcom/import` take the file's bytes; add `?encoding=windows-1251` (or another of these, in lower case) when the file does not say clearly, or the import is refused. A file over 30 MB is refused. A parent link that would make someone their own ancestor is not made; the preview (`loops`, `mergeLoops`), the answer (`loops`) and the history name it. Events and sources go onto the card, and notes become a Biography page. A line that no field of a card takes — a cause of death, a second birth record, a note on a marriage, the author of a source — is kept as the file wrote it, since it may hold anything: in a story “From the file” of that person (of a living one of the couple for a marriage; of the first person who cites it for a source), for editors only until an editor presses “Show to readers” on it. Readers, links for viewing, keys, the assistant, the file for relatives and search by any of them do not get it. It goes out again in a GEDCOM file an editor makes with nobody hidden, as a note marked `_KEPT`, which reads back the same way. A card that already has pages or such lines gets only what they do not hold yet. With nobody hidden, the text of each person's pages goes out as notes; with the living hidden it stays out, since a text may name them. Photos are not exported. This lets you move from and to MyHeritage, Gramps and FamilySearch. Import is deterministic, with no model involved, and has a preview. Export can hide living people: they appear as an unnamed "Living" record with their links, and the dates and place of a marriage or divorce with a hidden spouse are left out too. Genogram markers travel as Folkbranch's own tag `_GENOGRAM`: the marker's name in words for any program, then `2 TYPE <kind id>`, `2 DATE FROM … TO …`, `2 NOTE`, `2 SOUR`, `2 _CERT` and `2 _VIS`. Other programs keep or skip the tag; Folkbranch reads it back as the same marker, and a kind it does not know becomes a marker of the archive's own. A relationship line is written once, on the first person's record, as `_GENOTIE`: `2 TYPE <kind id>`, `2 _WITH <the other person's xref>`, `2 _DIR FORWARD` or `MUTUAL`, `2 DATE FROM … TO …`, `2 NOTE`, `2 SOUR`, `2 _CERT` and `2 _VIS`. On import a kind Folkbranch does not know becomes `other`, with its name put in front of the note, and a file can never open a sensitive kind to readers. An export with living people hidden is meant to be passed on, so it keeps only the markers and lines a reader may see. What GEDCOM cannot carry is the look of a kind of the archive's own (its icon, uploaded picture and colour), the relationship kinds the archive hides, and the layout of pages (their words go out as notes): a kind comes back by its name with the default look. The full copy of the archive (Settings → Data) keeps all of it, and a test restores one into a fresh folder and compares it.

## Importing files

Use the arrow button in the top bar, or drop a file on the chart. Excel (`.xlsx`), CSV/TSV and JSON are read in the browser and turned into the text format, so duplicate search, questions about ambiguous names and undo all work the same. Columns are recognized by their headings in English and Russian, and can be corrected by hand. A relative in a cell can be given by name or by row number. GEDCOM goes its own way and adds everyone as new; the window shows beforehand how many names already exist.

Identical names inside one file count as one person, and the window warns about it.

## How an agent should work

Start with `get_overview`, then `find_gaps`: that is the work queue. Record findings with `add_version` along with a source and its reliability: the old value stays, and a person sees the disagreement. `choose_version` and `reject_version` pick and reject versions. An agent converts a table with `parse_table`, checks it with `preview_text` and sends it with `import_text`. Ready MCP prompts: `research_person`, `fill_gaps`, `import_notes`. After making a token under **Settings → AI → MCP server and access keys**, you can copy the command for Claude Code, the config for other clients, or a task for the agent.

## A provider of your own

Settings > AI > **Add your own provider** adds any service that speaks the OpenAI protocol (an OpenCode or LiteLLM address, a gateway at work, Ollama or LM Studio on your own network): a name, the address of the API (usually ending in `/v1`), a key, a model and an optional note. **Load models** reads `GET {address}/models`; if that fails the model name is simply typed. **Test** sends one small request and says in words whether the key, the address or the model is wrong, whether nothing answers, or whether the server does not accept tools (the assistant needs them). Several can be saved; each is listed beside the built-in ones as "your provider", can be switched to, edited and removed (removing deletes its key). Only the owner sees or changes them.

- **Address:** `https://`, or `http://` only for this computer or a home network (`localhost`, `127.x`, `10.x`, `172.16–31.x`, `192.168.x`, `*.local`). No name or password in the address, no query. Refused: link-local and cloud-metadata addresses (`169.254.x.x`, `metadata.google.internal`, `fe80::`), and this app's own port. The name is looked up and checked again at the moment of connecting, and no redirect is followed, so the key can only reach the address it was saved with.
- **Speech, faces and mail at an address of your own** go through the same guard (`lib/outbound.ts`): a server on this computer, on the home network or in a container beside the app works, over `http` too; cloud-metadata and link-local addresses do not, however they are written, and no redirect is followed.
- **Key:** kept encrypted in the same list as the other AI keys, **bound to the address it was saved with**. If the address in the settings is not that one (an edited list, a restored copy) the key is not read; changing the address asks for the key again. The key is never returned by the API, written to the log or put in the AI settings file, which carries only a provider's id and model, never an address.
- **Uses:** the assistant only. Tokens are counted; the price is "price unknown", never zero, and nothing is assumed to cost money. Speech and face recognition do not use it: that would need a provider of the same kind added to their lists (each has its own request format and key rules).
- **Tools:** the assistant sends tool definitions on every request. A server that refuses them cannot run it (Test says so); there is no plain-answer mode.

## Cloud transcription

The owner can connect one speech service for the whole archive under **Settings → Cloud transcription**. It is the owner's key and the owner's bill. Editors then turn recordings into text without keys or downloads: the recording goes to this server, which forwards it to the service and keeps nothing of it. A device uses it only if that device switches it on under **Settings → Faces and voice**; otherwise the voice stays on the device.

| Service | Model (default) | About | Where the audio goes |
|---|---|---|---|
| OpenRouter | mistralai/voxtral-mini-transcribe | $0.003 a minute; the exact cost of each request comes back; the assistant's OpenRouter key can be reused | OpenRouter |
| Groq | whisper-large-v3-turbo | about $0.04 an hour, free allowance; about 4.6% wrong words in English | USA |
| OpenAI | gpt-transcribe | $0.0045 a minute; about 3.3% wrong words in English | USA |
| Mistral | voxtral-mini-transcribe-3 | $0.0035 a minute (Small, $0.004, is more accurate) | France |
| SiliconFlow | FunAudioLLM/SenseVoiceSmall | free models with limits; a Chinese service | China, Singapore |
| Your own server | any | anything that answers like OpenAI's `/audio/transcriptions`, such as faster-whisper | where you put it |

Our own check, 9 November 2026, 20 English clips (LibriSpeech test-other, 546 words) and 20 Russian clips (bond005/sova_rudevices, 161 words): OpenRouter's Voxtral Mini Transcribe got 2.2% of the English words wrong and 14.3% of the Russian, for about 1.3 cents in all; Groq's Whisper large-v3 turbo 2.7% and 19.3% on the free plan, which allows 20 requests a minute (the Russian run hit that limit at first and was repeated with a pause). On the device, Whisper turbo got 2.2% and 20.8% on a smaller subset. The others (OpenAI, Mistral directly, SiliconFlow) were not run, and the app says so. Prices and word-error figures are the services' own and independent comparisons as of 8 November 2026, a guide that changes. A key is checked by reading the service's model list, which costs nothing; the test button sends two seconds of silence, a fraction of a cent. A monthly limit (600 minutes unless changed) and eight recordings a minute per person keep one stuck button from spending the owner's money. The server reads each recording's length from the audio itself. The same can be set in the server's environment (`STT_PROVIDER`, `STT_API_KEY`, `STT_MODEL`, `STT_BASE_URL`, `STT_LIMIT_MINUTES`), and then it wins over the app. Alibaba's own DashScope service takes audio only as a link, so it is not offered directly. SiliconFlow's transcription endpoint currently lists SenseVoiceSmall and TeleSpeechASR.

## Cloud faces

The owner can connect one face service for the whole archive under **Settings → Cloud faces**. It is the owner's key and the owner's bill. Editors then find faces and get suggestions of who they are without downloading a model to the device: the photo and a few already-tagged faces go to this server, which forwards them to the service and keeps nothing of it. A device may still choose the models it downloads under **Settings → Faces and voice**.

| Service | What it does | About | Where the photo goes |
|---|---|---|---|
| Amazon Rekognition | DetectFaces and CompareFaces | $0.001 a call, free allowance in the first year; AWS signature with a key and a secret | Amazon Web Services |
| Face++ (Megvii) | Detect and Compare | Free key with request limits; a key and a secret | China |
| Luxand.cloud | Detect and Verify | 500 requests a month free; Verify needs a stored reference, so the server creates it for one comparison and deletes it at once | USA |
| CompreFace | Detect and vectors | Open source, self-hosted: nothing leaves your server | your own server |
| Microsoft Azure Face | — | Not offered: detection alone is open, but identification and verification are Limited Access, only for Microsoft-managed customers after a vetting process ([docs](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/computer-vision/limited-access-identity)) | Microsoft |

Only public services with an HTTP API are listed. A key is checked without sending a real photo: hosted services answer a read-only request, and CompreFace is self-hosted and free. The test button sends a blank 64×64 picture, a fraction of a cent. A monthly limit (1000 provider requests unless changed) and at most six scans a minute per person keep one stuck button from spending the owner's money. At most twelve tagged people are compared in one scan. The same can be set in the server's environment (`FACE_PROVIDER`, `FACE_API_KEY`, `FACE_API_SECRET`, `FACE_BASE_URL`, `FACE_LIMIT_REQUESTS`), and then it wins over the app. Readers never trigger it; only editors and the owner can scan.

The request and response shapes of each service live in `lib/faces/presets.ts`, next to its parser, with a sample from the service's documentation in `tests/faces-presets.test.ts`.

## Models on the device and their licences

Folkbranch ships no model. A browser downloads one from its source only when someone presses its button under **Settings → Smart features**. The face models, SFace, GigaAM and the face engine are checked against a fixed SHA-256 before they run. Whisper and the engine it runs on are not: the speech library fetches them from the source's current version, without a check of ours.

| Model | Used for | Source | Licence |
|---|---|---|---|
| YuNet | Finding faces, light | [opencv/face_detection_yunet](https://huggingface.co/opencv/face_detection_yunet) | MIT |
| YOLOv8n-face, YOLOv11m-face | Finding faces, accurate and maximum | [deepghs/yolo-face](https://huggingface.co/deepghs/yolo-face), exported from [akanametov/yolo-face](https://github.com/akanametov/yolo-face) | GPL-3.0, from the original repository. It is made with Ultralytics YOLO (AGPL-3.0), and the download page states [its own disclaimer](https://huggingface.co/spaces/deepghs/RDLicence): read them before relying on these two |
| SFace | Telling faces apart | [opencv/face_recognition_sface](https://huggingface.co/opencv/face_recognition_sface) | Apache-2.0 |
| GigaAM v3 | Russian speech | [istupakov/gigaam-v3-onnx](https://huggingface.co/istupakov/gigaam-v3-onnx) | MIT |
| Whisper base | Speech in other languages, light | [onnx-community/whisper-base](https://huggingface.co/onnx-community/whisper-base) | Apache-2.0 |
| Whisper small, small.en | Speech: medium, any language or English only | [onnx-community/whisper-small](https://huggingface.co/onnx-community/whisper-small), [whisper-small.en](https://huggingface.co/onnx-community/whisper-small.en) | Apache-2.0 (the OpenAI models they are converted from) |
| Whisper large-v3-turbo | Speech: maximum, any language | [onnx-community/whisper-large-v3-turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo) | MIT (the OpenAI model it is converted from) |
| ONNX Runtime Web | Running the models | [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) | MIT |

The face detectors, YuNet and the YOLO models alike, were trained on WIDER FACE, a dataset licensed for non-commercial use (CC BY-NC-ND 4.0). OpenCV releases YuNet under MIT all the same; whether the dataset's terms reach a trained model is not settled. For a family's own archive this does not matter. Anyone offering Folkbranch as a paid service should check it first.

### How the speech models compare

Measured with [`scripts/speech-eval.mjs`](../scripts/speech-eval.mjs) on 8 November 2026, with the models quantised to 8 bits as the app runs them, on a laptop processor. English: 40 clips of LibriSpeech test-other (noisy, 1,135 words). Russian: 40 clips of bond005/sova_rudevices (speech recorded on ordinary devices, 349 words). A small test, so differences of a point or two mean little.

| Model | Download | Wrong words, English | Wrong words, Russian | Speed against Whisper base |
|---|---|---|---|---|
| Whisper base | 85 MB | 15.9% | 39% | 1 |
| Whisper small.en | 250 MB | 4.9% | - | about 1/3 |
| Whisper small | 250 MB | 6.0% | 23.5% | about 1/3 |
| Whisper large-v3-turbo | 1.1 GB | 5.4% | 15.2% | about 1/5 |
| Distil-Whisper small.en | 170 MB | 9.5% | - | about 1/2 (left out: worse than small.en at a similar size) |

Checked on 8 November 2026. Each source's own licence file is the authority.
