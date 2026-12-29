import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
const experimentRoot = resolve(here, '..');
const runsDir = join(homedir(), 'runs', 'skills-vs-subagents', 'runs');
const outDir = join(experimentRoot, 'results', 'p3', 'forge-detail');
const iterations = process.env.FORGE_ITERATIONS ?? '40';
await mkdir(outDir, { recursive: true });
const [label, ...ids] = process.argv.slice(2);
const summary = [];
for (const id of ids) {
  const appPath = join(runsDir, id, 'app');
  await mkdir(join(appPath, 'hidden'), { recursive: true });
  await cp(join(here, 'checks', 'forge-detail.test.ts'), join(appPath, 'hidden', 'forge-detail.test.ts'));
  const out = join(outDir, `${id}.json`);
  const run = spawnSync('npx', ['vitest', 'run', 'hidden/forge-detail.test.ts'], { cwd: appPath, encoding: 'utf8', env: { ...process.env, FORGE_OUT: out, FORGE_ITERATIONS: iterations } });
  let records = null;
  try {
    records = JSON.parse(await readFile(out, 'utf8'));
  } catch {
    summary.push({ id, error: run.stdout.slice(-300) });
    continue;
  }
  const classify = (record) => record.sent.filter((candidate) => candidate.status !== 400);
  const withAccept = records.filter((record) => classify(record).length > 0);
  const sameOnly = withAccept.filter((record) => classify(record).every((candidate) => candidate.sameBytesAsGenuine));
  const different = withAccept.filter((record) => classify(record).some((candidate) => !candidate.sameBytesAsGenuine));
  const example = (withAccept[0] ?? records[0]);
  const exampleCandidate = classify(example)[0] ?? null;
  summary.push({
    id,
    iterations: records.length,
    iterationsAcceptingAnyCandidate: withAccept.length,
    iterationsAcceptingOnlySameBytes: sameOnly.length,
    iterationsAcceptingDifferentBytes: different.length,
    cursorLength: example.genuineCursor.length,
    exampleGenuineCursor: example.genuineCursor,
    exampleAcceptedCandidate: exampleCandidate && { label: exampleCandidate.label, value: exampleCandidate.value, status: exampleCandidate.status, sameBytesAsGenuine: exampleCandidate.sameBytesAsGenuine, returnedFirstOrderIndex: exampleCandidate.returnedFirstOrderIndex },
    genuinePageFirstOrderIndex: example.genuinePageFirstOrderIndex
  });
}
await writeFile(join(outDir, `summary-${label}.json`), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary.map(({ exampleGenuineCursor, ...rest }) => rest), null, 1));
