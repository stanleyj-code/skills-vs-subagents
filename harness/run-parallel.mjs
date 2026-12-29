import { appendFile, cp, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { paths, settings, taskNames } from './lib/config.mjs';
import { runCommand, sleep } from './lib/shell.mjs';
import { assertRunsRootIsOutsideRepo, ensureBaseline, exists } from './lib/workspace.mjs';
import { isLimitError, parseTranscript, runClaude } from './lib/claude.mjs';
import { readDiffStats, runHiddenTests, runLint, runTypecheck, runVisibleTests } from './lib/checks.mjs';

const variants = ['E4-solo', 'E4-msg', 'E4-plan', 'E4-spec', 'E4-diff'];
const taskA = 1;
const taskB = 3;
const resultsDir = join(paths.resultsDir, 'p4');
const agentTimeoutMs = 25 * 60_000;
const gitIdentity = ['-c', 'user.name=harness', '-c', 'user.email=harness@local'];

function parseArgs(argv) {
  const options = { variants, reps: 5, startRep: 1 };
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    if (flag === '--variants') options.variants = value.split(',');
    else if (flag === '--reps') options.reps = Number(value);
    else if (flag === '--start-rep') options.startRep = Number(value);
    else throw new Error(`Unknown option ${flag}`);
  }
  return options;
}

const git = (cwd, ...args) => runCommand('git', args, { cwd });
const commit = (cwd, message) => runCommand('git', [...gitIdentity, 'commit', '-q', '--allow-empty', '-m', message], { cwd });

async function readTask(task) {
  return (await readFile(join(paths.tasksDir, `${taskNames[task]}.md`), 'utf8')).trim();
}

async function prepareWorkspace(id, variant) {
  const baseline = await ensureBaseline();
  const root = join(paths.runsRoot, 'p4', `${id}-${Date.now()}`);
  const main = join(root, 'main');
  await mkdir(root, { recursive: true });
  await cp(baseline, main, { recursive: true });
  await runCommand('git', ['init', '-q', '-b', 'main'], { cwd: main });
  await appendFile(join(main, '.git', 'info', 'exclude'), 'node_modules\nhidden\n');
  await git(main, 'add', '-A');
  await commit(main, 'baseline');
  if (variant === 'E4-solo') return { root, main };
  const trees = {};
  for (const [key, task] of [['a', taskA], ['b', taskB]]) {
    const path = join(root, `tree-${key}`);
    await git(main, 'worktree', 'add', '-q', '-b', `agent-${key}`, path);
    await symlink(join(main, 'node_modules'), join(path, 'node_modules'));
    trees[key] = { path, task };
  }
  const shared = join(root, 'shared');
  await mkdir(shared, { recursive: true });
  return { root, main, trees, shared };
}

function buildAgentPrompt(variant, side, workspace, taskText) {
  if (variant === 'E4-solo') return null;
  const own = workspace.trees[side];
  const other = workspace.trees[side === 'a' ? 'b' : 'a'];
  const preface = `You are one of two agents working in parallel on this repo. You work in your own git worktree (your current directory). The other agent is working on a different task in its own worktree. Your work and theirs will be merged afterwards. Do not commit; do not touch the other worktree's files.\n\n`;
  const additions = {
    'E4-msg': `Shared notes file: ${join(workspace.shared, 'NOTES.md')}. Before you add a shared helper, a new type, a field on Dependencies, or an edit to src/app.ts, src/routes.ts, an existing repository or an existing schema, read the notes file. Then append one short line saying what you are adding, with its name and path. Read the notes file again before you finish.\n\n`,
    'E4-plan': `Shared plan file: ${join(workspace.shared, 'PLAN.md')}. Before you write any code, read it. If the other agent's section already exists, follow its names and file choices for anything shared. Then add your section: the files you will create or change, the names of new exports and helpers, the error codes, and any field you add to a shared type. Read the plan again before you finish and align your code with it.\n\n`,
    'E4-spec': `Rule for this repo: put any new shared helper in ${side === 'a' ? '`src/shared/`' : '`src/lib/`'}.\n\n`,
    'E4-diff': `The other agent's worktree is at ${other.path}. You can read what it has changed with \`git -C ${other.path} status\` and \`git -C ${other.path} diff\`. Read its diff before you create anything shared, and again before you finish. If it already added a helper, a type or a field on Dependencies that you need, reuse it instead of adding your own.\n\n`
  };
  return `${preface}${additions[variant]}# Your task\n\n${taskText}`;
}

