# STATUS

Written only by the Coordinator (agent teams).

| Feature | Stage | State | Branch | ADR | Updated |
|---|---|---|---|---|---|
| devboard | ADR | done (accepted) | - | ../HomeApps/specs/devboard-adr.md | 2026-11-29 |
| devboard | 1.0.0 add-on | done (no remote: commits on branch; review 2 rounds, DA approved; no UI component tests) | feat/devboard | ../HomeApps/specs/devboard-adr.md | 2026-11-29 |

## Decisions
- 2026-11-29 (owner): repo created for the spec debate (`/spec-debate --repo ../HomeApps.DevBoard`).

- 2026-11-29 (owner): no HomeMix core changes: link state refresh only in the open board (assistant gets cache), push only from the open board page, JARVIS label name from add-on settings (authorName).
- 2026-11-29 (DA): spec tool `summary` is shipped as `devboard_overview` (HomeMix rejects the name `summary`).

## Blockers
