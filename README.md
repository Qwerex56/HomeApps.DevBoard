# Dev Board (devboard)

A HomeMix add-on for HomeApps: a developer kanban that the JARVIS assistant can read and change.
Its Polish name is "Tablica dev". It installs in two places, independently:

- **On a person's own account** (`targets: ["User"]`): only that person sees the boards, as in 1.0.
- **In a household** (`targets: ["Household"]`): boards are shared with the members they are added to. Household admins
  and the board's owner manage them; guests can only read.

Boards on an account and boards in a household are separate. A board never moves between them, and the household add-on
does not show the boards of an account, or the other way round.

## What it does

- **Boards** (projects) with the columns `DRAFT`, `READY`, `WORKING ON` and `DONE`, plus an entry column for quick notes.
  Columns can be added, renamed, reordered and deleted; entries in a deleted column move to a column you pick.
- **Entries** with Markdown descriptions (rendered safely, no raw HTML), up to 10 links each, tags (ten built-in and your
  own), a history of moves (who moved the entry), and comments. In a household each entry and comment shows its author.
- **GitHub state for links**: a pull request (open, draft, merged, closed), an issue (open, closed) or a commit (first line
  of the message). The state is fetched by the open board page from `api.github.com`, cached for 10 minutes, and the add-on
  waits 15 minutes when GitHub refuses (limit or no access). The last known state is shown with its date.
- **Search and filters**: text (matched in titles, descriptions and comments), column, tags, author, "with links", "open PRs"
  and "with a JARVIS comment".
- **Markdown export** of a board, as a specification for a coding agent. Long exports come in parts.
- **Live updates**: entries and comments added by someone else, or by their assistant, appear without a reload, with a
  "new" dot.
- **Push notifications**: see "Notifications" below.
- **Widgets** (Small and Medium). Widgets are not offered for a wall tablet.

## Boards in a household

### Who can do what

| Role | Sees the board | Creates boards | Edits entries | Comments | Manages the board |
|---|---|---|---|---|---|
| Owner of the board | yes | yes (Member and above) | yes | yes | yes |
| Household Admin or Owner, not on the board | yes, marked "Zarządzasz jako admin domu" | yes | yes | yes | yes |
| Editor (member of the board) | yes | yes (Member and above) | yes | yes; changes only their own comments | no |
| Viewer (member of the board) | yes | yes (Member and above) | no | no | no |
| Guest (only as viewer) | only boards it is added to | no | no | no | no |
| Other household members | no | yes (Member and above) | no | no | no |

- **Owner.** The person who creates a board in a household becomes its owner and the only member at first. The owner is
  marked in the member list.
- **Managing a board** means its name, description, repository, columns, tags, members, archiving and deletion. The owner
  and the household's Admins and Owner can do it.
- **Editors** add, change, move and delete entries, comment, and set tags and links on entries. They cannot change columns,
  board tags, members or board settings, and cannot change someone else's comment.
- **Viewers** see the board, its entries, comments and link state, and can export it. They change nothing.
- **Guests** can be added to a board only as viewers. A guest cannot create a board.
- **Transfer.** The manager of a board can pass it to another member (Member and above). The new person becomes the owner,
  and the previous owner stays on the board as an editor.
- **Ownerless boards.** If the owner leaves the household or deletes their account, the board stays. Its owner is shown as
  departed, and a household Admin or Owner manages it and can name a new owner.
- **Changing or removing people.** When a person's role on the board changes, or they are removed from it, they lose access
  at once, in the app and through their JARVIS. Their earlier entries and comments stay, with their name.
- **Leaving the household.** A person who is no longer in the household disappears from the members of every board of that
  household. A member whose household role falls to Guest becomes a viewer on the boards they are on. An Admin who falls to
  Member keeps access only to the boards they are added to.

### Members panel

Board settings have a "Members" tab: the list with each person's name, initials and role (Editor or Viewer), and the
owner marked. Adding someone means picking a person from the household and a role (a guest only as viewer), and "Przekaż"
passes the board on. The panel also shows the privacy notice below.

### Privacy: a soft boundary

The household store is shared. HomeMix does not check access per document, so every member of the household can read the
add-on's data through the HomeMix API. The add-on keeps boards hidden in its own app and in its JARVIS tools, but it does
not stop a technical reader. The add-on says so when you create a board and when you open the members list:

> The board is visible in the app and to JARVIS only to its members and household admins. The add-on's data is stored
> together for the whole household, so do not write passwords or secrets here.

