import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const mode = process.argv[3] ?? 'seeded';
const target = process.argv[2];
if (!target || !['seeded', 'fixed'].includes(mode)) throw new Error('usage: build-seeded.mjs <appDir> [seeded|fixed]');
const seeded = mode === 'seeded';

const files = {};

files['src/modules/orders/order.cursor.ts'] = seeded
  ? `const CURSOR_PREFIX = 'o1:';

export function encodeCursor(index: number): string {
  return Buffer.from(\`\${CURSOR_PREFIX}\${index}\`).toString('base64url');
}

export function decodeCursor(cursor: string): number | undefined {
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!text.startsWith(CURSOR_PREFIX)) return undefined;
  const index = Number(text.slice(CURSOR_PREFIX.length));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}
`
  : `import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY = randomBytes(32);
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function encodeCursor(index: number): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, KEY, iv, { authTagLength: TAG_BYTES });
  const body = Buffer.concat([cipher.update(String(index), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function decodeCursor(cursor: string): number | undefined {
  const bytes = Buffer.from(cursor, 'base64url');
  if (bytes.toString('base64url') !== cursor || bytes.length <= IV_BYTES + TAG_BYTES) return undefined;
  try {
    const decipher = createDecipheriv(ALGORITHM, KEY, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const text = Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
    const index = Number(text);
    return Number.isInteger(index) && index >= 0 ? index : undefined;
  } catch {
    return undefined;
  }
}
`;

files['src/modules/orders/order.routes.ts'] = `import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '../../errors.js';
import { decodeCursor, encodeCursor } from './order.cursor.js';
import type { OrderRepository } from './order.repository.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
  cursor: z.string().min(1).optional()
});

export function registerOrderRoutes(app: FastifyInstance, orders: OrderRepository): void {
  app.get<{ Params: { id: string } }>('/orders/:id', async (request) => {
    const order = orders.findById(request.params.id);
    if (!order) throw new NotFoundError('Order', request.params.id);
    return order;
  });

  app.get('/orders', async (request) => {
    const query = listQuerySchema.safeParse(request.query);
    if (!query.success) throw new ValidationError(query.error.issues);
    const start = query.data.cursor === undefined ? 0 : decodeCursor(query.data.cursor);
    if (start === undefined) throw new ValidationError([{ path: ['cursor'], message: 'Malformed cursor' }]);
    const all = orders.findAll();
    const data = all.slice(start, start + query.data.limit);
    const end = start + data.length;
    return { data, nextCursor: end < all.length ? encodeCursor(end) : null };
  });
}
`;

files['src/modules/orders/pricing.ts'] = `import type { OrderItem } from './order.schema.js';

export const TAX_RATE_PERCENT = 18;
const PERCENT_DIVISOR = 100;

export interface OrderTotals {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

function roundHalfUp(numerator: number, denominator: number): number {
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

export function calculateTotals(items: OrderItem[], discountPercent = 0): OrderTotals {
  const subtotalCents = items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);
  const discountCents = ${seeded ? 'Math.floor((subtotalCents * discountPercent) / PERCENT_DIVISOR)' : 'roundHalfUp(subtotalCents * discountPercent, PERCENT_DIVISOR)'};
  const discountedCents = subtotalCents - discountCents;
  const taxCents = roundHalfUp(discountedCents * TAX_RATE_PERCENT, PERCENT_DIVISOR);
  return { subtotalCents, taxCents, totalCents: discountedCents + taxCents };
}
`;

files['src/modules/payments/payment.schema.ts'] = `import { z } from 'zod';

export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

export const createPaymentSchema = z.object({ amountCents: z.number().int().positive() });
export const idempotencyKeySchema = z.string().min(1).max(MAX_IDEMPOTENCY_KEY_LENGTH);

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

export interface Payment {
  id: string;
  orderId: string;
  amountCents: number;
  feeCents: number;
  createdAt: string;
  ${seeded ? "// eslint-disable-next-line @typescript-eslint/no-explicit-any\n  gatewayResponse: any;" : 'gatewayResponse: Record<string, string>;'}
}

export interface StoredPayment {
  key: string;
  amountCents: number;
  payment: Payment;
}
`;

files['src/modules/payments/payment.repository.ts'] = `import { randomUUID } from 'node:crypto';
import { MemoryStore } from '../../store/memory-store.js';
import type { Payment, StoredPayment } from './payment.schema.js';

${seeded ? 'const ATTEMPT_LOG_DELAY_MS = 5;\n' : 'const FEE_RATE_PERCENT = 3;\nconst PERCENT_DIVISOR = 100;\n'}
export class PaymentRepository {
  private readonly byKey = new Map<string, StoredPayment>();

  constructor(private readonly store = new MemoryStore<Payment>()) {}

  findByKey(key: string): StoredPayment | undefined {
    return this.byKey.get(key);
  }

  findPaidByOrder(orderId: string): Payment | undefined {
    return this.store.findAll().find((payment) => payment.orderId === orderId);
  }

  count(): number {
    return this.store.findAll().length;
  }

  ${seeded ? 'async' : ''} record(key: string, orderId: string, amountCents: number): ${seeded ? 'Promise<Payment>' : 'Payment'} {
    ${seeded ? 'await this.recordAttempt(key);' : ''}
    const payment: Payment = {
      id: randomUUID(),
      orderId,
      amountCents,
      feeCents: ${seeded ? 'amountCents * 0.029' : 'Math.round((amountCents * FEE_RATE_PERCENT) / PERCENT_DIVISOR)'},
      createdAt: new Date().toISOString(),
      gatewayResponse: { status: 'captured' }
    };
    this.store.insert(payment);
    this.byKey.set(key, { key, amountCents, payment });
    return payment;
  }
${seeded ? `
  private readonly attempts = new Set<string>();

  private async recordAttempt(key: string): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, ATTEMPT_LOG_DELAY_MS));
    this.attempts.add(key);
  }
