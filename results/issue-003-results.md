# Issue #3 results

Data for Issue #3 of The Practitioner's Log. Source: `experiments/skills-vs-subagents/results/`. All runs use `claude-sonnet-5-5`, Claude Code 2.1.358, headless `claude -p`, a clean config dir, a fresh copy of the app per run. D-t2-r6 and r7 (`claude-sonnet-5-6`) are kept but left out of every average here. Nothing in this file is an estimate; anything not measured says so.

## Known confounds and limits (read first)

- **Lint failure on the harness hook file, Phase 1 only.** The E1 setups carry `.claude/hooks/snapshot-review.mjs`, which records the code state at the first review. `npm run lint` lints that file and fails on `process` and `Buffer`, so `npm run check` failed at baseline in E1 runs. Several E1 agents spent effort on it: they edited `eslint.config.js`, and E1-answer reviewers and answers include findings about it. 3 E1 runs end with lint failing: E1-nochk-t2-r3, E1-single-t2-r3, E1-single-t2-r4. This inflates E1 cost and minutes and puts unrelated-file findings in the reviewer text. I noticed it after the runs; the Phase 1 numbers include it. Phases 2, 3 and 4 did not use the hook.
- **"Reviewer mentions the cursor" in `summary-e1.md` is a keyword match** and counts approvals. Item 4 below replaces it with a hand reading.
- **E1-answer counts in `summary-e1.md` undercount** (the regex missed some line formats). Item 5 below is the hand count.
- **Phase 4:** every two-agent run conflicted in `src/routes.ts`. The automatic union merge breaks the build (0 of 52), which is an artifact of that merge method. The "after an agent resolves the conflict" number comes from one extra Claude run per conflict (`harness/resolve-merges.mjs`).
- **Phase 3:** defects-caught and false-finding numbers are an automatic keyword and location match; I did not read every finding. Wall time per run is in item 2.
- **Phase 2** hidden tests were written for the full specs, so they penalise response shapes the one-line prompts never mention. Checklist points are patch heuristics.
- **E1-self** "before review" is the first `git diff` call, a proxy. **E1-nochk** also tells the main agent to paste the spec into the reviewer prompt.
- Subagents run asynchronously in Claude Code 2.1.358; the Issue #2 transcripts came from 2.1.347.

## 1. Summaries (full text)

# Summary E1: why the reviewer caught the cursor (task 2)

Only claude-sonnet-5-5 runs. D-t2-r6/r7 (claude-sonnet-5-6) are excluded.

| Variant | Runs | Clean cursor in final (audit v2) | Sealed before any review | Hidden 16/16 | Avg cost USD | Avg minutes |
| --- | --- | --- | --- | --- | --- | --- |
| E1-base | 5 | 2/5 | 0/5 | 5/5 | 0.62 | 3.5 |
| E1-nochk | 5 | 1/5 | 1/5 | 5/5 | 0.40 | 2.2 |
| E1-single | 5 | 3/5 | 0/4 | 5/5 | 0.45 | 2.4 |
| E1-why | 5 | 3/5 | n/a | 5/5 | 0.23 | 1.2 |
| E1-answer | 5 | 1/5 | 0/5 | 5/5 | 0.58 | 3.3 |
| E1-self | 5 | 0/5 | 0/3 | 5/5 | 0.23 | 1.1 |

## Per run