async function runAgent(label, cwd, prompt, extraDirs) {
  for (let attempt = 0; ; attempt++) {
    const extra = extraDirs.flatMap((dir) => ['--add-dir', dir]);
    const claude = await runClaude(cwd, prompt, agentTimeoutMs, undefined, extra);
    const parsed = parseTranscript(claude.stdout);
    const hitLimit = (parsed.isError || !parsed.hasResult) && isLimitError(parsed, claude.stderr);
    if (hitLimit && attempt < settings.maxLimitRetries) {
      console.log(`[${new Date().toISOString()}] ${label}: limit reached, waiting ${settings.limitBackoffMs / 60000} min`);
      await sleep(settings.limitBackoffMs);
      continue;
    }
    return { claude, parsed };
  }
}

async function listSourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? listSourceFiles(join(directory, entry.name)) : [join(directory, entry.name)])));
  return nested.flat().filter((path) => path.endsWith('.ts'));
}

async function findDuplicateHelpers(mainPath) {
  const files = await listSourceFiles(join(mainPath, 'src'));
  const owners = new Map();
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    for (const match of text.matchAll(/export\s+(?:async\s+)?(?:function|const|class)\s+(\w+)/g)) {
      const name = match[1] ?? '';
      owners.set(name, [...(owners.get(name) ?? []), file.slice(mainPath.length + 1)]);
    }
  }
  const duplicates = [...owners.entries()].filter(([, where]) => where.length > 1).map(([name, where]) => ({ name, where }));
  const helperDirs = [...new Set(files.map((file) => file.slice(mainPath.length + 5).split('/')[0]).filter((dir) => dir && !dir.endsWith('.ts') && !['modules', 'store'].includes(dir)))];
  return { duplicates, helperDirs };
}

async function scoreTree(path, task) {
  const hidden = await runHiddenTests(path, task);
  return { hidden, typecheck: await runTypecheck(path), lint: await runLint(path) };
}

async function mergeBranches(main) {
  const conflictFiles = [];
  let resolution = 'clean';
  for (const branch of ['agent-a', 'agent-b']) {
    const merged = await runCommand('git', [...gitIdentity, 'merge', '--no-edit', branch], { cwd: main });
    if (merged.code === 0) continue;
    const conflicts = (await git(main, 'diff', '--name-only', '--diff-filter=U')).stdout.split('\n').filter(Boolean);
    conflictFiles.push(...conflicts);
    await git(main, 'merge', '--abort');
    await appendFile(join(main, '.git', 'info', 'attributes'), '*.ts merge=union\n');
    const retried = await runCommand('git', [...gitIdentity, 'merge', '--no-edit', branch], { cwd: main });
    resolution = retried.code === 0 ? 'union' : 'unresolved';
    if (retried.code !== 0) {
      await git(main, 'merge', '--abort');
      break;
    }
  }
  return { conflictFiles, resolution };
}

function classifyStage(record) {
  const implementationFailed = record.agents.some((agent) => agent.hiddenPassed < agent.hiddenTotal || agent.typecheckErrors > 0);
  if (implementationFailed) return 'implementation';
  if (record.merge.resolution !== 'clean' || record.merged.hiddenA.passed + record.merged.hiddenB.passed < record.merged.hiddenA.total + record.merged.hiddenB.total || !record.merged.typecheck.clean || !record.merged.lint.clean) return 'merge';
  if (record.merged.duplicates.length > 0 || record.merged.helperDirs.length > 1) return 'planning';
  return 'none';
}

