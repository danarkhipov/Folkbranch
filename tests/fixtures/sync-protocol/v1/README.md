# Sync protocol 1: recorded payloads

What a page of protocol 1 (the first sync engine, before version headers) sent to `POST /api/v1/sync/push` and
`POST /api/v1/sync/doc/:id`, one file per kind of change, in the exact shape the browser built them (`lib/sync/engine.ts`
transport of that release). `$person`, `$other` and `$tie` stand for ids the test makes. `tests/update-safety.test.ts` sends
every file here to the current server and checks it is still accepted and applied once. Never edit these files: a new protocol
gets a new folder.
