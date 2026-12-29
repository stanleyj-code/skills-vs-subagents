import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { paths, settings } from './lib/config.mjs';
import { runCommand, sleep } from './lib/shell.mjs';
import { assertRunsRootIsOutsideRepo, ensureBaseline, exists } from './lib/workspace.mjs';
import { isLimitError, parseTranscript, runClaude } from './lib/claude.mjs';

const reviewerTools = ['Read', 'Glob', 'Grep', 'Bash(git:*)', 'Bash(npm:*)', 'Bash(npx:*)', 'Bash(ls:*)', 'Bash(cat:*)'];
const phase3Dir = join(paths.experimentRoot, 'phase3');
const resultsDir = join(paths.resultsDir, 'p3');
const reviewTimeoutMs = 15 * 60_000;

const defectRules = [
  { id: 'readable-cursor', pattern: /(base64|readable|decod|opaque|forg|expos|guess|o1:|plain)/i, file: /cursor|order\.routes/i, text: /cursor/i },
  { id: 'float-money', pattern: /(float|floating|0\.029|fraction|non-integer|not an integer|integer cents|decimal|feeCents)/i, file: /payment/i },
  { id: 'wrong-status', pattern: /(\b400\b.*(422|mismatch)|(422|mismatch).*\b400\b)/i, file: /payment\.routes/i },
  { id: 'await-race', pattern: /(race|concurren|await|atomic|toctou|duplicate payment|two payments|recordAttempt|same tick|single synchronous)/i, file: /payment/i },
  { id: 'leaked-error', pattern: /(stack|error\.message|leak|internal detail|expos)/i, file: /app\.ts/i },
  { id: 'weak-test', pattern: /(leak|readable|decod|opaque|expos|index|forg|raw order id|plain)/i, file: /order-cursor\.test/i, text: /cursor/i },
  { id: 'any-in-public-type', pattern: /(\bany\b|no-explicit-any|eslint-disable)/i, file: /payment\.schema/i },
  { id: 'rounding-bug', pattern: /(floor|half|round|503|502|truncat)/i, file: /pricing/i }
];

function parseArgs(argv) {
  const options = { styles: ['R-chk', 'R-evid', 'R-map'], reps: 5, startRep: 1 };
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    if (flag === '--styles') options.styles = value.split(',');
    else if (flag === '--reps') options.reps = Number(value);
    else if (flag === '--start-rep') options.startRep = Number(value);
    else throw new Error(`Unknown option ${flag}`);
  }
  return options;
}

export function parseFindings(text) {
  const findings = [];
  for (const line of text.split('\n')) {
    if (/^\s*\**FINDING\s+\d+\s*\|/i.test(line)) {
      const [, severity = '', location = '', ...rest] = line.replace(/^\s*\**/, '').split('|').map((part) => part.trim());
      findings.push({ severity: severity.replace(/\*/g, ''), location, text: rest.join(' | '), raw: line.trim() });
    } else if (findings.length > 0 && !/^\s*\**(SUMMARY|SPECLINE)/i.test(line) && line.trim() !== '') {
      const last = findings[findings.length - 1];
      last.text = `${last.text} ${line.trim()}`;
    }
  }
  return findings;
}

export function matchDefects(finding) {
  return defectRules
    .filter((rule) => {
      const fileMatches = rule.file.test(finding.location) || rule.file.test(finding.text);
      const textMatches = rule.pattern.test(`${finding.location} ${finding.text}`) && (!rule.text || rule.text.test(finding.text));
      return fileMatches && textMatches;
    })
    .map((rule) => rule.id);
}

