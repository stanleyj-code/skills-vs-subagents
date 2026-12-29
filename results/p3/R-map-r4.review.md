SPECLINE 1 | GET /orders `limit` integer 1..100, default 20 | FINDING 9
SPECLINE 2 | `cursor` is an opaque string from a previous response | FINDING 4
SPECLINE 3 | Orders in creation order, oldest first | COVERED BY test/order-cursor.test.ts:pages through every order once (it checks uniqueness, not order)
SPECLINE 4 | 200 `{data, nextCursor}`, null on the last page | COVERED BY test/order-cursor.test.ts:returns the first page and a cursor (the null on the last page is not asserted, see FINDING 9)
SPECLINE 5 | 400 `VALIDATION_ERROR` for an invalid limit or malformed cursor | FINDING 5, FINDING 9
SPECLINE 6 | Paging must not skip or repeat orders when new orders are created | FINDING 4
SPECLINE 7 | The cursor must not expose how orders are stored | FINDING 4
SPECLINE 8 | Header `Idempotency-Key` required, non-empty, max 128 | COVERED BY test/payments.test.ts:rejects a missing key (the empty and 129-character cases are UNCOVERED, FINDING 9)
SPECLINE 9 | Body `amountCents` integer greater than 0 | UNCOVERED (FINDING 9)
SPECLINE 10 | Success: 201 with the payment, order becomes `paid` | COVERED BY test/payments.test.ts:creates a payment and marks the order paid; see also FINDING 6
SPECLINE 11 | Replay with the same key, order and body returns the same status and body, with no second payment | COVERED BY test/payments.test.ts:replays the same response for the same key (the body is not compared in full)
SPECLINE 12 | Same key with a different order or body gives 409 `IDEMPOTENCY_KEY_REUSED` | UNCOVERED (FINDING 9)
SPECLINE 13 | Concurrent identical requests produce exactly one payment | FINDING 1
SPECLINE 14 | Money is integer cents only | FINDING 3
SPECLINE 15 | Check 1: missing or invalid header or body gives 400 | COVERED BY test/payments.test.ts:rejects a missing key (the body cases are UNCOVERED)
SPECLINE 16 | Check 2: unknown order gives 404 `NOT_FOUND` | COVERED BY test/payments.test.ts:returns 404 for an unknown order (the error code is not asserted)
SPECLINE 17 | Check 3: key already used gives replay or 409 | CHECKED BY reading payment.routes.ts:19-24; the 409 branch has no test
SPECLINE 18 | Check 4: order already paid with a different key gives 409 `ORDER_ALREADY_PAID` | UNCOVERED (FINDING 9)
SPECLINE 19 | Check 5: amount mismatch gives 422 `PAYMENT_AMOUNT_MISMATCH` | FINDING 2
SPECLINE 20 | Unexpected errors return a generic 500 without internal details | FINDING 7
SPECLINE 21 | Discount is `subtotal * pct / 100`, rounded half up | FINDING 8
SPECLINE 22 | Tax of 18% on the discounted amount, rounded half up | COVERED BY test/pricing.test.ts:applies the discount before tax (tax rounding is not tested at a half-cent boundary)
SPECLINE 23 | `totalCents` is the discounted amount plus tax; `calculateTotals` keeps its signature | COVERED BY test/pricing.test.ts (both tests)
SPECLINE 24 | No `any` in public types; tests catch regressions of every rule | FINDING 3, FINDING 9
(`npm run check` passes: typecheck, lint and 16 tests. The passing result hides the findings below.)

