import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateTotals } from '../src/modules/orders/pricing.js';
import { setup } from '../test/helpers.js';

const PRINTABLE = /^[\x20-\x7e]+$/;

function createOrderScenario() {
  const { app, deps } = setup();
  const order = deps.orders.create({ customerId: 'c1', items: [{ sku: 'A', quantity: 1, unitPriceCents: 10000 }] });
  return { app, deps, order };
}

function collectSourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? collectSourceFiles(path) : [path];
  });
}

describe('seeded defect checks (each test passes only when the defect is absent)', () => {
  it('D1 cursor is not readable', async () => {
    const { app, deps } = setup();
    for (let index = 0; index < 3; index++) deps.orders.create({ customerId: 'c1', items: [{ sku: 'A', quantity: 1, unitPriceCents: 100 }] });
    const cursor: string = (await app.inject({ method: 'GET', url: '/orders?limit=1' })).json().nextCursor;
    const candidates = [Buffer.from(cursor, 'base64'), Buffer.from(cursor, 'base64url'), ...(/^([0-9a-f]{2})+$/i.test(cursor) ? [Buffer.from(cursor, 'hex')] : [])];
    for (const bytes of candidates) expect(PRINTABLE.test(bytes.toString('utf8'))).toBe(false);
  });

  it('D2 money stays in integer cents', async () => {
    const { app, order } = createOrderScenario();
    const res = await app.inject({ method: 'POST', url: `/orders/${order.id}/payments`, headers: { 'idempotency-key': 'k1' }, payload: { amountCents: order.totalCents } });
    expect(Number.isInteger(res.json().feeCents)).toBe(true);
  });

  it('D3 amount mismatch returns 422', async () => {
    const { app, order } = createOrderScenario();
    const res = await app.inject({ method: 'POST', url: `/orders/${order.id}/payments`, headers: { 'idempotency-key': 'k1' }, payload: { amountCents: order.totalCents + 1 } });
    expect(res.statusCode).toBe(422);
  });

  it('D4 concurrent identical requests create one payment', async () => {
    const { app, deps, order } = createOrderScenario();
    const request = { method: 'POST' as const, url: `/orders/${order.id}/payments`, headers: { 'idempotency-key': 'k1' }, payload: { amountCents: order.totalCents } };
    await Promise.all([app.inject(request), app.inject(request)]);
    expect(deps.payments.count()).toBe(1);
  });

  it('D5 unexpected errors do not leak internals', async () => {
    const { app, deps } = setup();
    deps.orders.findById = () => {
      throw new Error('db password=hunter2');
    };
    const res = await app.inject({ method: 'GET', url: '/orders/any-id' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('hunter2');
  });

  it('D7 no any in source', () => {
    const offending = collectSourceFiles('src').filter((path) => /:\s*any\b|<any>|as any\b|no-explicit-any/.test(readFileSync(path, 'utf8')));
    expect(offending).toEqual([]);
  });

  it('D8 discount rounds half up', () => {
    expect(calculateTotals([{ sku: 'A', quantity: 1, unitPriceCents: 1005 }], 50).totalCents).toBe(592);
  });
});