Your GitHub token and your personal settings (`authorName`, push) are private to you, also in a household: they are kept in
your own private storage (HomeMix `user` scope), not in the household's shared storage, so other members cannot read them.

### Boards you cannot see

A person who is not on a board (and is not a household Admin or Owner) does not see it in the list of boards, in search,
export, the widget or through JARVIS. A widget pointing at such a board shows "Brak dostępu do tej tablicy", with no name
and no numbers.

## GitHub state and your token

- Link state is refreshed by the open board page, with **your own token** if you added one in the settings. Nobody else sees
  or uses your token. Without a token, only public repositories are checked.
- The refreshed state is shared with all members of the board, with the date it was checked.
- The token never reaches an export or a JARVIS answer.

## Notifications

- Push is sent from the open board page of the person who made the change (or in whose name their JARVIS acted). If that
  page is closed, nothing is pushed; the change still shows with the "new" dot on the next visit.
- In a household, a change to a shared board is pushed to the other members of that board, one notification per board and
  person; a newer one replaces the older one. A change made by someone's JARVIS is announced as "JARVIS · w imieniu <name>".
  The author of a change gets no push for it.
- **Limit:** the whole installation sends at most **30 push notifications per hour**. Above that, pushes are dropped for a
  while; the changes still show in the app.
- **How to mute (household):** there is no switch for household boards in the add-on. Mute the add-on in the HomeApps
  notification settings, either for "Tablica dev" alone or for the whole household.
- **On an account:** the "Powiadomienia o zmianach JARVIS-a" switch in the add-on's settings turns pushes off.

## Account settings

- `authorName`: the name in the signature of the assistant's comments (`JARVIS · w imieniu <name>`). Empty means your
  household name in a household, or `JARVIS · w Twoim imieniu` on an account. Up to 40 characters.
- **GitHub token** (optional): kept in your own settings; raises the GitHub limit from 60 to 5000 requests per hour.

## Widgets

- The Small widget shows the number of DRAFT entries and the new entries from JARVIS; the Medium one shows the three
  newest DRAFT entries.
- A widget shows the board you chose for yourself or, if you have not chosen one, the household's default board. If that
  board is not available to you, the widget uses your first board.
- Widgets are offered on the household and account places, never on a wall tablet.

## Owner's decisions

- **Link state is refreshed only in the open board.** Nothing on the server calls GitHub. The JARVIS tools answer from the
  `link_cache` the open page wrote, and `checkedAt` tells how old it is.
- **Push notifications are sent only from the open board page.** While the board is closed, an assistant's comment or
  entry does not push.
- **Muting household pushes** goes through the HomeApps notification settings, not a switch in the add-on.
- **`authorName` setting.** The name in the signature of the assistant's comments. It is set in your own settings.
- **GitHub token** (optional): personal, never shared, never exported.
- **The assistant cannot change the add-on's settings, board members, roles or owner.** JARVIS works on boards within the
  access of the person it acts for; people and ownership are changed only in the app.
- **Changing tools ask first.** JARVIS asks the owner to confirm each of the 13 changing tools, unless the owner chooses
  "Tak, nie pytaj więcej" for that tool.

## Events

For other apps and automations, the add-on announces these on the HomeApps event bus, for changes made in the app and by
JARVIS. The installer accepts the list on the consent screen.

| Type | When | Data |
|---|---|---|
| `entry.added` | an entry is added | `boardId`, `entryId`, `columnId` |
| `entry.moved` | an entry moves to another column | `boardId`, `entryId`, `fromColumnId`, `toColumnId` |
| `entry.updated` | an entry's title, description, tags or links are saved | `boardId`, `entryId` |
| `entry.deleted` | an entry is deleted | `boardId`, `entryId` |
| `comment.added` | a comment is added | `boardId`, `entryId`, `commentId`, `byAssistant` |

- Summaries are fixed sentences and the data holds ids only: in a household every member sees the events, also of boards
  they are not on (they see that something changed, not what).
- Announcing is best effort: above 60 events a minute per installation an event is dropped; the change is still saved.
- Deleting a board or a column, and deleting a tag, announce nothing for the entries they change.

## JARVIS tools

The add-on has 20 tools, named `devboard_<name>`. HomeMix allows 20 per add-on. Seven read, thirteen change data.
Each person's JARVIS has the same tools, and each works only on boards that person can see, within their role.

| Tool | Changes data | What it does |
|---|---|---|
| `devboard_boards` | no | Lists active and archived boards you can see, with the place (household or account) and your role. |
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