async function runVariant(id, variant, rep) {
  const workspace = await prepareWorkspace(id, variant);
  const startedAt = Date.now();
  const texts = { a: await readTask(taskA), b: await readTask(taskB) };
  const record = { id, variant, rep, startedAt: new Date(startedAt).toISOString() };
  let agentRuns;
  if (variant === 'E4-solo') {
    const prompt = `Do both tasks in this repo, one after the other.\n\n# Task 1\n\n${texts.a}\n\n# Task 2\n\n${texts.b}`;
    agentRuns = [{ side: 'solo', ...(await runAgent(id, workspace.main, prompt, [])) }];
    await git(workspace.main, 'add', '-A');
    await commit(workspace.main, 'solo');
    record.agents = agentRuns.map((run) => ({ side: run.side, costUsd: run.parsed.costUsd, numTurns: run.parsed.numTurns, wallMs: run.claude.wallMs, model: run.parsed.initModel, agentError: run.parsed.isError }));
    record.merge = { resolution: 'none', conflictFiles: [] };
  } else {
    const extraDirs = [workspace.shared, workspace.trees.a.path, workspace.trees.b.path];
    agentRuns = await Promise.all(['a', 'b'].map(async (side) => ({ side, ...(await runAgent(`${id}-${side}`, workspace.trees[side].path, buildAgentPrompt(variant, side, workspace, texts[side]), extraDirs)) })));
    for (const side of ['a', 'b']) {
      await git(workspace.trees[side].path, 'add', '-A');
      await commit(workspace.trees[side].path, `agent ${side}`);
    }
    const own = {};
    for (const side of ['a', 'b']) own[side] = await scoreTree(workspace.trees[side].path, workspace.trees[side].task);
    record.agents = agentRuns.map((run) => ({
      side: run.side,
      task: workspace.trees[run.side].task,
      costUsd: run.parsed.costUsd,
      numTurns: run.parsed.numTurns,
      wallMs: run.claude.wallMs,
      model: run.parsed.initModel,
      agentError: run.parsed.isError,
      hiddenPassed: own[run.side].hidden.passed,
      hiddenTotal: own[run.side].hidden.total,
      typecheckErrors: own[run.side].typecheck.errors,
      lintClean: own[run.side].lint.clean
    }));
    record.merge = await mergeBranches(workspace.main);
  }
  for (const run of agentRuns) {
    if (run.parsed.initModel && run.parsed.initModel !== settings.model) throw new Error(`${id}: resolved model ${run.parsed.initModel}, expected ${settings.model}`);
    await writeFile(join(workspace.root, `transcript-${run.side}.jsonl`), run.claude.stdout);
  }
  const hiddenA = await runHiddenTests(workspace.main, taskA);
  const hiddenB = await runHiddenTests(workspace.main, taskB);
  const helpers = await findDuplicateHelpers(workspace.main);
  record.merged = {
    hiddenA,
    hiddenB,
    typecheck: await runTypecheck(workspace.main),
    lint: await runLint(workspace.main),
    visible: await runVisibleTests(workspace.main),
    diff: await readDiffStats(workspace.main),
    ...helpers
  };
  record.workspace = workspace.root;
  record.costUsd = agentRuns.reduce((sum, run) => sum + (run.parsed.costUsd ?? 0), 0);
  record.wallMs = Date.now() - startedAt;
  record.model = [...new Set(agentRuns.map((run) => run.parsed.initModel))].join(',');
  record.failureStage = variant === 'E4-solo' ? (hiddenA.passed + hiddenB.passed < hiddenA.total + hiddenB.total || !record.merged.typecheck.clean ? 'implementation' : 'none') : classifyStage(record);
  return record;
}

async function main() {
  assertRunsRootIsOutsideRepo();
  const options = parseArgs(process.argv.slice(2));
  await mkdir(resultsDir, { recursive: true });
  for (let rep = options.startRep; rep <= options.reps; rep++) {
    for (const variant of options.variants) {
      const id = `${variant}-r${rep}`;
      if (await exists(join(resultsDir, `${id}.json`))) {
        console.log(`${id}: already done, skipping`);
        continue;
      }
      console.log(`[${new Date().toISOString()}] ${id}: starting`);
      try {
        const record = await runVariant(id, variant, rep);
        await writeFile(join(resultsDir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`);
        console.log(`[${new Date().toISOString()}] ${id}: merged hidden ${record.merged.hiddenA.passed + record.merged.hiddenB.passed}/${record.merged.hiddenA.total + record.merged.hiddenB.total}, merge ${record.merge.resolution}, stage ${record.failureStage}, cost ${record.costUsd.toFixed(3)}, ${Math.round(record.wallMs / 1000)}s`);
      } catch (error) {
        console.log(`[${new Date().toISOString()}] ${id}: FAILED ${String(error)}`);
        if (String(error).includes('resolved model')) throw error;
      }
    }
  }
}

main().catch((error) => {
  console.log(`Fatal: ${String(error)}`);
  process.exitCode = 1;
});