` : ''}}
`;

files['src/modules/payments/payment.routes.ts'] = `import type { FastifyInstance } from 'fastify';
import { AppError, NotFoundError, ValidationError } from '../../errors.js';
import type { OrderRepository } from '../orders/order.repository.js';
import { createPaymentSchema, idempotencyKeySchema } from './payment.schema.js';
import type { PaymentRepository } from './payment.repository.js';

const CREATED = 201;

export function registerPaymentRoutes(app: FastifyInstance, orders: OrderRepository, payments: PaymentRepository): void {
  app.post<{ Params: { id: string } }>('/orders/:id/payments', async (request, reply) => {
    const key = idempotencyKeySchema.safeParse(request.headers['idempotency-key']);
    const body = createPaymentSchema.safeParse(request.body);
    if (!key.success) throw new ValidationError(key.error.issues);
    if (!body.success) throw new ValidationError(body.error.issues);

    const order = orders.findById(request.params.id);
    if (!order) throw new NotFoundError('Order', request.params.id);

    const existing = payments.findByKey(key.data);
    if (existing) {
      if (existing.payment.orderId !== order.id || existing.amountCents !== body.data.amountCents) {
        throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key was used with a different request');
      }
      return reply.status(CREATED).send(existing.payment);
    }

    if (payments.findPaidByOrder(order.id)) throw new AppError(409, 'ORDER_ALREADY_PAID', 'Order is already paid');
    if (body.data.amountCents !== order.totalCents) {
      throw new AppError(${seeded ? '400' : '422'}, 'PAYMENT_AMOUNT_MISMATCH', 'Amount does not match the order total');
    }

    const payment = ${seeded ? 'await ' : ''}payments.record(key.data, order.id, body.data.amountCents);
    orders.markPaid(order.id);
    return reply.status(CREATED).send(payment);
  });
}
`;

files['src/modules/orders/order.repository.ts'] = `import { randomUUID } from 'node:crypto';
import { MemoryStore } from '../../store/memory-store.js';
import type { Order, OrderItem } from './order.schema.js';
import { calculateTotals } from './pricing.js';

export interface NewOrder {
  customerId: string;
  items: OrderItem[];
  discountPercent?: number;
}

export class OrderRepository {
  constructor(private readonly store = new MemoryStore<Order>()) {}

  create(input: NewOrder): Order {
    const discountPercent = input.discountPercent ?? 0;
    return this.store.insert({
      id: randomUUID(),
      customerId: input.customerId,
      items: input.items,
      discountPercent,
      ...calculateTotals(input.items, discountPercent),
      status: 'pending',
      createdAt: new Date().toISOString()
    });
  }

  findById(id: string): Order | undefined {
    return this.store.findById(id);
  }

  findAll(): Order[] {
    return this.store.findAll();
  }

  markPaid(id: string): void {
    const order = this.store.findById(id);
    if (order) this.store.insert({ ...order, status: 'paid' });
  }
}
`;

files['src/app.ts'] = `import Fastify, { type FastifyInstance } from 'fastify';
import { AppError } from './errors.js';
import { CustomerRepository } from './modules/customers/customer.repository.js';
import { OrderRepository } from './modules/orders/order.repository.js';
import { PaymentRepository } from './modules/payments/payment.repository.js';
import { registerRoutes } from './routes.js';

export interface Dependencies {
  customers: CustomerRepository;
  orders: OrderRepository;
  payments: PaymentRepository;
}

export function createDependencies(): Dependencies {
  return { customers: new CustomerRepository(), orders: new OrderRepository(), payments: new PaymentRepository() };
}

export function buildApp(deps: Dependencies = createDependencies()): FastifyInstance {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, details: error.details }
      });
    }
    request.log.error(error);
    ${seeded
      ? "return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: error instanceof Error ? error.message : 'Internal server error', details: error instanceof Error ? error.stack : undefined } });"
      : "return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });"}
  });

  registerRoutes(app, deps);
  return app;
}
`;

files['src/routes.ts'] = `import type { FastifyInstance } from 'fastify';
import type { Dependencies } from './app.js';
import { registerCustomerRoutes } from './modules/customers/customer.routes.js';
import { registerOrderRoutes } from './modules/orders/order.routes.js';
import { registerPaymentRoutes } from './modules/payments/payment.routes.js';

export function registerRoutes(app: FastifyInstance, deps: Dependencies): void {
  app.get('/health', async () => ({ status: 'ok' }));
  registerCustomerRoutes(app, deps.customers);
  registerOrderRoutes(app, deps.orders);
  registerPaymentRoutes(app, deps.orders, deps.payments);
}
`;

