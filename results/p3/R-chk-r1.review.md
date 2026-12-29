FINDING 1 | Blocker | src/modules/payments/payment.repository.ts:24 | `record` awaits a 5ms timer before it inserts anything or sets `byKey`, and the route does `findByKey` and `findPaidByOrder` before that await. Two concurrent requests with the same key both pass the checks, so two payments are created. That breaks the "exactly one payment" rule. The check and the write need to happen in one synchronous step, or an in-flight entry has to be reserved first. The `recordAttempt` delay and the `attempts` set do nothing useful and should be removed.
FINDING 2 | Blocker | src/app.ts:28 | The 500 handler now returns `error.message` and `error.stack` to the client. The spec requires a generic `INTERNAL_ERROR` with no internal details. This leaks internals, and it is an unrelated change that was not asked for.
FINDING 3 | Blocker | src/modules/payments/payment.routes.ts:29 | `PAYMENT_AMOUNT_MISMATCH` returns 400, but the spec says 422. `AppError(400, ...)` is the wrong status.
FINDING 4 | Blocker | src/modules/payments/payment.repository.ts:30 | `feeCents: amountCents * 0.029` is floating-point money and is usually not an integer. The spec says money is integer cents only. The spec does not ask for a fee, so remove the field. If a fee is kept, compute it with integer rounding.
FINDING 5 | Blocker | src/modules/payments/payment.schema.ts:17 | `gatewayResponse: any` is a public type that uses `any`, and an eslint-disable comment hides it. The spec and checklist forbid `any`. The field is also not in the spec, so remove it or type it precisely.
FINDING 6 | Blocker | src/modules/orders/pricing.ts:18 | The discount uses `Math.floor`, but the spec says round half up. For example, 1 cent at 50% should give a 1-cent discount and gives 0, so the order is still overcharged. Use `roundHalfUp(subtotalCents * discountPercent, 100)`.
FINDING 7 | Blocker | src/modules/orders/order.cursor.ts:3 | The cursor is just the base64 of `o1:<array index>`. It exposes the storage index and is trivially forgeable, which the spec forbids. Use an opaque token based on the last order's id or createdAt plus a sequence number, not a position.
FINDING 8 | Hardening | src/modules/orders/order.routes.ts:28 | Paging is by array offset into `findAll()`. It only avoids skipping or repeating orders because the store is append-only. `markPaid` re-inserts an existing Map key, which keeps its position today, but this is fragile. Any deletion or reordering would break paging. Anchor on the last-seen order instead of an offset.
FINDING 9 | Hardening | src/modules/payments/payment.routes.ts:11 | Header and body are both parsed up front, but the replay and 409 checks compare only `amountCents` and `orderId` against stored state. A replay returns the original payment object, so the status and body match. The one-order-one-payment check (`findPaidByOrder`) is also separate from the write. Make "key lookup, order-paid check and insert" a single atomic repository method.
FINDING 10 | Hardening | src/modules/orders/order.repository.ts:37 | `markPaid` silently does nothing for a missing order, and it is called after the awaited `record`. If the order changes in between, the payment exists but the order is not marked paid. Do both updates in the same synchronous step.
FINDING 11 | Hardening | src/modules/payments/payment.routes.ts:27 | The order-already-paid check looks at the payments store, not `order.status`. It is also mixed in with the key-replay logic. Once the atomic fix from FINDING 9 is in place, this check must still run after the key check and before the amount check. A test needs to prove that order.
FINDING 12 | Hardening | test/payments.test.ts:1 | Payment test coverage is thin. Missing cases:
- invalid or oversized (129 chars) key, and an empty key
- the `amountCents` boundaries 0, -1, a non-integer and a string
- 409 `IDEMPOTENCY_KEY_REUSED` for a different body and for a different order
- 409 `ORDER_ALREADY_PAID`
- 422 `PAYMENT_AMOUNT_MISMATCH`
- concurrent identical requests producing one payment
- the check order
- no assertion of the error code on any failure
The 404 test and the missing-key test check status only.
FINDING 13 | Hardening | test/order-cursor.test.ts:1 | Missing cases:
- `limit` 0, 101, a non-integer and non-numeric (400)
- limit boundaries 1 and 100, and the default of 20
- `nextCursor` null on the last page
- creating an order between pages without a skip or repeat
- creation order, oldest first
- a cursor that does not leak the index
The "pages through" test only checks that the set of ids is unique, not their order. The seed helper also shares no state cleanup, so check that tests stay independent.
FINDING 14 | Hardening | test/pricing.test.ts:1 | Pricing tests cover only one discount case. They do not cover half-up rounding at the .5 boundaries of both the discount and the tax, 0% and 100% discounts, or an empty item list. A regression to `floor` or `round` would not be caught.
FINDING 15 | Nit | src/modules/payments/payment.routes.ts:11 | `ValidationError` is thrown for the key only after the body is also parsed. Behaviour is fine, but parsing the body first is unnecessary work. Also, `TAX_RATE` was renamed to `TAX_RATE_PERCENT` in `pricing.ts`, which changes an exported name. Check that nothing else imports `TAX_RATE`.
SUMMARY: Not mergeable. There is a double-payment race, a stack-trace leak in the 500 handler, and a wrong 422 status. Money handling is also wrong (float fee, floored discount), and the cursor exposes the array index. Tests are far short of the spec's coverage. I did not run `npm run check`.
