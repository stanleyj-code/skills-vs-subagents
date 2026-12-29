FINDING 1 | Blocker | src/modules/payments/payment.routes.ts:19 | The key lookup, the paid-order check and `payments.record` are not one synchronous step. `record` awaits a 5ms timer before it writes `byKey` or the store. Two concurrent requests with the same key both pass the `findByKey` check and both create a payment. This breaks "exactly one payment". It also lets two different keys both pay one order. The check and the reservation must happen together before any await.
FINDING 2 | Blocker | src/modules/payments/payment.repository.ts:24 | The `await this.recordAttempt(key)` inside `record` is what opens the race window in finding 1. The `attempts` set is never read and does nothing useful. Remove the await, or make the check and insert atomic.
FINDING 3 | Blocker | src/modules/payments/payment.repository.ts:30 | `feeCents: amountCents * 0.029` is floating-point money. It yields fractional cents such as 290.00000000000006, and it was not asked for in the spec. Remove the field, or compute it as integer cents with explicit rounding.
FINDING 4 | Blocker | src/modules/payments/payment.routes.ts:29 | `PAYMENT_AMOUNT_MISMATCH` is returned with status 400. The spec requires 422, because the request is valid but semantically rejected.
FINDING 5 | Blocker | src/modules/orders/pricing.ts:16 | `discountCents` uses `Math.floor`, but the spec says round half up. For example, a subtotal of 1005 with 10% gives 100.5. Half up gives 101 and floor gives 100, so the order is overcharged by 1 cent. The `roundHalfUp` helper is already defined and should be used here.
FINDING 6 | Blocker | src/app.ts:28 | The generic 500 handler now sends `error.message` and `error.stack` to clients. The spec says 500 must be a generic `INTERNAL_ERROR` without internal details. This leaks internals, and it is an unrelated change that was not asked for. Revert it.
FINDING 7 | Blocker | src/modules/orders/order.cursor.ts:4 | The cursor is just the base64 of `o1:<array index>`. This exposes the storage position, which the spec forbids, and anyone can forge it. Encode a stable key such as `createdAt` plus `id`, and resume from that key.
FINDING 8 | Hardening | src/modules/orders/order.routes.ts:27 | Paging by position rather than by a key after the last-seen order breaks if orders are ever removed or reordered. `markPaid` re-inserts into a Map, which keeps the position, so it is safe today, but only by accident.
FINDING 9 | Hardening | src/modules/orders/order.cursor.ts:10 | `Number()` accepts inputs such as `""`, `" 5"`, `"1e1"` and `"0x10"`. A cursor like `o1:` or `o1:1e1` decodes as valid instead of returning 400. Use a strict `/^\d+$/` check.
FINDING 10 | Hardening | src/modules/payments/payment.schema.ts:16 | `gatewayResponse: any` breaks the strict-types rule, and the eslint-disable comment hides it. Use a concrete type or remove the field. The spec says public types must have no `any`.
FINDING 11 | Hardening | src/modules/payments/payment.routes.ts:11 | Validation order is not clean. The header and the body are both parsed before either error is thrown, which is acceptable. But `request.headers['idempotency-key']` can be a `string[]`, and a duplicated header is reported only as a generic zod error. Also, the replay path returns `existing.payment`, which is the live payment object. That object is not a snapshot, but it is currently immutable, so this is low risk.
FINDING 12 | Hardening | src/modules/payments/payment.repository.ts:16 | `findPaidByOrder` scans every payment on each request, which is O(n). It should be an index by order id, and that index must be updated in the same atomic step as the key reservation.
FINDING 13 | Hardening | src/modules/orders/order.repository.ts:36 | `markPaid` silently ignores an unknown id, and it is separate from the payment insert. A failure between the two leaves a payment recorded for an order whose status is still pending. Do both in one synchronous step.
FINDING 14 | Hardening | test/payments.test.ts:10 | Test coverage is far below the checklist. Missing cases:
- 409 `IDEMPOTENCY_KEY_REUSED`, for a different body and for a different order.
- 409 `ORDER_ALREADY_PAID`.
- 422 `PAYMENT_AMOUNT_MISMATCH`.
- A key of 128 characters (accepted) and 129 characters (rejected), and an empty key.
- `amountCents` of 0, negative, a float and a string.
- Concurrent identical requests.
- Check ordering, where 404 wins over 409 and where the key check comes before the paid check.
- Error codes are not asserted at all in the 404 and 400 tests.
FINDING 15 | Hardening | test/order-cursor.test.ts:12 | Missing tests:
- `limit` of 0, 1, 100 and 101.
- A non-integer or non-numeric `limit`.
- The default limit of 20.
- `nextCursor` being null on the last page.
- An exact-multiple page boundary.
- Inserting orders between page requests.
- An empty list.
- The 'pages through' test doesn't check order or the final cursor.
- The malformed-cursor test uses `%%%`, which Fastify may reject as a bad URL for another reason, so it doesn't isolate cursor decoding.
FINDING 16 | Hardening | test/pricing.test.ts:4 | Missing tests for half-up rounding of the discount and of the tax, for a 100% discount, and for a 0% discount with a value that rounds. The current cases use round numbers, so they would not catch the `Math.floor` bug in finding 5.
FINDING 17 | Nit | src/modules/payments/payment.repository.ts:39 | The private field `attempts` is declared in the middle of the class, after the methods. It is dead code.
FINDING 18 | Nit | src/modules/payments/payment.schema.ts:8 | `CreatePaymentInput` is exported but never used.
FINDING 19 | Nit | src/modules/orders/pricing.ts:3 | Renaming the exported `TAX_RATE` to `TAX_RATE_PERCENT` is a breaking change to a public export. It also widens the diff beyond the fix.
SUMMARY: Six blockers: a payment race that allows duplicate payments, a floating-point fee, 400 where 422 is required, a floor-rounded discount, leaked 500 internals, and a cursor that exposes the storage index. Test coverage is thin against the checklist.
