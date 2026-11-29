# Changelog

## 1.0.0 - 2026-11-29

First release.

### Added

- Boards with columns `DRAFT`, `READY`, `WORKING ON`, `DONE` and an entry column; columns can be added, renamed,
  reordered and deleted.
- Entries with Markdown descriptions, up to 10 links, built-in and custom tags, a move history and comments.
- GitHub state for links (pull request, issue, commit), fetched by the open board page, cached for 10 minutes, with a
  15 minute back-off when GitHub refuses. An optional token in the settings.
- Search and filters, Markdown export in parts, live updates with a "new" marker for the assistant's changes.
- One push notification per board for assistant comments and entries (sent from the open board page); a setting to
  turn it off.
- Setting `authorName` for the signature of the assistant's comments.
- Widgets (Small and Medium).
- 20 JARVIS tools (`devboard_*`): seven read tools and thirteen tools that change data and ask for confirmation.

### Limits

- Up to 1000 documents per collection; delete tools work in passes when a run would exceed the storage call budget.
- Activity is pruned in the browser above 800 documents.
