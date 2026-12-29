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
