# Privacy: what leaves your server

Folkbranch keeps your archive on your own server. This page lists what leaves it: what the server calls by itself, what happens only after you connect or switch something on, what a browser fetches from elsewhere, and what the installer asks while it installs.

## What the server calls by itself

| Call | When | What it carries | Turn it off |
| --- | --- | --- | --- |
| Update check, to GitHub | when the owner opens the app, with a 12-hour cache for successful checks and a one-hour cache for failures | nothing about you or your archive: a plain request for the latest release | `FOLKBRANCH_UPDATE_CHECK=off` |

## Only after you connect or choose it

| What | What it carries | Where it goes |
| --- | --- | --- |
| The assistant, or an agent with a token | what it reads in the archive, and files attached to the chat; the assistant sends a photo or a scan from the archive only after the person allows that one | the AI provider you chose, or the program that holds the token |
| Cloud speech | the recording | the speech service you chose |
| Cloud face recognition | the photo and the tagged faces | the face service you chose |
| Ways to sign in (Google, Yandex ID, VK ID, Telegram, a code by email) | what signing in needs: the person's account there, or their e-mail address | that service, or your mail server |
| `./folkbranch share` | all traffic to the app while it is open | Cloudflare (the tunnel program is downloaded from GitHub) |

## What a browser fetches from elsewhere

The service on the other side sees the browser's IP address. No content of the archive is sent with these.

| From | When | What it learns besides |
| --- | --- | --- |
| huggingface.co (and `*.hf.co`), or the mirror hf-mirror.com when it does not answer | a face or speech model, on pressing its button | which model |
| unpkg.com or cdn.jsdelivr.net | the engine that runs those models | which file |
| telegram.org | the sign-in page and account settings, only with Telegram sign-in switched on | that the page was opened |
| folkbranch.com/version.json | **Check for updates** in the About card, when pressed (`FOLKBRANCH_UPDATE_URL=` hides it) | that someone checked |

## While installing

`install.sh` and `install.ps1` download the app from GitHub and, when the computer has none that fits, Node from nodejs.org. A server install also downloads Caddy from GitHub, and Caddy asks Let's Encrypt for a certificate. A server install **without** `--domain` asks `checkip.amazonaws.com` for the server's public address. Docker installs pull the image from ghcr.io.

## Conversations with the assistant

They are kept in the archive's database, so they are there on every device a person signs in on. Each belongs to one account: nobody else is shown it, the owner included, and no access key or view link reaches it. Because they are part of the database, they are in the full copy of the archive and in the daily copies, which only the owner makes and which hold everything. Whoever runs the server can read the database. A person deletes their own under **Past conversations**; removing someone's access deletes theirs with the account, as it deletes their sign-ins. What an answer said stays in a conversation when the person's role changes later.

## What stays on a device

Signing out removes nothing a person wrote. Text, changes and conversations that have not reached the server stay in that browser under the account that wrote them, and are sent or offered again when it signs in there; the app says so before signing out. Signing out removes the copies of pages the server already holds and the face prints worked out on that device, which are kept apart for each account. The list is `lib/device-data.ts`.

## What the access log keeps

Settings → Users and access has a log for the owner alone: who gave or took away access, and when. It stays on your server, in the archive's database, and goes with its copies. A line holds the names of the accounts, their roles and the time. It never holds a link, a key, a password, an address or a device, and a link that asks for a story is written down without the names in it.

## A daily summary, not switched on

The following describes a feature that is not released. Versions 1.12 and 1.13 send no summaries, even if you enabled statistics in an earlier version. Your saved preference is preserved.

It tells the people who make Folkbranch which features are used and what is not needed or does not work, how many copies are in use, and which versions and kinds of install to look after. It carries **no content of the archive**.

It is **off until the owner agrees**. The question is a screen of its own: the last step of setting an archive up, and once on the owner's next visit to an archive set up before. **Yes, I'll help** and **No, thanks** look alike, nothing is chosen beforehand, and nothing is sent until one is pressed. **See what is sent** shows the message itself before answering. Editors, readers and visitors by a link are never asked. The choice can be changed at any time in **Settings → General settings**.

**Who receives it.** Daniel Arkhipov, the author of Folkbranch. Contact: **support@folkbranch.com**. The receiver runs on Cloudflare (Workers and a D1 database restricted to the EU).

**Legal basis:** consent (GDPR art. 6(1)(a), and art. 5(3) of the ePrivacy Directive for reading it off your server). Withdrawing it is as easy as giving it.

