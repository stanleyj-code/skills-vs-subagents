# Experiment: Skills vs Subagents for production-grade code

**Question:** Which Claude Code setup produces the most production-ready code, at what cost?

## Layout
- `app/`: base repo (public on GitHub as `orders-api`). Fastify + Zod + Vitest, strict TS.
- `tasks/`: 4 task specs given to every setup (step 2)
- `hidden-tests/`: acceptance tests the agent never sees during a run (step 2)
- `setups/`: A–E configs (CLAUDE.md, skill, subagents) (step 3)
- `harness/`: run + scoring scripts (step 4)
- `results/`: raw JSON per run + scoreboard

## Setups
| | Setup | Run in v1 |
|---|---|---|
| A | Plain prompt only | yes |
| B | CLAUDE.md with conventions | later |
| C | "production-endpoint" skill | yes |
| D | Subagents: implementer + test-writer + reviewer (workflow in CLAUDE.md) | yes |
| E | Skill + reviewer subagent | later |

C and D carry the same production checklist (skill body and reviewer prompt), so only the mechanism differs.

## Tasks
1. `POST /orders` with validation
2. `GET /orders` cursor pagination
3. Idempotent `POST /orders/:id/payments`
4. Bug fix + refactor: discounted orders are overcharged (seeded bug in `pricing.ts`)

## Metrics per run
Hidden tests passed · typecheck/lint errors · security findings · quality rubric · tokens/cost · wall time · Stan's review minutes

## Results
Write-up in LinkedIn Issue #2 of The Practitioner's Log: https://www.linkedin.com/pulse/same-checklist-two-ways-apply-skills-vs-subagents-claude-stanley-j-hzzyc/. Raw per-run data is in `results/`.

## Issue #3: follow-up phases
All Issue #3 runs are pinned to `claude-sonnet-5-5`, read from each run's init event and stored in the run record; the harness stops on any other model. Runs use a clean Claude config directory so personal instructions and skills cannot leak in. Full results, tables and limits: `results/issue-003-results.md`.

| Phase | What it tested | Files |
|---|---|---|
| 1. Reviewer ablation | Task 2 (cursor) with six E1 variants, 5 runs each: `E1-base`, `E1-nochk`, `E1-single`, `E1-why`, `E1-answer`, `E1-self` | `setups/E1-*`, `variants/prompts/E1-why/`, `results/E1-*`, `results/summary-e1.md` |
| 2. One-line prompts | Setups A, C, D with the frozen one-line prompts, no spec | `variants/prompts/oneline/` (checksum in `FROZEN.sha256`), `results/p2-*`, `results/checklist-p2.json`, `results/summary-e2.md` |
| 3. Planted-bug review | A seeded app with 8 defects, 15 reviewer runs in 3 prompt styles, plus mutation, property and tester-claims checks | `phase3/`, `harness/run-review.mjs`, `harness/p3-scripted.mjs`, `results/p3/`, `results/summary-e3.md` |
| 4. Parallel agents | Solo against two-agent runs on the same task set, with a follow-up merge-resolution run | `harness/run-parallel.mjs`, `harness/resolve-merges.mjs`, `results/p4/`, `results/summary-e4.md` |

Other Issue #3 notes:
- `D-t2-r6` and `D-t2-r7` ran on `claude-sonnet-5-6` (the `sonnet` alias had moved). Their JSON says so and sets `excludeFromBaseline`. They are in no baseline or average and are not used.
- **Audit v2 wrongly flags some sealed cursors as forgeable.** Its "last character changed" candidate can alter only unused trailing base64url bits, so the altered cursor decodes to the same bytes and returns the same page. Corrected counts are in section 7 of `results/issue-003-results.md`; the audit and the stored results are unchanged. The replay is `phase3/forge-detail.mjs`.
- Run the automated preflight checks without the canary runs: `node harness/preflight.mjs --skip-canary`.
- Local paths in results were replaced with `<RUNS_ROOT>` and `<HOME>`.

## Running
See `handoffs/experiment-harness.md` at the repo root. Short version: `node harness/preflight.mjs`, then `caffeinate -dimsu node harness/run.mjs`, then `node harness/summarize.mjs`. Results land in `results/` (JSON and patch per run, plus `scoreboard.md`).

## Recording (YouTube)
OBS: terminal + diff side by side, same theme/font for all runs. Show task prompt on screen before each run. Facecam for intro, reveal, takeaways.

## Constraints
Claude Pro plan: 20 runs spread over 2–3 days. One run per setup per task. Report as field notes, not a benchmark.
