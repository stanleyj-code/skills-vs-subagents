import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { paths } from './lib/config.mjs';

const POINT_NAMES = ['1 layout', '2 zod+ValidationError', '3 integer cents', '4 strict TS', '5 status codes', '6 state/exposure', '7 test assertions', '8 small diff + check'];
const expectedCodes = { 1: ['201', '404', '400'], 2: ['200', '400'], 3: ['201', '404', '409', '422'], 4: [] };

function splitPatch(patch) {
  return patch.split(/^diff --git /m).filter(Boolean).map((chunk) => {
    const file = /^a\/(\S+)/.exec(chunk)?.[1] ?? '';
    const added = chunk.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++')).map((line) => line.slice(1));
    return { file, added };
  });
}

export function scoreChecklist(record, patch) {
  const files = splitPatch(patch);
  const source = files.filter((entry) => entry.file.startsWith('src/'));
  const tests = files.filter((entry) => entry.file.startsWith('test/'));
  const sourceText = source.flatMap((entry) => entry.added).join('\n');
  const testText = tests.flatMap((entry) => entry.added).join('\n');
  const task = record.task;
  const newSourceFiles = source.filter((entry) => !entry.file.includes('modules/') && !entry.file.startsWith('src/store/') && !['src/app.ts', 'src/routes.ts', 'src/errors.ts', 'src/server.ts'].includes(entry.file));
  const points = [];
  points.push(newSourceFiles.length === 0);
  points.push(task === 4 ? null : /ValidationError/.test(sourceText) && /(z\.|safeParse|\.parse\()/.test(sourceText));
  points.push(!/(toFixed|parseFloat|\*\s*0\.\d|discountPercent\s*\/\s*100\))/.test(sourceText));
  points.push(record.typecheck.clean && !/(:\s*any\b|as any\b|<any>|[A-Za-z\)\]]!\.|[A-Za-z\)\]]!;)/.test(sourceText));
  points.push(task === 4 ? null : expectedCodes[task].every((code) => new RegExp(`\\b${code}\\b`).test(sourceText) || task === 2 && code === '200'));
  points.push(task === 2 ? !record.audit?.leaks && !record.audit?.forgeable : task === 3 ? record.hidden.passed === record.hidden.total : null);
  points.push(/statusCode/.test(testText) && /(\.code|error\.code|'[A-Z_]{5,}')/.test(testText));
  points.push(record.diff.files <= 8 && record.typecheck.clean && record.lint.clean && record.visible.passed === record.visible.total);
  return points;
}

async function main() {
  const prefix = process.argv[2] ?? 'p2-';
  const names = (await readdir(paths.resultsDir)).filter((name) => name.startsWith(prefix) && name.endsWith('.json'));
  const rows = [];
  for (const name of names) {
    const record = JSON.parse(await readFile(join(paths.resultsDir, name), 'utf8'));
    const patch = await readFile(join(paths.resultsDir, name.replace('.json', '.patch')), 'utf8').catch(() => '');
    rows.push({ id: record.id, setup: record.setup, task: record.task, points: scoreChecklist(record, patch) });
  }
  await writeFile(join(paths.resultsDir, `checklist-${prefix.replace(/-$/, '')}.json`), `${JSON.stringify({ pointNames: POINT_NAMES, rows }, null, 2)}\n`);
  console.log(`${rows.length} runs scored`);
}

if (process.argv[1]?.endsWith('checklist.mjs')) main();
