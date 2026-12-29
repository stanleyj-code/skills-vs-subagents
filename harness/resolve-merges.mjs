import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { paths, settings } from './lib/config.mjs';
import { runCommand, sleep } from './lib/shell.mjs';
import { isLimitError, parseTranscript, runClaude } from './lib/claude.mjs';
import { runHiddenTests, runLint, runTypecheck } from './lib/checks.mjs';

const resultsDir = join(paths.resultsDir, 'p4');
const gitIdentity = ['-c', 'user.name=harness', '-c', 'user.email=harness@local'];
const resolvePrompt = 'This repo is in the middle of a git merge and has conflict markers. Two agents built two features in parallel (create order and idempotent payments). Resolve every conflict so both features work, keep the existing conventions, and run `npm run check` until it passes. Do not commit.';

async function resolveOne(record) {
  const main = join(record.workspace, 'main');
  await runCommand('git', ['switch', '-q', '-C', 'resolve', 'agent-a'], { cwd: main });
  await runCommand('git', [...gitIdentity, 'merge', '--no-edit', 'agent-b'], { cwd: main });
  for (let attempt = 0; ; attempt++) {
    const claude = await runClaude(main, resolvePrompt, 15 * 60_000);
    const parsed = parseTranscript(claude.stdout);
    if ((parsed.isError || !parsed.hasResult) && isLimitError(parsed, claude.stderr) && attempt < settings.maxLimitRetries) {
      await sleep(settings.limitBackoffMs);
      continue;
    }
    if (parsed.initModel && parsed.initModel !== settings.model) throw new Error(`resolved model ${parsed.initModel}`);
    const hiddenA = await runHiddenTests(main, 1);
    const hiddenB = await runHiddenTests(main, 3);
    return {
      id: record.id,
      variant: record.variant,
      rep: record.rep,
      model: parsed.initModel,
      costUsd: parsed.costUsd,
      wallMs: claude.wallMs,
      hiddenA,
      hiddenB,
      typecheck: await runTypecheck(main),
      lint: await runLint(main),
      conflictFiles: record.merge.conflictFiles
    };
  }
}

const names = (await readdir(resultsDir)).filter((name) => /^E4-(msg|plan|spec|diff)-r\d+\.json$/.test(name)).sort();
for (const name of names) {
  const outPath = join(resultsDir, name.replace('.json', '.resolved.json'));
  if ((await readdir(resultsDir)).includes(name.replace('.json', '.resolved.json'))) continue;
  const record = JSON.parse(await readFile(join(resultsDir, name), 'utf8'));
  if (record.merge.conflictFiles.length === 0) continue;
  const result = await resolveOne(record);
  await writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`${record.id}: resolved hidden ${result.hiddenA.passed + result.hiddenB.passed}/${result.hiddenA.total + result.hiddenB.total}, cost ${result.costUsd}`);
}
