# Folkbranch 1.13.0 · 2027-01-01

A family archive that looks better and lasts.

### Daily copies on a drive you choose

- **Seven verified dates.** The server copies the whole archive, photos included, to a mounted drive or share once a day. It checks every copy before it keeps it and holds the latest seven. Restore any date from the setup screen or from Settings.
- **Photos take space once.** A photo that has not changed is stored once for all seven dates, on any drive, including FAT32 and exFAT, where large files are split into parts.
- **A password, if you want one.** Turn on “Encrypt with a password” and a stolen drive is unreadable. A forgotten password cannot be recovered.

### A tree you can shape and print

- On large trees, people stay in view when you zoom in and back out. Switching to the map frees memory used by hidden cards.
- **Choose how the chart looks** and use the new settings for printing and saving pictures.
- **Family health in the Genogram.** Health markers sit in their own group: 15 common ones, and 49 more found by search in any language. Readers never see them. A GEDCOM file leaves them out unless an editor turns on “Include health information”.

### Tidier screens

Portraits in the Relationships list are round again. The reminder about a full copy no longer stands over menus and windows or beside another notice, and long notices show five lines before they are cut. Choices such as together, separated, divorced and widowed, and the Legend tabs, stay on one line and scroll when they do not fit. Photo captions wrap instead of being cut, and no word is hyphenated. Settings and card menus, usage tiles, labels in Details and the list of people in a photo keep names and labels whole in every language. Buttons that look like links are underlined only when you point at them.

Genogram labels stay next to the right person. Large charts print on dotted A3 paper without interrupting the export.

### Upgrading

- Run the installer again, or run `docker compose pull && docker compose up -d` in your existing Compose directory. Keep the same data volume.
- For a Railway service using the ready-made image, use the image update button in the service settings. If Railway or Render builds from your repository, update your copy first.
- You can upgrade directly from versions 0.1.0 through 1.12.0.
- Daily copies are off until the owner sets them up. Set `FOLKBRANCH_BACKUP_ROOT` to a folder on a mounted drive, then choose Settings → Data and backups → Daily full copy. With Docker, mount a separate folder at `/backups`. On Railway this needs a second persistent volume. See [Self-hosting](docs/SELF_HOSTING.md#backups).
- GEDCOM files now leave health markers out. Turn on “Include health information” in the export dialog to include them again.
- Copy the whole data folder (database and photos) before you update.
- To go back to 1.12.0, install it over the same data. Everything stays. Version 1.12.0 does not know the 48 new health markers: it keeps them but cannot edit the marker list on a card that has one, so remove them first if you plan to go back. It ignores the chart appearance and the daily copy schedule, and cannot restore the daily copies. See Compatibility.

### Security

- **Living people stay hidden.** An AI agent can no longer mark a person as not living when the card has no death and the birth was within the last 110 years, which would have shown the name and birth year to readers.
- **Health markers stay private on agent access too.** The chart data that a token receives leaves out health, sensitive and editors-only markers, as the agent tools already did.
- Sign-in, sharing and story-link requests with a body of unknown or very large size are refused before they are read.

### Added

- **Daily full copy** to a drive or share you mount, with seven verified dates, shared storage for unchanged files, files split into 1 GiB parts for FAT32, an optional password and a reminder in the app until a copy exists. See [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Restore from a daily copy.** Choose the dated folder on your computer and a date. Only the files that date needs are uploaded. No secret of the old server is needed, only the password if you set one.
- **Health markers in the Genogram.** A Health group with 15 common markers and 49 more through search, covering heart and blood vessels, lungs, bones and joints, immunity and allergies, mind and development, and habits. Search understands names in all ten app languages.
- **Include health information** in the GEDCOM export dialog. It is off by default.

### Changed

- Chart appearance and the new print and image settings are on for everyone.
- The Genogram tab lists markers by group.

### Fixed

- **Photos are no longer deleted at start** when the database is empty or older than the photo files next to it, for example after putting an older `family.db` back. Files no record points at are moved to `media-orphans` in the data folder, are never deleted by the app, and move back by themselves when a database that knows them is in use.
- Portraits in the Relationships list are round again.
- Notices no longer cover menus and windows. A long notice shows five lines.
- Words are no longer cut or hyphenated in photo captions, menus, usage tiles, Details labels and the list of people in a photo. A long name ends in an ellipsis where the column is narrow, and the full name shows in the title.
- Choice rows and the Legend tabs stay on one line.
- On a phone, the “editing now” chip stands at the end of the line of pages instead of over its last button.
- The keyboard focus ring on the chart’s tool rail stays inside the rail.
- Links that look like buttons are underlined only under the pointer.
- Side panels are no longer see-through. The setup steps answer a click, and the “not found” page looks like the other link pages.
- “Hide from readers” now says who is affected: only editors see the person, and people with a view link do not.

### Compatibility

- Before adding the `assistant_chats` table for assistant conversations, Folkbranch copies the database to `backups/before-migration`. Make your own copy of the entire data folder, including photos, before you update.
- **Older versions.** 1.12.0 opens a data folder that 1.13.0 has used and keeps working. It does not recognize the 48 new health markers: they remain stored (its history lists them as "?"), but you cannot edit the marker list on a card containing one of them in 1.12.0. Remove them in 1.13.0 first if you want to go back. The chart appearance chosen in 1.13.0 stays stored and is ignored by 1.12.0. The scheduled full copies stop, and their settings file `full-backup.json` stays untouched in the data folder.
- **Archive copies.** A copy downloaded from Settings in 1.13.0 restores in 1.12.0, and copies made by 0.6.0 through 1.12.0 restore in 1.13.0. The folders of the daily full copy can be restored only by 1.13.0 and later.
- **GEDCOM.** The same family now exports without health markers by default; before, 1.12.0 included them.
- **Photos.** 1.12.0 and older versions delete photo files that the database has no record of when they start (for example after you put an older `family.db` back). 1.13.0 sets them aside instead.
