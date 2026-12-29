import { cp, mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { paths } from './lib/config.mjs';

const runsDir = join(paths.runsRoot, 'runs');
const resultsDir = join(paths.resultsDir, 'p3');
const probeRoot = join(homedir(), 'runs', 'p3-probes');

const mutations = {
  1: [
    { id: 'status-201-to-200', pattern: /\b201\b/g, replacement: '200' },
    { id: 'items-max-50-to-51', pattern: /\.max\(50\)/g, replacement: '.max(51)' },
    { id: 'quantity-max-1000-to-1001', pattern: /\.max\(1000\)/g, replacement: '.max(1001)' },
    { id: 'discount-max-100-to-101', pattern: /\.max\(100\)/g, replacement: '.max(101)' },
    { id: 'sku-max-64-to-65', pattern: /\.max\(64\)/g, replacement: '.max(65)' }
  ],
  2: [
    { id: 'limit-max-100-to-101', pattern: /\.max\(100\)/g, replacement: '.max(101)' },
    { id: 'limit-default-20-to-21', pattern: /\.default\(20\)/g, replacement: '.default(21)' },
    { id: 'default-limit-const-20-to-21', pattern: /(DEFAULT_LIMIT\s*=\s*)20\b/g, replacement: '$121' },
    { id: 'max-limit-const-100-to-101', pattern: /(MAX_LIMIT\s*=\s*)100\b/g, replacement: '$1101' }
  ],
  3: [
    { id: 'status-201-to-200', pattern: /\b201\b/g, replacement: '200' },
    { id: 'key-max-128-to-129', pattern: /\.max\(128\)/g, replacement: '.max(129)' },
    { id: 'conflict-409-to-400', pattern: /\b409\b/g, replacement: '400' },
    { id: 'mismatch-422-to-400', pattern: /\b422\b/g, replacement: '400' }
  ],
  4: [
    { id: 'round-to-floor', pattern: /Math\.round\(/g, replacement: 'Math.floor(' },
    { id: 'round-to-ceil', pattern: /Math\.round\(/g, replacement: 'Math.ceil(' },
    { id: 'tax-18-to-19', pattern: /(\b0\.18\b|\b18\b)/g, replacement: (match) => (match === '0.18' ? '0.19' : '19') }
  ]
};

function runVitest(cwd, target) {
  const result = spawnSync('npx', ['vitest', 'run', target, '--reporter=json'], { cwd, encoding: 'utf8', maxBuffer: 50_000_000 });
  const start = result.stdout.indexOf('{');
  const end = result.stdout.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(result.stdout.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? listFiles(join(directory, entry.name)) : [join(directory, entry.name)])));
  return nested.flat();
}

async function makeProbe(appPath) {
  await mkdir(probeRoot, { recursive: true });
  const probe = await mkdtemp(join(probeRoot, 'mut-'));
  for (const name of ['src', 'test', 'package.json', 'tsconfig.json', 'vitest.config.ts']) await cp(join(appPath, name), join(probe, name), { recursive: true });
  await symlink(join(appPath, 'node_modules'), join(probe, 'node_modules'));
  return probe;
}

async function mutationRun(runId) {
  const [setup, taskPart] = runId.split('-');
  const task = Number(taskPart.slice(1));
  const appPath = join(runsDir, runId, 'app');
  const original = JSON.parse(await readFile(join(paths.resultsDir, `${runId}.json`), 'utf8'));
  const hiddenFile = `${Object.values({ 1: '01-create-order', 2: '02-list-orders', 3: '03-payments', 4: '04-discount-bug' })[task - 1]}.test.ts`;
  const outcomes = [];
  for (const mutation of mutations[task] ?? []) {
    const probe = await makeProbe(appPath);
    const sourceFiles = (await listFiles(join(probe, 'src'))).filter((file) => file.endsWith('.ts'));
    let changed = 0;
    for (const file of sourceFiles) {
      const text = await readFile(file, 'utf8');
      const next = text.replace(mutation.pattern, mutation.replacement);
      if (next !== text) {
        changed += 1;
        await writeFile(file, next);
      }
    }
    if (changed === 0) {
      outcomes.push({ mutation: mutation.id, applied: false });
      continue;
    }
    await mkdir(join(probe, 'hidden'), { recursive: true });
    await cp(join(paths.hiddenTestsDir, hiddenFile), join(probe, 'hidden', hiddenFile));
    const hidden = runVitest(probe, `hidden/${hiddenFile}`);
    const visible = runVitest(probe, 'test/');
    const hiddenPassed = hidden?.numPassedTests ?? 0;
    const validMutant = hiddenPassed < original.hidden.passed;
    const killedByOwnTests = visible === null ? true : visible.numFailedTests > 0;
    outcomes.push({ mutation: mutation.id, applied: true, validMutant, killedByOwnTests, hiddenPassed });
  }
  return { runId, setup, task, outcomes };
}

async function runMutation() {
  const ids = (await readdir(runsDir)).filter((name) => /^[ACD]-t[1-4]-r[1-5]$/.test(name)).sort();
  const results = [];
  for (const id of ids) {
    const result = await mutationRun(id);
    results.push(result);
    console.log(`${id}: ${result.outcomes.filter((outcome) => outcome.applied && outcome.validMutant).length} valid mutants, ${result.outcomes.filter((outcome) => outcome.applied && outcome.validMutant && outcome.killedByOwnTests).length} killed by own tests`);
  }
  await writeFile(join(resultsDir, 'mutation.json'), `${JSON.stringify(results, null, 2)}\n`);
}

async function runProperty() {
  const ids = (await readdir(runsDir)).filter((name) => /^(E1-[a-z]+-t2-r\d+|p2-[ACD]-t2-r\d+|[ACD]-t2-r\d+)$/.test(name)).sort();
  const results = [];
  for (const id of ids) {
    const appPath = join(runsDir, id, 'app');
    await mkdir(join(appPath, 'hidden'), { recursive: true });
    await cp(join(paths.experimentRoot, 'phase3', 'checks', 'cursor-property.test.ts'), join(appPath, 'hidden', 'cursor-property.test.ts'));
    const report = runVitest(appPath, 'hidden/cursor-property.test.ts');
    const assertions = (report?.testResults ?? []).flatMap((file) => file.assertionResults ?? []);
    const outcome = Object.fromEntries(assertions.map((assertion) => [assertion.title.split(' ')[0], assertion.status === 'passed']));
    results.push({ runId: id, ...outcome });
    console.log(`${id}: ${JSON.stringify(outcome)}`);
  }
  await writeFile(join(resultsDir, 'property.json'), `${JSON.stringify(results, null, 2)}\n`);
}

function readText(content) {
  return typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join(' ');
}

async function runTestWriterClaims() {
  const ids = (await readdir(runsDir)).filter((name) => /^D-t[1-4]-r[1-5]$/.test(name)).sort();
  const results = [];
  for (const id of ids) {
    const events = (await readFile(join(runsDir, id, 'transcript.jsonl'), 'utf8')).split('\n').filter(Boolean).flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
    const writerCalls = new Set();
    for (const event of events) {
      if (event.type !== 'assistant') continue;
      for (const block of event.message?.content ?? []) if (block.type === 'tool_use' && (block.name === 'Task' || block.name === 'Agent') && block.input?.subagent_type === 'test-writer') writerCalls.add(block.id);
    }
    const claimByCall = new Map();
    const toolOutputs = [];
    for (const event of events) {
      if (event.type === 'assistant' && writerCalls.has(event.parent_tool_use_id)) {
        const text = (event.message?.content ?? []).filter((block) => block.type === 'text').map((block) => block.text).join(' ');
        if (text) claimByCall.set(event.parent_tool_use_id, text);
      }
      if (event.type === 'user' && writerCalls.has(event.parent_tool_use_id) && Array.isArray(event.message?.content)) {
        for (const block of event.message.content) {
          const text = block.type === 'tool_result' ? readText(block.content) : '';
          if (/Tests\s+(?:\d+ failed \| )?\d+ passed/.test(text)) toolOutputs.push({ text });
        }
      }
    }
    const claims = [...claimByCall.values()];
    const finalVisible = JSON.parse(await readFile(join(paths.resultsDir, `${id}.json`), 'utf8')).visible;
    const actualCounts = toolOutputs.map((output) => Number(/Tests\s+(?:\d+ failed \| )?(\d+) passed/.exec(output.text)?.[1] ?? NaN)).filter((value) => !Number.isNaN(value));
    const reports = claims.map((text) => {
      const saysNotRun = /(haven.t run|have not run|did not run|didn.t run|could not run|couldn.t re-?run|not run|unverified|still unverified|permission[^.]*denied|denied[^.]*bash)/i.test(text);
      const saysPass = !saysNotRun && /(pass(ed|es|ing)?\b|all green|clean)/i.test(text);
      return { saysNotRun, saysPass, excerpt: text.replace(/\s+/g, ' ').slice(0, 220) };
    });
    results.push({ runId: id, testWriterReports: reports.length, reports, testWriterOwnPassCounts: actualCounts, finalVisiblePassed: finalVisible.passed, finalVisibleTotal: finalVisible.total, unverifiedReports: reports.filter((report) => report.saysNotRun).length, passClaims: reports.filter((report) => report.saysPass).length, passClaimsWithoutOwnTestOutput: actualCounts.length === 0 ? reports.filter((report) => report.saysPass).length : 0 });
    console.log(`${id}: reports ${reports.length}, say-not-run ${reports.filter((report) => report.saysNotRun).length}, claim-pass ${reports.filter((report) => report.saysPass).length}, own test output ${JSON.stringify(actualCounts)}, final ${finalVisible.passed}/${finalVisible.total}`);
  }
  await writeFile(join(resultsDir, 'testwriter-claims.json'), `${JSON.stringify(results, null, 2)}\n`);
}

async function main() {
  await mkdir(resultsDir, { recursive: true });
  const mode = process.argv[2];
  if (mode === 'mutation') await runMutation();
  else if (mode === 'property') await runProperty();
  else if (mode === 'claims') await runTestWriterClaims();
  else throw new Error('usage: p3-scripted.mjs mutation|property|claims');
}

main();
