# Tablica dev (devboard)

A HomeMix add-on for HomeApps: a personal developer kanban that the JARVIS assistant can read and change.
It installs on a person's own account only (`targets: ["User"]`); nobody else sees the boards.

## What it does

- Boards (projects) with columns `DRAFT, READY, WORKING ON, DONE`, an entry column for quick notes, tags (ten built-in
  and your own), entries with Markdown descriptions, up to 10 links, history of moves and comments.
- GitHub state for links (PR open / draft / merged / closed, issue, commit): fetched by the open page from
  `api.github.com`, cached for 10 minutes, with a 15 minute backoff when GitHub refuses.
- Search and filters, Markdown export for a specification, live updates with a "new" dot for what the assistant did,
  one push notification per board while the page is open, widgets (Small and Medium) for the account.
- 20 JARVIS tools (`devboard_*`): `boards`, `board`, `entry`, `search`, `activity`, `export`, `overview` (read) and
  `board_save`, `board_delete`, `column_save`, `column_delete`, `entry_add`, `entry_update`, `entry_move`,
  `entry_delete`, `tag_save`, `tag_delete`, `comment_add`, `comment_edit`, `comment_delete`.
  `overview` is the spec's "summary" (HomeMix forbids a tool named `summary`).

## What it asks for, and why

| | |
|---|---|
| `storage.user` (and `storage.household`) | the boards, entries, comments, activity, settings and the link cache |
| `notify` | one push when the assistant comments or adds an entry (only while the page is open) |
| network `https://api.github.com` | link state, from the browser only; an optional token is kept in your own settings |
| JARVIS | the tools above; changing tools make JARVIS ask first |

The GitHub token never reaches an export or a tool answer. The tools never fetch: they show the last state the page cached
(`checkedAt` tells when). The signature of the assistant's comments uses the name from the add-on's settings
(`JARVIS · w imieniu <name>`, or `JARVIS · w Twoim imieniu` without one).

## Development

```bash
npm install
npm run dev      # fake HomeApps at http://localhost:5180
npm run check    # build + the checks HomeApps runs when adding the add-on
npm run test:run # unit tests (tool scripts, export, name resolution, GitHub links, assistant watcher)
npm run pack     # addon.zip with its SHA-256
```

`tools-src/lib.js` is the shared domain core. A tool script is a single module in HomeMix's sandbox, so
`scripts/build-tools.mjs` inlines it into `public/tools/*.js` on every build (edit `tools-src/`, not `public/tools/`).
Release: raise `version` in `public/homemix.json`, tag `vX.Y.Z`; the workflow attaches `addon.zip`.

## Limits worth knowing

- A tool run may make about 100 storage calls, so `board_delete`, `column_delete`, `tag_delete` and `entry_delete` work in passes of about 80 writes. When the answer has `partial: true`, call the tool again with the same arguments until it finishes.
- `comment_add` refuses at 1000 comments (the HomeMix per-collection limit).
- The browser prunes the `activities` collection above 800 documents down to the newest 500, so `activity` with an old `since` can be incomplete.
