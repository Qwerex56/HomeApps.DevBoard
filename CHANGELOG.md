# Changelog

## 1.2.0 - 2026-12-04

Needs HomeApps 3.1.0. Updating asks the installer for consent again.

### Added

- Events on the HomeApps event bus: `entry.added`, `entry.moved` (to another column), `entry.updated`, `entry.deleted`
  and `comment.added`, announced for changes made in the app and by JARVIS. They carry ids only.

### Limits

- 60 events a minute per installation; above that an event is dropped and the change is still saved.
- Deleting a board or a column, and deleting a tag, announce nothing for the entries they change.

## 1.1.0 - 2026-12-01

Household boards. The add-on can now be installed in a household as well as on an account; the two installations are
independent.

### Added

- Installation in a household (by an Admin or Owner). Boards are shared with the members they are added to, as editors
  or viewers. Guests can be added only as viewers and cannot create boards.
- Board owner, board members and transfer of a board. Household Admins and Owner manage every board of the household and
  are marked as such; a board whose owner left the household stays manageable by them.
- Authorship: entries, comments and history show who wrote or moved them; the assistant's comments read
  `JARVIS · w imieniu <name>`.
- Live updates and push notifications for changes by other members, one per board and person.
- Members panel with a soft privacy notice (data is shared in the household store).
- Household widgets (Small and Medium) show only boards the person can see; no widget on a wall tablet.
- Board and entry access is checked in the app and by the 20 JARVIS tools, per person and role. The tools report the
  place (household or account) and the role for each board, and take a `household` parameter when the add-on is in more
  than one place.

### Changed

- The member role of a household changes access at once: a member who becomes a guest is a viewer on their boards, and
  one who leaves the household disappears from every board.
- Push notifications in a household are muted in the HomeApps notification settings; the add-on has no switch for them.

### Limits

- In a household the limits are shared by all boards: up to 1000 documents per collection and 10 MB per installation.
- Push notifications: 30 per hour per installation.
- The GitHub token stays personal to each member; a member's token is not shared with the household.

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
