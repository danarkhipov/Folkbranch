# Privacy: what leaves your server

Folkbranch keeps your archive on your own server. This page lists everything the server sends out by itself, and how to stop it.

## What the server calls by itself

| Call | When | What it carries | Turn it off |
| --- | --- | --- | --- |
| Update check, to GitHub | when the owner opens the app, with a 12-hour cache for successful checks and a one-hour cache for failures | nothing about you or your archive: a plain request for the latest release | `FOLKBRANCH_UPDATE_CHECK=off` |
| Install counting, to `stats.folkbranch.com` | at most once a day, **only if the owner switched it on** | the eight fields below | leave it off, switch it off in **Settings → General settings**, or `FOLKBRANCH_TELEMETRY=off` |

Everything else (an AI provider, cloud speech or faces, the OpenStreetMap map) happens only when you connect or choose it, and is described in the [README](../README.md#privacy).

## Install counting

It exists so the people who make Folkbranch can see roughly how many real copies are in use and which versions and kinds of install to look after. It is **off until the owner chooses it**: the owner sees a quiet card on **Getting started** with **Count me** and **Not now**, and the choice stays in **Settings → General settings** to change at any time. Declining or ignoring it costs nothing and changes nothing.

### The exact message

One JSON object, sent by the server (never by the browser) with a POST. **What Settings → What is sent shows is this object, built fresh.**

```json
{
  "v": 1,
  "id": "6f1f0c2e-5b0e-4a77-9a54-3c7d1d3c9a10",
  "version": "1.10.0",
  "os": "linux",
  "arch": "x64",
  "run": "docker",
  "people": "51-500",
  "lang": "ru",
  "assistant": false
}
```

| Field | Meaning | Why |
| --- | --- | --- |
| `v` | the version of this message format | so the format can change without confusion |
| `id` | a random UUID made on your server when you switch counting on | to count one copy once a day instead of every ping; it is not derived from the machine, the domain, the address, the archive or any person |
| `version` | the Folkbranch version | to see how fast versions are adopted |
| `os`, `arch` | `linux`, `darwin` or `win32`; `x64` or `arm64` | to decide which builds matter |
| `run` | `bundle` (the installer), `docker`, `platform` (Railway, Render, Fly) or `other` | to know which install guides to keep working |
| `people` | a bucket only: `0`, `1-50`, `51-500`, `500+` | to tell a trial from a real archive, without the exact size |
| `lang` | the archive's language code, such as `ru` | to see which translations matter |
| `assistant` | whether the built-in assistant is switched on: yes or no | nothing more about it |

### What is never sent

Names, places, dates, photos, stories, notes, the family name, e-mail addresses, the address or domain of your server, the AI provider or model, any key or token, which features you use, or anything else from your archive.

The server does not put your address into the message. The receiving side is built not to keep it either: no access log of addresses, no storage of them; see the collector design in the project's notes. The connection itself necessarily shows your server's address to the network and to the host in between, as any web request does.

### How it behaves

- Off by default. Nothing is sent, and no id exists, until the owner says **Count me**.
- At most one message a day, first about ten minutes after the server starts. It is sent in the background, with a 5-second limit, and a failure is silent: the app never waits for it and never shows an error. A server that is not there (the address does not exist yet) is a normal case.
- **Never sent** in the public demo, in tests, in development mode, and when the update check is off (`FOLKBRANCH_UPDATE_CHECK=off`).
- `FOLKBRANCH_TELEMETRY=off` or `DO_NOT_TRACK=1` in the environment switches it off for the whole server whatever the owner chose, and Settings says so.
- Switching it off deletes the id. **Make a new id** in Settings gives a fresh one, unlinked to the old.
- `FOLKBRANCH_STATS_URL` sends the message somewhere else, for example to a collector you run yourself. The address must be `https` (or `http` on the same computer).

### Retention

The collector keeps one row per day per id (the id, the date and the fields above), and no address. Daily rows older than 400 days are deleted. Only counts and the share of versions and kinds of install are published. If you want your id removed, open an issue with just the id; and once counting is off the server forgets its id anyway.

### Law, briefly

A random id that is sent once a day and is meant to count copies, not to recognise a person, is still treated as personal data by the careful reading of the law, so Folkbranch asks first (consent), sends nothing from a browser (the ePrivacy rule on reading a device does not apply to a server's own call), stores no address, and lets you leave at any time. This is a description of what the code does, not legal advice.
