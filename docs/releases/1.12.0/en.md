# Folkbranch 1.12.0 · 2026-12-24

Your tree at hand. Even offline.

### On your phone, tablet and computer

Tap a portrait to open the person’s card. To move it, press and hold until it lifts, then drag. Swipe across the tabs to reach the last one. Long lists open in a sheet you can pull down to close.

Turn a tablet sideways and the panels make room for each other. The keyboard leaves the line you’re typing in view. On a computer, select a paragraph to format it, or open More to move it, change its type or add a source.

### Offline and on slow connections

Before you leave, open the chart and let Folkbranch prepare the files. Keep the tab open. You can still explore the tree, use windows you’ve already opened and save the chart as a PDF for printing or a PNG to share.

If you change a name while offline, leave the tab open until the connection returns and the change is saved. A photo that fails to load is tried again. If a window needs more data, you can retry right there.

You need a connection to open the family archive again or reload it. The demo can reopen offline once it’s ready on that device. Reloading resets the demo family.

### More changes to the tree and archive

- Relatives appear closer together. Shorter lines make branches easier to follow and help avoid crossings in simple trees.
- Names line up above compact dates. Tap a genogram marker to see its details.
- Large trees load visible portraits first and respond faster when you zoom.
- Search displays the first screen of results, then more as you scroll. Person lists show portraits and years, and you can search by name, maiden name or year.
- History shows what changed. Smaller notifications let you undo the edit they describe.
- Choose from 48 new genogram markers, including family bonds, strengths and faith.
- Export your tree as GEDCOM 7.0 or 5.5.1.
- With editor access, AI chat and MCP can now read and edit additional fact fields and sources. They don’t receive sensitive markers from people’s cards.
- You can link Yandex ID again in My account. Thanks to `dpolyakov`.

### Upgrading

- Run the installer again, or run `docker compose pull && docker compose up -d` in your existing Compose directory. Keep the same data volume.
- For a Railway service using the ready-made image, use the image update button in the service settings. If Railway or Render builds from your repository, update your copy first.
- You can upgrade directly from versions 0.1.0 through 1.11.0. This release adds no database migration.
- Hidden chart layers stay hidden. If you hid Family roles, Bond with the family starts hidden too. If you hid Identity, faith, name, the new Faith and religion and Sexuality and gender layers start hidden. You can turn them back on in Layers.
- Check marker visibility before rolling back. Version 1.11.0 can show readers an LGBTQ+ or Transgender marker that you previously shared with them.

### Security

- **Editors only.** Readers can no longer see LGBTQ+ or Transgender markers, even if an editor previously chose “Readers too”. The same restriction applies to all markers in Sexuality and gender, including custom ones, and to the Jehovah’s Witnesses marker.
- The server filters these markers out of read-only views and rejects requests to share them with readers. The owner must enable the built-in sexuality and gender markers in Settings before editors can use them.
- **Dependency security.** Updated Vite from 8.3.5 to 8.3.7 to address a security advisory. Removed the audit exception for `GHSA-fc5q-39xc-vjpf`. A daily dependency audit now flags high and critical vulnerabilities.

### Added

- **48 new markers bring the total to 128.** They cover faith, sexuality and gender, family ties, personal strengths, health and heritage. Examples include keeping family traditions, taking relatives in, living with diabetes and keeping a native language.
- Three new groups organize markers by topic: Strengths, Faith and religion, and Sexuality and gender.
- **GEDCOM 7.0 export** is available alongside 5.5.1. Source citations link to source records, and names and notes keep literal `@` signs.
- Photo uploads show progress and a Cancel button. Close the card to follow the upload in a notification.
- History lets you compare the paragraphs that changed in a biography.

### Changed

