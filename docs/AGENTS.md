# Connecting agents

> This page is for connecting your own AI agent to **your archive**. To work on Folkbranch's code, start at [AGENTS.md](../AGENTS.md).

Agents use the same operations as the app, through MCP at `/api/mcp` or REST at `/api/v1`. Authentication is a bearer token.

## The assistant inside the app

A chat panel for people signed in to the app. The owner pastes a provider's key right in the panel, where it is checked and kept encrypted in the database, or sets one on the server (see `.env.example`: Anthropic, OpenRouter, OpenAI, Google, Yandex AI Studio, Cloud.ru, DeepSeek, Moonshot, or a local model), then the owner turns it on under **Settings → Assistant**. It is off by default.

- What it reads in the archive is sent to the model's provider. It works as the person talking to it, with everything they can see, living relatives included. A photo or a scan from the archive goes to the provider only after the person allows that picture (`view_photo`).
- It acts as the person talking to it, with their role. Ordinary edits ask first. A person can let three of them through without asking in one conversation; the server counts them, and then it asks again. Deleting, changing many people at once, importing, undoing and settings always ask. It cannot replace the whole tree.
- Each answer's edits can be undone with one button, and show in history as `Assistant → name`.

Files attached in the chat go to the provider too, and stay out of the archive until the person allows saving them. `AGENT_PROVIDER` and `AGENT_MODEL` choose what answers.

Agents learn what the app can do from [AGENT_GUIDE.md](AGENT_GUIDE.md): over MCP the `describe_app` tool returns it one topic at a time, and the MCP server's first message points at it.

## Get a token

In the app, open **Settings → AI → MCP server and access keys**, or on the server:

```bash
./folkbranch token create --name my-agent --role editor --days 30
```

Without `--days` a token works for 90 days, wherever it is made: in the app, by the command or over REST. `--no-expiry` (**no expiry** in the app, `"expiresInDays": null` over REST) makes one that lasts until you revoke it. Tokens made before 1.13 keep the end they had.

The output includes the ready command for Claude Code:

```bash
claude mcp add --transport http folkbranch https://your.domain/api/mcp --header "Authorization: Bearer fb_..."
```

Other clients take this config:

```json
{ "mcpServers": { "folkbranch": { "type": "http", "url": "https://your.domain/api/mcp", "headers": { "Authorization": "Bearer fb_..." } } } }
```

Clients that accept only OAuth, such as some hosted connectors, cannot connect yet: the server supports bearer tokens.

## What a token can do

| | Reads | Writes |
|---|---|---|
| `--role reader` | Everything except living relatives, like a reader in the app | None; write tools are not even listed |
| `--role editor` | Everything, including living relatives | Queued as drafts; the owner or any editor accepts them |
| `--role editor --direct` | Everything | Applied at once and recorded in history. Deleting, and changing many people at once, still waits for review, unless you also turn on **Deleting and bulk edits apply at once** when you make the token in the app. Imports always wait |

No token makes other tokens, invitations or links, story links included. Every action and who may do it: [ACCESS.md](ACCESS.md).

Use one token per agent, so its name shows up in history and you can cut it off alone. `--days N` makes it end by itself. `./folkbranch token revoke ID` ends it now, and the edits it left waiting for review are rejected. Tokens are stored hashed and shown only once.

## The chronicle on the map

An editor token (or a session) can write dated entries about what went on around the family: `PUT /api/v1/chronicle/<key>` creates or replaces one, `DELETE` removes it, `GET /api/v1/chronicle` lists them. Token writes respect the review setting, and applied edits can be undone in history. An entry has `from` and an optional `to` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`); without `to` it lasts for the period named by `from` (the year, month or day), not indefinitely. It has a `title` and optional `body` and `link` per app language (`en`, `ru`, `es`, `ca`, `pt-BR`, `fr`, `de`, `it`, `uk`, `pl`), optional `people` (one line per relative: `personId`, `at`, `text`) and an optional `shape`: `places` (place ids), a `route` (place ids or `[lon, lat]` points) or up to four `zones` whose outlines (GeoJSON polygons) change at dated `stages`. Readers get only the lines of relatives they may see. The owner turns the map's history and the chronicle on under Settings → Map. Over MCP the same is `list_chronicle` (with `key`, one entry and its shape), `chronicle_put` and `chronicle_delete`; the owner's assistant in the app uses them too. No agent turns the map's history on: entries it writes stay off the map until the owner does.

The list normally includes all languages. For display, `GET /api/v1/chronicle?display=1&lang=ru&archiveLang=en` returns just the selected language for each text, falling back to the archive language, English, then the first available language. Use the full list or the owner edit endpoint when the other translations are needed. Visibility rules are identical for both forms.

A person may have several lines in one entry, including lines dated outside the entry's span. Selecting a line follows the person at that date; if their mapped life does not cover it, following can move the map to their first placed event. A zone stage may also lie outside the entry's span: it can describe the outline toward which the visible stage is moving.

The app cannot recognize names or private details in free text or shape labels. Treat those words as visible to everyone allowed to see the entry; use `namesPeople: true` and list every named person when the entry's words identify them. A link limited to a branch does not receive an entry that lists someone outside that branch.

To replace or delete an existing entry, read its `updatedAt` from `GET /api/v1/chronicle` and send it as the `If-Match` header. MCP tools take the same number as `seen`. If it changed, the write is refused so you can read it again. Creating a new key needs no version.

The list response has a private `ETag`: send it in `If-None-Match` to receive `304` when the filtered response is unchanged. Different visibility permissions are checked before the tag is evaluated.

The combined UTF-8 JSON for `title`, `body`, `link` and `people` is limited to 64 KiB per entry. An older entry already over the limit can still be edited without increasing that combined size. Shapes have a separate 4 MiB limit.

When a person is renamed or merged, an explicit mention whose label exactly matches that card's old display name follows the new name. Other labels stay as written, so a custom name or a grammatical case is not silently rewritten.

A shape may contain at most 4 MiB of stored geometry across all its stages; simplify large outlines before sending them.

```sh
curl -X PUT "$FB_URL/api/v1/chronicle/harbour-opens" -H "authorization: Bearer $FB_TOKEN" -H 'content-type: application/json' \
  -d '{"from":"1872-05","to":"1874","title":{"en":"The new harbour opens"},"shape":{"kind":"places","places":[{"place":"<place id>"}]}}'
```

## Good to know

- `get_overview` and `find_gaps` are the best first calls for an agent. Prompts `research_person`, `fill_gaps` and `import_notes` set up common jobs.
- An applied change can be undone, by you in the history panel or by an agent with `undo`, as long as what it touched has not been changed since (then undo the newer edit first).
- An agent reads what is written in your archive, and imported text can contain anything. Give an agent that also reads the web or other untrusted material a reader token, or leave review on.

Tool list, REST and formats: [AI_AND_FORMATS.md](AI_AND_FORMATS.md).