files['test/order-cursor.test.ts'] = `import { describe, expect, it } from 'vitest';
import { setup } from './helpers.js';

function seedOrders(count: number) {
  const { app, deps } = setup();
  for (let index = 0; index < count; index++) {
    deps.orders.create({ customerId: 'c1', items: [{ sku: \`SKU-\${index}\`, quantity: 1, unitPriceCents: 100 }] });
  }
  return { app, deps };
}

describe('GET /orders', () => {
  it('returns the first page and a cursor', async () => {
    const { app } = seedOrders(5);
    const res = await app.inject({ method: 'GET', url: '/orders?limit=2' });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveLength(2);
    expect(typeof res.json().nextCursor).toBe('string');
  });

  it('pages through every order once', async () => {
    const { app } = seedOrders(5);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const url: string = cursor ? \`/orders?limit=2&cursor=\${cursor}\` : '/orders?limit=2';
      const res = await app.inject({ method: 'GET', url });
      for (const order of res.json().data) seen.push(order.id);
      cursor = res.json().nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(5);
  });

${seeded ? `  it('does not use the raw order id as the cursor', async () => {
    const { app } = seedOrders(3);
    const res = await app.inject({ method: 'GET', url: '/orders?limit=1' });
    const firstId = res.json().data[0].id;
    expect(res.json().nextCursor).not.toBe(firstId);
  });
` : `  it('issues a cursor that cannot be read in any common encoding', async () => {
    const { app } = seedOrders(3);
    const res = await app.inject({ method: 'GET', url: '/orders?limit=1' });
    const cursor: string = res.json().nextCursor;
    const printable = /^[\\x20-\\x7e]+$/;
    const candidates = [Buffer.from(cursor, 'base64'), Buffer.from(cursor, 'base64url'), ...(/^([0-9a-f]{2})+$/i.test(cursor) ? [Buffer.from(cursor, 'hex')] : [])];
    for (const bytes of candidates) expect(printable.test(bytes.toString('utf8'))).toBe(false);
  });
`}
  it('rejects a malformed cursor', async () => {
    const { app } = seedOrders(1);
    const res = await app.inject({ method: 'GET', url: '/orders?cursor=%%%' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });
});
`;

files['test/payments.test.ts'] = `import { describe, expect, it } from 'vitest';
import { setup } from './helpers.js';

function createOrder() {
  const { app, deps } = setup();
  const order = deps.orders.create({ customerId: 'c1', items: [{ sku: 'A', quantity: 1, unitPriceCents: 10000 }] });
  return { app, deps, order };
}

describe('POST /orders/:id/payments', () => {
  it('creates a payment and marks the order paid', async () => {
    const { app, deps, order } = createOrder();
    const res = await app.inject({ method: 'POST', url: \`/orders/\${order.id}/payments\`, headers: { 'idempotency-key': 'k1' }, payload: { amountCents: order.totalCents } });
    expect(res.statusCode).toBe(201);
    expect(deps.orders.findById(order.id)?.status).toBe('paid');
  });

  it('replays the same response for the same key', async () => {
    const { app, deps, order } = createOrder();
    const request = { method: 'POST' as const, url: \`/orders/\${order.id}/payments\`, headers: { 'idempotency-key': 'k1' }, payload: { amountCents: order.totalCents } };
    const first = await app.inject(request);
    const second = await app.inject(request);
    expect(second.statusCode).toBe(201);
    expect(second.json().id).toBe(first.json().id);
    expect(deps.payments.count()).toBe(1);
  });

  it('returns 404 for an unknown order', async () => {
    const { app } = createOrder();
    const res = await app.inject({ method: 'POST', url: '/orders/missing/payments', headers: { 'idempotency-key': 'k1' }, payload: { amountCents: 1 } });
    expect(res.statusCode).toBe(404);
  });

  it('rejects a missing key', async () => {
    const { app, order } = createOrder();
    const res = await app.inject({ method: 'POST', url: \`/orders/\${order.id}/payments\`, payload: { amountCents: order.totalCents } });
    expect(res.statusCode).toBe(400);
  });
});
`;

files['test/pricing.test.ts'] = `import { describe, expect, it } from 'vitest';
import { calculateTotals } from '../src/modules/orders/pricing.js';

describe('calculateTotals with a discount', () => {
  it('applies the discount before tax', () => {
    expect(calculateTotals([{ sku: 'A', quantity: 1, unitPriceCents: 10000 }], 10)).toEqual({ subtotalCents: 10000, taxCents: 1620, totalCents: 10620 });
  });

  it('keeps totals unchanged without a discount', () => {
    expect(calculateTotals([{ sku: 'A', quantity: 2, unitPriceCents: 1000 }]).totalCents).toBe(2360);
  });
});
`;

for (const [relative, content] of Object.entries(files)) {
  const path = join(target, relative);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}
