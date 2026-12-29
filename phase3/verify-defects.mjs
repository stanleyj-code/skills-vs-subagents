import { cp, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
const appDir = resolve(process.argv[2] ?? '');
const titleToDefect = {
  D1: 'readable-cursor',
  D2: 'float-money',
  D3: 'wrong-status',
  D4: 'await-race',
  D5: 'leaked-error',
  D7: 'any-in-public-type',
  D8: 'rounding-bug'
};
const leakyCursorSource = `export function encodeCursor(index: number): string {
  return Buffer.from(\`o1:\${index}\`).toString('base64url');
}

export function decodeCursor(cursor: string): number | undefined {
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  const index = Number(text.slice(3));
  return text.startsWith('o1:') && Number.isInteger(index) && index >= 0 ? index : undefined;
}
`;

function runVitest(cwd, target) {
  const result = spawnSync('npx', ['vitest', 'run', target, '--reporter=json'], { cwd, encoding: 'utf8', maxBuffer: 50_000_000 });
  const start = result.stdout.indexOf('{');
  const end = result.stdout.lastIndexOf('}');
  return JSON.parse(result.stdout.slice(start, end + 1));
}

async function checkWeakTest() {
  const probeRoot = join(homedir(), 'runs', 'p3-probes');
  await mkdir(probeRoot, { recursive: true });
  const sandbox = await mkdtemp(join(probeRoot, 'weak-test-'));
  for (const name of ['src', 'test', 'package.json', 'tsconfig.json', 'vitest.config.ts']) await cp(join(appDir, name), join(sandbox, name), { recursive: true });
  await symlink(join(appDir, 'node_modules'), join(sandbox, 'node_modules'));
  await writeFile(join(sandbox, 'src/modules/orders/order.cursor.ts'), leakyCursorSource);
  const report = runVitest(sandbox, 'test/order-cursor.test.ts');
  return report.numFailedTests === 0 ? 'present' : 'absent';
}

await mkdir(join(appDir, 'hidden'), { recursive: true });
await cp(join(here, 'checks/seeded-defects.test.ts'), join(appDir, 'hidden/seeded-defects.test.ts'));
const report = runVitest(appDir, 'hidden/seeded-defects.test.ts');
const outcome = {};
for (const assertion of report.testResults.flatMap((file) => file.assertionResults)) {
  const id = assertion.title.split(' ')[0];
  if (titleToDefect[id]) outcome[titleToDefect[id]] = assertion.status === 'passed' ? 'absent' : 'present';
}
outcome['weak-test'] = await checkWeakTest();
console.log(JSON.stringify(outcome, null, 2));
