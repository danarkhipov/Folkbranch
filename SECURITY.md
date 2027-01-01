# Security

Family archives hold private data about real people, so please report vulnerabilities privately: use **Security → Report a vulnerability** on the repository's GitHub page, not a public issue. Do not include real personal data in a report.

Only the latest version is supported.

## What the app promises

- Readers and reader tokens are not given living people's records: the server filters every answer. A reader whom the owner linked to their own card sees that one card. Two more limits: what someone typed into a page, a story or a caption is shown as written and may name a living relative, and a photo on which no hidden person is marked, and which is nobody hidden's portrait, is visible to readers whoever is in it.
- Tokens and invitations are stored only as hashes. Tokens can expire and be revoked.
- Changes to the family's records (people, relations, pages, stories, photos, places, markers) are recorded in history under the name of whoever made them. Access and settings (accounts and roles, invitations, view links, access tokens, service keys) are not in that history.
- Links to remote images cannot reach private network addresses.

## What is up to you

- Run it behind HTTPS on any public address. `./install.sh --domain` does this.
- Keep `.env` and the data volume private, and take backups. Data is not encrypted at rest.
- A person marked as dead, or with a birth year too old to be alive, is treated as not living. Check imported data.

## Developer sign-in

For working on the app there is a door that signs a developer in as the owner of a **test archive** with no invitation link (`pnpm dev:local`, route `/dev-login`). It must never be on in a real install. It needs all of the following, checked on every request in `lib/dev-login.ts`; whatever fails, the answer is the app's own 404 page (`proxy.ts` rewrites a refused `/dev-login` to a path that is not there; one difference remains visible, an `x-middleware-rewrite` response header that Next.js adds), with no cookie. Below, what each gate **proves** and what it **does not**.

**Gates on the setup (structural: they come from how the process was started, not from anything a visitor sends).**

1. `FOLKBRANCH_DEV_LOGIN=1`, set explicitly. No Dockerfile, compose file, `fly.toml`, `render.yaml`, install script or bundle launcher sets it (a test greps them). *Proves:* somebody asked for it. *Not:* that they should have; a variable leaked into a server's environment satisfies this gate alone, which is why the others exist.
2. **The data folder is a place for test archives:** inside the repository's `.local/`, the system's temp folder, or `~/.folkbranch-dev/`, after links and `..` are resolved (`devDataRoots` in `lib/dev-login.ts`). A bundle or Docker install keeps its data in `./data` or `/data`, so it fails here even with a valid mark and every variable set. *Not:* that the archive is a test archive; a real archive someone keeps under `/tmp` passes this gate and is stopped by gate 5.
3. **The launcher says it bound the server to loopback:** `FOLKBRANCH_DEV_LOGIN_BOUND` is exactly `127.0.0.1` or `::1`, and `HOSTNAME`, if set, is not `0.0.0.0` or `::`. Only `pnpm dev:local`, the browser-check server and the review-copy launcher set it, together with `next start -H 127.0.0.1`. *Proves:* the launcher meant it. *Not:* that the socket really is loopback-only: a variable is a declaration. Starting the app yourself with `FOLKBRANCH_DEV_LOGIN=1` also needs you to bind to loopback and to say so.
4. The configured public address (`BETTER_AUTH_URL`, and no platform domain besides) is plain `http://` on `localhost`, `127.0.0.1` or `[::1]`, and the app is not shared through a tunnel (`./folkbranch share` writes `public-address` next to the data, which closes the door). Demo mode is off. It is not a production build (`NODE_ENV=production`) unless `FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD=1` is also set, which exists only to look at a local `next start`.

**Gates on the archive (read from the database on each request).**

5. The archive is marked as a test archive: the setting `dev_seed` holds a keyed hash of the owner's id under the server's secret, written only by `scripts/dev-seed.mjs` straight into the database file (never by setup, import, restore or a request), and only when the archive has one account and no invitations. On every request the archive must still have **exactly one account (the owner) and no invitation at all**. Any archive that anyone was ever invited to fails this. The owner's placeholder `@invite.invalid` address is checked too, but every ordinary setup gives its owner such an address, so that check separates nothing; it is defence in depth, not proof that the account was seeded. `pnpm dev:mark` marks an archive you made yourself, and only under `.local/` or the temp folder (`--i-understand-this-is-not-a-real-archive` lifts that location check and nothing else).

**Gates on the request (defence in depth, not proof).** Host is loopback; no proxy or tunnel header (`Forwarded`, `X-Real-IP`, `CF-Connecting-IP`, `Via`, …) is present; `X-Forwarded-For`, which Next.js itself fills in from the socket when the client sent none, is a single loopback address and `X-Forwarded-Host`/`-Proto` agree with `Host` and `http`; and `Sec-Fetch-Site`, when the browser sends it, is `none` or `same-origin` (so a page on another site cannot make your browser sign in; a missing header, as with `curl`, is allowed). **These headers can be forged by anyone who can reach a socket that is not loopback-only**: Next.js keeps a client-sent `X-Forwarded-For` and only fills it in when absent. They are not what keeps a server safe; gate 3 and the data folder gate are. A request that already carries the owner's session cookie just goes on and makes no second session.

If the variable is set and a gate fails, the app logs one warning at start and ignores it; if all is well it logs a loud line. The route signs in only the existing owner, never creates an account, and its session is the real one. Cookies are shared between ports on `127.0.0.1`, so a dev copy names its session cookie with its port (`folkbranch-dev-<port>.session_token`) rather than overwrite another local app's; any other local app on the same address, and anything else running on this computer as you, is outside what these gates cover.

## The assistant and prompt injection

Text in pages, sources and attached files can address the model, and no prompt can stop that for certain. So the app limits what a fooled model can do: a page can load only from the few other sites its Content-Security-Policy names (`next.config.ts`: OpenStreetMap's pictures, model files, Telegram's sign-in button, the version file on folkbranch.com), so text cannot make it fetch a picture or script from anywhere else, any tool call containing an outside address always asks the person and shows the address, the chat does not render links or pictures from the model, invitation links never reach the model, a photo from the archive goes to the provider only after the person allows it, the assistant cannot replace the whole tree, and what each role, token and link may do is checked on the server ([docs/ACCESS.md](docs/ACCESS.md)) whatever the model says. What the assistant reads, and what is attached in chat, goes to the chosen AI provider.
