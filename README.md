# Dev Board (devboard)

A HomeMix add-on for HomeApps: a personal developer kanban that the JARVIS assistant can read and change.
Its Polish name is "Tablica dev". It installs on a person's own account only (`targets: ["User"]`); nobody else sees the boards.

## What it does

- **Boards** (projects) with the columns `DRAFT`, `READY`, `WORKING ON` and `DONE`, plus an entry column for quick notes.
  Columns can be added, renamed, reordered and deleted; entries in a deleted column move to a column you pick.
- **Entries** with Markdown descriptions (rendered safely, no raw HTML), up to 10 links each, tags (ten built-in and your
  own), a history of moves, and comments.
- **GitHub state for links**: a pull request (open, draft, merged, closed), an issue (open, closed) or a commit (first line
  of the message). The state is fetched by the open board page from `api.github.com`, cached for 10 minutes, and the add-on
  waits 15 minutes when GitHub refuses (limit or no access). The last known state is shown with its date.
- **Search and filters**: text (matched in titles, descriptions and comments), column, tags, "with links", "open PRs" and
  "with a JARVIS comment".
- **Markdown export** of a board, as a specification for a coding agent. Long exports come in parts.
- **Live updates**: entries and comments added by the assistant appear without a reload, with a "new" dot.
- **Push notifications**: one per board when the assistant comments or adds an entry, and a newer one replaces the older one.
- **Widgets** for the account (Small and Medium).

## Owner's decisions

- **Link state is refreshed only in the open board.** Nothing on the server calls GitHub. The JARVIS tools answer from the
  `link_cache` the open page wrote, and `checkedAt` tells how old it is.
- **Push notifications are sent only from the open board page.** While the board is closed, an assistant's comment or
  entry does not push. The change still shows (with the "new" dot) on the next visit.
- **`authorName` setting.** The name in the signature of the assistant's comments (`JARVIS · w imieniu <name>`). Empty
  means `JARVIS · w Twoim imieniu`. It is set in the add-on's settings, up to 40 characters.
- **GitHub token** (optional): kept in the add-on's settings, raises the GitHub limit from 60 to 5000 requests per hour.
  It never reaches an export or a tool answer.
- **The assistant cannot change the add-on's settings.** JARVIS works on boards, not on the token, the push switch or the
  list of tools it may run without asking.
- **Changing tools ask first.** JARVIS asks the owner to confirm each of the 13 changing tools, unless the owner chooses
  "Tak, nie pytaj więcej" for that tool.

## What it asks for, and why

| | |
|---|---|
| `storage.user` (and `storage.household`) | the boards, entries, comments, activity, settings and the link cache |
| `notify` | one push when the assistant comments or adds an entry (only while the page is open) |
| network `https://api.github.com` | link state, from the browser only; an optional token is kept in your own settings |
| JARVIS | the tools below; changing tools make JARVIS ask first |

## JARVIS tools

The add-on has 20 tools, named `devboard_<name>`. HomeMix allows 20 per add-on. Seven read, thirteen change data.

