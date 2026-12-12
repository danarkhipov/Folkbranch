# Family overview: before, research, decisions

## Before: «Dates, places and archives» (three tabs)

Opened from the calendar button in the bottom bar (`ViewBar` in `components/chart-bars.tsx`, state in `family-app.tsx`). `components/family-overview.tsx` held a Radix `Tabs`, the tab was a plain `useState` (nothing stored, no deep link, no URL).

| Tab | What it did | Editable | Data / API |
| --- | --- | --- | --- |
| Dates | «Coming dates»: birthdays, death and wedding anniversaries of the next 60 days with the age (`comingDays`), a «To calendar» button that saves `family-days.ics` (`familyCalendar`, every date with a day and month, repeating yearly). «The family in numbers»: a table of people, living, generations, earliest birth, longest life, five surnames, five places as text | No (names open the person) | derived from the graph only (`lib/family-dates.ts`) |
| Places | List or map of the places the cards name (`placesInUse`), grouped by place record, filter, add a place, edit (parent, kind, other names with years, point, note), delete, merge «similar places», suggested points (`PointGuessList`) | Owner and editors; readers see the list | `GET/POST places`, `PUT/DELETE places/:id`, `POST places/:id/merge`; `lib/places.ts` |
| Archives | Repositories where sources are kept (name, address, site, note) with the number of sources pointing at each; add, edit, delete | Owner and editors; readers see the list | `GET/POST repositories`, `PUT/DELETE repositories/:id` |

Tests that touched it: only `tests/ui/dialog-controls.mjs` (opens the dialog by its label), `tests/family-dates.test.ts` (the functions) and the API tests for places and repositories.

What was wrong: three tabs under a title that names nouns, not a purpose; the first tab mixed a to-do list with a plain table of seven rows of unrelated facts; «Common surnames» and «Common places» were lines of text; nothing said where to add a place or an archive; only 60 days of dates; a wall for 1,000 people.

## Research: patterns seen

Sources: Gramps wiki (Gramplets: Birthdays, Calendar, «This Day In Family History», Statistics, Age on Date), webtrees statistics (births by century, top surnames) and the magicsunday statistics module (hero strip of headline numbers, tabs of cards, age-at-death histogram, births by month), MyHeritage Family Statistics and Family Events calendar, FamilySearch's note on MyHeritage «Upcoming Events», Geni Statistics tip and calendar notes, and histogram guidance (Atlassian, visualizing.org, Domo: equal bins, bars that touch, label the range, check the smallest width, sqrt/Sturges for the bin count).

1. **A short «upcoming» list on the home page, the full list one click away** (MyHeritage sidebar and «Family events» with a month/year view and a search). Taken: five dates, «Show all» grouped by month with a search.
2. **Headline numbers first, then charts** (webtrees module hero strip; Geni and MyHeritage statistics pages). Taken: three stat tiles with a mini bar each.
3. **One distribution chart over a time axis** (webtrees births by century; histogram guidance). Taken: births or deaths by decade, equal bins that widen to 25/50/100 years past 36 bars, every bin kept so gaps show, a bar opens the people in it.
4. **A calendar-like month strip** (Gramps Calendar gramplet, MyHeritage month view; heat strip). Taken: twelve months from now with counts; a month filters the list.
5. **Top-N ranked bars instead of sentences, the rest behind a link** (webtrees top surnames, Geni name lists). Taken: surnames, places and archives as ranked bars of five or six, «Manage» for all.

Not taken: age-at-death histograms, zodiac, sankey and chord charts (a family archive needs fewer, clearer things); a separate statistics page.

## Decisions

- One scrollable view with four cards, no tabs: Coming up, The family at a glance, Places, Sources and archives. Each has a title and one line of purpose; two columns from the width of a window (914 px), one column on a phone.
- The editing screens of the old Places and Archives tabs are unchanged (`PlacesTab`, `ArchivesTab`); the overview opens them one step in («Manage places», «Manage archives») with «Back to overview». Readers get «All places» and «All archives». «Open on the map» closes the window and shows the map.
- The old tab ids map to `section`: `dates` (the overview), `places`, `archives`. Nothing was stored for the tab, so no stored preference needs a migration.
- The histogram is plain HTML (one focusable button per bin with an `aria-label` «1920–1929: 7», a labelled group, and the numbers as a table under «As a table»). Bars drop the touch minimum of 44 px on purpose: 27 bars across a phone cannot each be 44 px wide, so they are full height and the table repeats the numbers.
- Dates go through `useDates()` (the list shows `dayMonth` in the chosen format); «in 3 days» comes from `Intl.RelativeTimeFormat` in the interface language.
- Speed: the stats are memoised, the long list is paged by 20, the text of a date is parsed once (`fullDate` cache in `lib/family-dates.ts`), and the calendar file is built on click.
- Pure functions in `lib/overview-stats.ts`, tests in `tests/overview-stats.test.ts` and `tests/ui/family-overview.mjs` (demo, empty archive, 1,000 people).
