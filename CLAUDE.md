# HomeApps.DevBoard for Claude Code

HomeMix add-on "Tablica dev" (devboard): a personal developer kanban (boards, columns, entries, tags, comments, GitHub link
state) that the JARVIS assistant can read and change through `devboard_*` tools. Lives outside the HomeApps repo.
Spec: `../HomeApps/specs/devboard.md`, decisions: `../HomeApps/specs/devboard-adr.md`.
Sibling to copy structure from: `../HomeApps.Notes` (a pure HomeMix add-on: Vue + `@home-apps/*`, `homemix` CLI).

## Commands

| What | Command |
|---|---|
| Fake HomeApps for development | `npm run dev` |
| Add-on checks (what HomeApps runs when adding it) | `npm run check` |
| Pack `addon.zip` | `npm run pack` |

## Rules

- Roles, `run-feature` and `spec-debate` come from `~/.agent-hub` / `~/.claude`: do not copy them here.
- Lean: no new packages or abstractions without a real need; never bump `@home-apps/*` versions without the owner.
- The ADR contract (names, field names, error codes) is binding. `specs/` of HomeApps is read-only for agents.
- Never touch `master` directly and never force-push. Never skip, disable or delete tests to get green.
- Commits: small, topical, English (`DevBoard: board and column storage`). Never commit `.claude/runs/`, `.agents/runs/`, `.env`, `node_modules/`.
- Answer the owner in Polish. Code, comments, commits and docs stay in English (UI texts in Polish).
- Keep tokens low: grep and read line ranges.

## Agents

profiles: vue
skills: homeapps-vue-conventions, homeapps-testing-standards, homeapps-code-review-checklist, homeapps-architecture, homeapps-plugin-ui

## Context

Contracts of the host (read before designing; a design that contradicts them is a finding):
- `../HomeApps/docs/homemix-authoring.md`, `../HomeApps/docs/homemix.md`, `../HomeApps/docs/plugins.md`
- `../HomeApps/docs/mcp.md`, `../HomeApps/docs/jarvis.md`
- Reference add-on: `../HomeApps.Notes` (`README.md`, `src/`).
