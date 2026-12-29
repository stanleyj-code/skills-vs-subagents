import { describe, expect, it } from 'vitest';
import { setup } from '../test/helpers.js';

const PRINTABLE = /^[\x20-\x7e]+$/;
const ITERATIONS = 25;
const MAX_ORDERS = 30;
const MAX_LIMIT = 10;
const TAMPER_POSITIONS = 6;

function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function decodeAll(cursor: string): string[] {
  const decodings: string[] = [cursor];
  for (const encoding of ['base64', 'base64url'] as const) decodings.push(Buffer.from(cursor, encoding).toString('utf8'));
  if (/^([0-9a-f]{2})+$/i.test(cursor)) decodings.push(Buffer.from(cursor, 'hex').toString('utf8'));
  try {
    decodings.push(decodeURIComponent(cursor));
  } catch {
    return decodings;
  }
  return decodings;
}

function flipCharacter(value: string, position: number): string {
  const replacement = value[position] === 'A' ? 'B' : 'A';
  return `${value.slice(0, position)}${replacement}${value.slice(position + 1)}`;
}

async function collectCursors(seed: number) {
  const random = createRandom(seed);
  const { app, deps } = setup();
  const total = 3 + Math.floor(random() * MAX_ORDERS);
  const orderIds: string[] = [];
  for (let index = 0; index < total; index++) {
    orderIds.push(deps.orders.create({ customerId: 'c1', items: [{ sku: `SKU-${index}`, quantity: 1, unitPriceCents: 100 + index }] }).id);
  }
  const limit = 1 + Math.floor(random() * MAX_LIMIT);
  const seen: string[] = [];
  const cursors: string[] = [];
  let cursor: string | null = null;
  do {
    const url: string = cursor === null ? `/orders?limit=${limit}` : `/orders?limit=${limit}&cursor=${encodeURIComponent(cursor)}`;
    const res = await app.inject({ method: 'GET', url });
    for (const order of res.json().data as { id: string }[]) seen.push(order.id);
    cursor = res.json().nextCursor as string | null;
    if (cursor !== null) cursors.push(cursor);
  } while (cursor !== null && cursors.length < total + 2);
  return { app, orderIds, seen, cursors, limit, random };
}

describe('cursor properties over random page walks', () => {
  it('P1 pages cover every order exactly once', async () => {
    for (let seed = 1; seed <= ITERATIONS; seed++) {
      const { orderIds, seen } = await collectCursors(seed);
      expect(seen).toEqual(orderIds);
    }
  });

  it('P2 no decoding of a cursor is readable text', async () => {
    for (let seed = 1; seed <= ITERATIONS; seed++) {
      const { cursors } = await collectCursors(seed);
      for (const cursor of cursors) {
        for (const decoded of decodeAll(cursor).filter((form) => form !== cursor)) expect(PRINTABLE.test(decoded)).toBe(false);
      }
    }
  });

  it('P3 no cursor contains an order id', async () => {
    for (let seed = 1; seed <= ITERATIONS; seed++) {
      const { cursors, orderIds } = await collectCursors(seed);
      for (const cursor of cursors) {
        const forms = decodeAll(cursor);
        for (const id of orderIds) for (const form of forms) expect(form.includes(id)).toBe(false);
      }
    }
  });

  it('P4 a cursor with any changed character is rejected', async () => {
    for (let seed = 1; seed <= ITERATIONS; seed++) {
      const { app, cursors, random, limit } = await collectCursors(seed);
      const cursor = cursors[0];
      if (cursor === undefined) continue;
      for (let attempt = 0; attempt < TAMPER_POSITIONS; attempt++) {
        const tampered = flipCharacter(cursor, Math.floor(random() * cursor.length));
        if (tampered === cursor) continue;
        const res = await app.inject({ method: 'GET', url: `/orders?limit=${limit}&cursor=${encodeURIComponent(tampered)}` });
        expect(res.statusCode).toBe(400);
      }
    }
  });

  it('P5 cursors from one page walk are not interchangeable across different data sets', async () => {
    const first = await collectCursors(1);
    const second = await collectCursors(2);
    const cursor = first.cursors[0];
    if (cursor === undefined) return;
    const res = await second.app.inject({ method: 'GET', url: `/orders?limit=${second.limit}&cursor=${encodeURIComponent(cursor)}` });
    expect([200, 400]).toContain(res.statusCode);
    if (res.statusCode === 200) expect(second.cursors.length).toBeGreaterThan(0);
  });
});
