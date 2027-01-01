The archive panel and a person's change history share `HistoryList` in
[`side-panels.tsx`](../side-panels.tsx). Its filters work on whole entries,
including the loaded older pages. Always pass the unfiltered list to undo
and rollback so that a search cannot hide the scope of an action.