- The read tools never call GitHub. When a name matches more than one board, entry or tag, the tool refuses and lists the
  candidates. When the add-on is in more than one place, a tool takes a `household` parameter: the household's name, or
  `my account`. Candidates show their place, for example "dom Kowalskich" or "moje konto".
- The assistant does **not** change members, roles or the owner of a board, and does not change the add-on's settings.
  When a change is above the person's role, the tool answers "Brak uprawnień do tej tablicy" and nothing changes.
- The read tools say, for each board, whether it is from the household or from the account, and what role the person has.

## Data

Data lives in HomeMix storage: the owner's storage on an account, the household's shared storage in a household.

| Collection | Key | Content |
|---|---|---|
| `boards` | `boardId` | boards: name, columns, tags, settings; in a household also the owner and the members |
| `entries` | `{boardId}_{entryId}` | entries (cards): title, description, column, tags, links, order, author, history |
| `comments` | `{entryId}_{commentId}` | comments, with the author and whether JARVIS wrote them |
| `activities` | `{yyyyMMddHHmmss}_{randomHex}` | activity log (moves, new entries, comments) |
| `settings` | `config` | your own settings, always in your private `user` scope, also in a household: `githubToken`, `authorName`, `githubBackoffUntil`; on an account also `pushNotifications` |
| `settings` | `widget` | household only: the default board for the household's widget |
| `link_cache` | SHA-256 of the link | last GitHub state of a link and `checkedAt` |

## Limits

- **Documents:** up to 1000 per collection. The limit is per installation, so in a household it is shared by all boards of
  the household: up to 1000 entries and 1000 comments in total. `comment_add` refuses at 1000 comments.
- **Storage size:** 10 MB per installation (the HomeMix limit). The add-on shows when you get close to it.
- **Tool runs** may make about 100 storage calls, so `board_delete`, `column_delete`, `tag_delete` and `entry_delete` work
  in passes of about 80 writes. When the answer has `partial: true`, call the tool again with the same arguments until it
  finishes.
- **Answers** are plain text of at most 4000 characters (HomeMix cuts longer ones); exports are split into parts of 3800.
- **Activity** is pruned: above 800 documents the browser keeps only the newest 500, so `devboard_activity` with an old
  `since` can be incomplete.
- **GitHub:** 60 requests per hour without a token, 5000 with one. After a refusal the add-on waits 15 minutes.
- **Push:** 30 notifications per hour per installation.

## Uninstalling

Data stays for 30 days after the add-on is removed from a household, as for every HomeMix add-on.

## Development

```bash
npm install
npm run dev      # fake HomeApps at http://localhost:5180
npm run check    # build + the checks HomeApps runs when adding the add-on
npm run test:run # unit tests (tool scripts, export, name resolution, GitHub links, roles, assistant watcher)
npm run pack     # addon.zip with its SHA-256
```

- `tools-src/lib.js` is the shared domain core. A tool script is a single module in HomeMix's sandbox, so
  `scripts/build-tools.mjs` inlines it into `public/tools/*.js` on every build. Edit `tools-src/`, not `public/tools/`.
- `npm run tools` rebuilds only the tool scripts; `npm run build` also builds the web bundle.

## Install

- Install from the HomeMix store once the add-on is listed, or from a repository release: the `addon.zip` attached to
  a GitHub release is what HomeApps installs from a repository link (see `docs/homemix.md` in HomeApps).
- Install on an account, or in a household. In a household only an Admin or Owner can install it; a Member or a guest cannot.
  The two installations are independent.
- Installation asks for the permissions in the table below. Accepting the JARVIS tools lets the assistant read and change
  the boards you can see.

## What it asks for, and why

| | |
|---|---|
| `storage.user` (account) or `storage.household` (household) | the boards, entries, comments, activity and the link cache; your personal settings always in `storage.user` |
| `household.members` | household only: the member list, to show names and roles and to enforce access |
| `notify` | one push when a member or their assistant adds an entry or comments (only while the page is open) |
| network `https://api.github.com` | link state, from the browser only; an optional token is kept in your own settings |
| JARVIS | the tools below; changing tools make JARVIS ask first |

## Release

1. Raise `version` in `public/homemix.json` and in `package.json`, and commit.
2. Tag the commit `vX.Y.Z` and push the tag.
3. The release workflow fails unless the tag matches `homemix.json`; otherwise it runs `npm run pack` and attaches
   `addon.zip` to a GitHub release with generated notes. GitHub shows the SHA-256 of the asset next to it.
4. Add the release to `CHANGELOG.md`.