- **Tree layout.** Children sit closer to the middle of their parents’ line. The layout keeps branches together and reduces bends in connecting lines. Complex families can still have crossings.
- Names and dates sit on separate lines. Short dates keep captions compact, while the person’s card shows full details.
- The chart requests visible portraits together. It calculates the order of large families in a background worker and draws the chart in smaller steps.
- Portraits come in five sizes, from 32 to 512 pixels. When you zoom in, the current picture stays in place until a sharper one is ready.
- The loading screen shows the current step and a progress bar. Once the chart opens, the app loads other panels in the background.
- Search displays the first screen of results, then more as you scroll. Person lists show portraits and years, and you can search by name, maiden name or year.
- **Phone navigation.** The bottom bar holds Search, Who to show, the assistant, Review and More. The More menu shows the save status and links to About.
- Menus and small cards stay within the screen. Opening another menu closes the previous one. On touch screens, swipe through tabs to reach the ones beyond the edge.
- **Editing.** The block menu groups paragraph actions together. On a phone, you can open the page list, work with nested pages and return to the text without losing your place.
- Details groups dates, places, sources and different accounts of the same event. On a phone or tablet, choose Edit to change the basics.
- History names the field that changed and puts actions in a menu on each row. Notifications take up less space on narrow screens.
- **Marker groups.** Family connector and Peacemaker moved to Bond with the family. Clergy and Change of faith moved to Faith and religion. LGBTQ+ and Transgender moved to Sexuality and gender.
- Identity, faith, name is now Origin, language, name. Existing markers stay on their cards.

### Fixed

- **Phones and tablets.** You can scroll to the last button on the sign-in, invitation, setup and story recording screens.
- Turning a tablet no longer leaves side panels on top of each other. On narrower screens, opening History, Review or the assistant closes the other panels.
- A single tap opens a person’s card. Sliding a finger across a portrait no longer brings up its editing buttons.
- Long names stay clear of the tabs. In landscape, the card scrolls as a whole so you can reach the name and the selected tab after a search.
- The photo viewer and file import window fit a phone held sideways. You can read a long photo caption and still reach Close.
- The assistant no longer leaves a second gap above its title. Opening a window from More no longer leaves the menu visible underneath.
- On smaller screens, the map timeline leaves room for the person’s card. Notifications stay clear of the map controls.
- **Editor.** The tablet keyboard no longer hides the line you’re typing. The toolbar for selected text wraps to a second row so links, sources and Undo stay within reach.
- Long page titles wrap more naturally. Tall page menus scroll, and a renamed page keeps its new name in the list.
- **Chart and photos.** Portraits and connecting lines appear together. Panning or zooming just after opening a large tree no longer leaves gaps where faces should be.
- Lines remain visible when you zoom out. The dotted grid follows the tree during zooming, including in Safari.
- Relationship hints stay on screen near the edges of the tree. Marker dates stay together and the close button stays in reach.
- A missing portrait leaves a silhouette. A temporary connection failure triggers another attempt to load the photo.
- Photos in biographies reserve space while loading so the text stays in place. The photo viewer keeps its controls steady and offers a retry if the image fails to load.
- **Loading.** A failed download leaves a retry button in the affected window. It no longer causes a false update message or a blank demo.
- Photos, stories and history distinguish loading, an empty list and a failed request. A slow photo upload no longer warns of a failed save too soon.
- Search results identify the matching field in your language. Import history uses “1 person” for a single entry.
- **Undo and redo.** `Ctrl+Z` or `⌘Z` now undoes one edit at a time. Pressing it right after an edit no longer skips back to an earlier change.
- Undo in a notification reverses the change named there, even if you’ve made another edit since.
- Edits to separate fields on a card have separate undo steps. Redo can restore several undone edits in order.
- Moving a card and resetting positions appear in History. Undo restores the positions immediately.
- **Sign-in.** Linking Yandex ID works again when you explicitly choose it in My account.
- **Updates.** Settings shows how to go back to the previous version. If an update fails to start, the installer prints the rollback command.
- The update instructions distinguish Railway images from repository builds, give Windows users a PowerShell command and show one command for Docker Compose.
- Download time no longer counts against the restart timeout. Installing a newer version than the one announced no longer looks like a failed update.
- An update notice only links to release notes over HTTPS.

### Compatibility

- **GEDCOM API.** `GET /api/v1/gedcom/export` still defaults to 5.5.1. Use `?version=7.0` to request GEDCOM 7.0. The filename is now `family-5.5.1.ged` or `family-7.0.ged` instead of `family.ged`. The `X-Export-Size` header gives the file size in bytes.
- **Archive backups.** Backups created in versions 0.6.0 through 1.11.0 restore in 1.12.0. Versions 1.10.0 and 1.11.0 can also open backups created in 1.12.0.
- **Older versions.** Version 1.11.0 does not recognize the 48 new markers. They remain stored, but you cannot edit the marker list on a card containing one of them in 1.11.0.