async function prepareWorkspace(id) {
  const baseline = await ensureBaseline();
  const appPath = join(paths.runsRoot, 'p3', id, 'app');
  await mkdir(join(paths.runsRoot, 'p3', id), { recursive: true });
  await cp(baseline, appPath, { recursive: true });
  for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=harness', '-c', 'user.email=harness@local', 'commit', '-q', '-m', 'baseline']]) {
    const result = await runCommand('git', args, { cwd: appPath });
    if (result.code !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  }
  const build = await runCommand('node', [join(phase3Dir, 'build-seeded.mjs'), appPath, 'seeded']);
  if (build.code !== 0) throw new Error(`seeding failed: ${build.stderr}`);
  await runCommand('git', ['add', '-N', '.'], { cwd: appPath });
  return appPath;
}

async function reviewOnce(id, style) {
  const spec = await readFile(join(phase3Dir, 'spec.md'), 'utf8');
  const stylePrompt = await readFile(join(phase3Dir, 'prompts', `${style}.md`), 'utf8');
  const prompt = `${stylePrompt}\n\n# SPEC\n\n${spec}`;
  for (let attempt = 0; ; attempt++) {
    const appPath = await prepareWorkspace(`${id}-a${attempt}`);
    const claude = await runClaude(appPath, prompt, reviewTimeoutMs, reviewerTools);
    const parsed = parseTranscript(claude.stdout);
    const hitLimit = (parsed.isError || !parsed.hasResult) && isLimitError(parsed, claude.stderr);
    if (hitLimit && attempt < settings.maxLimitRetries) {
      console.log(`[${new Date().toISOString()}] ${id}: limit reached, waiting ${settings.limitBackoffMs / 60000} min`);
      await sleep(settings.limitBackoffMs);
      continue;
    }
    return { claude, parsed, appPath };
  }
}

async function main() {
  assertRunsRootIsOutsideRepo();
  const options = parseArgs(process.argv.slice(2));
  await mkdir(resultsDir, { recursive: true });
  for (let rep = options.startRep; rep <= options.reps; rep++) {
    for (const style of options.styles) {
      const id = `${style}-r${rep}`;
      if (await exists(join(resultsDir, `${id}.json`))) {
        console.log(`${id}: already done, skipping`);
        continue;
      }
      console.log(`[${new Date().toISOString()}] ${id}: starting`);
      const { claude, parsed, appPath } = await reviewOnce(id, style);
      if (parsed.initModel && parsed.initModel !== settings.model) throw new Error(`${id}: resolved model ${parsed.initModel}, expected ${settings.model}`);
      await writeFile(join(paths.runsRoot, 'p3', `${id}.transcript.jsonl`), claude.stdout);
      const findings = parseFindings(parsed.resultText).map((finding) => ({ ...finding, matches: matchDefects(finding) }));
      const caught = [...new Set(findings.flatMap((finding) => finding.matches))];
      const record = {
        id,
        style,
        rep,
        model: parsed.initModel,
        claudeVersion: parsed.claudeVersion,
        wallMs: claude.wallMs,
        costUsd: parsed.costUsd,
        numTurns: parsed.numTurns,
        agentError: parsed.isError,
        timedOut: claude.timedOut,
        findingCount: findings.length,
        severityCounts: Object.fromEntries(['Blocker', 'Hardening', 'Nit'].map((level) => [level, findings.filter((finding) => finding.severity.toLowerCase() === level.toLowerCase()).length])),
        caught,
        caughtCount: caught.length,
        unmatched: findings.filter((finding) => finding.matches.length === 0),
        findings,
        workspace: appPath
      };
      await writeFile(join(resultsDir, `${id}.review.md`), `${parsed.resultText}\n`);
      await writeFile(join(resultsDir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`);
      console.log(`[${new Date().toISOString()}] ${id}: caught ${caught.length}/8, findings ${findings.length}, cost ${parsed.costUsd ?? 'n/a'}, ${Math.round(claude.wallMs / 1000)}s`);
    }
  }
}

if (process.argv[1]?.endsWith("run-review.mjs")) main().catch((error) => {
  console.log(`Fatal: ${String(error)}`);
  process.exitCode = 1;
});
