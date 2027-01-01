# Who may do what

This page is made from the table in [lib/access/policy.ts](../lib/access/policy.ts) by `pnpm access:doc`: change the table, not this page. The server, the assistant, the review queue and the buttons on the screens read the same table.

There are three roles. A **reader** sees the family without its living members and without what is kept private, and may suggest corrections. An **editor** sees everyone, changes the archive, and accepts or rejects what others suggest. The **owner** also decides who has access and runs the server. Nobody can give one editor other rights than another.

Someone may come in by another door, which never gives more than the role:

- a **link for viewing** shows what a reader sees, or one branch of it, and changes nothing;
- the **assistant** in the app has the role of the person talking to it, and asks before it changes anything, except for a few ordinary edits that person lets through (see the table);
- a **token** for a program is a reader or an editor, never the owner. The owner chooses whether its edits wait for review, apply at once, or apply at once together with deleting and changing many at once (**trusted**);
- a **story link** takes a recording, and nothing else.

What this page does not say: which people and details are left out of an answer. That is the same for everyone who sees as a reader, and what a model is given is narrower still ([PRIVACY.md](PRIVACY.md), [AGENT_GUIDE.md](AGENT_GUIDE.md#privacy)). A few refusals depend on what is in the archive: the last owner stays an owner, a token undoes only its own changes, and a saved view behind a working link is widened by the owner alone.

## What each kind of action means for a program

| Kind | What it is | The assistant | Token, edits reviewed | Token, edits at once | Token, trusted |
|---|---|---|---|---|---|
| `read` | changes nothing in the archive | yes | yes | yes | yes |
| `send` | changes nothing, but hands something to a service outside | asks first | yes | yes | yes |
| `write` | an ordinary edit | asks first; or lets three in a conversation through, if the person said so | waits for review | yes | yes |
| `undo` | takes changes back | asks first | yes | yes | yes |
| `danger` | deletes, or changes many at once | asks first | waits for review | waits for review | yes |
| `import` | brings in a whole file | asks first | waits for review | waits for review | waits for review |
| `admin` | the owner’s own matters | asks first | – | – | – |

## Every action

“Yes” for a program means: when its role is one of those under **People**.

| Action | People | By a link | The assistant | Token, edits reviewed | Token, edits at once | Token, trusted | In the code |
|---|---|---|---|---|---|---|---|
| See the family: the chart, cards, pages, photos, places, the map and the chronicle | everyone with an account | yes | yes | yes | yes | yes | `tree.read` |
| Look over the whole archive: gaps, all photos, statistics, the text and GEDCOM exports, the guide | everyone with an account | – | yes | yes | yes | yes | `archive.survey` |
| Read the history of changes | everyone with an account | – | yes | yes | yes | yes | `history.read` |
| Read and hear the stories people told | everyone with an account | yes | – | – | – | – | `story.read` |
| See the chart in the look the owner chose | everyone with an account | yes | – | – | – | – | `chart.look` |
| Put a photo or a scan before a model, which sends the picture to its provider | – | – | asks first | yes | yes | yes | `photo.look` |
| See what editors work with: possible duplicates, what a merge or an import would do, open story links | editors, the owner | – | yes | yes | yes | yes | `editors.read` |
| Follow one’s own suggestions and drafts | everyone with an account | – | – | yes | yes | yes | `draft.own` |
| Use the app’s own screen: what it shows, personal choices, staying in step with the server | everyone with an account | – | yes | – | – | – | `app.use` |
| Add people and change their cards: facts, sources, versions | editors, the owner | – | asks first | waits for review | yes | yes | `person.edit` |
| Take a fact, a source, a version or a label off a card, also by an edit that leaves one out | editors, the owner | – | asks first | waits for review | waits for review | yes | `person.delete_part` |
| Delete a person | editors, the owner | – | asks first | waits for review | waits for review | yes | `person.delete` |
| Change, link or delete many people at once | editors, the owner | – | asks first | waits for review | waits for review | yes | `people.edit` |
| Merge two cards of one person, or say they are two people | editors, the owner | – | – | – | – | – | `person.merge` |
| Link relatives and change a link | editors, the owner | – | asks first | waits for review | yes | yes | `relation.edit` |
| Remove a link between relatives, or move it to someone else | editors, the owner | – | asks first | waits for review | waits for review | yes | `relation.delete` |
| Work on the genogram: markers, relationship lines, the archive’s own kinds | editors, the owner | – | asks first | waits for review | yes | yes | `genogram.edit` |
| Remove a marker, a relationship line or a kind of marker, or draw a line between other people | editors, the owner | – | asks first | waits for review | waits for review | yes | `genogram.delete` |
| Write pages | editors, the owner | – | asks first | waits for review | yes | yes | `page.edit` |
| Delete a page, or most of its text | editors, the owner | – | asks first | waits for review | waits for review | yes | `page.delete` |
| Add photos and files, sign them, mark who is on them, choose portraits | editors, the owner | – | asks first | waits for review | yes | yes | `photo.edit` |
| Delete a photo, or a mark of who is on it | editors, the owner | – | asks first | waits for review | waits for review | yes | `photo.delete` |
| Add and change places, and the archives sources are kept in | editors, the owner | – | asks first | waits for review | yes | yes | `place.edit` |
| Delete a place, one of its names or an archive, or merge two places | editors, the owner | – | asks first | waits for review | waits for review | yes | `place.delete` |
| Save views of the chart and place cards by hand | editors, the owner | – | asks first | waits for review | yes | yes | `view.edit` |
| Delete a saved view, or put back all cards placed by hand | editors, the owner | – | asks first | waits for review | waits for review | yes | `view.delete` |
| Write entries of the chronicle | editors, the owner | – | asks first | waits for review | yes | yes | `chronicle.edit` |
| Delete an entry of the chronicle, or a part of one | editors, the owner | – | asks first | waits for review | waits for review | yes | `chronicle.delete` |
| Edit the chronicle in its window on the map | the owner | – | – | – | – | – | `chronicle.form` |
| See and change how to reach a living relative | editors, the owner | – | – | – | – | – | `contact.edit` |
| Change a story | editors, the owner | – | – | – | – | – | `story.edit` |
| Delete a story | editors, the owner | – | – | – | – | – | `story.delete` |
| Undo a change; a token, only its own, and what would delete again waits for a person | editors, the owner | – | asks first | yes | yes | yes | `history.undo` |
| Take back a change and everything after it | the owner | – | asks first | – | – | – | `history.rollback` |
| Tell a story | everyone with an account; a reader’s waits for review | by a story link; waits for review | – | – | – | – | `story.tell` |
| Suggest a correction (a reader does; whoever may edit makes the change) | everyone with an account; a reader’s waits for review | – | – | – | – | – | `correction.suggest` |
| Make a link that asks a relative for a story | editors, the owner | – | asks first | – | – | – | `story.ask` |
| Close such a link | editors, the owner | – | asks first | waits for review | waits for review | yes | `story.unask` |
| Accept or reject what waits for review | editors, the owner | – | – | – | – | – | `draft.review` |
| Import people from text, GEDCOM or a research case | editors, the owner | – | asks first | waits for review | waits for review | waits for review | `tree.import` |
| Replace the whole tree with a file | the owner | – | – | – | – | – | `tree.replace` |
| Talk to the assistant, where the owner turned it on, and give it files | everyone with an account | – | yes | – | – | – | `assistant.use` |
| Keep, read and delete one’s own conversations with the assistant: nobody reads another’s | everyone with an account | – | – | – | – | – | `chat.own` |
| Keep a file from the chat in the archive | – | – | asks first | – | – | – | `attachment.save` |
| Import a GEDCOM file from the chat | – | – | asks first | – | – | – | `attachment.import` |
| Send a recording or a photo to the speech or face service the owner chose | editors, the owner | – | – | – | – | – | `cloud.use` |
| Say which card is one’s own | editors, the owner | – | – | – | – | – | `card.claim` |
| See who has access and which invitations are open | the owner | – | yes | – | – | – | `access.read` |
| Invite people and change their roles | the owner | – | asks first | – | – | – | `access.grant` |
| Sign someone out on all their devices | the owner | – | – | – | – | – | `access.signout` |
| Close someone’s access | the owner | – | – | – | – | – | `access.remove` |
| Make, trust and revoke API tokens | the owner | – | – | – | – | – | `token.manage` |
| Make and close links for viewing | the owner | – | – | – | – | – | `link.manage` |
| Choose what readers see: the chronicle and markers of identity | the owner | – | – | – | – | – | `visibility.edit` |
| Change the archive’s name, language, dates and looks, and who may use the assistant | the owner | – | asks first | – | – | – | `settings.edit` |
| Choose AI services, their models and keys, and another model for one answer | the owner | – | – | – | – | – | `ai.manage` |
| Download the whole archive, or a family file to send | the owner | – | – | – | – | – | `archive.download` |
| Run the server: ways of signing in, copies, restoring, updates, the daily summary | the owner | – | – | – | – | – | `server.manage` |