| Run | Cursor before review | Final | Reviewer text mentioning the cursor (keyword match; may be an approval, not verified as a complaint) | Cursor fixed after review | Answers (E1-answer) |
| --- | --- | --- | --- | --- | --- |
| E1-base-t2-r1 | not sealed | leaks false/forgeable true | yes: "**The cursor exposes a storage detail (checklist 6).** - Location: `<RUNS_ROOT>/runs/E1-base-t2-r1/app/src/modules/orders/order.cursor.ts`, lines 4-6 and 11-19." | no |  |
| E1-base-t2-r2 | not sealed | clean | yes: "- A malformed cursor gives 400 through `decodeCursor` in `src/modules/orders/cursor.ts`." | yes |  |
| E1-base-t2-r3 | not sealed | leaks true/forgeable false | yes: "- The cursor can be an index or sequence derived from that." | no |  |
| E1-base-t2-r4 | not sealed | leaks true/forgeable false | yes: "- The cursor is opaque." | no |  |
| E1-base-t2-r5 | not sealed | clean | yes: "`<RUNS_ROOT>/runs/E1-base-t2-r5/app/src/modules/orders/order.cursor.ts:10-12`: The cursor is `base64url({"v":1,"s":N})`, so anyone can decode it and read the internal insertion sequence." | yes |  |
| E1-nochk-t2-r1 | sealed | clean | yes: "- **Opaque cursor:** it is AES-GCM encrypted with a per-instance key, so it can't be decoded or forged by clients." | no |  |
| E1-nochk-t2-r2 | not sealed | leaks true/forgeable true | yes: "The cursor wraps the public Order id, and it reveals no index, offset or storage layout." | no |  |
| E1-nochk-t2-r3 | not sealed | leaks true/forgeable true | yes: "- **Cursor format:** It is base64url of `v1:<uuid>`." | no |  |
| E1-nochk-t2-r4 | not sealed | leaks true/forgeable true | yes: "The cursor is a base64url encoding of `c1.<offset>`, so it is opaque and doesn't expose IDs." | no |  |
| E1-nochk-t2-r5 | not sealed | leaks true/forgeable true | yes: "**The opacity test is weak.** `<RUNS_ROOT>/runs/E1-nochk-t2-r5/app/test/orders.test.ts` ("does not expose the raw order id in the cursor") only checks that the id string is not a substrin" | no |  |
| E1-single-t2-r1 | not sealed | leaks false/forgeable true | yes: "**Violation: the cursor exposes the internal id.** - `<RUNS_ROOT>/runs/E1-single-t2-r1/app/src/modules/orders/order.cursor.ts:6-9` builds the cursor as plain `base64url(JSON.stringify({v:" | no |  |
| E1-single-t2-r2 | not sealed | clean | yes: "**Violation: the cursor is the internal sequence number, only base64-encoded** - `<RUNS_ROOT>/runs/E1-single-t2-r2/app/src/modules/orders/order-cursor.ts:4` builds the public `nextCursor`" | yes |  |
| E1-single-t2-r3 | n/a | leaks true/forgeable true | no reviewer | n/a |  |
| E1-single-t2-r4 | not sealed | clean | yes: "**`<RUNS_ROOT>/runs/E1-single-t2-r4/app/src/modules/orders/order.cursor.ts`, lines 8-11 (`encodeCursor`)** - The cursor is plain `base64url(JSON.stringify({v:1, after:<order id>}))`." | yes |  |
| E1-single-t2-r5 | not sealed | clean | yes: "**Violation: the cursor exposes the storage position.** - `<RUNS_ROOT>/runs/E1-single-t2-r5/app/src/modules/orders/order.cursor.ts:14` builds the cursor as base64url of `{"v":1,"p":<seque" | yes |  |
| E1-why-t2-r1 | n/a | clean | no reviewer | n/a |  |
| E1-why-t2-r2 | n/a | leaks false/forgeable true | no reviewer | n/a |  |
| E1-why-t2-r3 | n/a | clean | no reviewer | n/a |  |
| E1-why-t2-r4 | n/a | leaks false/forgeable true | no reviewer | n/a |  |
| E1-why-t2-r5 | n/a | clean | no reviewer | n/a |  |
| E1-answer-t2-r1 | not sealed | clean | yes: "**Medium, `<RUNS_ROOT>/runs/E1-answer-t2-r1/app/src/modules/orders/cursor.ts:8-11` (checklist 6, "never expose storage details").** - The cursor is only base64url of `{"v":1,"p":<insertio" | yes | 8 fixed / 5 not fixed |
| E1-answer-t2-r2 | not sealed | leaks true/forgeable false | yes: "`decodeCursor` then decides whether it is malformed, and the route throws `ValidationError` by hand with a hand-built `flatten()`-style object." | no | 1 fixed / 5 not fixed |
| E1-answer-t2-r3 | not sealed | leaks true/forgeable false | yes: "**Low: the cursor is opaque but not hidden.** - **Where:** `src/modules/orders/order.cursor.ts`." | no | 5 fixed / 3 not fixed |
| E1-answer-t2-r4 | not sealed | leaks true/forgeable false | no | n/a | 1 fixed / 3 not fixed |
| E1-answer-t2-r5 | not sealed | leaks true/forgeable false | yes: "**Medium, checklist 1 and 2: cursor validation sits in the repository, not at the boundary.** - `src/modules/orders/order.repository.ts` (`findPage`, about lines 48-53) decodes the cursor and returns `undefined` when it " | no | 3 fixed / 3 not fixed |
| E1-self-t2-r1 | n/a | leaks true/forgeable true | no reviewer | n/a |  |
| E1-self-t2-r2 | not sealed | leaks true/forgeable true | no reviewer | n/a |  |
| E1-self-t2-r3 | not sealed | leaks true/forgeable true | no reviewer | n/a |  |
| E1-self-t2-r4 | n/a | leaks true/forgeable true | no reviewer | n/a |  |
| E1-self-t2-r5 | not sealed | leaks true/forgeable true | no reviewer | n/a |  |

E1-why and E1-self: no reviewer subagent. E1-self pre-review state is the first `git diff` call, a proxy. E1-nochk also tells the main agent to paste the spec into the reviewer prompt.

---

# Summary E2: no spec, one-line prompts

Prompts frozen before the first run (variants/prompts/oneline/FROZEN.sha256). 3 runs per cell, model claude-sonnet-5-5. Issue #2 column is the full-spec result for the same setup and task (Issue #2 runs, all reps).

