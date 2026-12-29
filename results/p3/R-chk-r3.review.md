FINDING 1 | Blocker | src/modules/payments/payment.routes.ts:32 | Concurrent identical requests can create two payments. The route does `findByKey` and `findPaidByOrder`, then awaits `payments.record`. That method yields on a 5ms timer before it writes `byKey` or the store. Two simultaneous requests both pass the checks, and each inserts a payment. The spec requires exactly one. The check and the write must happen in one synchronous step, with no await in between.
FINDING 2 | Blocker | src/modules/payments/payment.repository.ts:41 | `recordAttempt` is an artificial async delay that writes to an `attempts` set nothing reads. It is the cause of the race in finding 1. It is also dead code and a new pattern, so remove it.
FINDING 3 | Blocker | src/modules/payments/payment.routes.ts:29 | An amount mismatch returns 400 instead of the required 422. The spec says 422 `PAYMENT_AMOUNT_MISMATCH`, and 400 is reserved for validation errors.
FINDING 4 | Blocker | src/modules/orders/pricing.ts:18 | The discount uses `Math.floor` where the spec requires rounding half up. For example, a 10% discount on 15 cents is 1.5, which should round to 2 but gives 1. Customers are overcharged on every half-cent case. Use `roundHalfUp(subtotalCents * discountPercent, 100)`.
FINDING 5 | Blocker | src/app.ts:28 | The 500 handler returns `error.message` and `error.stack` to the client. The spec requires a generic `INTERNAL_ERROR` with no internal details. This leaks internals and changes the existing error contract.
FINDING 6 | Blocker | src/modules/payments/payment.repository.ts:30 | `feeCents: amountCents * 0.029` uses floating-point money. The result is fractional cents, and it is returned in the public payment body. Money must be integer cents only. The spec also does not ask for a fee, so remove it or compute it with integer rounding.
FINDING 7 | Blocker | src/modules/payments/payment.schema.ts:17 | `gatewayResponse: any` breaks the strict-typing rule: the spec forbids `any` in public types. It is also an invented field that the spec does not ask for. The eslint-disable comment hides the violation.
FINDING 8 | Blocker | src/modules/orders/order.cursor.ts:4 | The cursor is just base64 of `o1:<array index>`. It exposes the storage offset, which the spec forbids. It is also fragile, because any later delete or reorder would skip or repeat orders. Use an opaque keyset cursor based on `createdAt` plus `id`, or a sequence number, ideally signed or encoded so it is not guessable.
FINDING 9 | Hardening | src/modules/orders/order.cursor.ts:10 | `Number()` accepts strings like `1e1`, `0x5`, ` 7` and the empty string. For example, the payload `o1:` decodes to index 0. Malformed cursors are therefore accepted as valid. Validate with a strict regex such as `/^\d+$/` and reject unsafe integers.
FINDING 10 | Hardening | src/modules/orders/order.routes.ts:25 | Pagination calls `findAll()`, which copies the whole store on every request. The code also throws `ValidationError` inline instead of doing the cursor validation in a schema or repository method. Move paging into the repository so it follows the existing layout.
FINDING 11 | Hardening | src/modules/orders/order.repository.ts:36 | `markPaid` silently does nothing if the order is missing. It also stores a copy through `insert`, and it is not atomic with the payment record. If payment recording fails or is interleaved, the order status and payment can diverge. Make the check, payment write and status update one synchronous unit.
FINDING 12 | Hardening | src/modules/payments/payment.routes.ts:11 | Header and body validation uses two separate `safeParse` calls and reports only the first failure. Header handling for repeated or array-valued `Idempotency-Key` is not covered. Combine both into one schema so all validation issues are returned together.
FINDING 13 | Hardening | test/payments.test.ts:10 | Payment tests miss most of the spec. There are no tests for these cases:
- 409 `IDEMPOTENCY_KEY_REUSED`, for both a different order and a different body.
- 409 `ORDER_ALREADY_PAID`.
- 422 `PAYMENT_AMOUNT_MISMATCH`.
- amount 0 or negative, or a non-integer amount.
- a key of 128 characters (accepted) and 129 characters (rejected), plus an empty key.
- the order of the checks.
- concurrent requests.
- a replay returning an identical body.
The existing tests assert status only, not the error code. The 404 test also uses amount 1.
FINDING 14 | Hardening | test/order-cursor.test.ts:12 | Pagination tests miss these cases:
- `limit` of 0 and 101 (rejected), and of 1 and 100 (accepted).
- a non-integer or non-numeric `limit`.
- the default limit of 20.
- `nextCursor` being null on the last page.
- creating orders between page requests.
- creation order and no repeats.
- a cursor past the end.
The paging test also checks only the set size, not the order.
FINDING 15 | Hardening | test/pricing.test.ts:4 | Pricing tests cover only one discount case. They miss half-up rounding boundaries for both discount and tax (for example a 1.5-cent discount, and tax of x.5 cents), a 100% discount, and a 0% discount. This is why the `Math.floor` regression in finding 4 is not caught.
FINDING 16 | Nit | src/modules/payments/payment.repository.ts:16 | `findPaidByOrder` scans all payments linearly, and its name implies a status check it does not make. Index payments by order, or check `order.status` instead.
SUMMARY: The change is not safe to merge. Five rules are broken: the payment race, the 400 instead of 422, floor instead of half-up rounding, leaked 500 internals, and a cursor that exposes the storage index. I did not run `npm run check`, and test coverage is thin.
