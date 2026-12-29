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
