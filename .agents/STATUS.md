# STATUS

Written only by the Coordinator (agent teams).

| Feature | Stage | State | Branch | ADR | Updated |
|---|---|---|---|---|---|
| devboard | ADR | done (accepted) | - | ../HomeApps/specs/devboard-adr.md | 2026-11-29 |
| devboard | 1.0.0 add-on | done (no remote: commits on branch; review 2 rounds, DA approved; no UI component tests) | feat/devboard | ../HomeApps/specs/devboard-adr.md | 2026-11-29 |
| devboard-household | ADR (1.1, household boards) | done (accepted; spec + ADR uncommitted in ../HomeApps/specs) | - | ../HomeApps/specs/devboard-household-adr.md | 2026-12-01 |
| devboard-household | 1.1.0 household boards | done (PR pending; tests 162/162, review 2 rounds APPROVED, DA approved after 1 fix; UI not run in a browser) | feat/devboard-household | ../HomeApps/specs/devboard-household-adr.md | 2026-12-01 |

## Decisions
- 2026-11-29 (owner): repo created for the spec debate (`/spec-debate --repo ../HomeApps.DevBoard`).

- 2026-11-29 (owner): no HomeMix core changes: link state refresh only in the open board (assistant gets cache), push only from the open board page, JARVIS label name from add-on settings (authorName).
- 2026-11-29 (DA): spec tool `summary` is shipped as `devboard_overview` (HomeMix rejects the name `summary`).

- 2026-12-01 (owner): devboard 1.1 household boards: soft privacy (add-on enforces access, no HomeMix change); board roles editor/reader; guests may be readers only; household push muted via HomeApps notification settings (no add-on switch).

## Blockers