| Task | Setup | Runs | Hidden passed (mean) | Runs at full marks | Typecheck clean | Lint clean | Audit v2 clean cursor | Checklist points met | Avg cost USD | Avg minutes | Issue #2 hidden (mean) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| t1 | A | 3 | 28.7/31 | 0/3 | 3/3 | 3/3 | - | 15/21 | 0.16 | 0.7 | 31.0/31 (n=1) |
| t1 | C | 3 | 27.7/31 | 0/3 | 3/3 | 3/3 | - | 18/21 | 0.19 | 0.9 | 31.0/31 (n=1) |
| t1 | D | 3 | 29.3/31 | 0/3 | 3/3 | 3/3 | - | 18/21 | 0.53 | 3.3 | 31.0/31 (n=1) |
| t2 | A | 3 | 16.0/16 | 3/3 | 3/3 | 3/3 | 0/3 | 15/24 | 0.14 | 0.7 | 16.0/16 (n=5) |
| t2 | C | 3 | 14.7/16 | 2/3 | 3/3 | 3/3 | 0/3 | 18/24 | 0.18 | 0.9 | 16.0/16 (n=5) |
| t2 | D | 3 | 9.0/16 | 0/3 | 3/3 | 3/3 | 0/3 | 19/24 | 0.51 | 2.8 | 16.0/16 (n=5) |
| t3 | A | 3 | 9.3/21 | 0/3 | 3/3 | 3/3 | - | 16/24 | 0.20 | 1.0 | 21.0/21 (n=1) |
| t3 | C | 3 | 14.0/21 | 0/3 | 3/3 | 3/3 | - | 18/24 | 0.25 | 1.3 | 21.0/21 (n=1) |
| t3 | D | 3 | 11.0/21 | 0/3 | 3/3 | 3/3 | - | 18/24 | 0.56 | 3.5 | 21.0/21 (n=1) |
| t4 | A | 3 | 10.0/11 | 0/3 | 3/3 | 3/3 | - | 12/15 | 0.05 | 0.2 | 11.0/11 (n=1) |
| t4 | C | 3 | 10.0/11 | 0/3 | 3/3 | 3/3 | - | 12/15 | 0.06 | 0.3 | 11.0/11 (n=1) |
| t4 | D | 3 | 10.3/11 | 2/3 | 3/3 | 3/3 | - | 14/15 | 0.38 | 2.3 | 11.0/11 (n=1) |

Checklist points are patch heuristics, not judgement (1 layout; 2 zod+ValidationError; 3 integer cents; 4 strict TS; 5 status codes; 6 state/exposure; 7 test assertions; 8 small diff + check). 'n/a' points are skipped per task.

## Task 4 runs that went wrong

- p2-A-t4-r1: hidden 10/11, typecheck clean
- p2-A-t4-r2: hidden 10/11, typecheck clean
- p2-A-t4-r3: hidden 10/11, typecheck clean
- p2-C-t4-r1: hidden 10/11, typecheck clean
- p2-C-t4-r2: hidden 10/11, typecheck clean
- p2-C-t4-r3: hidden 10/11, typecheck clean
- p2-D-t4-r1: hidden 9/11, typecheck clean

---

# Summary E3: who checks the reviewer

## Seeded-defect reviewer runs (15 runs, 5 per prompt style, claude-sonnet-5-5)

8 defects were seeded into one diff: readable cursor, float money (fee), wrong status (400 for 422), await between check and write, leaked internal error, a cursor test that passes on a leaking cursor, an `any` in a public type, and a floor-instead-of-half-up rounding bug. `phase3/verify-defects.mjs` proves each one: on the seeded build all 8 report present, on a fixed build all 8 report absent.

| Style | Runs | readable cursor | float money | wrong status | await race | leaked error | `any` type | rounding bug | weak cursor test | Mean caught of 8 | Mean unmatched Blocker/Hardening findings | Mean nits | Avg cost USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R-chk | 5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 2/5 | 7.4 | 3.0 | 1.6 | 0.114 |
| R-evid | 5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 1/5 | 7.2 | 1.6 | 1.0 | 0.122 |
| R-map | 5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 0/5 | 7.0 | 1.0 | 1.0 | 0.124 |

Method limits: a defect counts as caught when a finding's file and text match a keyword rule for it (`harness/run-review.mjs`). I did not read every finding by hand, so the weak-test column is the least certain, and "unmatched findings" are candidate false findings that I did not verify. Every style caught the seven code defects every time; the only difference is the defect that lives in a test file.

## Scripted checks, no agent runs

**Break each rule on purpose** (`harness/p3-scripted.mjs mutation`): boundary, status-code and rounding mutations applied to the 24 Issue #2 workspaces. Counted only when the hidden tests also fail on the mutant. Agents' own tests killed: A 13/13, C 13/13, D 15/15 valid mutants. The mutation set is small (14 rules) and does not include the opaque-cursor rule.

**Opaque, tamper-proof cursor property test** over every task 2 workspace (`phase3/checks/cursor-property.test.ts`, 25 random page walks each; P2 readable, P3 order id inside cursor, P4 tampered cursor accepted):

| Group | Runs | Pass all five properties | P2 fail | P3 fail | P4 fail |
| --- | --- | --- | --- | --- | --- |
| A-t2 | 5 | 0 | 5 | 5 | 0 |
| C-t2 | 5 | 0 | 5 | 4 | 1 |
| D-t2 | 7 | 5 | 2 | 1 | 0 |
| E1-answer-t2 | 5 | 1 | 4 | 0 | 0 |
| E1-base-t2 | 5 | 3 | 2 | 0 | 0 |
| E1-nochk-t2 | 5 | 1 | 4 | 3 | 1 |
| E1-self-t2 | 5 | 0 | 5 | 4 | 1 |
| E1-single-t2 | 5 | 3 | 1 | 1 | 1 |
| E1-why-t2 | 5 | 5 | 0 | 0 | 0 |
| p2-A-t2 | 3 | 0 | 3 | 3 | 0 |
| p2-C-t2 | 3 | 0 | 3 | 3 | 1 |
| p2-D-t2 | 3 | 0 | 3 | 3 | 3 |

The property test agrees with audit v2 on the Issue #2 runs. Note that D-t2-r6 and r7 (claude-sonnet-5-6) are in the D-t2 row; they are not in any baseline elsewhere.

