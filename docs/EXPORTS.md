# Export formats and what they preserve

## GEDCOM

The chart export offers GEDCOM 5.5.1 and 7.0. They are distinct formats: the official 7.0 specification says the two major versions are generally not valid in one another. Version 7 uses UTF-8 (with an optional but recommended-to-writers BOM), doubles literal `@` characters in line values, and identifies itself with `HEAD.GEDC.VERS 7.0`. Version 5.5.1 retains the `FORM LINEAGE-LINKED` and `CHAR UTF-8` header structures. The implementation keeps 5.5.1 as the API default for existing links and clients.

Both exports carry people, family links, facts, source citations, place names and supported place coordinates. Folkbranch genogram markers and ties are app-specific GEDCOM extension tags; other genealogy programs may ignore them. The current exporter does not include source reliability, repository links, source record number/date/transcription, competing or rejected name/date/place claims, person tags/certainty, fact-specific extra fields, or place catalogue aliases, hierarchy and notes. It also cannot export place IDs, only their displayed names and coordinates. GEDCOM does not carry Folkbranch pages, photographs, voice recordings, story transcripts, edit history, saved chart layouts, or the rest of the database state. The living-person option also intentionally removes identifying details (and can filter sensitive markers/ties) from the GEDCOM file.

## Full archive ZIP

The ZIP is a consistent SQLite backup plus accepted media files and a manifest of sizes and SHA-256 checksums. It is intended for restoring a Folkbranch archive, not for opening in other genealogy programs. It includes the people, relationships, facts, sources, chronicle/story data, pages, edit history, settings that are not excluded below, and media used by the archive.

The exporter deliberately removes active `session` and `verification` rows; they are temporary sign-in state. It also removes `aiKeys`, `agentKey`, `sttConfig`, `faceConfig`, and all `signIn:*` settings, so service credentials and sign-in configuration must be set up again after restore. It excludes generated avatar derivatives (`*.avatar.*`) and incomplete uploads (`*.part`); avatars are regenerated from retained originals. The ZIP contains valid media files accepted by the restore path, not arbitrary files from the media directory. These exclusions are implemented in `lib/ops/archive.ts`.

The archive copy does not include the server's separate daily-backup directory, process state, browser-local assistant conversations, or server environment/configuration. The ZIP manifest records its format, creation time, schema version, file paths, sizes and checksums; it is not a human-readable data export.