### The exact message

One JSON object, sent by the server (never by the browser) with a POST. **What See what is sent shows is this object, built fresh.**

```json
{
  "v": 2,
  "id": "6f1f0c2e-5b0e-4a77-9a54-3c7d1d3c9a10",
  "version": "1.13.0",
  "os": "linux",
  "arch": "x64",
  "run": "docker",
  "people": "51-500",
  "lang": "ru",
  "assistant": false,
  "age": "31-180d",
  "active": "2-3",
  "features": {
    "genogram": true,
    "map": true,
    "stories": false,
    "print": false,
    "import": false,
    "export": true,
    "links": false,
    "assistant": false
  },
  "errors": ["import"]
}
```

| Field | Possible values | Meaning and why |
| --- | --- | --- |
| `v` | `2` | the version of this message format |
| `id` | a random UUID | made on your server when you agree, so that one copy is counted once; not derived from the machine, the domain, the address, the archive or any person |
| `version` | the Folkbranch version | to see how fast versions are adopted |
| `os` | `linux`, `darwin`, `win32` | to decide which builds matter |
| `arch` | `x64`, `arm64`, `arm`, `ia32` | the same |
| `run` | `bundle` (the installer), `docker`, `platform` (Railway, Render, Fly), `other` | to know which install guides to keep working |
| `people` | `0`, `1-50`, `51-500`, `500+` | to tell a trial from a real archive, without the exact size |
| `lang` | the archive's language code, such as `ru` | to see which translations matter |
| `assistant` | `true`, `false` | whether the built-in assistant is switched on |
| `age` | `0-7d`, `8-30d`, `31-180d`, `181-365d`, `365d+` | how long ago the first account was made, to see whether copies stay in use |
| `active` | `0`, `1`, `2-3`, `4-7` | on how many of the last seven days a person opened the app or changed something |
| `features` | `genogram`, `map`, `stories` (voice stories), `print`, `import`, `export`, `links` (links for relatives), `assistant`, each `true` or `false` | which sections were used in the last seven days: yes or no, not how often or on what |
| `errors` | a list of any of `server`, `disk`, `screen`, `import`, `export`, `backup`, `update`, `assistant`, `transcribe` | which kinds of failure happened in the last seven days: a code from this list, never the text of an error |

### What is never sent

Names, places, dates of people, photos, documents, stories, notes, the family name, e-mail addresses, the address or domain of your server, file names or paths, search words, the text of any error, the AI provider or model, any key or token, or anything else from your archive. There is no event for each click.

The server does not put your address into the message, and the receiver stores none. The connection itself necessarily shows your server's address to the network and to Cloudflare in between, as any web request does.

### What your own server remembers for it

For `features`, `errors` and `active`, the server keeps in its database only the **date** a section was last used, a kind of failure last happened, or a person was at work, for seven days. It notes them before you have answered too, so that what **See what is sent** shows is true; none of it leaves the server without a yes. It keeps nothing of this after **No**, where sending is blocked (below) or in the demo. A downloaded copy of the archive does not carry these dates.

### How it behaves

- Off by default. Nothing is sent, and no id exists, until the owner agrees.
- **A longer list asks again.** An owner who switched counting on under the earlier, shorter list is asked once more, and **nothing at all** is sent until the new answer.
- At most one message a day. It is sent in the background, with a 5-second limit, and a failure is silent: the app never waits for it and never shows an error.
- **Never sent** in the public demo, on a build or test machine (`CI=true`), in tests, in development mode, and when the update check is off (`FOLKBRANCH_UPDATE_CHECK=off`).
- `FOLKBRANCH_TELEMETRY=off` or `DO_NOT_TRACK=1` in the environment switches it off for the whole server whatever the owner chose, the question is not asked, and Settings says so.
- Switching it off deletes the id and the remembered dates. **Make a new id** in Settings gives a fresh one, unlinked to the old.
- `FOLKBRANCH_STATS_URL` sends the message somewhere else, for example to a collector you run yourself. The address must be `https` (or `http` on the same computer).

### Retention and your rights

The receiver keeps one row per day per id (the date and the fields above), and no address. Daily rows older than 400 days are deleted. Only totals and shares are published. You can ask to see or delete the rows of your id (it is shown by **See what is sent**), object, or complain to your data protection authority. Once it is switched off the server forgets its id.
