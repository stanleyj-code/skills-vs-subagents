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
