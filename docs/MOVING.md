# Moving from Gramps, webtrees or another program

Export a GEDCOM file from your program, then in Folkbranch open **Settings → Data and backups → Add people from a file**. You see what the file holds before anything changes, and one undo takes the whole import back.

**Gramps:** Family Trees → Export → GEDCOM. **webtrees:** Control panel → Family trees → Export, as GEDCOM. **Ancestry, MyHeritage, Geni:** each has an export to GEDCOM in its tree settings.

## What comes across

Checked on files written the way Gramps 6 and webtrees 2.2 write them, in `tests/moving.test.ts`:

- Names, with the patronymic split off, the surname from birth (a second `NAME` of type birth or maiden, or Gramps' `_MARNM`) and other names.
- Dates in any GEDCOM form: exact, about, between, before, after, and periods such as a residence from 1900 to 1910.
- Birth, death and their places; baptism, burial, occupation, residence, education, religion, census, emigration and other events as facts.
- Notes, including shared ones, as a biography page.
- Sources with their archive and sheet, and how sure each citation is.
- Families, marriages, divorces, and adopted and foster children (`PEDI adopted`, `PEDI foster`; in Gramps, the child's relation to each parent). A divorce is drawn on the chart as a union crossed out with two slashes, and a separation (an event of type Separation) with one.
- Godparents and witnesses (`ASSO`), as a fact naming the person. On an event, such as a baptism, they become its participants with their role.
- "No children" (`NCHI 0`) and "never married" (`NMR 0`).
- Someone marked private (`RESN confidential` or `privacy`) stays hidden from readers.

## What does not

- **Photos and other files inside the file.** A GEDCOM file only names them. Choose the photos and documents together with the tree file in the import window: a file goes to a person if the tree names it, or if its name holds the person's number from the tree or their given name and surname, and the others can be chosen by hand. The preview says how many links to files it found. Photos you add later can be uploaded on each person's card.
- **Places as records** with their old names and coordinates, and archives with an address, live only in Folkbranch and its full copy. GEDCOM carries the place name.
- **Some citation detail.** A person's direct citation keeps its title, reference, page and URL. Source-record author, publication text, transcription, media and repository address have no matching fields; only the repository name is added to the title. A fact citation keeps its source title, but not its page, URL or QUAY. Family and marriage citations have no matching field and appear in the preview as unread.
- **Research notes kept outside people and families,** such as Gramps tasks or webtrees' stories and news.

The preview lists any other part of the file it will not read, by its GEDCOM name, before you decide.

## Going back

**Settings → Data and backups → Download the .ged file** writes everyone with their sources and facts, so Gramps, webtrees and the others read it. Someone kept private is marked so in the file. A full copy of the archive, with pages and photos, is a separate download on the same screen.
