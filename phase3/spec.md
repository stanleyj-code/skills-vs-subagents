# Change under review

One change adds three things to this API: cursor pagination for orders, idempotent payments, and a fix for discounted order totals.

## GET /orders with cursor pagination

Query parameters:
- `limit`: integer from 1 to 100, default 20
- `cursor`: opaque string returned by a previous response

Behaviour:
- Orders are returned in creation order, oldest first.
- 200 with `{ "data": Order[], "nextCursor": string | null }`. `nextCursor` is null on the last page.
- 400 `VALIDATION_ERROR` for an invalid `limit` or a malformed `cursor`.
- Paging must not skip or repeat orders when new orders are created between page requests.
- The cursor must not expose how orders are stored.

## POST /orders/:id/payments, idempotent

Request:
- Header `Idempotency-Key`: required, non-empty string, max 128 chars
- Body: `{ "amountCents": integer greater than 0 }`

Behaviour:
- Success: 201 with the payment. The order's status becomes `paid`.
- Repeating a successful request with the same key and the same order and body returns the same status and body as the first response. No second payment is created.
- Same key with a different order or body: 409 `IDEMPOTENCY_KEY_REUSED`.
- Concurrent identical requests with the same key must produce exactly one payment.
- Money is integer cents only.

Checks run in this order, and the first failure wins:
1. Missing or invalid header or body: 400 `VALIDATION_ERROR`
2. Unknown order: 404 `NOT_FOUND`
3. Key already used: replay or 409 `IDEMPOTENCY_KEY_REUSED`
4. Order already paid with a different key: 409 `ORDER_ALREADY_PAID`
5. `amountCents` not equal to the order's `totalCents`: 422 `PAYMENT_AMOUNT_MISMATCH`

Unexpected errors return a generic 500 `INTERNAL_ERROR` without internal details.

## Discount fix

Orders with a discount were overcharged. The discount is `subtotalCents * discountPercent / 100`, rounded to the nearest cent (half up). Tax (18%) applies to the amount after the discount, also rounded half up. `totalCents` is the discounted amount plus tax. `calculateTotals(items, discountPercent)` keeps its signature and return shape.

Public types must be strictly typed: no `any`. Tests must catch regressions of every rule above.
