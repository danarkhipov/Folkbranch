# Changelog

All notable changes are listed here, newest first. Versions follow [Semantic Versioning](https://semver.org). Each version is a Git tag, and ready images are at `ghcr.io/danarkhipov/folkbranch`.

## Unreleased

## 1.13.0 - 2027-01-01

A family archive that looks better and is safer to keep. Schedule daily copies to a drive you choose, with photos and, if you like, a password. Pick how your chart looks and use the new print and image settings. The Genogram groups family health markers apart from family history, and keeps them out of GEDCOM files unless an editor includes them.

### Highlights

#### Daily copies on a drive you choose

- **Seven verified dates.** The server copies the whole archive, photos included, to a mounted drive or share once a day. It checks every copy before it keeps it and holds the latest seven. Restore any date from the setup screen or from Settings.
- **Photos take space once.** A photo that has not changed is stored once for all seven dates, on any drive, including FAT32 and exFAT, where large files are split into parts.
- **A password, if you want one.** Turn on “Encrypt with a password” and a stolen drive is unreadable. A forgotten password cannot be recovered.

#### A tree you can shape and print

- **Choose how the chart looks** and use the new settings for printing and saving pictures.
- **Family health in the Genogram.** Health markers sit in their own group: 15 common ones, and 49 more found by search in any language. Readers never see them. A GEDCOM file leaves them out unless an editor turns on “Include health information”.

#### Tidier screens

Portraits in the Relationships list are round again. The reminder about a full copy no longer stands over menus and windows or beside another notice, its words keep from its right edge, and long notices show five lines before they are cut. Choices such as together, separated, divorced and widowed, and the Legend tabs, stay on one line and scroll when they do not fit. Photo captions wrap instead of being cut, and no word is hyphenated. Settings and card menus, usage tiles, labels in Details and the list of people in a photo keep names and labels whole in every language. Buttons that look like links are underlined only when you point at them. The chart has less to load before it appears, and a maiden name can be read whole by pointing at it.

#### In your language

- **It is “AI” in every language.** The assistant, its settings and the privacy notes no longer use a local abbreviation.
- **The demo family speaks your language.** Load it in Ukrainian, German, French, Italian, Portuguese or Polish and its names, places, biographies, photo captions and notes come in that language (Ukrainian in Cyrillic). The browser demo offers every interface language too, and both demos open in the first of your browser’s languages the app speaks.
- **“Wife of Ivan” works in more languages.** Search now reads such questions in Ukrainian, Polish, German, French, Italian and Portuguese archives too, with names in their usual endings.
- **Refusals speak your language.** Messages such as “you are already a couple”, a date that does not exist, demo limits or a wrong setup code now come in the language you use, not in English.
- **Clearer wording.** Every language was read through: one word per thing (the chart, the markers, the assistant), one form of address, fewer word-for-word translations. Long section names in Settings wrap onto a second line instead of being cut off.
- **French and German details.** French writes the first day of a month as “1er”; German calls a birth parent “leiblich”.

### Upgrading

- Run the installer again, or run `docker compose pull && docker compose up -d` in your existing Compose directory. Keep the same data volume.
- For a Railway service using the ready-made image, use the image update button in the service settings. If Railway or Render builds from your repository, update your copy first.
- You can upgrade directly from versions 0.1.0 through 1.12.0. This release adds one table, for conversations with the assistant; the app copies the database before it adds it.
- Daily copies are off until the owner sets them up. Set `FOLKBRANCH_BACKUP_ROOT` to a folder on a mounted drive, then choose Settings → Data and backups → Daily full copy. With Docker, mount a separate folder at `/backups`. On Railway this needs a second persistent volume. See [Self-hosting](docs/SELF_HOSTING.md#backups).
- GEDCOM files now leave health markers out. Turn on “Include health information” in the export dialog to include them again.
- If you exported a GEDCOM file with 1.10.0, 1.11.0 or 1.12.0, export it again. In those files a date typed on a card with a day or a month, and a span of years, is written as free text, which other programs do not read as a date. The dates in your archive are unharmed.
- Copy the whole data folder (database and photos) before you update. The automatic copy holds the database alone.
- To go back to 1.12.0, install it over the same data. Everything stays. Version 1.12.0 does not know the 48 new health markers: it keeps them but cannot edit the marker list on a card that has one, so remove them first if you plan to go back. It ignores the chart appearance and the daily copy schedule, and cannot restore the daily copies. See Compatibility.
- An access key whose edits apply at once now leaves deletions and changes of many people for review. If a program of yours relies on them, press “Trust with deletions” beside its key.

### Security

- Review who can open the archive from one place. Changing the photo analysis model requires renewed consent. Connected tools apply the same visibility rules as the archive.

- **What readers see changes only on purpose.** Marking a hidden living person as deceased first says who will see the card. Changing someone's role says what changes for them, and making an owner is a step of its own.
- **Links to one branch.** Only the owner can widen a saved view that a working view link shows. A view that lost its starting person shows nobody.
- **Portraits follow the card.** A photo with nobody marked on it is hidden from readers while it is the portrait of someone hidden from them. Other unmarked photos stay visible.
- **Account names are hidden from readers** in the history and in who is online.
- **The history no longer gives away stories.** Readers see nothing of a story kept for editors or told by someone living, and see the others under their present title. AI programs learn that a story changed, not what it is called.
- **Sensitive relationship lines are not sent to AI programs**, in tools, REST, GEDCOM files or the history.
- **Accounts and cards.** An editor made a reader loses the link to a card. Nobody can take a card that another account already has.
- **Access keys last 90 days** unless you choose another term, in the app, over REST and on the command line. Revoking a key also rejects the edits it left for review. Existing keys keep their term.
- **The assistant is switched on only by you.** Choosing an AI service no longer turns it on.
- **What a program may do waits for a person when it is dangerous.** Every deletion, and every change of many people at once, by an access key now waits for review, also when its other edits apply at once. The owner can trust a key with them, when making it or later. A key can no longer hand out story links.
- **An edit that removes something is treated as removing it.** When a program or the assistant sends back a card, a page, a place or a chronicle entry with something left out, or changes a child's parents so that one is dropped, it waits for a person or asks, and says by name what would go.
- **The assistant asks about more.** It asks before a photo or scan from the archive goes to the AI service, and before it removes a fact, a marker, a relationship line or a saved view. It cannot replace the whole tree. “Allow, and the next edits too” lets three ordinary edits through in a conversation, counted on the server; before, it was three for every question.
- **A reader's own card** is one the owner gave with the invitation. A reader who chose a card while still an editor, in an earlier version, no longer sees that living person in full.
- The text export leaves out people kept private along with the living, as the GEDCOM file does.
- **Oversized files cannot stop the server**: spreadsheets given to the assistant, pictures with too many pixels and shared page edits have firm limits. A picture that is too large is kept as a file.
- Links on a page are checked the same way however the page is edited. Editing together drops an address that is not allowed and keeps the text.
- Speech, face and mail servers of your own go through the same address guard as AI services. Servers on your home network keep working.
- Downloaded copies leave out the tokens that Google, Yandex or VK gave for signing in.
- **Living people stay hidden.** An AI agent can no longer mark a person as not living when the card has no death and the birth was within the last 110 years, which would have shown the name and birth year to readers.
- **Health markers stay private on agent access too.** The chart data that a token receives leaves out health, sensitive and editors-only markers, as the agent tools already did.
- Sign-in, sharing and story-link requests with a body of unknown or very large size are refused before they are read.
- **Windows: the keys an install makes now come from a cryptographic generator.** An existing install keeps its keys; to renew weak ones, see [Self-hosting](docs/SELF_HOSTING.md#on-your-own-computer).
- **Pages run only the app’s own scripts**, and the window a card is printed from is shut in. Telegram’s button is allowed only where signing in by Telegram is on.
- An invitation can no longer create a new owner: invite the person, then make them an owner. A new invitation starts as a reader, and a link’s password is hidden as you type it.
- Tokens that Google, Yandex or VK hand over are stored sealed. Nobody has to sign in again.
- The update from the app runs its installer only when it was downloaded whole.
- **One person cannot use up the assistant’s day.** Everyone but the owner may use half of the daily limit; `AGENT_PERSON_DAILY_TOKENS` changes it. One key may make 1,200 requests a minute (`API_PER_MINUTE`).
- **Sign-in tries** are counted by an address only when the proxy in front of the app writes it, and codes by mail by e-mail address as well. Where no address is known, one person no longer uses the limit up for everyone. A proxy of your own should set `X-Real-IP` ([Self-hosting](docs/SELF_HOSTING.md#on-a-server)).
- **Wrong passwords on a view link** are counted for the address or the browser that typed them, so they no longer shut the link for the whole family.
- **A new password for daily copies needs at least 10 characters.** Copies and passwords made before keep working.
- **Names on cursors** in shared page editing come from the account, not from the browser.
- **The monthly limit for cloud speech** counts the length the server reads from the recording itself, not the number the browser sends.
- **`./folkbranch share`** downloads a fixed version of `cloudflared` and runs it only when its checksum matches.
- **Your own marker kinds in the health and violence categories** are hidden from readers, as those categories say, unless an editor opens one on a card. This applies to kinds made before too.
- **Signing out removes nothing you wrote.** Unsent changes, page text and conversations stay on that device for your account, and the app says so before you sign out. Copies of what the server holds are removed, and face prints are kept apart for each account.
- **A new install keeps the data to its owner.** The data folder and what the app writes into it are readable by the account that runs it alone. A folder you opened to others on purpose stays as it is.
- **The services can do less.** With Docker Compose the containers drop every Linux capability but the few they use and cannot gain rights; on a server the services cannot gain rights, see devices or write to system folders. An existing install gets this when the installer writes its files again; an existing `docker-compose.yml` is not changed.

### Added

- Keep changes to family links, contact fields, photo details and biography page names, icons and positions on this device until the server accepts them. Conflicting changes wait for review after reconnection.

- Show ancestors and descendants together in an Hourglass view. Save the view or print the same branch. Turn on birth years by row in Chart layers to include the known years on the chart and in exports.
- The ancestor fan opens with two or three generations. Choose up to five, zoom in, open a relative's card, or print the fan with living relatives hidden. On a phone, the numbers lead to a list of people with dates and birthplaces.

- **Who has access, on one page.** Settings → Users and access opens with who sees living relatives now. Below it are the people with their roles and cards, open links, story links, access keys and the assistant, each with what it sees, what it may do and where to change it.
- **Sign someone out on all their devices**, for a lost phone. A new sign-in link now says that the old devices stay signed in, and offers this beside it.
- **Trust a key with deletions, or stop trusting it**, from the list of keys, also for keys made earlier.
- **Link an account to a card** for someone who already has access. A reader then sees that one living person in full.
- **An access log**: who gave or took away what, and when. Changes of roles, closed access and sign-outs are written down from 1.13.0 on; for older links, invitations and keys it shows the dates the archive already had.
- **Daily full copy** to a drive or share you mount, with seven verified dates, shared storage for unchanged files, files split into 1 GiB parts for FAT32, an optional password and a reminder in the app until a copy exists. See [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Restore from a daily copy.** Choose the dated folder on your computer and a date. Only the files that date needs are uploaded. No secret of the old server is needed, only the password if you set one.
- **Health markers in the Genogram.** A Health group with 15 common markers and 49 more through search, covering heart and blood vessels, lungs, bones and joints, immunity and allergies, mind and development, and habits. Search understands names in all ten app languages.
- **Relatives are named in every language of the app.** German, French, Italian, Polish, Brazilian Portuguese and Ukrainian now have their own words on the chart, on cards and in the assistant's answers, instead of English ones. These words await review by native speakers.
- **Include health information** in the GEDCOM export dialog. It is off by default.
- **About Folkbranch** under Settings → My account: the licence (AGPL-3.0), the source code of the version you run, data credits and the licences of everything that comes with it. The Docker image and the download archives carry the licence files.
- **`./folkbranch rollback`** goes back to the version that ran before the last update, and run again goes forward. The data is not touched.
- A program that may send a create again can name it with an `Idempotency-Key` header: it is carried out once.
- **Conversations with the assistant are kept in the archive**, so they are there after a sign-out, a cleared browser and on another device. Each is seen by its own account alone and can be deleted there. Those a browser already holds move over at the next sign-in.

### Changed

- **Windows are sized alike.** On a phone, windows that ran to the edge of the screen keep the same margins as the others.
- The list of keys on the AI page is one line that leads to the keys, and the forms for inviting and making links open from their buttons.
- Readers and editors are told what concerns them: whose server the archive is on, and only the features they can use. The invitation page says what the role means.
- **A family rule answers the same everywhere.** Dates, links, who is living, who is the same person and how relatives are named are each decided in one place.
- **Who may do what is one table**, the same for the server, the assistant, access keys, links and the buttons on the screens. Read it in [Who may do what](docs/ACCESS.md).
- **Editors see the chronicle entries they may write.** The setting that kept them for “only you” now says what it does: you and the editors.
- The texts say that the owner or any editor may accept a draft or a suggestion.
- **Links that look impossible** (a parent less than 12 years older, a third birth parent, a couple of brother and sister or of parent and child) are asked about before you make them; you may still go on. AI programs are refused, and an import lists them in the history.
- **A date of death wins over “living”.** The status switch says why it stays, and changing such a date on a card an older version saved with both first says that readers will see it.
- **Only birth makes blood relatives.** Step, foster and adopted relatives have their own words, and in Russian a half-brother is no longer called a step-brother ("сводный").
- **Possible duplicates:** accents no longer tell names apart, birth years more than three apart are two people, and a GEDCOM merge folds two cards only when the years are equal or one is unknown.
- **Approximate dates are not anniversaries.** A birthday or remembrance day is announced only for a day written exactly.
- Chart appearance and the new print and image settings are on for everyone.
- The Genogram tab lists markers by group.
- The screens say “key” wherever they said “token”. A key that applies its edits says so.

### Fixed

- Moving between genogram badges updates the details beside the person. Relationship lines soften behind names, and disabled settings stay readable.
- Large charts on dotted A3 paper export to PDF without overflowing the call stack.

- Catalan commands in the biography editor now use the same language as the page. Screen readers announce the image preview button in the selected language.
- The German sign-in warning now explains that links sent without HTTPS are unencrypted. Invalid JSON files without a list of people get their own error.

- **Large trees.** People stay in view when you reverse a zoom. Switching to the map releases the hidden cards while keeping their portraits ready to reuse.
- **Small screens.** The fan and its index fit a phone in landscape. The chart keeps portraits clear of the controls when it opens.
- What is still being typed on an open page is written into it before the server stops and before the daily copies, and a daily copy that failed is said in Settings.
- Pages an older version left in a loop can be moved, copied and deleted instead of stopping the server.
- Statistics and “who lived there at the same time” answer at once on a family of thousands, instead of holding the server for seconds.
- The public demo keeps only small saved conversations, so one visitor cannot fill its database.
- A full copy asked for while a change is being written says it could not be made, not “server error”, and a cancelled download leaves no file open.
- A new page is held to the same size limits as a changed one, so none can be made that cannot then be saved.
- An editor’s access key can read possible duplicates and what a merge would do over REST, as it already could through the tools. The merge itself stays with people.
- **Keyboard.** Closing a window or a card puts the focus back where it was, and after a search it is on the person found. A person on the chart is one Tab stop, and Escape leads out of the chart. A second Escape pressed at once is no longer lost while the list before it closes. A marker list about to open under a resting mouse no longer closes what you opened meanwhile, such as the bar of a chosen line.
- **Touch on a busy device.** A swipe that starts on a person no longer moves their card when the page is slow to hear it, and a quick tap still opens the card.
- **Adding a relative on a computer.** The chosen card keeps its “+” buttons, and the two fields of the add window have names above them.
- **Delete the whole chart works again.** The menu item had answered with an error.
- A line on the chart is easier to click or tap when the whole family is on the screen.
- **Nothing typed is dropped by age.** An unsent page draft older than 30 days is no longer removed, and a browser with no room says so.
- A notice that your offline change replaced someone's newer one stays until you close it, and names the person.
- On a phone, the map's note about people who are not on it no longer lies behind the buttons.
- A very large tree says that drawing it takes time.
- Saving a setting no longer drops Ctrl+Z for turning the chart over.
- The copies of pages a browser keeps no longer grow without end; text the server has not confirmed always stays.
- **Undo and signing out wait for a page you have just closed**, as they already did for an open one, so the last words are neither left out of an undo nor put back on top of it. Ctrl+Z pressed straight after leaving a field of a card takes back that change, not the one before it.
- **Unsent page text survives a restore whatever happens on the device.** When the archive is put back from a copy, or a page is deleted while your last words were still unsent, the text goes to Settings, Recovery, and this device's copy goes only after that has worked. With a full disk or a tab closed midway the copy stays, and the next visit tries again. A page that is gone no longer keeps the browser asking for it.
- A question to the assistant is kept while its answer is on the way, so closing the page meanwhile no longer costs it.
- When the browser has no room for the newest page draft, the older one is no longer removed. What you type while your version is being copied to a page of its own goes into the copy.
- **No portrait is missing from the print preview** when a setting is changed while photos are still loading: a face could turn into a drawn one, or into an empty circle. Memory taken by a cancelled drawing is given back at once.
- **The last seconds typed into a page are never left out of the history.** Deleting a page or a person, merging two cards, an undo, a copy of a page or an accepted draft first write down what is being typed. A blank new page is not removed while somebody is writing in it in another window, and an undo no longer covers what somebody else has just typed.
- A draft of a page that was deleted, left by any earlier version, can be found in Settings, Recovery, instead of waiting for a page nobody can open.
- **A page renamed while somebody has it open keeps its new name.** The open page used to write the old one back with the next words typed.
- A page's new text suggested by a program is refused, with the reason, when somebody has written in the page since. Accepting it used to put it over those words.
- The copy made before an update started from the app holds the last seconds typed into open pages, and a program that reads a page gets them too.
- The history no longer tells readers that a story was edited while it was private, once it is open.
- After a tablet slept, or when the browser's storage did not open at the first try, changes are kept on the device again instead of in the tab alone, and Recovery shows what every tab has put there.
- "Sign out on this device" shows at once that it is working: what is unsent is given a few seconds to go first, and the button looked as if it had not been pressed.
- A connection that died without a word (another Wi-Fi, a laptop that slept) no longer stops the saving of pages and conversations: the request is given up after half a minute and sent again, and nothing arrives twice.
- **The same page in two tabs.** When an archive is put back or a page is gone, the words another tab has left on this device are read and kept before its copy goes, and a tab that is late no longer takes away what was typed since in the other. A page that has only a title is kept the same way. It works on a plain address of the home network too.
- On a shared computer whose browser is nearly full, what one person types on a page no longer takes the place of another's unsaved text on the same page.
- A tab of 1.12 left open after the update stops writing and asks to be reloaded, instead of taking away the marks the new version keeps. Going back to 1.12.0 still sends everything that was waiting.
- A program can send back a card with more than 100 facts, up to the 1000 a card holds, and a text import says when a new person has more than fit.
- Words typed in a page that 1.12 had kept on the device are not taken for sent at a sign-out when the browser has no room for the mark that says so.
- Text on the device that the browser had no room to mark as unsent is found and sent at the next start, not only when its page is opened.
- On a full disk the tab says at once that a page is not kept, and asks before it closes. Words of a page that starts over while the disk refuses them stay in the tab until Recovery can take them.
- Text typed offline in a second tab, or on a slow or full device, is no longer taken for saved before it is. The tab asks before it closes when the browser could not keep what you typed.
- **What you typed to the assistant is not lost when sending fails.** It comes back into the box. A file too large to attach is now named, instead of being left out without a word.
- Usage counting stays switched off, as in 1.12: nothing is sent.
- **An archive that cannot be opened says why.** No permission, a damaged file or a full disk used to show an empty error page. Now every page says what happened and what to do, and `/api/health` answers 503 with the reason. An empty or missing database beside photos stops with that explanation instead of starting an empty archive over them.
- `folkbranch backup` that is interrupted no longer looks like a whole copy: a copy takes its final name only when it is complete, and an unfinished one ends in `.unfinished`.
- The install without Docker works on systems without `ps`, with `COLUMNS` set, and after only its watching process was killed.
- Two new versions in a row that do not start no longer erase the last one that did. On Windows the old version is renamed, not deleted, and put back if the new one cannot be moved in.
- Docker: running the installer again with `--port` moves the app, a failed update names the way back, and a 32-bit ARM system is told that it needs a 64-bit one.
- Signing out works when the app is opened at another address than the configured one (an IP address, a second domain), and says so when it fails.
- The map in Places follows OpenStreetMap's rules: its pictures now send your app's address (and nothing else) as the Referer, so each device is asked once more. The CARTO fallback, which stopped working without a key, is removed.
- Corrected promises in the README and the documentation that the app did not keep in full (history, undo, what leaves the server, model checks, photos and the assistant).
- A day that is not on the calendar is refused however it is written (31/02/1950 and 1950/02/31, as 31.02.1950 already was), and 12/31/1950 is no longer warned about.
- A step or adoptive parent no longer stops you from adding the birth parent, and a marriage is never dropped without a word.
- José is found as Jose in the person picker, places, page titles and the assistant’s search.
- The search for possible duplicates is many times faster on a large family, and the server keeps answering while it runs.
- Other open tabs now refresh for places, archives, contacts, duplicates, settings, access and the rest, not only for the chart, pages and photos.
- A card and the History panel open in an archive of 20,000 people on a small server. A very large import is shown there by its first line only.
- Invisible characters that reverse or hide text are removed from places, archives, names and settings too.
- **Undoing a merge or a deletion of a card puts back what pointed at it**: accounts, invitations, story links, saved views and drafts waiting for review. After a merge they used to stay on the kept card, so a relative saw someone else's card as their own; after a deletion an account had no card. What somebody changed since stays as they made it. A merge or deletion made before 1.13.0 is undone as before.
- **Photos are no longer deleted at start** when the database is empty or older than the photo files next to it, for example after putting an older `family.db` back. Files no record points at are moved to `media-orphans` in the data folder, are never deleted by the app, and move back by themselves when a database that knows them is in use.
- **Dates leave as dates.** A GEDCOM file now carries every date a card can hold as a GEDCOM date, and free or uncertain dates as you wrote them. Both come back unchanged. Imported dates are stored in the same form as dates typed on a card.
- **GEDCOM export keeps every set of parents** (birth, adoptive, foster and step), and a civil union keeps its date, place and kind.
- **Files from older programs import with readable names.** Windows-1251, Windows-1252, ANSEL and UTF-16 are recognised, and when the letters could be read more than one way you choose the encoding.
- **One loop in ancestry no longer cancels an import.** The preview names the people, everything else is imported, and the history says which link was left out.
- The import preview lists more of what a file holds that will not come across, such as cause of death, addresses of events and source details.
- A crafted or damaged Gramps or GEDCOM file can no longer stall the server. Family files over 30 MB are refused with a message.
- Exporting a large tree to GEDCOM is much faster.
- Portraits in the Relationships list are round again.
- Notices no longer cover menus and windows. A long notice shows five lines.
- Words are no longer cut or hyphenated in photo captions, menus, usage tiles, Details labels and the list of people in a photo. A long name ends in an ellipsis where the column is narrow, and the full name shows in the title.
- Choice rows and the Legend tabs stay on one line.
- On a phone, the “editing now” chip stands at the end of the line of pages instead of over its last button.
- The keyboard focus ring on the chart’s tool rail stays inside the rail.
- Links that look like buttons are underlined only under the pointer.
- Side panels are no longer see-through. The setup steps answer a click, and the “not found” page looks like the other link pages.
- “Hide from readers” now says who is affected: only editors see the person, and people with a view link do not.
- **People known only by a given name are no longer joined.** Merging a GEDCOM file or importing text used to treat two people with the same given name and no surname as one. They now stay two cards, and equal birth years put them on the list of possible duplicates for you to decide.
- A GEDCOM file made with living relatives hidden no longer names them, or their part, among the godparents and witnesses of an event.
- When an editor hides a relationship line from readers, its kind and years also leave the history that readers see.
- Text typed on a page edited together is kept in the page’s history if the server had to start the page’s shared state again.
- Stepbrothers and stepsisters are named the same from both sides, and only when both parents of each are recorded. In English, adoptive parents now have an adopted son or daughter.
- A date with a month that does not exist and no day, such as 1950-13 or 13.1950, is refused. Ranges of years such as 1941-45 are fine.
- Talking to the assistant no longer makes every open tab load the settings again.
- A site behind a proxy with its own password can be used: that password no longer blocks sign-in.
- A story link holds its limit of recordings when many arrive at once.
- Readers and visitors by a link are told of an update too.
- In the demo, “Undo” takes back only what the last action changed; opening the map no longer forgets the chart changes Ctrl+Z can take back.
- Turning the assistant on or off keeps the settings open.
- **Nothing in a GEDCOM file is dropped in silence.** A line with no field on a card — a cause of death, a second birth record, a name suffix, a note on a marriage, the author of a source — is kept as the file wrote it, in a story “From the file” of that person that **only editors see** until an editor shows it to readers. A merge no longer drops the notes for a card that already has a page.
- **A GEDCOM file with nobody hidden now carries the text of people’s pages** as notes. With the living hidden it stays out.
- Dates of the Julian, Hebrew and French republican calendars, years before our era, dual years and periods (`FROM … TO`) leave a GEDCOM file as they came.
- A person with only a burial or a cremation in a file is no longer imported as living.
- **The same file imported twice no longer adds people again** who are known by one name, or a second stand-in for unknown parents.
- A large import takes about half the memory and time, and its preview no longer slows down with the square of the family.
- With Docker, the server’s memory limit follows the container’s: a family of tens of thousands no longer stops it at the first search.
- A date written in words is read in every interface language, such as “8 février 1950” or “Aug 8, 1970”.
- The person picker finds a name typed in Latin letters or in another case.
- A daily copy that fails no longer removes one made the same minute, and downloading the archive no longer collides with the daily full copy.
- A USB disk under `/run/media` can be chosen for the full copy, a folder that cannot be used says why, and a disk almost full is said in Settings.
- A database busy with another program answers “try again” (503) instead of a server error, and a draft is accepted whole or not at all.
- A container started with nothing mounted for the data says so.
- `--help` (also with `npx folkbranch`) and `./folkbranch help` now say what to type, and a busy port names the command that moves the app to a free one.
- **An import fills a card as far as the card holds.** A research case and a text import stopped at 100 facts and dropped the rest in silence, though a card holds 1000. Now they use all of it (100 for sources). What does not fit is said: a case names the person and the number, a text import brings in nothing until it is solved.
- **Removing someone’s access now says that their conversations with the AI assistant are deleted with it**, before you confirm.
- The “not verified” mark reads in your archive’s language in search results. In the Markdown that agents read it is written `[not verified](unverified:)`; the older Russian wording is still understood.
- A date written out in words in French, German, Italian, Portuguese, Polish or Ukrainian now comes round in “Coming up” and the calendar file, and is found by its day and month. A month and year kept as `1890-04` is found when you search for that month.

### Community

Thanks to [@ankitbharakhda](https://github.com/ankitbharakhda) for the [Gujarati kinship vocabulary](https://github.com/danarkhipov/Folkbranch/pull/65), including separate terms for the maternal and paternal branches. The Gujarati interface is planned for a later release.

### Compatibility

Existing views keep their scope. Hourglass adds a new scope for saved views without changing the database schema. Birth years by row start off and are remembered in the browser.

- **One new table, nothing else changes.** `assistant_chats` holds the conversations with the assistant; no data steps run, and the database is copied into `backups/before-migration` before the table is added. (The access log is kept as rows of the settings, which 1.12.0 ignores.) Copy the whole data folder (database and photos) before you update. Every archive made by 0.1.0 through 1.12.0 opens in 1.13.0 with the same people, relations, pages, photos, history and settings.
- **Older versions.** 1.12.0 opens a data folder that 1.13.0 has used and keeps working. It does not recognize the 48 new health markers: they remain stored (its history lists them as "?"), but you cannot edit the marker list on a card containing one of them in 1.12.0. Remove them in 1.13.0 first if you want to go back. The chart appearance chosen in 1.13.0 stays stored and is ignored by 1.12.0. The scheduled full copies stop, and their settings file `full-backup.json` stays untouched in the data folder.
- **Undoing a merge in 1.12.0.** If you go back, 1.12.0 cannot undo a merge or a deletion made in 1.13.0 that also moved a story link or a draft waiting for review. Undo it in 1.13.0 first.
- **Archive copies.** Copies made by 0.6.0 through 1.12.0 restore in 1.13.0. A copy made by 1.13.0, downloaded or daily, restores only in 1.13.0 and later: 1.12.0 refuses it as made by a newer version.
- **Conversations with the assistant** kept in a browser move into the archive at the next sign-in there. In 1.12.0 after going back they are no longer listed.
- **GEDCOM.** The same family now exports without health markers by default; before, 1.12.0 included them.
- **Photos.** 1.12.0 and older versions delete photo files that the database has no record of when they start (for example after you put an older `family.db` back). 1.13.0 sets them aside instead.

## 1.12.0 - 2026-12-24

Your tree at hand. Even offline.

### Highlights

#### On your phone, tablet and computer

Tap a portrait to open the person’s card. To move it, press and hold until it lifts, then drag. Swipe across the tabs to reach the last one. Long lists open in a sheet you can pull down to close.

Turn a tablet sideways and the panels make room for each other. The keyboard leaves the line you’re typing in view. On a computer, select a paragraph to format it, or open More to move it, change its type or add a source.

#### Offline and on slow connections

Before you leave, open the chart and let Folkbranch prepare the files. Keep the tab open. You can still explore the tree, use windows you’ve already opened and save the chart as a PDF for printing or a PNG to share.

If you change a name while offline, leave the tab open until the connection returns and the change is saved. A photo that fails to load is tried again. If a window needs more data, you can retry right there.

You need a connection to open the family archive again or reload it. The demo can reopen offline once it’s ready on that device. Reloading resets the demo family.

#### More changes to the tree and archive

- Relatives appear closer together. Shorter lines make branches easier to follow and help avoid crossings in simple trees.
- Names line up above compact dates. Tap a genogram marker to see its details.
- Large trees load visible portraits first and respond faster when you zoom.
- Search displays the first screen of results, then more as you scroll. Person lists show portraits and years, and you can search by name, maiden name or year.
- History shows what changed. Smaller notifications let you undo the edit they describe.
- Choose from 48 new genogram markers, including family bonds, strengths and faith.
- Export your tree as GEDCOM 7.0 or 5.5.1.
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

## 1.11.0 - 2026-12-13

This release makes Folkbranch feel like one product. Every button, field, menu, panel and confirmation is the same part wherever you meet it, the same action always has the same icon, Undo and Redo sit where you look for them, and lists share one look. The biggest parts of the code are split into smaller ones, and guardrails keep it that way. Nothing you stored changes.

### Highlights

- **Try the demo in your browser.** Explore a sample family without signing in. Changes disappear when you reload or close the tab. The assistant starts switched off.
- **Smaller initial download.** The browser demo opens with compact portraits and loads larger thumbnails when you browse the gallery. The relationship editor loads when you open it.
- **More room on phones.** Swipe through profile tabs in one row. The close button stays within reach above the bottom navigation.

- **One button, one chip, one focus ring.** The same parts everywhere, in the same sizes, with the same keyboard focus.
- **Forms look and behave the same everywhere.** One field frame, one text box, one dropdown, one switch, one set of choice cards and one row of pick-one buttons.
- **The same action has the same icon.** Closing is one X and deleting is a bin; undo, redo, history, back, next, zoom and settings each keep their own icon in every panel, card, menu and dialog.
- **Undo and Redo where you look for them.** The History panel and the bar over selected text in a page have the buttons; they do what Ctrl+Z and Ctrl+Shift+Z (⌘Z, ⌘⇧Z) do there.
- **Menus, panels and confirmations are one set.** The page menu, breadcrumbs, sub-pages and page tree, the chart's bars and view menu, the settings navigation, the person and place cards and the confirmation window use the same parts.
- **Lists look alike.** The chronicle, the genogram's marker list, the icon and colour pickers and the lines for a person share one row.
- **Names sort the way your language does.**

### Upgrading

- Run the installer again, or pull the new Docker image and restart your existing container with its data volume. There is no migration and nothing to do.

### Changed

- **One button, one chip, one focus ring.** Every button in the chart and map bars, dialogs, settings, genogram, link panel, assistant, sign-in and story screens is now the same component with a few variants (primary, secondary, ghost, danger, bar, pill, dashed, link) and four heights (28, 32, 36 and 44 px; all grow to 44 px under a finger). In a dialog the main action is filled and Cancel is the bordered one, text links look alike, round remove and edit icons share one size and hover, and the choice chips are one chip. Whatever you focus, with the keyboard or in a text field, shows the same single ring in one colour; the double rings and grey fills on focus are gone.
- **Forms look and behave the same everywhere.** One field frame (name above, a line saying what it does, a line saying what is wrong, announced to screen readers and tied to the field), one text box and note box (the same height, one focus ring, no line under the text, spell-check only in long free text), one dropdown with a searchable form, one switch and tick box, one set of choice cards (AI services, date format, who sees the map, what to do with an imported tree), one row of pick-one buttons and the same look for the card's tabs. Empty lists say so in one voice, and folded parts open the same way. On a touch screen the date box and the small dropdowns are 44 px tall.
- **The same action has the same icon everywhere.** Closing anything (a dialog, a panel, a notice, a chip, a field's value) is one X button; deleting is a bin; undo, redo, history and "roll back to a point" each have their own icon; back, previous and next, zoom, settings, revoking a link or a key: one icon each.
- **Undo and Redo where you look for them.** The History panel has Undo and Redo buttons in its header, and the bar over selected text in a page has them too; a button with nothing to undo or redo is greyed out, and its tooltip names the keys.
- **Menus, panels and confirmations are one set.** Deleting asks in one confirmation window, menus and context menus open and close the same way, and side panels share one frame. This covers the page menu and tree, the chart's bars, the settings navigation and the person and place cards.
- **Rows in lists look alike.** The chronicle's entries and "All entries", the genogram's marker list, the icon and colour pickers (44 px cells and 36 px swatches) and the lines for a person in a list share one row, with a little more room than before. On a phone "All entries" wraps instead of running under the close button.
- **Names sort the way your language does.** A list of people, places or tags sorts digits as numbers and ignores case and accents ("ё" next to "е"), instead of by character code.
- **Under the hood.** The largest files (the assistant's tool registry, the map and the main screen) are split into smaller ones, and the shared code for saving a file, copying text, closing with Escape and reading an error from the server exists once. New ids for notes, markers and sources are shorter random strings; the old ids keep working. Guardrails in the checks stop new copies of a button, a field or a menu from creeping back.

### Compatibility

- No data, setting, API or file format changed, and no migration was added. Going back to the previous version is fine and loses nothing. Items made in 1.11.0 get a new style of id; 1.10.0 reads them as before.

## 1.10.0 - 2026-12-10

This release adds a genogram to the chart (markers on people and relationship lines between them) and makes pages work like a notebook. Saving is safe, two people can type in the same page, and there is one set of icons, a docked assistant, a family overview and a key on prints. It also tidies history and settings.

### Highlights

- **Mark people the way a genogram does.** Pick markers from a catalogue of 80, or make your own with any icon, colour or picture, and see them on the card and as a badge by the portrait on the chart.
- **Draw how two people get on.** Relationship lines show closeness, conflict, care, a cut-off and more, with their own privacy rules.
- **One legend for the chart and the map.** A single panel explains every mark you see, and you can fold it away.
- **A clearer history.** Icons, details under each line and small buttons to roll back.
- **Edit a page together, and keep working offline.** Two or more people can type in the same page at once and see each other's cursors; nothing typed is lost when the network drops, and it is saved by itself when the network returns.
- **Pages work like a notebook.** One main page per person with the other pages inside it, a breadcrumb over a nested page, `@` for people and pages, and marks (unverified, source) in the paragraph's menu.
- **One set of icons.** Every icon in the app is a Lucide icon; the emoji page icons of older archives are converted by themselves.
- **Saving you can trust.** One indicator in the main bar, a Recovery list in Settings, and a page left open while the server updates keeps everything typed.
- **A docked assistant, a family overview and a key on prints.** The assistant slides in beside the chart and can be turned off per person; one overview window replaces three; prints and pictures can carry a small boxed key.

### Upgrading

- Run the installer again, or pull the new Docker image and restart your existing container with its data volume.
- Five migrations (0019 to 0023) add the tables and columns for markers and relationship lines, the record of data changes and the tables of shared page editing. Two data steps then turn old page icons (emoji) into Lucide icons and give every person one main page, see Compatibility. They run by themselves and need nothing from you. Existing family data and photos stay in the archive.
- The first start after the update can take a minute or more on a large archive, and the app answers nothing until the migration ends. The shipped health checks wait for it (Docker 180 s, Fly 180 s, Railway 300 s); if you run your own probe or proxy, give it 3 minutes (docs/SELF_HOSTING.md, "Slow first start after an update"). Behind Caddy of your own, exclude `/api/events` and `/api/v1/sync/doc/*` from `encode` (same page).
- Before it changes the database, the server copies it to `backups/before-migration-<time>/family.db` and keeps the last five copies. To go back to the old version, stop the app, restore that copy and start the older image. Markers, relationship lines and own marker kinds made after the update are not in that copy.

### Security

- A photo kept in the browser by an editor, with the camera's record of where it was taken, is no longer confirmed to a reader who signs in next on the same browser: the reader's copy has its own tag. Permissions are now checked before the file is read at all.
- A GEDCOM file exported with the living left out no longer carries the date and place of a living couple's marriage, divorce or separation. The couple's link stays, as an unnamed pair; the dead keep theirs.
- **An assistant or API token can no longer show a living person.** Recording a death date or place for someone living, switching a card between living and dead, or hiding a card from readers is refused with a plain message, whichever way it comes (a new version of a value, an edit, a bulk edit or a merging GEDCOM file). Only a person does it, on the card.
- Readers and view links never see markers or relationship lines about health, addiction, violence, pregnancy loss, family secrets or identity, nor a new kind of your own until you say it is safe. Markers about repression, deportation, emigration, faith or a changed name stay hidden while the person is alive. An editor can still show or hide one marker or line on purpose. A picture or PDF made with living people hidden follows the same rules.
- Markers of sexuality and gender identity are now offered only after the owner turns them on in **Settings → Genogram**. Until then the server refuses to add them and agents do not see them.
- An agent cannot choose who sees a card or a marker, over MCP or the REST API alike: a token or the assistant that sends `keepPrivate` or a list of markers is refused, and markers are changed one at a time with their own tools. The switch for identity markers and the map's chronicle switches stay the owner's, on the screen.
- A relationship line is hidden from readers and view links when its kind is sensitive (abuse, neglect, control, cut-off and similar), when either person is hidden from the reader, or when an editor kept it for editors.
- The history shown to readers no longer names a sensitive kind of marker or line.
- Merging two cards and importing a file keep what a marker says (years, note, source, certainty), and a GEDCOM export with living people hidden keeps only the markers and lines a reader may see.
- A spreadsheet that unpacks to gigabytes (a small file that inflates) is no longer read into memory when attached to the assistant; it stays a plain file. The MCP and attachment doors refuse a body of unstated length, as the REST door already did.
- A person can no longer be recorded as their own spouse's parent or child, and a card cannot be moved to a birth year that would leave a parent less than 12 years older than a child, through an agent.
- Dropping the connection while the assistant is answering no longer leaves that person locked out of it with "busy" answers.

### Added

- **A guide for agents, and a tool that reads it.** `docs/AGENT_GUIDE.md` says what Folkbranch can do and how to use each part with real tool calls: people and sources, photos and stories, the genogram (markers, own kinds, relationship lines), the map and the chronicle (and who sees entries), history and review, privacy, import and export, install and backup, and what an agent must never do. Any agent gets it by calling the new read-only `describe_app` tool (one topic at a time, for every role, over MCP, in the assistant and at `/api/v1/guide`); the MCP server's first message and the assistant's instructions point at it, and a new skill, `folkbranch-use`, carries it to agents with no repository. Tests fail when a tool is missing from the guide or the guide names one that does not exist.
- **Developer sign-in.** `pnpm dev:local` starts the app on an invented test archive and opens it already signed in as the owner, with no invitation link. It works only on a marked test archive, on this computer, when asked for explicitly, and never in a real install. Hardened: it also needs a data folder under `.local/`, the temp folder or `~/.folkbranch-dev/`, a launcher that declares a loopback-only bind, an archive with one account and no invitations at all, no `share` tunnel and no cross-site request; `pnpm dev:mark` refuses a real-looking archive; refusals are the app's own 404.
- **Optional, anonymous install counting, off until you choose it.** The owner gets a quiet card on Getting started and a switch in Settings → General settings, with a button that shows the exact message. Once on, the server sends at most once a day a random id, the version, system, how it runs, a size bucket (0, 1-50, 51-500, 500+), the language and whether the assistant is on; nothing from the archive, no address kept. `FOLKBRANCH_TELEMETRY=off` and `DO_NOT_TRACK=1` stop it whatever is chosen, and it never runs in the demo, in tests, in dev mode or with the update check off. See [docs/PRIVACY.md](docs/PRIVACY.md).
- **A genogram.** Mark people with one or more markers from a catalogue of 80 in ten categories (family roles, patterns, health, violence and the law, history, life events, losses, bond with the family, achievements, identity), or with your own. Each marker can have years, a note, a source and how sure it is. Markers show as a strip on the card and in its Genogram tab. On the chart each card shows one badge, with a tooltip that names every marker on it.
- **Your own marker kinds** can use any Lucide icon, a colour or an uploaded picture (PNG, SVG or WebP, up to 64 KB).
- **Relationship lines between two people.** Choose from 40 kinds in eight groups (closeness, distance, conflict, care, dependence, harm, parenting, social). A line can have a direction or run both ways, years, a note, a source, how sure it is and who may see it. Add one from the card (Genogram tab, **Add relationship**), by holding Alt and dragging between two people on the chart, or from a family line's menu. Click a line on the chart to change its kind, turn it round, open its details or remove it. Removing one can be undone. Deleting a person takes their lines with them, and undo brings them back; a merge moves the lines to the remaining card.
- **Chart layers** (where the map keeps its own): turn markers, relationship lines (all, or only for the selected person), the legend, photos, years and kinship words on and off, and hide markers and lines by category; your choice stays on this device. Print and the picture carry the markers, the lines and the legend.
- **One Legend panel for the chart and the map**, at the bottom left. The chart legend lists only the markers and lines of the people in view. The map legend holds the kinds of place and the marks, and the marks left the map's layers menu for a switch there. On narrow screens the panel folds by itself when a card needs the room, and it remembers its state per device.
- **Settings → Genogram**: make, change, order and delete your own markers (deleting one takes it off the cards in the same step, and one undo brings it all back), and hide catalogue markers your family will not use. Editors manage markers; the owner decides whether the identity markers are offered at all.
- **Add event on the map.** The owner always has the button in the time bar. While the chronicle is off, it offers to turn it on first.
- **Pages with a tree.** A switcher with a **+** button when the page is narrow, and a sidebar with a width you can drag when there is room. Drag a page before, after or into another, or use a row's menu (rename, duplicate, icon, delete, indent, move) or Alt+Shift with the arrow keys. A contents list built from the headings sits beside the page, or in a popover when there is no room. An index lists all pages by tree or by recent change, with search.
- Agents can do with the genogram what an editor does: read the marker and relationship kinds, add, change or remove a marker or a line, make, rename, recolour, hide or delete the archive's own marker kinds, and hide a kind of relationship line from the list (`list_markers`, `add_marker`, `update_marker`, `remove_marker`, `create_marker_kind`, `update_marker_kind`, `delete_marker_kind`, `list_tie_kinds`, `set_tie_kind_hidden`, `add_tie`, `update_tie`, `remove_tie`), with the usual confirmation or review and one undo each. A kind an agent makes stays hidden from readers until you open it, and an uploaded icon is set only on the screen. `get_person` shows a person's lines. GEDCOM export and import carry markers as `_GENOGRAM` and lines as `_GENOTIE`.
- Agents can copy a page with the pages inside it (`duplicate_page`) and read the map's chronicle with each entry's version and shape (`list_chronicle`), so an entry can be changed without losing its outline.
- **Safe across updates.** A page left open while the server is updated keeps everything typed: it is told a new version is ready (Reload, Later), and reloads by itself only when nothing would be interrupted. A page too old for the new server, or newer than a server that was rolled back, keeps its changes on the device and says so, and sends them once the versions agree. A part of the app that can no longer load after an update offers a reload instead of a blank screen. See docs/UPDATE-SAFETY.md.
- Deleting a card, a page or a relationship line made offline is applied only to what you saw: if someone changed it meanwhile (or added pages inside it, or links to the card) you are asked: Keep it, Delete anyway, or See what changed. An edit of something deleted meanwhile offers Bring it back. `GET /api/version` shows which build runs.
- **Pages edited together.** Several people can write in one page at the same time: everyone's letters are kept, each person's cursor and name show in their colour, a small chip says who else is editing, and Ctrl/Cmd+Z takes back only your own typing. A page typed offline is kept on the device and merged when you are back online, also after the tab was closed.
- **One save indicator** in the main bar, a status and not a button: an arrow rises into a cloud while a save lasts longer than a moment, a check is drawn with "Saved" for a couple of seconds, then it rests as a faint cloud with a check (tooltip: All changes saved). Offline shows a crossed cloud with how many changes wait. Only a state you can act on is a button: Retry, Resolve (opens what waits and what can be done) or Sign in. With reduced motion set, the icons stay still.
- **Recovery** in Settings > Data and backups: changes not yet on the server and anything kept aside, with Export as a file and Retry. Nothing there is removed unless you remove it.
- **A small key on prints and pictures.** The Print or picture dialog can add a boxed key that lists only what the page draws, in a word or two a row and without counts, sized to the chart's own text (never more than about 12% of the sheet). Place it automatically or at the left, right, top, bottom, or in a free corner of the chart, in small, medium or large; the chart is scaled after the key takes its room. A Genogram switch takes markers and relationship lines off the chart and the key. The dialog also offers more papers (A5, Letter, Legal, Tabloid), orientation, 150, 300 or 600 dpi and a white, paper or transparent background for pictures, and remembers your choices. Prints draw dashed adoption, foster, step and unmarried lines and the slashes of a divorce or separation as the screen does. See docs/PRINT-LEGEND.md. You can also save one page as an SVG (names and key as outlines, so it opens the same anywhere), choose a custom paper size and narrow, normal or wide margins, add an optional title block (family, people, date), and keep the key to the first of taped sheets. The key and the chart are placed as one centred block.
- **About Folkbranch.** The logo in the main bar is now a button. It opens a small card with the version, the headlines of this release from the changelog, links to the repository, the release notes and the website, the licence, and "Copy version info" for a bug report. It needs no network. On a phone the logo is back in the bottom bar.
- **Pages in the `@` popup.** Typing `@` in a page lists the person's pages under the people (icon, title and the pages above it, at most five, "keep typing" for the rest); choosing one puts in the same page link as `/Link to page`.
- **Pages inside the text.** In a page, `/Page` makes a new page inside it and puts it in the text; `/Link to page` puts in a link to any page of the person. A link shows the page's icon and its current title and opens it. Taking the link out of the text keeps the page. A page that is gone leaves a quiet "Page not found" line that the writer can remove; a reader sees nothing there. Older pages have no such links and open as before. A page with a link in it cannot be opened by an older version of the app (its text stays safe in the archive): take the links out first if you go back.
- **A menu for the open page.** The page's own `...` menu stands by its title and is the same as the one in the page list (rename, change icon, add a page inside, duplicate, move, delete). The page's icon stands in the title line and can be changed there.
- **Marks in the paragraph's menu.** "Mark as unverified" and "Add source…" (then "Edit source…" and "Remove source") are in the menu behind the paragraph's handle and in the `/` menu. The bar of marks at the foot of the page is gone; marked paragraphs look as they did.
- **One date format, chosen in Settings.** Chart cards, the card and its lists, pages, history, the map, print and the assistant's texts now write dates in one format: `23.08.1970`, `23/08/1970`, `08/23/1970`, `1970-08-23` or written out (`23 августа 1970`). Left on automatic it follows the language (Russian, Ukrainian, Polish and German: day.month.year; the Romance languages: day/month/year; English: `23 Aug 1970`). The owner picks the archive's format in **Settings → Archive**, and each person can pick their own in **Settings → Account**, each choice shown with a live sample. Years only, months, `~1895`, `<1900` and ranges are written the same way. What is stored never changes: files, exports and agents keep `YYYY-MM-DD`, and a date typed in your format (`08.08.1970`) is saved in that form; one that could be two days (`03/04/1970`) is asked about, never guessed.
- Agents can now change what the chart, a card's events, the places and the archives list show: edit or delete one event on a card (`update_fact`, `remove_fact`), delete a place (`delete_place`), keep the list of archives (`list_archives`, `add_archive`, `update_archive`, `delete_archive`, and an archive on a source), save and delete chart views and place or put back cards (`list_views`, `create_view`, `delete_view`, `set_card_position`, `reset_card_positions`), and put a card's markers and the archive's own marker kinds in order (`reorder_markers`, `reorder_marker_kinds`). The in-app assistant can also switch the chart's and the map's layers for the person it talks to (`set_chart_layers`, `set_map_layers`). Each change is one entry in the history and can be undone; `docs/AGENT-COVERAGE.md` lists everything a person can do on the screen against what an agent can do.

### Changed

- The loading mark turns smoothly while the page opens, whatever the page is busy with. It is drawn by the first bytes of the page, with its styles inline and nothing to wait for, and turns on the browser's own animation thread: a plain box with a fixed size that only rotates and fades, with the artwork inside it never redrawn. The page's code takes over the same element without restarting the turn, and the fade at the end begins exactly where the last turn ends, even if the page is busy then. Reduced motion, the retry screen and the demo pages use the same single set of styles.
- The card's Genogram tab is one list to scan: markers by category, then relationships, each under a heading that stays in sight with a small + beside it. Rows show the badge, the name, then the years and a one-line note (a tap opens all of it); a date marked as assumed gets a question mark. A relationship row shows the other person's face (a tap opens their card) and the line as the chart draws it. On a laptop the remove buttons appear when a row is pointed at or focused; under a finger they are always there. An empty section is one button that says what goes there, and the line under the name shows badges and a count without repeating the tab's name.
- The assistant button is now a spark and the word "AI" in the accent colour, with a slow sheen while it waits and a filled, pressed look while the assistant is open. The assistant panel opens above the bottom bar instead of beside it, so the button and the chart tools no longer move, and Esc closes it.
- Making your own marker on a card now offers what Settings does: search the icon library (in English or Russian) or upload your own picture, choose a colour, and see the badge as the chart will draw it; an own marker can also be edited from the picker.
- The relationship editor is shorter and its dates are easier: a year with − and + (a year) and « » (ten years), the arrow and Page Up/Down keys, an optional month and day, and "Unknown" or "Still going" to clear it; the stored text is the same (1897, 1897-04, 1897-04-09). The notice after a link is drawn no longer lays its buttons over its text at any width, person pickers show years only so the whole name fits, and the bar over a relationship line stays inside narrow windows.
- The history panel shows an icon for each kind of change, the details under the line, day headings, links to the cards and search when the list is long. Each row has small buttons: roll back this change, roll back only this person, and roll back to this point. Rolling back to a point is for the owner and asks first. A change that was rolled back is marked and can be brought back.
- The locate card on the map is as wide as the side rail and follows it.
- The legend opens from one button on the right rail, under the layers and in the same place on the chart and on the map, and closes with the same button; a layers switch hides the button. The chart's «Genogram markers» layer is now «Genogram» and also hides the relationship lines, their bar and their legend section.
- The chart keeps the person you edit in view, and `?p=` in the address centres the chart on that person.
- A marker badge on the chart now grows, in place, into the list of that person's markers when you point at it, focus it or tap it: each row shows the icon, name, years, note and category. The mouse is already over the list, so it no longer vanishes on the way to it. A long list scrolls inside, stays clear of the bars, the rail and the legend, and keeps the chart's zoom. A row opens the card's Genogram tab at that marker. On a phone a tap opens it; a tap elsewhere, Esc or its ✕ closes it. From the keyboard, Enter opens it and the arrow keys move through it.
- The settings dialog follows its own width: a list you step into on a phone, a rail of icons at medium widths and labelled sections when it is wide. The usage tiles wrap.
- A button that opens a panel or menu (chart layers, history, settings) now shows that it is open.
- The close, expand, collapse and full-screen buttons of every dialog, panel, popover and banner now look and behave the same: one size (larger on a phone), one shape, one icon weight, the same hover, pressed and keyboard-focus looks, and a name that is also the tooltip.
- The AI assistant has a button of its own: a filled "AI assistant" button at the left of the bottom row, with a star alone on a phone, instead of a tab in the top bar. It still shows only when the assistant is on and you may use it.
- While the archive, the map or a demo copy is getting ready, the Folkbranch mark turns in the middle of the screen instead of an empty page. The first opening in a browser shows it at once for one full turn; after that a load quicker than 0.4 s shows nothing, and the mark always stops at rest, never mid-turn. It also shows on the "updating" screen and beside the slow steps of restoring a copy and reading an import file. With reduced motion it stands still and fades.
- **You can turn the AI assistant off for yourself.** **Settings > My account > AI assistant** (on by default) hides the AI button, the chat, its shortcut (Ctrl+J) and its card in the feature guide on your screen only; nothing of it is loaded or asked of the server while it is off. Turn it back on from the same place, with no reload. The owner's AI settings stay editable and say that the assistant is hidden. MCP, the REST API and agents are not affected.
- **The About card is small, and the list of changes lives on the website.** The logo opens the app name and version, a **Check for updates** button and links to the website's changelog, install guide, privacy page and home. The button asks `folkbranch.com/version.json` only when you press it, with no cookies, no referrer and nothing about your archive; it says "You have the latest version", "Version X is available", "Offline" or "Couldn't check". Set `FOLKBRANCH_UPDATE_URL=` empty to hide it (always hidden in the demo). The release notes, build id, licence line and copy button are gone from the card. The website has the changelog in English and Russian, made from this file by `scripts/gen-landing-changelog.mjs`.
- **The top-bar button that opens the edit log is called History** in every language, not "What's new", so there is one "What's new": the website's.
- **A phone's bottom bar is one even row.** The logo is its first item, the same size as search, review, history and settings, not a stretched logo with a hole around it.
- Card fields and markers, relationship lines and card positions on the chart are saved through one outbox: kept on this device first, shown at once, sent in order and applied exactly once, retried by themselves (1, 2, 4, 8, 15 s, then every 30 s) and sent as soon as the network returns. If two people change different fields of one card, both stay; if they change the same field, the later one is kept and the person is told whose value it replaced, with Undo. See docs/ARCHITECTURE-SYNC.md.
- **Saving a page is safe when something goes wrong.** Text you type in a page is kept in this browser while it is unsaved, and is removed only after the server has confirmed exactly that text. A save that fails is tried again by itself, after 1, 2, 4, 8 and 15 seconds and then every 30, and at once when the network returns, the window is shown again or you press **Retry now**; a server that asks you to wait is obeyed. The page says what is happening ("Not saved yet, retrying…", then "Couldn't save" with buttons that copy the text as text, Markdown or JSON); a session that ended asks you to sign in again in another tab without leaving the page; a page that was deleted, too large or refused says so and keeps your text. Closing the card, switching to another page or leaving the tab does not drop anything: saving continues, and the tab sends what it has when it is hidden or closed (with a warning only for text that could not be sent). If text is found after a reload you are asked: restore it, compare it or discard it. If the page was changed in another window or by someone else, you choose between keeping yours, using theirs while yours is kept as a new page, or comparing the two; the other version stays in the history. Details and the tests: `docs/EDITOR-SAVE.md`.
- **Undo in the editor survives saving.** The editor is no longer rebuilt when the page is read again, so Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z work across saves, and an undo from the history or the Undo toast takes back the latest page edit exactly (one burst of typing is one history entry) and shows it in the open page, unless you have unsaved text there, which then asks.
- A blank new page is deleted when you leave it only while it is still blank: text put in it from another window is never deleted with it. Renaming a page in the list no longer makes the open editor write the old title back or fail with a conflict.
- The server refuses a malformed, oversized (8 MB) or accidentally empty page save (`422`/`413`; an agent that means to empty a page sends `intentional: true`), saves a page in one step, and treats the same save sent twice as one.
- **The window «Dates, places and archives» is now one view, «Family overview», with no tabs.** Four cards: Coming up (the next dates, a strip of twelve months, «Show all» by month with a search), The family at a glance (people, living, generations, a decade chart of births or deaths where a bar shows who is in it, longest life, surnames), Places (the most named, with «Open on the map» and «Manage places») and Sources and archives (with «Manage archives»). Editing places, merging twins, archives and the calendar file work as before, one step in, with a way back. Long lists are paged, so a thousand people stay quick, and every date follows the date format you chose.
- **The path to a page is a breadcrumb.** A page inside other pages shows every page on the way above its title, "Biography / Trip / Day 2", each one a link, the page itself last (not a link); on one line, names cut with an ellipsis (the full name on hover), and on a narrow screen the pages in the middle fold into "…", a menu of them.
- **The page title has one quiet focus sign**: a thin ring, no grey box and no thick pink frame. A page in the text, when selected or reached by the keyboard, has the same ring instead of the blue box.
- **The paragraph's marks are not in the `/` menu.** "Mark as unverified", "Add source…" and "Remove source" belong to the paragraph, not to a new piece of text: they are in the menu behind its drag handle and in the bar over selected text.
- **One set of icons, and no emoji.** Every icon in the app is a Lucide icon. A page's icon is a Lucide icon chosen from a searchable grid of about 200 suggestions for a family archive (or any of Lucide's icons by search, in your language or English), and a page with none shows a document icon. The warning, place and link marks that were emoji are drawn as icons too. The audit and the rules are in `docs/ICONS.md`.
- **One legend, not two.** The "?" legend in the bottom bar is gone. The legend on the right rail has two tabs: Lines & symbols (what the chart's marks and relationship lines mean, with the tips and keys) and Markers. It remembers its tab, closes with Escape, and on a phone opening it puts the person's card away.- **One set of icons, and no emoji.** Every icon in the app is a Lucide icon. A page's icon is a Lucide icon chosen from a searchable grid of about 200 suggestions for a family archive (or any of Lucide's icons by search, in your language or English), and a page with none shows a document icon. The warning, place and link marks that were emoji are drawn as icons too. The audit and the rules are in `docs/ICONS.md`.
- **The page editor draws its own menus with Lucide too.** The formatting toolbar, the block type list, the colour picker, the link bar, the side menu, the slash menu, the table handles and the empty picture, video, audio and file blocks used a second icon set of the editor's own; they now use the same Lucide icons, size and stroke as the rest of the app. The emoji picker that the editor offered on a colon is gone (the app has no emoji).
- **The plus and the drag handle at the left of a block sit on its first line.** On a heading they were too high; their place is now measured from the block's own line, for every kind of block and at every width, and on a phone they are 44 px targets.
- **A first page opens clean.** The tab opens on a page, with no "‹ Pages / Biography" over its title. The path above a page shows only where a nested page sits, and the way to the list of pages is one small button.
- **The pages inside a page sit under its title**, in one folding line of chips with a `+`; the ones the text does not carry come first. Nothing is drawn below the text but a quiet bar with the page before and the page after, always at the foot of the page area.
- **The `@` popup searches.** What you type after `@` narrows the list (words in any order, any case, another alphabet too), each row has the person's face, name and years, and it scrolls and works with the keyboard and on a phone.
- **A dragged page stays where you took it** and follows the pointer without flying in from the corner.
- **The page menu is never cut.** It is as wide as its longest line, and "Move to another page…" opens a list with a search; the page itself and the pages under it are left out, and the move can be undone from the history.
- **The page title is the largest text on the page**, above the headings in the text, and is no longer underlined; typing in it is shown by a soft tint.
- **Dates in markers and relationship lines are one compact row.** Each date is a single small field with year, month and day typed one after another in your date format (arrow keys step, a pasted date fills all three, a month and day are optional), with a "Still going" box for the end and a hint when the end is before the start. What is stored is unchanged.
- **No field looks underlined.** The line under a focused text and the red spellcheck squiggle in names, places and notes are gone: fields are tinted when pointed at and boxed with the focus ring in use. Spellcheck stays on in biographies, stories, entries and the assistant's message.
- **The assistant is a docked sidebar.** On a window 1000 px wide or more, the chat slides in from the left as a full-height column and pushes the whole app to the right: the top bar, chart, bottom bars, tool rail, cards, notices and dialogs are laid out in the part that is left, so the two stand side by side and the chat covers nothing. Drag its edge to resize it; the app always keeps at least 640 px. On narrower windows and phones the chat is a sheet over the app, as before.
- Short notices ("Relationship removed", "Import finished", the connection and unsaved-edits warnings) are now one notice that looks and behaves the same everywhere: the message wraps in a box of at most 26 rem and the buttons sit on their own row under it, the notice stands in the free gap between open panels and never covers one, Undo is a labelled button with an icon, and a separate ✕ marked "Dismiss" only closes it. Undo notices stay 8 seconds with a thin timer line, pause while you point at or focus them, stack up to three, and stay clear of the bottom bars.
- Every list row in the app is now one card from the UI kit: the hover fill covers the whole row, with its remove button inside it, the round icon badge is the same everywhere, and no row shows a tooltip that only repeats its text. Pointing at (or focusing, or pressing) a relationship in the card's Genogram tab lights that line and its two people on the chart and steps everything else back; a marker lights its badge on the person's card.
- **The Biography tab reads like a document.** A tidy tree of pages with one-line rows (long titles are cut with an ellipsis, long words never break the layout), a clear editor in a reading column, one pane on a folded card or phone and tree plus page side by side when expanded, and no sideways scrolling at 914 px or on a phone.
- A marker list now opens when you pause on a badge, not when you pass over it: about half a second (450 ms) after the pointer comes to rest, and not at all while the pointer is still sweeping across the chart. With a list already open, a neighbouring badge takes over after a quick 150 ms. Focus from the keyboard and a tap still open at once, and closing is as quick as before.
- **Dragging one person onto another opens a card.** It says what is already between them (the family link and any relationship lines), lets an editor add a parent, child, spouse or sibling link or a relationship line in one press, and every change has its Undo. The card stands in the free gap between open panels, above the bottom bar, wraps long text, works from the keyboard and closes with Esc.
- Side panels open faster. A person's card now shows its frame on the next frame after the click, even on a large archive: the chart, the bars and the card's content catch up a moment later instead of holding it back; History draws its first screenful at once and the rest in steps; Settings and tabs draw their frame before their content. The panel slides in a little quicker (0.16 s). On a large archive the card no longer freezes the page while the chart moves to the person: the chart keeps the zoom-level changes to every card, the glow of the person's family and the bars' published sizes until the move is over, takes the cards it leaves off the page in steps, and the legend no longer restyles the whole page when the card opens. The family glow of a large chart therefore appears when the move ends.

### Compatibility

- **Three additive migrations (0019 to 0021)** add the `marker_kinds` and `ties` tables and two columns (`persons.markers`, `marker_kinds.image` and `scope`). Nothing in an existing row changes: no person, page, photo or history entry is rewritten, so every archive made by a released version (0.1.0 to 1.9.0) opens as it was, with no markers and no relationship lines. Each migration runs once, after a copy of the database (`backups/before-migration-<time>/`).
- **Going back to an older version.** An older app opening the data folder ignores the new tables and columns and works as before; markers and relationship lines made after the update are not shown by it. A copy made by this version is refused by an older app ("from a newer version"); to go back, restore the copy made before the migration.
- **Other ways in.** Markers and lines written by an agent, the API, a GEDCOM file or a restored copy go through the same checks (privacy kinds, dates, who can see them); a file with markers or lines opens in an older app without them. Tested by `tests/migration-published-versions.test.ts` and `tests/migration-restore-published.test.ts` against archives made by every released version.
- Pages and the server exchange their version on every request (`X-Folkbranch-Client`, `X-Folkbranch-Server`); a page's write across incompatible versions is refused with `426` and kept by the page. Programs with a token are never refused by this, and the REST and MCP API are unchanged. Pages opened before this release are accepted as protocol 1.
- The browser's outbox records carry a schema number and are migrated forward when a new version opens them; a record that cannot be migrated is kept in Settings > Data and backups > Recovery, never dropped. The Docker entrypoint keeps the files of earlier builds on the volume (`.static-of-earlier-builds`, two weeks).
- The AI assistant switch is a per-person setting `assistantUi:<user id>` in the existing `settings` table (the same place as a person's own date format). No value means shown, so every existing archive and person keeps the assistant; there is no migration and nothing stored changes shape. An older version ignores the row. The archive-wide switch for the assistant (**Settings > AI > Assistant**) is unchanged.
- Shared page editing adds three tables (`sync_receipts`, `page_ydocs`, `page_yupdates`, migration 0023). The page itself stays BlockNote JSON in `pages.content`, written as before: older versions, exports, restores, agents and the API read and write it unchanged, and the shared state is rebuilt from it when missing. Nothing existing is changed or moved. A copy of the archive made while people type holds what they had typed.
- `FOLKBRANCH_COLLAB=off` turns shared editing off at once; pages then save as in the previous release (draft, retries, conflict choice). Switching back and forth loses nothing.
- The REST API, MCP tools and agent rules are unchanged. The new `/api/v1/sync/*` routes are for the app's own pages only (tokens and viewing links are refused).
- **Saving pages: nothing stored changed.** The page's text and history are stored as before. The local draft is kept only in the browser (`localStorage` key `page-draft:<page id>`, now with a time and a fingerprint; drafts of older versions are still read, dated from first sight and dropped after 30 days). The API gained two optional fields: `intentional` on `update_page` (`PATCH /pages/:id`) and `ifBlank` on `delete_page` (`DELETE /pages/:id?ifBlank=1`); older clients and tokens that send neither work as before, except that replacing a page that has text with an empty one is now refused unless `intentional` is true. Going back to an older version is fine: it ignores the new fields.
- **The overview window lost its tabs.** Nothing is stored for it: the old tabs «Dates», «Places» and «Archives» map to the overview, «Manage places» and «Manage archives»; the window itself can be opened at any of them (`section`: `dates`, `places`, `archives`). No data, API or setting changed, and going back to an older version only brings the tabs back.
- **A range of dates may not end before it starts (new edits only).** A marker or a relationship line whose end is before its start can no longer be saved: the editor shows "The end is before the start", turns Save or Add off until the dates are fixed, and the API and the assistant answer 400 with the same words. Dates are compared at the coarsest precision both have (year against a full date compares the years; equal is valid; a "~" is ignored; no end is "still going"; an unknown start with an end is valid). Data an older version saved with its end before its start, and files imported with such dates, load, show, export and import exactly as before and are never rewritten; such a record can still have its note or other fields changed, and only a change of its dates is checked. Nothing is migrated.
- **Page icons from every earlier version come over by themselves.** Pages made by any released version (0.1.0 to 1.9.0) stored an emoji as their icon. The first time this version opens such an archive (also after a restore of an old copy or an import), every page's icon becomes the Lucide icon it stands for (for example the book `📖` is `book-open`, the spool `🧵` is `spool`; an emoji with no counterpart becomes the document icon), as one step that is recorded in the archive and does nothing a second time. Before it, the server copies the database to `backups/before-migration-<time>/family.db`; the pages' text, order, nesting and owners are not touched, and an emoji inside a page's text stays. Over the API, MCP and the assistant an emoji is still accepted for `icon` and turned into a Lucide icon; no emoji is ever returned.
- **A person has one main page, and every other page is inside it.** Released versions let a person have several pages at the top level, next to the biography page. Now the first page of a person (by its place, then its id: the one the biography is written on) is their main page, and every page that was next to it at the top level is moved inside it, after the pages it already held and in the order they had. This is one step on the first start, recorded in the archive, with the database copied to `backups/before-migration-<time>/family.db` first (the same copy as the icons step); it changes only the parent and the place of those pages, never an id, title, icon, text, owner or time, and the pages under a moved page stay under it. A person with one top-level page, or none, is not touched. From then on, a page made or moved "to the top level" (the `+` of the list, the API and MCP without a parent, an import, a GEDCOM note, an old client, an undo of an old move, a merge of two cards) goes inside the main page, last; the main page is not deleted while the person has other pages. See `docs/MIGRATIONS.md`.
- **Going back to an older version** is fine for this change: it shows the moved pages nested inside the main page, as it shows any nested page, and nothing is lost. To get the old top-level pages back, restore the copy in `backups/before-migration-<time>/`.
- **Going back.** The data folder still opens in an older version, which shows the new icon's name as text where it drew an emoji; a copy made by this version is refused by an older app ("from a newer version"). To get the emoji back, restore the copy in `backups/before-migration-<time>/`.
- **How we keep it so.** `docs/MIGRATIONS.md` and archives made by every released version's own code (`tests/fixtures/archives/`) are tested on every change.

### Fixed

- **The bar over a relationship line stays put.** It goes away when you press anywhere else or open a person, and it no longer moves when you pass over other people. The plus button above a card sits as far from the portrait's middle as the other three.
- **The Settings window keeps one height** in every section; only its scroll bar changes.
- If the server's secret changes (for example a new `BETTER_AUTH_SECRET`), the saved AI keys are no longer wiped: the old list stays as it was, so putting the old secret back recovers it, and entering a key again keeps a copy aside first.
- The round plus buttons around a card sit exactly on the axes of the lines they belong to: the top one is no longer a few pixels left of the portrait's centre, and the side ones no longer drift when the portrait lifts on hover. The marker badge moves aside for them instead, so the two never touch at any zoom.
- A marker badge's list now opens every time the mouse rests on the badge, even after moving in and out or between people's badges, and closes within a fraction of a second when the mouse is over neither the badge nor the list (the person's portrait or name included). One small state machine decides this, replacing separate timers and a "do not reopen" guard that could stick. A tap or the keyboard keeps a list open until you tap elsewhere, press Escape or use its ✕.
- The card's row of tabs stops with the last tab at its edge instead of scrolling into empty space, fades only at an edge that has more, and no longer jumps when a tab is chosen: it moves only to show a tab that is cut off, and only as far as needed.
- The slashes on an ended union line can be clicked, and the union has a "No end" choice to clear the end.
- The assistant picker in Settings no longer shows an empty field when the current model is not in the list.
- **A restore or a replacing import is no longer undone by a page left open or offline.** Every page gets a new shared-editing epoch and the archive a new one for saved changes; text typed against the old archive is refused with a clear "restored" answer and kept in Settings → Recovery (with **Restore as a new page** and Export), and the page reads the restored text. See Upgrading: after a restore, reload open pages.
- **Live streams stay live behind Caddy.** The shipped `Caddyfile` and the one the installer writes no longer compress or buffer `/api/events` and the page-sharing streams; `pnpm smoke` checks it against your address, and `docs/SELF_HOSTING.md` says what nginx, Traefik and Cloudflare need.
- **A slow first start no longer gets the container killed.** The Docker health check waits 180 s, Fly 180 s, Railway 300 s before a failed probe counts; the app still answers nothing while it migrates.
- **One account cannot take every live place.** At most 6 live lines per account; a tab opened beyond that closes the account's oldest, which comes back after a pause.
- The two import cycles (`lib/sync`, `components/genogram`) are gone; the languages and open-state UI checks no longer count closed inert panels or removed buttons.
- **A restart is explained, and update notices are tidy on a phone.** While the server restarts or migrates after an update, open pages say in the sync indicator: "The server is updating or restarting. Your changes are saved on this device and will be sent when it is back." It shows only when the browser is online and the server has been unreachable (or answering 502, 503 or 504) for about 4 seconds, clears by itself, and the queued changes are sent when the server is back. A notice with no action button (the rollback notice) no longer leaves an empty row on a phone, and notice buttons are 44 px on touch screens.
- **"Show everyone" fits the whole chart.** The control used to stop at a readable zoom and leave part of the family off the screen. It now fits every card, centred in the free area (clear of the bars, the tool rail and the open card's panel), at any window width, and says so when a chart is too large even at the smallest zoom.
- **The card's tabs, the relatives list, the link card and the legend on a phone held sideways.** The person card's six tabs all fit in any language: when the card is narrow they break onto a second row instead of scrolling with one cut off. Every relative on the Family tab is one tidy two-line row of the same height (name over the years, the relationship and the remove button beside or below). The link card (what is between two people) fades at its foot while it scrolls. The legend stays under the top bar on a phone held sideways.

## 1.9.0 - 2026-12-01

Folkbranch 1.9.0 brings dated stories to the family map and introduces a public demo with an invented family.

### Highlights

- **Read the chronicle alongside the map.** Follow dated entries, routes and changing regions without losing your place on the timeline.
- **Write from the chronicle panel.** Owners can add and edit entries, choose who can see them and specify an end date when needed.
- **Try a temporary demo archive.** Explore a sample family in a copy that expires automatically.

### Upgrading

- Run the installer again, or pull the new Docker image and restart your existing container with its data volume.
- The chronicle adds a table automatically. Existing family data and photos stay in the archive.

### Security

- Updated the Windows process-launch dependency to a corrected version.

### Added
- **A chronicle on the map**: dated entries the owner can add and edit in one panel on desktop and mobile, or agents can write through the API (`PUT /api/v1/chronicle/<key>`). Entries can show places, routes, or changing zones on the map. Pick a start date and add an end date if needed. Off by default. Agent edits respect Review and can be undone; replacing or deleting an existing entry through the API requires its current `updatedAt` in `If-Match`.
- **Settings > Map** (owner only): turn on the history on the map (zones, routes and places agents drew under the family) and the chronicle (marks on the timeline and dated entries) separately, and choose who sees them. Both start off on a new archive; an archive where agents already wrote entries keeps showing them. Switched off, the map does not load them at all.
- **A public demo you can host.** With `FOLKBRANCH_DEMO=1` and the router in `demo/`, every visitor gets their own throwaway copy with an invented family, signed in with no sign-up, and the assistant works within limits; keys, accounts, mail, updates and restores are closed. Nothing changes on a normal install. See `docs/DEMO.md`.
- **A personal map layer** lets each viewer hide the chronicle on their own device without changing the archive's visibility settings.
- Chronicle entries can carry text in every language offered by the app.

### Fixed
- Family event captions stay visible while the map plays. Opening the chronicle keeps the timeline in place, and controls have room on narrow screens.
- The reconnect screen uses your chosen language, or your browser’s language if you have not chosen one.
- Chronicle access respects hidden people, restricted links and the text switch. Deleted people no longer make an entry disappear for its owner; merging people updates chronicle references. Damaged entries are contained, and map geometry loads without scanning every large shape.
- Chronicle text is limited to 64 KiB per entry to keep large lists manageable; existing larger entries remain readable and can be edited without increasing their text size.
- A standard person mention follows the card's name when that person is renamed or merged; custom wording stays as written, and undo restores the earlier name and text together.
- Screen readers can read the active chronicle's named zones, route stops and coordinates alongside the map.
- An unchanged chronicle list can be revalidated without retransmitting it; the cache tag is calculated from the response visible to the current reader.

## 1.8.0 - 2026-11-18

Folkbranch 1.8.0 lets you correct the family chart with your hands instead of deleting and re-entering people, makes the map tell the truth when you rewind it, and opens the app to more languages. The assistant does bulk edits in one step and can be pointed at any AI service you choose.

### Highlights

- **Fix a wrong link by dragging it.** Click a line on the chart and drag its end onto the right person: the wrong parent becomes the right one, one step in History, one Undo.
- **Change whose child someone is in one move.** Drag a child's handle onto a parent, or onto the dot between two parents, and the card says what will happen before you let go.
- **A chart that reads like a genogram.** Unmarried partners are dashed, a divorce has two slashes, a separation one, and adopted, foster and step children each have their own line, with a legend on the chart.
- **A map you can trust when you rewind.** Each traveller has one line, and a person's lines leave with their death year and come back when you turn the clock back. A new switch keeps the people who have died on the map, faded, where they lived.
- **Ask a relative for a story with a link** straight from their card, and hear what came back in place.
- **More languages.** Portuguese, French, German, Italian, Ukrainian and Polish arrive as a beta, and adding another is one file.
- **Your own AI provider.** Connect any OpenAI-compatible service from Settings > AI; the assistant uses fewer tokens and makes one call for a change to many people.
- **Safer for readers and agents.** Hidden living relatives stay hidden everywhere an agent or a reader can look, and mistakes in a request are explained in plain words.

### Upgrading

- Run the install command again (`curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh`), or `docker compose pull && docker compose up -d`. Your archive and photos stay where they are.
- One additive migration (how a union ended) runs by itself; the server copies the database first, and nothing needs to be configured.

### Fixed
- The assistant makes one `update_people` call for a change to many people, as its instructions say: the tool is now sent with every request, so a small model no longer writes one `update_person` call per person (and an undo restores them all at once).
- An assistant or an outside agent reading a person now sees how each union stands (together, separated, divorced or widowed), not only the dates: it could set the state but not read it.
- On the map a person's faint line no longer runs on to an empty place after their life ends: it leaves with them.
- On the chart, dropping a couple's dot on a child who had only one of them now adds the other parent (as mother or father by sex). Before, it did nothing and said the people were already linked. A child who has a parent outside the couple, or two parents already, is refused with a reason.
- The "Thinking" line under your first message no longer drops a few pixels a moment after it appears, and the answer starts in its place instead of jumping up.
- A brother or sister is no longer called a half-brother or half-sister when only one of them has a second parent on record: the missing parent may be the shared one.
- Settings > AI: the units on the usage cards ("this month", "tokens today") are no longer cut off by the card's edge, and the assistant's tokens for the day are said once.
- **Privacy for readers and agents.** A hidden person answers `get_people` exactly like an id that does not exist, and no overview, count or relative list for a reader says how many people are hidden; a reader's GEDCOM has no record, not even an unnamed one, for someone they may not see. Direction marks and control characters are removed from every text a write carries (a name could read backwards). History names the token, not an internal id. A mistyped key in a filter or a person's fields is refused by name instead of returning everyone; an empty year range is said.
- **Tools say what happened.** A read-only token that asks for a writing tool is told why; a wrong input is explained in a sentence before the exact issues; undoing twice says what was undone and what already is. Impossible calendar dates (31 February) are refused; `import_text` names a key it does not know (`div:`); `add_version` returns the id of the version it recorded; linking people already linked, or a person to themself, says so; place kinds written in English ("town") become the archive's own word.
- **Search and answers agree.** `search_people` forgives a typo in a name; `get_relatives`, `count_relatives` and the immediate family count the same relatives (an adopted child is not blood, a step-child is in the immediate family); `export_text` leaves the living out like the GEDCOM export; history names both ends of a link and shows real before and after.

### Added
- **People who have died** is a switch in the map's layers: on, a person stays on the map, faded, where they were last placed, with every move they made, so the dead are seen with where they lived. The **Follow** button says who it follows ("Follow Anna", or "Follow the family") and what it does when pointed at.
- **An existing link can be moved.** Click a line on the chart and a handle appears on each end; drag one onto another person to move that end there: the wrong parent becomes the right one, the wrong child the right one, a partner is replaced. It is one entry in History and one Undo. A child with two parents replaces the one of the same sex as the new person. The assistant and the API have `move_relation` for the same.
- **Change whose child someone is by dragging.** Drag the child's own handle (the plus above the card) onto a parent they already have and the other parent link goes: they are now that parent's only child, shown as one line. Drop it on the dot between two parents and the child becomes a child of both: the missing parent is added and any other parent link is removed, whatever its kind (a link that stays keeps its kind). Over a target the tooltip says what the drop will do ("Make a child of both", "Make a child of X only") and the card or the dot lights up; a toast says what changed, with Undo, and the whole change is one entry in History. Dropping a couple's dot on a child with a parent outside the couple now replaces that parent too, instead of refusing. While a link is being drawn, a couple's dot has a wider drop reach so a finger can hit it. The assistant and the API have `set_parents` (`POST /api/v1/relations/set-parents`, `{childId, parentIds: [a] | [a, b]}`).
- **Unions as in a genogram.** Unmarried partners have a dashed line (a marriage a solid one). A divorce is two slashes across the line, a separation one slash; a union ended by a death is not crossed out, since the death shows on the card. The state is set from the line's bar or the couple's card (**together, separated, divorced, widowed**); an older end date with no reason reads as a divorce. GEDCOM writes a divorce as `DIV` and a separation as an event of type Separation, and reads both.
- **Foster children** are a kind of link next to birth, adopted and step. Adopted, foster and step each have their own line style, and the legend, in all four languages, explains every mark. GEDCOM and Gramps files carry foster children both ways (`PEDI foster`).
- **Ask a relative to tell a story from the person's own card**: **Ask to tell by a link** in the Stories tab (and in the **Add a story** dialog) opens a small dialog with the person already filled in; name who is asked, press ready questions, and the link comes out with **Copy** and, on a phone, **Share**. The card then lists open links ("Waiting for a story from Nina, link valid until…") with **New link** and **Close**, and what came back waits there with the teller's name, to hear and accept or reject in place. Editors can make and close these links, not only the owner.

- **More languages are easy to add.** English is now the language the interface is written in and every other language, Russian included, is one file in `locales/`; a language is loaded only when someone reads in it, and one line in the language list plus its file adds a new one. The first wave (Portuguese, French, German, Italian, Ukrainian, Polish) is machine-translated and marked **beta** in the language picker until a native reader signs it off. Languages with more than two plural forms, names written surname first, a patronymic in the full name and a different word for a father's and a mother's brother are now possible; lists sort in the reader's own alphabet. How to add or fix a language: [docs/TRANSLATING.md](docs/TRANSLATING.md).

- **Add your own AI provider** from Settings > AI: any OpenAI-protocol service by its address (name, address, key, model, **Load models**, **Test**), listed beside the built-in ones as "your provider", switchable, editable and removable. The key is encrypted like the others and bound to its address (changing the address asks for it again; a restored copy or settings file can never point it elsewhere); the address must be https (http only for this computer or a home network), and never a metadata, link-local or the app's own address; redirects are not followed. It serves the assistant, with tokens counted and the price shown as unknown. See [docs/AI_AND_FORMATS.md](docs/AI_AND_FORMATS.md).

- **Agents can do what the screen does.** Over MCP and in the assistant: story links (`list_story_requests`, `create_story_request`, `revoke_story_request`), duplicate cards and merges (`find_duplicates`, `preview_merge`, `list_similar_places`, `merge_places`), point candidates for places (`get_place_suggestions`), taking changes back (`undo_person`, and `rollback_to` for the owner in the chat), and `view_photo` over MCP. A test fails when a route or operation has no tool and no reason. Merging two cards stays a person's own act. See [docs/AI_AND_FORMATS.md](docs/AI_AND_FORMATS.md).

- **Bulk work agents can trust.** The overview says which tools wait for review; the owner can let a trusted editor token apply bulk edits (not imports) at once; a draft lists the people in it. `delete_people` and `link_people` do many in one change with one undo, `update_people` reports every bad entry, `query_people` filters by surname, birth or death place and by what is missing, `find_gaps` by field and order, and `get_statistics` and `find_overlaps` answer "average age at death by generation" and "who lived in the same place at the same time". `create_person` can carry a spouse's union dates.
- The list of MCP tools is smaller: 36 KB instead of 45 KB with the new tools (limits are still enforced and said in words).

### Changed
- **Tidier lines on the family chart.** A couple now stands between its parents and its children, not under its parents only, so a child is no longer drawn far across the chart from its parents: on a generated 2,000-person family the average line is a fifteenth as far across, the gaps between rows stay level (one was 1,525 px tall) and the crossings fall from 252 to 0. A child a few pixels off the stem of its parents is moved into line, so the stem no longer takes a small jog with squeezed corners; where a neighbour stands in the way, it is pushed the few pixels along instead, which removes most of the remaining squeezed corners. A partner whose lines run mostly one way now stands on that side of the couple, which shortens lines and removes a few crossings.
- While the assistant works, the panel says what the step is about: the person whose card it reads (name and a small avatar that opens them on the chart), "12 of 40" for a long read, and the fact it is writing. The assistant can also read many cards in one call (`get_people`) and add one fact to many people (`add_fact_to_people`) with one confirmation and one undo.
- The assistant answers "how many relatives" in two round trips instead of five, with about a third of the tokens: a new `count_relatives` tool (also over MCP) returns counts by kind (blood, adopted, step, spouse, by marriage) and degree, with names only on request. A spouse of a blood relative is counted as a relative by marriage, never as a blood relative.
- Each answer from the assistant shows the time it came and how long it took ("14:32 · 12 s"); on a long answer, opening it shows the steps and tokens. It is kept with the conversation on this device. Older answers show nothing.
- Printing the chart as a picture or PDF starts with names shown for the owner. Before, the box **Hide living relatives** was ticked every time, so a family with many living people came out as a page of "Living relative". Tick the box to hide them before sending the file to anyone. Editors start with the box ticked as before, and readers never receive the names.
- A phrase a language has not translated yet shows in English everywhere, never in Russian.
- `pnpm i18n:check` (also in CI) replaces the old Spanish and Catalan table tests: it fails on a missing, unused or mismatched translation.
- A traveller on the map has one line: while a journey is under way the earlier one leaves the faint trail, and it returns when the clock turns back. Rewinding the time brings back and removes lines the same way as playing it forward, and a person's lines vanish with their death year and return with it.
- Settings > AI follows the same type sizes and control heights as the other pages: each row's name and hint are separate, hints wrap instead of being cut off, icon buttons have names, and the Russian wording says "services", "address" and "access key" instead of "providers", "URL" and "token".
- A spouse can be given how the union ended (divorced, separated, widowed) when created through an agent or the assistant; an impossible union date is refused, and adding a couple who are already married says so.
- The setup screen lists English first again.
- The first screen loads about 20 KB more script than 1.7.0 (373 KB, measured with the same tool as 353 KB for 1.7.0), because translations now load on demand through i18next.

## 1.7.0 - 2026-11-17

The family on a map, year by year. It began as [pull request #14](https://github.com/danarkhipov/Folkbranch/pull/14) by [@andratwiro](https://github.com/andratwiro): thank you. On top of it this release tells two villages of one name apart, suggests points for places that have none, imports Gramps files with their places, and guards the archive against several easy mistakes.

### Security
- A reader no longer sees the date or place of a marriage to someone hidden from them, nor which place record a hidden person was born or died in.

### Added
- **The map**: the family on a map, year by year. Press Play and people move between the places of their births, marriages, moves and deaths, or drag through the years, or step from one event to the next. Pick someone to see their whole life as a numbered route; press a town to see who lived there that year. Pick an ancestor and choose **Line to you** to follow the family's line down the generations to you. The map comes with the app, so nothing is asked of another server. ([#14](https://github.com/danarkhipov/Folkbranch/pull/14), by [@andratwiro](https://github.com/andratwiro))
- **Map layers**, one button in the corner with the zoom, as map apps have them: switches for people, event marks and routes, a switch for every past move, and check boxes for which kinds of place count (births, marriages, moves, work, deaths), so you can show only where people died, say. A dot on the button says something is switched off; **Reset** puts everything back. Remembered in this browser; in all four languages.
- On the map a move is a nearly straight line from one place to the next, bowed just enough that the way there and the way back stay apart. Each person keeps their last move as a faint line for a generation, or, chosen in the map's key, every past move builds up into the family's pattern; pointing at someone draws their whole route dark.
- **Tree or map** is a switch at the bottom of both views, with the current one marked; arrows move between them and Back returns to the previous view.
- A key on the map says what the faces, routes and dashed legs mean; on a phone the timeline and its choices fit one row.
- A list on the map of events it cannot show, and why: no place, no point, no year, a place that could be one of two, a year still to come or a death written before the birth.
- **Two villages of one name** are told apart. A card keeps which place record it means beside the text; when two records answer, the card offers a choice and the map waits instead of guessing. "Ivanovka, Tver Governorate", written as GEDCOM writes places, finds the right one. When a second place of a name is added, everyone already written with the first stays with it.
- **Similar places** are listed with a one-press **Merge** that joins their names and moves every person to the kept one, as one change you can undo.
- **Points for places that have none**: up to three towns suggested from a GeoNames extract that comes with the app, matched on your server in any spelling and by old names in their years. One press sets the point; nothing is set unasked and no place name leaves the server.
- GEDCOM files carry place points both ways: a file from Gramps, RootsMagic, Legacy, MacFamilyTree or webtrees gives its points to places that have none, and the export writes each point.
- **Gramps files** (`.gramps`, and Gramps XML saved as `.xml`) import directly: people, marriages, children, events with godparents and witnesses, notes and sources, and every place with what it is part of, its map point and its older names with their years. An event is written with the name its place had then. Review, merge and undo work as for GEDCOM.
- **History** says what each change did: which people were added, changed (old → new) or removed, and for an import how many came in new and how many were updated or replaced. An entry about the whole archive opens in place instead of opening a card. The owner can **roll back to this point**, taking back that change and every later one, and take back one person of an import alone.
- **Ctrl+Z** (⌘Z) takes back your last change, **Ctrl+Shift+Z** or **Ctrl+Y** brings it back. In a text field the keys stay the field's own.
- The interface speaks the viewer's language: invitations, sign-in and setup follow the browser, and each person can pick their own interface language in their account settings. The archive's language still sets the language of the data.
- The assistant's conversations stay after a reload, and earlier ones open again from **Past conversations**. They are kept in this browser only.
- **One list of AI keys** in Settings → AI: a key is added once, in place, checked with its service first, and the assistant and speech each pick a service and model from it. The owner can pick who answers in the assistant.
- **Who used what**: requests, tokens and minutes per person this month, and calls per MCP access token. Money is only what the provider stated for each request (OpenRouter does); where a provider states none, the request is counted and the price is shown as unknown, never guessed.
- **The chart as a picture**: the whole family, what the chart shows, or one person's ancestors, descendants or close family, as a sharp PNG to send or print, or as a PDF, with the Folkbranch mark and the family's name.
- Each AI, speech and face service says how it keeps data, with its source and the date it was read. The data page says where everything is kept and what happens with time.
- A spreadsheet with columns of where people lived and when becomes residence facts on their cards, and the preview names the places the map will not have yet.

### Changed
- Server messages read in the language the person chose in the app, then their browser's, then the archive's.
- Yandex is told in every request not to log it or train on it; speech through OpenRouter asks for providers that do not collect data, as the assistant already did.
- The full archive copy no longer carries keys to AI services, sign-in methods or cloud speech and faces: after a restore they are added again.
- An API error from a malformed request is now a sentence in `error`; the details stay in `issues` (without the rejected input).
- The assistant says it is thinking as soon as a message is sent and whenever it is quiet between steps, with the seconds. Its steps read as one quiet line between its sentences ("Searching people · Reading a card") that opens to the list, and it says what it is about to change before each edit.
- A card glows for a moment where a change lands, whoever made it, the assistant included.
- Hovering a person, the glow runs down their line a generation at a time.
- The folded top bar is one small control with the logo and an arrow.
- A child added from the mother's card takes the father's surname, or the mother's in the child's own form (Petrova's son is Petrov), and "Oleg Petrovich" typed without a surname is a name and a patronymic.
- Under a date the card says at once when it cannot be right: a year still to come (with the century-back fix in one press), a death before the birth, an event before birth or long after death, a day no calendar has (31.02.1950), or no year at all.
- A coordinate pair pasted into the latitude field fills both fields; while typing, nothing is split early. A point in the sea or off the globe is refused, and a renamed place keeps its old name.
- The assistant warns when a place it writes is unknown, has no point or could be one of two.

### Fixed
- **Replace the tree** asks once more and says how many people will go.
- A parent, child or partner link taken away by its small cross leaves a note to give it back, and the cross says whose link it is.
- Edits still waiting for the server are counted on screen, and closing the tab asks first instead of losing them.
- Signing out of an account that came by invitation, with no email or account linked, warns that coming back will need a new link.
- Merging two cards keeps the place a birth, death or marriage was linked to; merging a place into one that sat inside it no longer leaves it under a place that is gone; a card linked to a deleted place waits for a choice instead of moving to a namesake.

### Updating from 1.6.0
Nothing to do. The database gains a few columns for place links on its first start; 1.6.0 still opens it if you go back. The assistant's key and a speech setup that used it move into the new list of keys by themselves, the old copy is kept so going back to 1.6.0 still works, and this month's transcription minutes still count toward the monthly limit. Spending recorded by 1.6.0 mixed stated prices and estimates, so it is not carried over as money.

## 1.6.0 - 2026-11-16

### Added
- **Update now**: on an install without Docker, one button updates the app. It saves and checks a copy of the database first, runs the installer of the new release, and the page comes back by itself; other installs are shown their one command or step. A dot on Settings says a new version is out.
- The owner sees on **Getting started** in Settings when a newer release is out, with a link to what changed and how to update. The server asks GitHub at most twice a day and sends nothing about the archive; `FOLKBRANCH_UPDATE_CHECK=off` turns it off.
- Spanish and Catalan as archive languages, in Settings → General and on the first screen. A word not yet translated shows in English, never in Russian. Dates such as "12 de marzo de 1890" and "5 d'abril de 1931" are read in search, birthdays and GEDCOM export, a search finds García as Garcia and understands "la esposa de Iván" and "la dona de l'Ivan", and the assistant and speech recognition take the archive's language. The fictional demo family is in English for both for now.
- **Settings → AI and models**: one screen that shows what is connected (the assistant, cloud transcription, faces and voice on the device, stories by link), and one settings file for all of it. Download it, or load it into another archive: it holds no keys, says what it applied and what it could not and why.
- `OWNER_EMAIL` in the server's environment puts the owner's address on their account, so "Sign in with Google" opens it with no link to open first. No other Google account gets in.
- A check that no commit names an AI assistant as author or co-author: a `commit-msg` and a `pre-push` hook in `.githooks`, and a CI job.

### Changed
- A child with one parent on record is no longer called a stepchild of that parent's partner, since the partner may be the other parent: the chart says "husband's son" or "father's wife" instead. With the other parent on record as someone else, "stepson" and "stepfather" stay.
- The check asks for a second parent when a brother or sister through the same parent has both on record.
- In an English archive the years of a living person end in "now" on the server too (search, exports, the sheet), as on the screen.
- Long relation labels on the chart wrap onto up to three lines within the card instead of running into the neighbours, and show whole under the cursor; the chart rows are a little taller for it.
- A new archive opens straight on the chart with its first actions; what to set up next stays in Settings instead of a window over the first screen.
- The connection check every 15 seconds runs only while the live line to the server is down.
- `OWNER_EMAIL` sets the owner's address only over a stand-in or its own earlier value, so an address the owner chose in the app stays.

### Fixed
- Updating from 1.5.1 or older with the install command while a page of the app is open: the old version did not stop, the new one landed beside it, and the app was down once the page closed. The installer now ends a version that has not stopped in 30 seconds before it swaps the program.
- Stopping or updating the app no longer hangs while a page is open: the server closes its live lines when told to stop, and the launcher ends a server that has not stopped within 10 seconds. Before, an update with a page open could swap the program under a server that was still running, and the app stayed down afterwards.
- An agent's draft accepted after someone changed the same field no longer writes over that change: the draft waits with the reason, and facts and tags from both are kept.
- English labels: the button that rejects a face guess reads "No", the card picker "Choose a card", and the assistant's hint names its button as it is.
- Dependencies with known vulnerabilities: nodemailer 10.5 and a newer esbuild for drizzle-kit.

## 1.5.1 - 2026-11-09

The archives for installing without Docker now build and start on every system. Versions 1.2.0 to 1.5.0 came out without the archives for macOS and Windows; this is the first release that has all of them.

### Fixed
- The install command no longer hangs on macOS when the shell ignores a closed pipe, as on a build server: the random setup code is read from a finite piece of data.
- The archive for Windows builds: a newer `node-gyp` finds Visual Studio, and the packages are laid out flat, so the picture library finds its DLLs and the archive holds no links back into the build folder.
- The release workflow can be run by hand to build and try the archives on all five systems without publishing anything.

## 1.5.0 - 2026-11-09

The assistant's models are tested, cheap and kept current: a model the provider takes away is replaced by itself. The owner can pay for cloud speech so that everyone can dictate. A guide shows new people what the app does.

### Added
- A guide to what the app can do, shown to a new person on the first visit and kept under the settings' tips: short cards for the chart, the assistant, stories, voice, faces and the rest.
- Cloud speech: the owner connects a speech service once (OpenRouter, Groq, OpenAI, Mistral, SiliconFlow or a server of their own) and pays for it. Every editor then dictates and transcribes recordings through the server, which keeps the key and keeps no recording. A monthly limit of minutes protects the wallet.
- Stronger speech models on the device for English (Whisper small and turbo), beside GigaAM for Russian.
- Each AI service is marked by how it is paid for (free or paid) and what happens to what you send, and a service we did not test is marked as not tested.
- Models are recommended only where we tested them: 97 scenarios on an invented family, GPT-6 Luna by default, and only cheap and recent models offered. The results are in `docs/MODEL_BENCHMARK.md`.
- The owner can leave the model on automatic: the newest model of a tested line that the provider lists is used, never an older one than the one tested.
- A model the provider took away is replaced by another of the same line, or a tested one of the service. OpenRouter gets backup models, and speech services fall back to their other models.
- `docs/RELEASING.md`: how a version is chosen and a release is cut, and a test that the version and the changelog agree.

### Changed
- A model is described in one plain sentence.

### Removed
- The old Qwen 3.6 model from the Cloud.ru list.

### Fixed
- DeepSeek and Kimi, used directly, no longer refuse a long conversation: their reasoning is sent back with the tool results.
- A GEDCOM with a repeated or missing record id no longer stops the import, and one odd entry in a provider's list of models no longer empties the list.
- A request a provider refuses is written to the server log with its cause, and the person is told that the provider may have changed its API.
- The map falls back to a second free tile server, the engine and model files to a second mirror, and the browser's cache of app files stops growing with every release.

## 1.4.0 - 2026-11-08

Sign in with Yandex ID, VK ID, Telegram, Google or a code by mail; assistant providers in Russia and China; load a tree together with its photos, by merging or replacing; a clearer chart with menus.

### Added
- The model list is read from the provider itself, newest first, with a mark for models that see pictures (OpenRouter, Anthropic and Moonshot say so). A model that cannot see is not offered the scan-reading tool, and the owner is told.
- Assistant providers in Russia and China: Yandex AI Studio, Cloud.ru (GigaChat, Qwen and others), DeepSeek and Moonshot (Kimi), chosen in the same list by region.
- Ways to sign in besides a link, each switched on by the owner under **Settings → Ways to sign in** with its steps, the return address and a check before saving: Yandex ID, VK ID (also Mail.ru and Odnoklassniki accounts), Telegram, Google, and a six-digit code by mail. Relatives link the ones they like under **My account** and add their own email there. Keys typed in the app are kept encrypted; server variables still win. See `docs/SIGN_IN.md`.
- Load a tree file in one of three ways: add to the family, merge with the people already there (the same person is found by name and dates and nothing is doubled), or replace everything. The dialog says beforehand how many people would be added, matched and linked.
- Load a tree together with its photos and files: drop them in one go, and each picture is attached to the people it belongs to, by the file's own links, by the person's id in its name, or by name.
- A right-click menu on the chart. On a person: open, add a parent, a spouse or a child, delete. On an empty place: add a person there, load a file, search, show everyone, flip the chart, delete the whole chart. A person added from the menu stands where it was pressed.
- An empty chart offers to load a tree file, beside the first person.
- Hovering a person lights their whole line outward, ancestors and descendants. A press on the chart closes open menus.
- A living person's dates read `1950 –`, open at the end, not as a finished life.
- While a new version is put in place, the page waits and reopens by itself instead of showing an error.

### Changed
- The chart's rows follow birth years, so relatives of one age stand level. Lines keep clear of each other and each branch keeps to one stretch of its row.
- The family overview, places, checks and search follow the part of the family chosen under **Who to show**, and say so.

### Fixed
- A GEDCOM event, source or page written over several lines is read whole.
- A long name on the chart is cut after three lines, so it cannot run into the lines and rows below.
- A small disk with room to spare is no longer reported as full.
- Cloud.ru models are read from its own list, with what each can do: tools, pictures and prices in roubles.

## 1.3.0 - 2026-11-08

The family's records: places, archives and the people at an event, a calendar of family days, a fan of ancestors, private people and stories, a printed page, and a safer sign-out.

### Security
- Signing out empties the browser's cache of photos and removes text never sent and face prints, so the next person at a shared computer finds nothing. It asks first when there is unsent text. Photos are no longer kept for a year without asking the server: a copy left by someone else's session opens only for those allowed to see it.
- Text kept in the browser while offline is offered back only to the account that typed it.

### Added
- A map of the family's places under **Dates, places and archives**, and each life's places in order under **Life in order**. The map comes from OpenStreetMap, so each device allows it once before the first picture is fetched; names and dates never go there.
- The assistant looks at photos and scans already in the archive, a picture or a PDF, and reads them, handwriting included, then proposes what they show with the document as the source.
- The assistant and agents add and change places: what a place was part of, its old names and its point on a map, each change waiting for review from a token.
- The assistant shows a person's ancestors, descendants or close family on the chart when asked.
- Places as records, under **Dates, places and archives**: what a place was part of, its old names and when they held, and where it is on a map. Search finds people by an old name too.
- Archives as records with an address and a site, chosen for each source. A source also keeps its record number, the date of the document and a transcription.
- People at an event, each with a role: godparent, witness, priest. Those with a card link to it, and readers see no one hidden.
- Fields of their own for military service (unit, rank), looks, a wound, captivity, an award and a membership. New kinds of fact: estate, title, languages.
- "No children" and "never married" on a person's family, so the check stops asking.
- Addresses and phones of living relatives, seen only by editors: never by readers, guests, agents, the file for relatives or GEDCOM.
- Keep a person who died, or a single story, from readers, guests and read-only agents, as the living are kept. GEDCOM carries the mark both ways.
- Ask for a story with up to five questions, from a ready list or your own. The relative picks one before each recording, and it names what they send.
- The server copies the database by itself each day and keeps the last seven. **Settings → Data and backups** says when it last did, and can copy now.
- Print a person, or keep them as a PDF: life in order, family, facts, biography, stories and sources.
- A calendar file of the family's days for a phone or computer, from **Dates and numbers**.
- Moving from Gramps and webtrees, checked on files written their way: baptism and other events, the surname from birth, periods of residence, godparents, private marks and the archive a source is kept in now come across. See `docs/MOVING.md`.
- **Dates and numbers** on the chart's toolbar: birthdays and anniversaries of the next two months, and the family in numbers.
- An **ancestor fan** for any person: the whole line in one picture, under **Who to show**.
- **Life in order** in a person's details: birth, marriage, children, facts and death, read from what is already written.
- A page of its own when there is no connection, and a page for a link that leads nowhere, in place of the browser's own.

### Changed
- On a phone, settings open as a list, one section at a time; the bottom bar no longer runs its labels together.
- A person's card: details come first, the bin and the history moved to a menu, and an empty field no longer offers a source.
- Clearer words in the settings: no MCP or "smart functions" in the names, the full copy comes first, and a failed action says so and stays until read.
- The first screen loads less: search and adding a relative come when first used.

### Fixed
- One fact changed on two devices at once: the second is now told, as for a single field, instead of one edit silently replacing the other. A fact one device changed is no longer removed by the other.

## 1.2.0 - 2026-11-07

Install on any computer without Docker, talk to the assistant, find familiar faces across all photos, and ask a relative for a story by a link.

### Security
- A restored copy can no longer point a file name outside the media folder.
- Readers no longer see the names of deleted people in the history.
- The assistant always asks before marking anyone as dead, since that shows them to readers.
- A sign-in on this computer refuses what arrived through a tunnel or proxy.

### Added
- `--server` installs on any Linux server in one command, with no Docker and no domain: HTTPS by itself, a service that starts with the server, and nothing reachable from the internet running as root.
- An installer for Windows, `install.ps1`, checked when a release is built. Not proven yet: Docker remains the sure way there.
- `./folkbranch share` gives an install on your own computer an address on the internet for a while, so a relative can open a link. It asks first, and `./folkbranch share stop` closes it.
- `npx folkbranch` installs the app on the first run and opens it after that.
- Ask a relative for a story by a link: they open it on a phone, press one big button and talk, with no account and without seeing the archive. The recording waits for your review.
- Bring in a research case from the ex-ussr-kinship-research skill: pick its folder under **Settings → Files**, or an agent uses `import_kinship_case`. Candidates stay separate cards, unproved relations stay notes off the chart, and every status and source stays with what it describes. Bringing in the same case again only adds what is new to its cards.
- A plugin for Claude Code: `/plugin marketplace add danarkhipov/folkbranch`, then `/plugin install folkbranch@folkbranch`.
- `./folkbranch open` opens the app in the browser, signed in, and starts it if it was stopped. The first install without Docker opens the browser by itself.
- A file for relatives: one button under **Settings → Users and access** makes a single HTML file with the chart, cards and photos. It opens with no server, account or internet, and the living stay hidden.
- **Smart features**, switched on separately on each device under **Settings → Smart features**, and off by default apart from finding faces: suggesting who is in a photo from faces already tagged, and turning a recorded story into text in the browser. Photos and voice stay on the device; only the models are downloaded.
- Under **Check → Faces**: look through all photos for familiar faces, and set portraits for people who have none.
- Speak to the assistant instead of typing, with the words recognised on the device.
- Models download only when you press the button, in the settings or where a feature needs them, and can be removed again.
- Choose between models under **Settings → Smart features**: light, accurate or maximum for finding faces, and GigaAM or Whisper for speech.
- Faces are found with YuNet and compared with SFace, which handle old group photos far better than the earlier models. Finding and comparing runs away from the page.
- Install without Docker, on macOS and Linux. One command picks the lightest way: 23 MB if the computer has Node 24, about 48 MB with Node inside the folder. `--docker` and `--domain` still use Docker.
- `./folkbranch start`, `stop`, `restart`, `status` and `logs` for an install without Docker. It restarts itself after a crash and a restore.
- Hide all the panels: the bar narrows to a square around its logo, with its edge showing behind.
- The chart works from the keyboard: arrows through the family, + − 0 to zoom, a skip link, the list of keys under How to read the chart, and focus that returns when a panel closes. Screen readers hear the relation on each card.
- A History tab in each person's card: who changed what and when, what it was before, and a button to roll it back. The card says so when someone else changed it lately.
- Search looks through everything written about a person: dates in any form, places, facts, sources, biographies, stories and photo captions. It takes other word forms, nicknames, Latin letters, the wrong keyboard, typos and questions like "Ivan's wife", shows what it found in the results, and marks it in the card.

### Changed
- Settings are grouped and each screen says what it is for. View links have their own screen, the first screen links to the others instead of repeating their forms.
- One kit for the whole interface in `components/ui`: a styled dropdown instead of the browser's, one text field, copy buttons, switches. A test stops new copies.
- Every button with a `title` shows a designed hint, and the main ones say what they do.
- The history says who changed what, with the old and new value, and has a visible Roll back button on each entry.
- Review is its own panel: edits to approve, cards to fill in and similar people. The history shows only history.
- The AI assistant comes first in the top bar, with a clearer icon.
- Who to show on the chart: choose the person right in the menu, with one line on what each choice means.
- A key's name is no longer cut to one letter. Revoking a key asks first, and a new key lasts a year unless you choose otherwise.

### Removed
- The Relationship panel in the top bar.

### Fixed
- The install command run through `curl | sh` stopped before printing the setup link.

## 1.1.0 - 2026-11-06

### Added
- A logo in the app, a favicon, icons for phones and for installing the app, and a web app manifest.
- Language by browser on the first screen, with a choice there and under **Settings → Archive**.
- An English demo family, so a new English archive starts with English names and text.
- Tests that catch any interface word without an English translation.

### Changed
- **Folkbranch is the project's name.** The repository, image, install folder, agent name, key variable (`FOLKBRANCH_TOKEN`) and command (`./folkbranch`) all use it.
- English is the main language, of the interface and of the documentation.
- New tokens start with `fb_`. Tokens already issued keep working.
- Clearer wording across the English interface.
- Container actions and pinned workflows are up to date. Node stays on its long-term release.

### Fixed
- The top bar folds up in a narrow window when no card is open, instead of running off the edge.
- The button that revokes an agent's token now says Revoke, not Undo.
- On a read-only card, a label stays beside its value when the next cell is empty.
- The assistant shows the server's own words in English too, such as when its daily limit is used up.

## 1.0.0 - 2026-11-05

First public release.

### Added
- A first-run guide that says what is set up and what is missing, with logos of the services it connects to.
- Install in one command from a ready image, and one command to connect Claude Code or Codex over MCP.
- A skill any agent can follow to install the app on a computer or a server.

## 0.9.0 - 2026-11-05

### Added
- Merge two cards of one person: every value survives as a version, and one undo restores both.
- A copy of the database before every migration.

### Fixed
- The person's card holds up under long names, huge families and no data at all.

## 0.8.0 - 2026-11-05

### Added
- Stories with a voice, recorded in the browser or from a file, kept apart from facts.
- Readers can suggest corrections for review.
- A link that lets anyone view the family without an account.

## 0.7.0 - 2026-11-05

### Added
- Print the chart to PDF on one sheet or across several.
- Show ancestors, descendants or closest family, fold branches, save views, and place cards by hand.

## 0.6.0 - 2026-11-05

### Added
- Download the whole archive as one checked file, and restore it on a clean install.
- A list of what is left to check, and people marked on photos without a card.

## 0.5.0 - 2026-11-05

### Added
- Several people and agents can work at once without losing each other's edits.

### Changed
- A chart layout that crosses fewer lines and draws only what is in view, with one readable type scale.

## 0.4.0 - 2026-11-04

### Added
- A built-in AI assistant on your own key, from several providers, with the same permissions as the person using it.
- Protection against prompt injection, and a checked tool for every action.

## 0.3.0 - 2026-11-04

### Added
- One-command install with Docker and automatic HTTPS, a protected first setup, and expiring tokens.

## 0.2.0 - 2026-11-04

### Added
- Versions of a date, place or name, each with its source and status.
- Structured sources, and import from Excel, CSV, JSON and plain text.

## 0.1.0 - 2026-11-04

### Added
- The family chart, and a page with photos for every relative.
- GEDCOM, MCP and tokens with changes reviewed by a person, and full history with undo.
