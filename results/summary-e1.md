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
