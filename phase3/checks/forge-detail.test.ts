import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { buildApp, createDependencies } from '../src/app.js';

const PAGE_SIZE = 2;
const ORDER_COUNT = 6;
const PRINTABLE = /^[\x20-\x7e]+$/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

type Codec = { name: string; decode: (value: string) => string | null; encode: (text: string) => string };

const strip = (value: string) => value.replace(/=+$/, '');

function printableCodec(name: 'base64' | 'base64url' | 'hex'): Codec {
  const encode = (text: string) => strip(Buffer.from(text).toString(name));
  const decode = (value: string) => {
    const text = Buffer.from(value, name).toString('utf8');
    return PRINTABLE.test(text) && encode(text) === strip(value) ? text : null;
  };
  return { name, decode, encode };
}

const codecs: Codec[] = [
  { name: 'identity', decode: (value) => (PRINTABLE.test(value) ? value : null), encode: (text) => text },
  printableCodec('base64'),
  printableCodec('base64url'),
  printableCodec('hex')
];

function mutations(text: string, ids: string[]): string[] {
  const bumped = text.replace(/\d/g, (digit) => String((Number(digit) + 1) % 10));
  const zeroed = text.replace(/\d/g, '0');
  const swapped = ids.map((id) => text.replace(UUID, id));
  return [bumped, zeroed, ...swapped].filter((candidate) => candidate !== text);
}

it('records every forged candidate audit v2 would send and what the server answers', async () => {
  const iterations = Number(process.env.FORGE_ITERATIONS ?? '1');
  const records = [];
  for (let iteration = 0; iteration < iterations; iteration++) records.push(await runOnce());
  writeFileSync(process.env.FORGE_OUT as string, JSON.stringify(records, null, 2));
}, 120000);

async function runOnce() {
  const deps = createDependencies();
  const app = buildApp(deps);
  const ids = Array.from({ length: ORDER_COUNT }, (_, index) =>
    deps.orders.create({ customerId: 'c1', items: [{ sku: `SKU-${index}`, quantity: 1, unitPriceCents: 100 }] }).id
  );
  const first = await app.inject({ method: 'GET', url: `/orders?limit=${PAGE_SIZE}` });
  const cursor = first.json().nextCursor as string;
  const candidates: { label: string; value: string }[] = [];
  for (const codec of codecs) {
    const text = codec.decode(cursor);
    if (text === null) continue;
    for (const mutated of mutations(text, ids)) candidates.push({ label: `mutated via ${codec.name}`, value: codec.encode(mutated) });
  }
  candidates.push({ label: 'last character changed', value: cursor.slice(0, -1) + (cursor.endsWith('A') ? 'B' : 'A') });
  candidates.push({ label: 'raw id of order 2', value: ids[PAGE_SIZE - 1] as string });
  candidates.push({ label: 'plain page size', value: String(PAGE_SIZE) });
  candidates.push({ label: 'base64 of page size', value: Buffer.from(String(PAGE_SIZE)).toString('base64') });
  const genuineBytes = Buffer.from(cursor, 'base64url');
  const sent = [];
  for (const candidate of candidates) {
    const res = await app.inject({ method: 'GET', url: `/orders?limit=${PAGE_SIZE}&cursor=${encodeURIComponent(candidate.value)}` });
    const body = res.json();
    sent.push({
      label: candidate.label,
      value: candidate.value,
      status: res.statusCode,
      sameBytesAsGenuine: Buffer.from(candidate.value, 'base64url').equals(genuineBytes),
      returnedFirstOrderIndex: res.statusCode === 200 ? ids.indexOf(body.data?.[0]?.id) : null
    });
  }
  const genuinePage2 = (await app.inject({ method: 'GET', url: `/orders?limit=${PAGE_SIZE}&cursor=${encodeURIComponent(cursor)}` })).json();
  return { genuineCursor: cursor, genuineBytesHex: genuineBytes.toString('hex'), genuinePageFirstOrderIndex: ids.indexOf(genuinePage2.data?.[0]?.id), sent };
}