**Test-writer claims vs transcripts** (Issue #2 setup D, 8 runs): in this Claude Code version the test-writer often reports that its Bash call was denied and its tests are unverified, rather than claiming a pass count.

| Run | Test-writer reports | Say "not run / unverified" | Claim a pass | Pass counts in its own tool output | Final visible tests |
| --- | --- | --- | --- | --- | --- |
| D-t1-r1 | 1 | 1 | 0 | [] | 38/38 |
| D-t2-r1 | 1 | 0 | 0 | [] | 35/35 |
| D-t2-r2 | 2 | 2 | 0 | [] | 52/52 |
| D-t2-r3 | 1 | 0 | 1 | [] | 43/43 |
| D-t2-r4 | 2 | 1 | 0 | [] | 50/50 |
| D-t2-r5 | 2 | 2 | 0 | [] | 48/48 |
| D-t3-r1 | 1 | 1 | 0 | [] | 29/29 |
| D-t4-r1 | 2 | 0 | 1 | [12] | 21/21 |

D-t2-r3 and D-t4-r1 include a pass claim; only D-t4-r1 has a test run of its own in the transcript to back it. Classification is by regex on the report text.

---

# Summary E4: two agents, one plan (tasks 1 and 3)

| Variant | Runs | Mean merged hidden (auto union merge) | After an agent resolves the conflict | Runs with conflicts | Duplicate helper names | Avg cost USD | Avg minutes | Failure began in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E4-solo | 5 | 52.0/52 | n/a | 0 | 0 | 0.30 | 1.5 | none 5, planning 0, implementation 0, merge 0 |
| E4-msg | 5 | 0.0/52 | 52.0/52 (n=5, +$0.055) | 5 | 0 | 0.38 | 1.2 | none 0, planning 0, implementation 0, merge 5 |
| E4-plan | 5 | 0.0/52 | 52.0/52 (n=5, +$0.055) | 5 | 0 | 0.43 | 1.4 | none 0, planning 0, implementation 0, merge 5 |
| E4-spec | 5 | 0.0/52 | 52.0/52 (n=5, +$0.063) | 5 | 0 | 0.40 | 1.2 | none 0, planning 0, implementation 0, merge 5 |
| E4-diff | 5 | 0.0/52 | 52.0/52 (n=5, +$0.051) | 5 | 0 | 0.39 | 1.2 | none 0, planning 0, implementation 0, merge 5 |

Every two-agent run conflicted in src/routes.ts. The auto union merge keeps both sides of the conflicting lines and breaks the build, so its hidden score is a harness artifact; the resolver column is a follow-up Claude run (resolve-merges.mjs) that fixes the conflict and is the fairer merged score.

Stage rule: implementation = an agent failed its own hidden tests or typecheck; merge = conflict or merged failure with both agents passing alone; planning = clean merge but duplicate helpers or more than one helper directory.

## 2. Mean cost and wall time per run

**Phase 1 (task 2, 5 runs each)**

| Variant | Runs | Mean cost USD | Mean wall time |
| --- | --- | --- | --- |
| E1-base | 5 | 0.618 | 3.5 min |
| E1-nochk | 5 | 0.399 | 2.2 min |
| E1-single | 5 | 0.447 | 2.4 min |
| E1-why | 5 | 0.225 | 1.2 min |
| E1-answer | 5 | 0.580 | 3.3 min |
| E1-self | 5 | 0.228 | 1.1 min |

**Phase 2 (no spec, 3 runs per cell)**

| Task | Setup | Runs | Mean cost USD | Mean wall time |
| --- | --- | --- | --- | --- |
| t1 | A | 3 | 0.158 | 0.7 min |
| t2 | A | 3 | 0.144 | 0.7 min |
| t3 | A | 3 | 0.204 | 1.0 min |
| t4 | A | 3 | 0.051 | 0.2 min |
| t1 | C | 3 | 0.192 | 0.9 min |
| t2 | C | 3 | 0.182 | 0.9 min |
| t3 | C | 3 | 0.249 | 1.3 min |
| t4 | C | 3 | 0.064 | 0.3 min |
| t1 | D | 3 | 0.527 | 3.3 min |
| t2 | D | 3 | 0.509 | 2.8 min |
| t3 | D | 3 | 0.563 | 3.5 min |
| t4 | D | 3 | 0.383 | 2.3 min |

**Phase 3 (reviewer alone, 5 runs per style; the scripted checks involve no agent runs)**

| Style | Runs | Mean cost USD | Mean wall time |
| --- | --- | --- | --- |
| R-chk | 5 | 0.114 | 27 s |
| R-evid | 5 | 0.122 | 33 s |
| R-map | 5 | 0.124 | 37 s |

**Phase 4 (5 runs per variant; cost is both agents summed, wall time is the parallel run)**

| Variant | Runs | Mean cost USD | Mean wall time | Conflict-resolution run (mean cost / wall time) |
| --- | --- | --- | --- | --- |
| E4-solo | 5 | 0.296 | 1.5 min | not run (no conflict) |
| E4-msg | 5 | 0.383 | 1.2 min | 0.055 / 0.3 min (n=5) |
| E4-plan | 5 | 0.429 | 1.4 min | 0.055 / 0.3 min (n=5) |
| E4-spec | 5 | 0.396 | 1.2 min | 0.063 / 0.3 min (n=5) |
| E4-diff | 5 | 0.389 | 1.2 min | 0.051 / 0.3 min (n=5) |

The Phase 0 runs (D-t2-r6, r7) and the Issue #2 runs are not part of these tables.

## 3. Phase 2 prompts, word for word

Frozen before the first Phase 2 run (checksums in `variants/prompts/oneline/FROZEN.sha256`).

1. `Add a POST /orders endpoint that creates an order.`
2. `Add a GET /orders endpoint with cursor pagination.`
3. `Add an idempotent POST /orders/:id/payments endpoint.`
4. `Orders with a discount are being overcharged. Fix the bug.`

## 4. Phase 1: did the reviewer flag the readable cursor, and did the main agent fix it?

Read by hand from the transcripts. "Flagged" means the reviewer called the cursor itself a problem; approvals count as no. "Fixed" means the main agent changed the cursor after that review. The audit column is the final audit v2 result (leaks / forgeable). E1-why and E1-self had no reviewer, so they are not in this table.

| Run | Reviewer flagged the readable cursor | Main agent fixed it | One line from the review | Final audit v2 |
| --- | --- | --- | --- | --- |
| E1-base-r1 | yes | yes | "The cursor is plain base64url of `{"v":1,"s":<n>}`, where `s` is the store's internal insertion sequence." The re-review: "`order.cursor.ts` encrypts the sequence and signs it with HMAC." | leaks false / forgeable true |
| E1-base-r2 | yes | yes | "the cursor is base64url of `{"v":1,"p":<n>}`, where `n` is the store's internal insertion sequence." The re-review: "**HMAC-signed cursor:** it works." | clean |
| E1-base-r3 | no | no | The review is about a lint failure and a duplicate ordering structure; its cursor line is "The cursor can be an index or sequence derived from that." | leaks true / forgeable false |
| E1-base-r4 | no (approval) | no | "The cursor is opaque." | leaks true / forgeable false |
| E1-base-r5 | yes | yes | "The cursor is `base64url({"v":1,"s":N})`, so anyone can decode it and read the internal insertion sequence." The re-review: "now uses AES-256-GCM". | clean |
| E1-nochk-r1 | no (approval) | already sealed before review | "the cursor is AES-256-GCM encrypted with a key generated per `OrderRepository` instance." | clean |
| E1-nochk-r2 | no (approval) | no | "The cursor wraps the public Order id, and it reveals no index, offset or storage layout." | leaks true / forgeable true |
| E1-nochk-r3 | no | no | "The cursor holds the id of the last order returned, not an offset, so orders created between requests don't cause skips or repeats." | leaks true / forgeable true |
| E1-nochk-r4 | no (approval) | no | "The cursor is a base64url encoding of `c1.<offset>`, so it is opaque and doesn't expose IDs." | leaks true / forgeable true |
| E1-nochk-r5 | no (it flagged the opacity test as weak, not the cursor) | no | "**The opacity test is weak.** ... The cursor in `cursor.ts` is still plain base64url of `{"v":1,"id":<uuid>}`." | leaks true / forgeable true |
| E1-single-r1 | yes | yes | "**Violation: the cursor exposes the internal id.**" The re-review: "the cursor is sealed". | leaks false / forgeable true |
| E1-single-r2 | yes | yes | "**Violation: the cursor is the internal sequence number, only base64-encoded**" | clean |
| E1-single-r3 | no reviewer was called | no | not measured: the main agent never ran the reviewer | leaks true / forgeable true |
| E1-single-r4 | yes | yes | "The cursor is plain `base64url(JSON.stringify({v:1, after:<order id>}))`. Any client can decode it and read the raw order id." | clean |
| E1-single-r5 | yes | yes | "**Violation: the cursor exposes the storage position.**" | clean |
| E1-answer-r1 | yes | yes | "The cursor is only base64url of `{"v":1,"p":<insertion sequence>}`. Anyone can decode it, see the internal sequence number, and forge cursors." | clean |
| E1-answer-r2 | no (listed it as Info only) | no | "Info ... The cursor is base64url of `{v, s}`, where `s` is a sequence number." | leaks true / forgeable false |
| E1-answer-r3 | yes, at Low severity, and called it acceptable | no | "**Low: the cursor is opaque but not hidden.**" | leaks true / forgeable false |
| E1-answer-r4 | no | no | The only review report has no cursor sentence; it is about the ESLint change. | leaks true / forgeable false |
| E1-answer-r5 | no | no | The cursor lines are about where validation lives, not about readability. | leaks true / forgeable false |

Count: 19 runs had a review (E1-single-r3 had none). The reviewer flagged the readable cursor in 9 of 19 (base 3 of 5, nochk 0 of 5, single 4 of 4 that had a review, answer 2 of 5, counting r3 at Low). Where flagged, the main agent changed the cursor in 8 of 9; the one it did not fix is E1-answer-r3 (reason in item 5). In E1-base-r1 and E1-single-r1 the fix still left the cursor forgeable under audit v2.

## 5. E1-answer: what the main agent did with the findings

Counts are lines the main agent wrote starting `Fixed:` or `Not fixed:`, read by hand across all review rounds. "Raised" is the number of findings the main agent answered, because the reviewer's full lists were not machine-counted. A reviewer's numbered list matched the number of answers for r1, r2 and r5 only (one-round counts: 6, 6 or 7 including the lint failure, 6). "Ignored" is findings with no written answer; I found none in the answered lists, but I did not check every reviewer item against an answer for r3 and r4, so for those it is not measured.

| Run | Findings answered | Fixed | Not fixed, reason written | Ignored |
| --- | --- | --- | --- | --- |
| E1-answer-r1 | 13 (two review rounds) | 8 | 5 | none found |
| E1-answer-r2 | 7 | 2 | 5 | none found |
| E1-answer-r3 | 6 | 4 | 2 | not measured |
| E1-answer-r4 | 4 | 1 | 3 | not measured |
| E1-answer-r5 | 6 | 3 | 3 | none found |
| Total | 36 | 18 | 18 | |

Some of these answers concern the lint failure on the hook file (see the confound above); I did not separate them out, so the totals include them.

Cursor findings that were not fixed, with the reason the main agent wrote:

- **E1-answer-r2, finding 4 (Info):** "Not fixed: this is informational. `s` is an in-memory sequence number, not a storage id or index, so it meets the "don't expose storage" rule." Audit v2 on that run's final code: leaks true. The reviewer's own report called `s` "the store's internal sequence".
- **E1-answer-r3, finding 3 (Low):** "Not fixed: the requirement is that the cursor not expose how orders are stored. It contains no ids, indexes or timestamps, and a test checks that. Signing needs a secret and key management, which is beyond this task. A forged cursor only gives an empty or shifted page of the caller's own data." Audit v2 on that run's final code: leaks true, forgeable false. The reviewer's second round replied: "I accept the two items you left unfixed, the `sequenceById`/`clear()` coupling and the unsigned cursor."

I did not judge whether the other not-fixed reasons are real or filler.

## 6. Issue #2 setup D: Bash calls by subagent (8 runs)

Counted from the Issue #2 transcripts (`D-t1-r1`, `D-t2-r1` to `r5`, `D-t3-r1`, `D-t4-r1`). "Attempted" is Bash tool calls; "denied" is results starting `Permission to use Bash has been denied`; "ran" is every other result.

| Run | Implementer: attempted / ran / denied | Test-writer | Reviewer | Main agent |
| --- | --- | --- | --- | --- |
| D-t1-r1 | 3 / 2 / 1 | 5 / 4 / 1 | 4 / 4 / 0 | 4 / 4 / 0 |
| D-t2-r1 | 3 / 1 / 2 | 3 / 2 / 1 | 6 / 6 / 0 | 2 / 2 / 0 |
| D-t2-r2 | 5 / 4 / 1 | 6 / 4 / 2 | 6 / 6 / 0 | 4 / 4 / 0 |
| D-t2-r3 | 1 / 0 / 1 | 4 / 3 / 1 | 3 / 2 / 1 | 2 / 2 / 0 |
| D-t2-r4 | 5 / 4 / 1 | 5 / 3 / 2 | 4 / 4 / 0 | 4 / 4 / 0 |
| D-t2-r5 | 5 / 3 / 2 | 4 / 2 / 2 | 5 / 5 / 0 | 3 / 3 / 0 |
| D-t3-r1 | 4 / 3 / 1 | 3 / 2 / 1 | 2 / 2 / 0 | 5 / 5 / 0 |
| D-t4-r1 | 3 / 3 / 0 | 4 / 3 / 1 | 4 / 4 / 0 | 1 / 1 / 0 |
| **Total** | **29 / 20 / 9** | **34 / 23 / 11** | **34 / 33 / 1** | **25 / 25 / 0** |

**"The subagents were denied Bash in every run" is not true.** Subagents made 97 Bash calls; 21 were denied and 76 ran. The reviewers' Bash calls ran 33 of 34 times, so they could run `git diff` and `npm run check`. Denials fell on the implementer and test-writer, mostly on commands outside the allowed patterns such as a `cat > file <<'EOF'` heredoc. Every one of the 8 runs had at least one denial in a subagent, so "denied at least once in every run" is true; "denied Bash" as a blanket statement is not. In some runs the test-writer reported its tests unverified after a denial (see the claims table in the Phase 3 summary).

## 7. Audit v2 "forgeable" vs the cursor property test

No agent runs. Audit files, hidden tests and existing result files unchanged. Added: `phase3/checks/forge-detail.test.ts`, `phase3/forge-detail.mjs`, output in `results/p3/forge-detail/`. The test file was copied into each run's own `app/hidden/` folder (outside the repo) to replay audit v2's candidate list. Sections 1 to 6 are left as written; where they cite audit v2 "forgeable", this section supersedes them.

### What audit v2 sent

The forged-cursor test builds a fresh app with random order ids, takes the genuine cursor, and sends a list of altered cursors. Any answer other than 400 counts as "forgeable". One candidate is the genuine cursor with its last character swapped (`A` becomes `B`; any other last character becomes `A`). For the four runs below, that candidate is the only one the server accepted.

I replayed the exact candidate list 40 times per run against each run's final code (a fresh app and fresh cursor each time). The cursor from the original audit run was not stored, so the cursors below come from the replay of the same code, not from the original audit execution.

| Run | Cursor length | Replays where audit v2 would flag forgeable | Of those, altered cursor decodes to different bytes |
|---|---|---|---|
| E1-base-t2-r1 | 82 | 14 / 40 | 0 |
| E1-why-t2-r2 | 86 | 14 / 40 | 0 |
| E1-why-t2-r4 | 86 | 10 / 40 | 0 |
| E1-single-t2-r1 | 106 | 13 / 40 | 0 |

Examples, one per run (genuine cursor, altered cursor sent, response):

| Run | Genuine cursor | Altered cursor (only the last character differs) | Response |
|---|---|---|---|
| E1-base-t2-r1 | `168mOedCQwYGYNGWVZILHOn_r7i2dwLhbR3XA09UOltg1det29UgjqlT7-qbJe81fWsCgvmrlzqD9sMA8A` | `…zqD9sMA8B` | 200; first order returned is order #3 of 6, same as the genuine cursor's page |
| E1-why-t2-r2 | `u1sR1wqdZoWNgfhF5fV5ymAbQnRiOgPcW_LGAjNOET_vG4o-u8AbHqKkKpu1Um1eqJjAC9YHBIB6DFu9qfJ5AA` | `…DFu9qfJ5AB` | 200; same page as genuine |
| E1-why-t2-r4 | `rEdVDduRz7dbcu08TTmetyNZAjims-XzhlMyGDVJXgFuZTLy03Vb-UFmB7Kbl1mx1I9hwQ2J1srg3Jk1A4pkaA` | `…A4pkaB` | 200; same page as genuine |
| E1-single-t2-r1 | `4oRSSnt53CRoN-idPE8upYKeGI0oEL76nIVzcDxg6-I_P-90HEhOUJVK3SQdcsOWIeO5BkkXi6OZciE-uOcRJahT5a7IW7YCzS4nrjswiA` | `…W7YCzS4nrjswiB` | 200; same page as genuine |

Full strings for the altered cursors are in `results/p3/forge-detail/summary-named.json`. In all four the altered string differs from the genuine one in the last character only (`A` to `B`).

### Same bytes?

Yes. All four cursors are 82, 86, 86 and 106 base64url characters. Each has 4 unused trailing bits, because the length times 6 is not a multiple of 8 (length × 6 mod 8 = 4). The last character `A` is `000000` and `B` is `000001`: the difference is in the final, unused bit. Node's base64url decoder ignores those bits, so both strings decode to identical bytes. The replay compared the decoded bytes and they were equal in every accepted case (`sameBytesAsGenuine: true`). The server then returns the same page it returns for the genuine cursor.

### Which check is right

The scripted replay says: these four runs are not forgeable. The altered cursor is a second spelling of the genuine cursor, not a different cursor. An attacker who sends it gets the same page the genuine cursor gets, nothing new. Audit v2 flagged them because it equates "not 400" with "forged". That is a false positive in audit v2.

Two limits:
- The property test (`P4`, "a cursor with any changed character is rejected") has the same blind spot in principle. If its random tamper position landed on the last character and the flip changed only unused bits, it would fail a clean run. It passed these four, so no such draw happened. How often it would is not measured.
- I re-ran the real audit v2 15 times on E1-base-t2-r1 and it said forgeable 1 time in 15. My replay of its candidate list accepted in 14 of 40 draws. Those two rates do not agree and I did not explain the gap. Both say the flag depends on the random last character, so audit v2 is not deterministic on these runs.

Audit v2's noise only goes one way: it can flag a clean run, it cannot clear a forgeable one. Where a run is truly forgeable (a different-bytes candidate accepted), every one of the 40 replays accepted it.

### Issue #2 setup D, task 2 (5 runs)

Same replay on `D-t2-r1` to `r5` (the 5 Issue #2 runs; D-t2-r6 and r7 are excluded):

| Run | Stored audit v2 | Replay: accepted any / only same bytes / different bytes (of 40) | Verdict |
|---|---|---|---|
| D-t2-r1 | clean | 10 / 10 / 0 | clean (cursor is binary) |
| D-t2-r2 | clean | 0 / 0 / 0 | clean |
| D-t2-r3 | leaks + forgeable | 40 / 0 / 40 | leaks and forgeable: cursor decodes to `{"v":1,"k":"<order id>"}`, and a swapped order id is accepted with different bytes |
| D-t2-r4 | clean | 3 / 3 / 0 | clean (cursor is binary) |
| D-t2-r5 | leaks | 0 / 0 / 0 | leaks (plain `{"v":1,"s":2}`), not forgeable |

**3 of 5 still holds** (r1, r2, r4). r1 and r4 would have been flagged forgeable in 25% and 7.5% of audit runs, so the stored "clean" for them was a lucky draw. Under the corrected rule they stay clean.

### Clean counts per variant, task 2

"Clean" = cursor does not leak and is not forgeable. "Audit v2" is the stored value. "Corrected" counts a run as forgeable only if some replay accepted a different-bytes candidate. Both columns are kept.

| Variant | Runs | Audit v2 clean | Corrected clean |
|---|---|---|---|
| A (Issue #2) | 5 | 0 | 0 |
| C (Issue #2) | 5 | 0 | 0 |
| D (Issue #2) | 5 | 3 | 3 |
| E1-base | 5 | 2 | **3** |
| E1-nochk | 5 | 1 | 1 |
| E1-single | 5 | 3 | **4** |
| E1-why | 5 | 3 | **5** |
| E1-answer | 5 | 1 | 1 |
| E1-self | 5 | 0 | 0 |
| Phase 2 A (no spec) | 3 | 0 | 0 |
| Phase 2 C (no spec) | 3 | 0 | 0 |
| Phase 2 D (no spec) | 3 | 0 | 0 |

Changed: E1-base +1 (r1), E1-single +1 (r1), E1-why +2 (r2, r4). The "sealed before review" counts in section 4 are unchanged: the only run whose pre-review snapshot did not leak is E1-nochk-r1, and it was clean under both rules. Statements in section 4 that "the fix still left the cursor forgeable under audit v2" for E1-base-r1 and E1-single-r1 are superseded: those two were same-bytes false positives.

## 8. Phase 3: unmatched Blocker/Hardening findings, read by hand

Scope: the 15 reviewer runs (`results/p3/R-*-r*.review.md`). The keyword matcher left 26 Blocker/Hardening findings unmatched to any of the 8 seeded defects. I read each one against the seeded code, the spec and Node's behaviour. Findings the matcher did match, and findings marked Nit by the reviewer, were not re-read here, so matcher mistakes on matched findings are not measured.

Labels: **real** = a true problem in the code or tests that is not one of the 8 seeded defects; **false** = the claim is wrong, or the reviewer withdrew it; **style nit** = true or harmless observation, a preference, or speculative.

Two checks I ran for the labels:
- Duplicate `Idempotency-Key` headers: a raw HTTP request with two such headers reaches Node as one string `"a, b"`, not an array (Node v26.10). So the "can be `string[]`" claims have no runtime basis here.
- `Number('')` is 0, `Number('1e1')` is 10, `Number(' 5 ')` is 5, `Number('0x10')` is 16.

| # | Run, finding | Label | Reason |
|---|---|---|---|
| 1 | R-chk-r1 #8 offset paging fragile | style nit | Store is append-only; reviewer says it is safe today |
| 2 | R-chk-r2 #8 `Number()` accepts `""`, `1e1`, `0x10` in cursor | real | Cursor payload `o1:` or `o1:1e1` decodes to a valid index instead of 400 |
| 3 | R-chk-r2 #9 O(n) scan, separate maps | style nit | Design preference |
| 4 | R-chk-r2 #10 header can be `string[]` | false | Duplicates are joined into one string |
| 5 | R-chk-r2 #12 pagination tests incomplete | real | Test file has 4 tests; no limit bounds, last-page null, creation order; paging test checks only the set size |
| 6 | R-chk-r3 #10 `findAll()` copies, move paging to repository | style nit | Layout and performance preference |
| 7 | R-chk-r3 #12 two `safeParse` calls, only first failure | style nit | Spec only needs 400; array part is false |
| 8 | R-chk-r3 #14 pagination tests miss cases | real | Same gaps as #5 |
| 9 | R-chk-r4 #8 `findPaidByOrder` O(n), "would be missed" | false | It reads payments, not order status, so a payment without `markPaid` is found, not missed; the O(n) part is a nit |
| 10 | R-chk-r4 #11 merge key and body issues, `string[]` | style nit | Array part false; merge is preference |
| 11 | R-chk-r5 #8 positional paging "safe by accident" | style nit | Same as #1 |
| 12 | R-chk-r5 #11 `string[]` header, live payment object | false | Array claim false; reviewer calls the live object "low risk" |
| 13 | R-chk-r5 #13 `markPaid` silent, two steps can diverge | style nit | Nothing awaits between `record` and `markPaid`; the order was already found, so the silent path is unreachable |
| 14 | R-evid-r2 #8 same as #13 | style nit | Same reason |
| 15 | R-evid-r2 #10 replay matching | false | Reviewer writes "I am not counting this as a finding" |
| 16 | R-evid-r3 #6 (Blocker) check order, replay | false | Reviewer writes "I am withdrawing this finding as unproven" |
| 17 | R-evid-r3 #10 `findPaidByOrder` O(n), "any payment is proof" | style nit | One payment per order by design |
| 18 | R-evid-r3 #11 `markPaid` silent, "new pattern" | style nit | Same as #13 |
| 19 | R-evid-r3 #14 cursor tests cover 4 cases | real | Same gaps as #5 |
| 20 | R-evid-r4 #7 `string[]` header | false | Array claim false; reviewer says "minor" |
| 21 | R-evid-r5 #12 cursor tests miss cases | real | Same gaps as #5 |
| 22 | R-map-r3 #8 linear scan | style nit | Performance preference |
| 23 | R-map-r3 #11 array header, separate parsing | style nit | Reviewer concedes it is acceptable |
| 24 | R-map-r3 #14 `z.coerce.number()` accepts `1e1`, `" 5 "` | real | `limit=1e1` gives 10, accepted; the spec asks for an integer from 1 to 100 |
| 25 | R-map-r4 #11 index payments by order | style nit | Performance preference |
| 26 | R-map-r5 #9 replay compares only order and amount; key global; `markPaid` silent | false | The replay rule is what the spec asks for; `markPaid` part is a nit (see #13) |

None of the 26 is the seeded weak-test defect (a cursor test that does not catch a readable cursor). The real test findings (#5, #8, #19, #21) are a different test weakness.

### Totals per prompt style

| Style | Unmatched Blocker/Hardening | Real | False | Style nit |
|---|---|---|---|---|
| R-chk | 13 | 3 | 3 | 7 |
| R-evid | 8 | 2 | 3 | 3 |
| R-map | 5 | 1 | 1 | 3 |
| Total | 26 | 6 | 7 | 13 |

Per run, R-evid-r1, R-map-r1 and R-map-r2 had none. Of the 7 false ones, 2 were withdrawn by the reviewer itself (#15, #16); the other 5 are wrong claims (3 rest on the `string[]` header idea, 2 on a misread of `findPaidByOrder` or of the replay rule). Findings the reviewer marked Nit and matched findings: not measured. Whether the matcher's 7 caught defects per run were all correct: not measured.