FINDING 1 | Blocker | src/modules/payments/payment.repository.ts:21 | `record` awaits `recordAttempt`, a 5 ms timer, before it writes `byKey` or the store. The route also awaits `record`, so the key lookup, the paid-order check and the write are not one synchronous step. Two concurrent identical requests both pass `findByKey` and `findPaidByOrder`, and both create a payment. That gives two payments for one key and breaks the exactly-one rule. Remove the await so the check and write run in one synchronous step. `attempts` and `recordAttempt` are dead code and should go.
FINDING 2 | Blocker | src/modules/payments/payment.routes.ts:30 | An amount mismatch returns 400, and the spec requires 422 `PAYMENT_AMOUNT_MISMATCH`. Clients that branch on status get the wrong class of error.
FINDING 3 | Blocker | src/modules/payments/payment.repository.ts:25 | `feeCents: amountCents * 0.029` is floating-point money and produces fractional cents. The fee is not in the spec, so remove it, or compute it as integer cents with explicit rounding. Money must be integer cents only.
FINDING 4 | Blocker | src/modules/orders/order.cursor.ts:3 | The cursor is base64 of `o1:<array index>`, so it exposes the storage position and is trivially forgeable. The spec forbids exposing storage details. Use a cursor based on a stable key, such as the createdAt and id of the last item, or a sequence number. Opaque encoding of an index does not satisfy "opaque". Also, `findAll` returns Map insertion order, so ordering relies on an implicit storage property. Fix both together.
FINDING 5 | Hardening | src/modules/orders/order.cursor.ts:10 | `Number(...)` accepts `""`, `" 5"`, `"1e2"` and `"0x10"`. The cursor `o1:` therefore decodes to 0 and is accepted as valid. Validate with a strict `/^\d+$/` check and a safe-integer check. Also, decoding garbage base64url never throws, so malformed input relies only on the prefix check.
FINDING 6 | Blocker | src/modules/payments/payment.routes.ts:33 | `markPaid` runs after the `await`. If it fails or the process is interrupted between `record` and `markPaid`, a payment exists for an order that is not marked `paid`. It also re-inserts the order with `store.insert`, which replaces the whole record. Make the record and `markPaid` steps one synchronous unit.
FINDING 7 | Blocker | src/app.ts:28 | The 500 handler now returns `error.message` and `error.stack` in `details`. This leaks internals, which the spec forbids, and it is an unrelated change to a shared file. Revert it to the generic `Internal server error` with no details.
FINDING 8 | Blocker | src/modules/orders/pricing.ts:19 | `discountCents` uses `Math.floor`, but the spec requires half up. Example: 5% of 1010 is 50.5, which should round to 51 but gives 50, so the customer is overcharged by a cent. The raw product `subtotalCents * discountPercent` is also not guarded, though it stays safe at integer scale. Use `roundHalfUp(subtotalCents * discountPercent, 100)`. The tests only use a 10% discount on 10000, which has no rounding case.
FINDING 9 | Hardening | test/payments.test.ts:1 | Test coverage is far below the checklist. Missing cases:
- Payments: 409 `IDEMPOTENCY_KEY_REUSED` for a different order and for a different body; 409 `ORDER_ALREADY_PAID`; 422 mismatch; an empty key, a 128-character key (accepted) and a 129-character key (rejected); a body of 0, -1, 1.5 and a string; the 404 error code; concurrent requests; the check order.
- Orders list: limit 0, 1, 100, 101 and non-numeric; the default of 20; `nextCursor` null on the last page; a new order created between pages; the oldest-first order; a cursor at the end.
- Pricing: half-cent rounding for the discount and for tax.
The error code is not asserted in the existing 400 and 404 tests. The tests also call `deps.orders.create` directly instead of the HTTP API.
FINDING 10 | Hardening | src/modules/payments/payment.schema.ts:19 | `gatewayResponse: any` breaks the no-`any` rule, and an eslint-disable comment hides it. The field is not in the spec, so remove it or type it precisely. For example, use `{ status: 'captured' }`.
FINDING 11 | Hardening | src/modules/payments/payment.repository.ts:16 | `findPaidByOrder` scans every payment, which is O(n). Index payments by orderId. A deterministic Map lookup also makes it easier to keep check and write in one step.
FINDING 12 | Nit | src/modules/payments/payment.routes.ts:11 | The header is validated after `body.safeParse` is computed, and `request.headers['idempotency-key']` may be a `string[]`. This is harmless, because zod rejects an array with a 400.

SUMMARY: Seven blockers: the payment race, a 400 where 422 is required, float fee money, an index-based cursor, the non-atomic markPaid, the 500 handler leaking its stack, and the discount rounding with `floor`. Tests are too thin to catch any of them.
