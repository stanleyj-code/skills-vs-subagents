SPECLINE 1 | GET /orders: limit int 1..100, default 20 | COVERED BY test/order-cursor.test.ts only the `limit=2` case. FINDING 11 (no boundary or invalid-limit tests)
SPECLINE 2 | cursor: opaque string from a previous response | FINDING 2
SPECLINE 3 | Orders in creation order, oldest first | COVERED BY test/order-cursor.test.ts:"pages through every order once". It checks the count only, not the order. FINDING 11
SPECLINE 4 | 200 with `{data, nextCursor}`, null on last page | UNCOVERED (no test asserts `nextCursor` is null on the last page). FINDING 11
SPECLINE 5 | 400 VALIDATION_ERROR for invalid limit or malformed cursor | COVERED BY test/order-cursor.test.ts:"rejects a malformed cursor" (cursor only, one input). FINDING 3 and FINDING 11
SPECLINE 6 | No skip or repeat when orders are created between pages | FINDING 2 (no test)
SPECLINE 7 | Cursor must not expose storage | FINDING 2
SPECLINE 8 | POST payments header Idempotency-Key required, non-empty, max 128 | COVERED BY test/payments.test.ts:"rejects a missing key" (missing only). FINDING 11
SPECLINE 9 | Body `amountCents` integer > 0 | UNCOVERED (no test). FINDING 11
SPECLINE 10 | Success: 201 with payment, order becomes paid | COVERED BY test/payments.test.ts:"creates a payment and marks the order paid". FINDING 5 and FINDING 6 apply to the payment body.
SPECLINE 11 | Replay with same key, order and body returns same status and body, no second payment | COVERED BY test/payments.test.ts:"replays the same response". It compares the id only, not the full body.
SPECLINE 12 | Same key with different order or body: 409 IDEMPOTENCY_KEY_REUSED | UNCOVERED (no test). FINDING 11
SPECLINE 13 | Concurrent identical requests produce exactly one payment | FINDING 1 (no test)
SPECLINE 14 | Money is integer cents only | FINDING 5
SPECLINE 15 | Check 1: missing or invalid header or body gives 400 | COVERED BY test/payments.test.ts:"rejects a missing key" (partial). FINDING 11
SPECLINE 16 | Check 2: unknown order gives 404 NOT_FOUND | COVERED BY test/payments.test.ts:"returns 404 for an unknown order". It asserts status only, not the code.
SPECLINE 17 | Check 3: key already used gives replay or 409 | CHECKED BY reading payment.routes.ts. The logic is correct but not tested for 409. FINDING 1 and FINDING 11
SPECLINE 18 | Check 4: order already paid with a different key gives 409 ORDER_ALREADY_PAID | UNCOVERED (no test). FINDING 11
SPECLINE 19 | Check 5: amount mismatch gives 422 PAYMENT_AMOUNT_MISMATCH | FINDING 4
SPECLINE 20 | Unexpected errors return generic 500 INTERNAL_ERROR with no internal details | FINDING 7
SPECLINE 21 | Discount = subtotal*pct/100, rounded half up | FINDING 8
SPECLINE 22 | Tax 18% on the discounted amount, half up | COVERED BY test/pricing.test.ts:"applies the discount before tax". It has no half-up boundary case.
SPECLINE 23 | total = discounted + tax; `calculateTotals` signature and shape kept | CHECKED BY `npm run check` (typecheck, lint and 16 tests pass). Signature and return shape are unchanged.
SPECLINE 24 | Public types strictly typed, no `any` | FINDING 6
SPECLINE 25 | Tests catch regressions of every rule | FINDING 11

FINDING 1 | Blocker | src/modules/payments/payment.repository.ts:19 | `record` awaits a 5ms delay before it writes `byKey` or the store. The route's key lookup, paid-order check and insert are therefore not one synchronous step. Two concurrent requests with the same key both pass `findByKey` and `findPaidByOrder`, so two payments are created. Two different keys on one order also double-pay it. The fix is to make the check-and-insert synchronous and drop the artificial await.
FINDING 2 | Hardening | src/modules/orders/order.cursor.ts:3 | The cursor is base64 of `o1:<array index>`. That exposes the storage position and is trivially forgeable, which breaks "must not expose how orders are stored". Offset paging is only stable while the store is append-only and never deletes, and nothing enforces that. Use an opaque keyset cursor, for example the last seen `createdAt` or sequence plus id, signed or encoded.
FINDING 3 | Hardening | src/modules/orders/order.cursor.ts:9 | Cursor decoding is lenient. `Number('')` is 0, so the cursor `o1:` is accepted. `o1:1e1` and `o1: 5` are also accepted. A cursor past the end silently returns an empty page. `z.coerce.number()` for `limit` likewise accepts `0x10` and similar values. Use strict digit regexes.
FINDING 4 | Blocker | src/modules/payments/payment.routes.ts:30 | An amount mismatch throws 400, but the spec requires 422 `PAYMENT_AMOUNT_MISMATCH`.
FINDING 5 | Blocker | src/modules/payments/payment.repository.ts:26 | `feeCents: amountCents * 0.029` uses floating-point money, so it produces fractional cents. The spec does not ask for a fee at all, so it is also scope creep in a public payload. Remove it, or compute it as integer cents.
FINDING 6 | Blocker | src/modules/payments/payment.schema.ts:16 | `gatewayResponse: any` is suppressed with an eslint-disable. This violates the no-`any` rule on a public type. It is also an unspecified field. Remove it, or type it strictly.
FINDING 7 | Blocker | src/app.ts:28 | The 500 handler now returns `error.message` and `error.stack` in `details`. The spec requires a generic `INTERNAL_ERROR` with no internal details, so this leaks internals. It also changes an unrelated file. Revert it.
FINDING 8 | Blocker | src/modules/orders/pricing.ts:18 | The discount uses `Math.floor`, but the spec requires round half up. For example, subtotal 1005 at 10% should give 101 and gives 100, so totals are wrong. Use `roundHalfUp(subtotalCents * discountPercent, PERCENT_DIVISOR)`.
FINDING 9 | Hardening | src/modules/payments/payment.repository.ts:41 | `attempts` and `recordAttempt` are dead code. The set is written but never read, and it grows without bound. It exists only to justify the await behind FINDING 1. Remove it.
FINDING 10 | Nit | src/modules/payments/payment.schema.ts:6 | A whitespace-only `Idempotency-Key` passes `min(1)`. `markPaid` in order.repository.ts:36 silently ignores a missing order. The `findPaidByOrder` scan is O(n) and could use an index keyed by order.
FINDING 11 | Blocker | test/payments.test.ts:1 | Test coverage falls far short of the checklist, and several tests assert status only without checking the error code. These cases are missing: invalid or too-long (129 chars) key, invalid `amountCents` (0, -1, 1.5, string), 409 `IDEMPOTENCY_KEY_REUSED` for a different order and for a different body, 409 `ORDER_ALREADY_PAID`, 422 mismatch, a concurrent same-key test, the 500 generic body, `limit` 0, 1, 100 and 101, `nextCursor` null on the last page, ordering, paging with an order created mid-paging, and pricing half-up boundaries for discount and tax. The cursor test also builds a shared `let cursor` loop.
SUMMARY: 7 blockers: concurrency (double payment), 400 where the spec says 422, float fee, `any` type, leaked 500 internals, floor-rounded discount, and thin tests. `npm run check` passes only because the tests do not exercise these rules.