| Tool | Changes data | What it does |
|---|---|---|
| `devboard_boards` | no | Lists active and archived boards. |
| `devboard_board` | no | A board's columns, tags and entries, grouped by column. |
| `devboard_entry` | no | A full entry: description, history, comments and the cached state of up to 5 links. |
| `devboard_search` | no | Finds entries by text in titles, descriptions and comments; filters by board, tag. |
| `devboard_activity` | no | New entries, moves and comments since a given time (default: 7 days). |
| `devboard_export` | no | A board as Markdown, in parts; filters for columns, comments and grouping. |
| `devboard_overview` | no | Short summary: number of tasks in DRAFT and what JARVIS did lately. Stands in for the spec's `summary`, which HomeMix does not allow as a name. |
| `devboard_board_save` | yes | Creates or updates a board (name, description, repository). |
| `devboard_board_delete` | yes | Deletes a board and all its entries; needs the board name in `confirm_name`. |
| `devboard_column_save` | yes | Adds, renames or moves a column, or sets it as the entry column. |
| `devboard_column_delete` | yes | Deletes a column; if it has entries, a target column is required. |
| `devboard_entry_add` | yes | Adds one entry, or up to 10 from `batch_json`, to the entry column. |
| `devboard_entry_update` | yes | Changes an entry's title, description, tags or links. |
| `devboard_entry_move` | yes | Moves one entry, or up to 10 from `batch_json`, to another column or position. |
| `devboard_entry_delete` | yes | Deletes an entry with its comments. |
| `devboard_tag_save` | yes | Creates or changes a custom tag on a board. |
| `devboard_tag_delete` | yes | Deletes a custom tag from the board and from every entry that has it. |
| `devboard_comment_add` | yes | Adds a comment to an entry, signed as JARVIS. |
| `devboard_comment_edit` | yes | Changes a comment's text. |
| `devboard_comment_delete` | yes | Deletes a comment. |

The read tools never call GitHub. When a name matches more than one board, entry or tag, the tool refuses and lists the
candidates.

## Data

Data lives in the owner's HomeMix storage, in these collections:

| Collection | Key | Content |
|---|---|---|
| `boards` | `boardId` | boards: name, columns, tags, settings |
| `entries` | `{boardId}_{entryId}` | entries (cards): title, description, column, tags, links, order |
| `comments` | `{entryId}_{commentId}` | comments, with the author and whether JARVIS wrote them |
| `activities` | `{yyyyMMddHHmmss}_{randomHex}` | activity log (moves, new entries, comments) |
| `settings` | `config` | `githubToken`, `pushNotifications`, `authorName`, `githubBackoffUntil` |
| `link_cache` | SHA-256 of the link | last GitHub state of a link and `checkedAt` |

## Limits

- **Documents:** up to 1000 per collection (the HomeMix limit), so up to 1000 entries and 1000 comments. The owner can raise
  it in the configuration. `comment_add` refuses at 1000 comments.
- **Tool runs** may make about 100 storage calls, so `board_delete`, `column_delete`, `tag_delete` and `entry_delete` work
  in passes of about 80 writes. When the answer has `partial: true`, call the tool again with the same arguments until it
  finishes.
- **Answers** are plain text of at most 4000 characters (HomeMix cuts longer ones); exports are split into parts of 3800.
- **Activity** is pruned: above 800 documents the browser keeps only the newest 500, so `devboard_activity` with an old
  `since` can be incomplete.
- **GitHub:** 60 requests per hour without a token, 5000 with one. After a refusal the add-on waits 15 minutes.

## Development

```bash
npm install
npm run dev      # fake HomeApps at http://localhost:5180
npm run check    # build + the checks HomeApps runs when adding the add-on
npm run test:run # unit tests (tool scripts, export, name resolution, GitHub links, assistant watcher)
npm run pack     # addon.zip with its SHA-256
```

- `tools-src/lib.js` is the shared domain core. A tool script is a single module in HomeMix's sandbox, so
  `scripts/build-tools.mjs` inlines it into `public/tools/*.js` on every build. Edit `tools-src/`, not `public/tools/`.
- `npm run tools` rebuilds only the tool scripts; `npm run build` also builds the web bundle.

## Install

- Install from the HomeMix store once the add-on is listed, or from a repository release: the `addon.zip` attached to
  a GitHub release is what HomeApps installs from a repository link (see `docs/homemix.md` in HomeApps).
- Installation asks for the permissions in the table above. Accepting the JARVIS tools lets the assistant read and change
  your boards.

## Release

1. Raise `version` in `public/homemix.json` and commit.
2. Tag the commit `vX.Y.Z` and push the tag.
3. The release workflow fails unless the tag matches `homemix.json`; otherwise it runs `npm run pack` and attaches
   `addon.zip` to a GitHub release with generated notes. GitHub shows the SHA-256 of the asset next to it.
4. Add the release to `CHANGELOG.md`.
