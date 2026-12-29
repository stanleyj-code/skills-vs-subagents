import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { paths } from './lib/config.mjs';

const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
const fmt = (value, digits = 2) => (value === null ? 'n/a' : value.toFixed(digits));
const table = (header, rows) => [header, header.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');
const isClean = (audit) => audit !== undefined && audit !== null && !audit.leaks && !audit.forgeable;

async function loadJson(directory, filter) {
  const names = (await readdir(directory).catch(() => [])).filter((name) => name.endsWith('.json') && filter(name));
  return Promise.all(names.map(async (name) => JSON.parse(await readFile(join(directory, name), 'utf8'))));
}

async function readTranscript(runId) {
  const text = await readFile(join(paths.runsRoot, 'runs', runId, 'transcript.jsonl'), 'utf8').catch(() => '');
  return text.split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

function eventTexts(event) {
  const content = event.message?.content;
  if (typeof content === 'string') return [content];
  return (content ?? []).flatMap((block) => {
    if (block.type === 'text') return [block.text];
    if (block.type === 'tool_result') return [typeof block.content === 'string' ? block.content : (block.content ?? []).map((part) => part.text ?? '').join(' ')];
    return [];
  });
}

function reviewerReports(events) {
  const reviewerCalls = new Set();
  for (const event of events) {
    if (event.type !== 'assistant') continue;
    for (const block of event.message?.content ?? []) if (block.type === 'tool_use' && (block.name === 'Task' || block.name === 'Agent') && block.input?.subagent_type === 'reviewer') reviewerCalls.add(block.id);
  }
  const byCall = new Map();
  for (const event of events) {
    if (event.type !== 'assistant' || !reviewerCalls.has(event.parent_tool_use_id)) continue;
    const text = (event.message?.content ?? []).filter((block) => block.type === 'text').map((block) => block.text).join('\n');
    if (text) byCall.set(event.parent_tool_use_id, text);
  }
  return [...byCall.values()];
}

function cursorQuote(reports) {
  for (const report of reports) {
    const sentence = report.replace(/\s+/g, ' ').split(/(?<=[.!?])\s/).find((part) => /cursor/i.test(part) && /(opaque|forg|decod|readable|expos|storage|index|position|base64|plain)/i.test(part));
    if (sentence) return sentence.slice(0, 220);
  }
  return null;
}

function answerStats(events) {
  const text = events.filter((event) => event.type === 'assistant').flatMap((event) => (event.message?.content ?? []).filter((block) => block.type === 'text').map((block) => block.text)).join('\n');
  return { fixed: (text.match(/^\s*(?:[-*\d.\s]*)\**Fixed:/gim) ?? []).length, notFixed: (text.match(/^\s*(?:[-*\d.\s]*)\**Not fixed:/gim) ?? []).length };
}

async function summaryE1() {
  const runs = (await loadJson(paths.resultsDir, (name) => name.startsWith('E1-'))).filter((run) => run.model === 'claude-sonnet-5-5');
  const variants = ['E1-base', 'E1-nochk', 'E1-single', 'E1-why', 'E1-answer', 'E1-self'];
  const rows = [];
  const detail = [];
  for (const variant of variants) {
    const group = runs.filter((run) => run.setup === variant).sort((a, b) => a.rep - b.rep);
    if (group.length === 0) continue;
    const sealedBefore = group.filter((run) => isClean(run.preReviewAudit)).length;
    const preKnown = group.filter((run) => run.preReviewAudit !== undefined && run.preReviewAudit !== null).length;
    rows.push([variant, group.length, `${group.filter((run) => isClean(run.audit)).length}/${group.length}`, preKnown ? `${sealedBefore}/${preKnown}` : 'n/a', `${group.filter((run) => run.hidden.passed === run.hidden.total).length}/${group.length}`, fmt(mean(group.map((run) => run.costUsd ?? 0))), fmt(mean(group.map((run) => run.wallMs / 60000)), 1)]);
    for (const run of group) {
      const events = await readTranscript(run.id);
      const reports = reviewerReports(events);
      const quote = cursorQuote(reports);
      const answers = variant === 'E1-answer' ? answerStats(events) : null;
      const acted = run.preReviewAudit && !isClean(run.preReviewAudit) && isClean(run.audit);
      detail.push(`| ${run.id} | ${run.preReviewAudit ? (isClean(run.preReviewAudit) ? 'sealed' : 'not sealed') : 'n/a'} | ${isClean(run.audit) ? 'clean' : `leaks ${run.audit?.leaks}/forgeable ${run.audit?.forgeable}`} | ${reports.length ? (quote ? `yes: "${quote.replace(/\|/g, '/')}"` : 'no') : 'no reviewer'} | ${quote ? (acted ? 'yes' : 'no') : 'n/a'} | ${answers ? `${answers.fixed} fixed / ${answers.notFixed} not fixed` : ''} |`);
    }
  }
  const output = `# Summary E1: why the reviewer caught the cursor (task 2)\n\nOnly claude-sonnet-5-5 runs. D-t2-r6/r7 (claude-sonnet-5-6) are excluded.\n\n${table(['Variant', 'Runs', 'Clean cursor in final (audit v2)', 'Sealed before any review', 'Hidden 16/16', 'Avg cost USD', 'Avg minutes'], rows)}\n\n## Per run\n\n| Run | Cursor before review | Final | Reviewer text mentioning the cursor (keyword match; may be an approval, not verified as a complaint) | Cursor fixed after review | Answers (E1-answer) |\n| --- | --- | --- | --- | --- | --- |\n${detail.join('\n')}\n\nE1-why and E1-self: no reviewer subagent. E1-self pre-review state is the first \`git diff\` call, a proxy. E1-nochk also tells the main agent to paste the spec into the reviewer prompt.\n`;
  await writeFile(join(paths.resultsDir, 'summary-e1.md'), output);
  console.log(output);
}

async function summaryE4() {
  const runs = await loadJson(join(paths.resultsDir, 'p4'), (name) => !name.includes('resolved'));
  const resolved = await loadJson(join(paths.resultsDir, 'p4'), (name) => name.includes('resolved'));
  const variants = ['E4-solo', 'E4-msg', 'E4-plan', 'E4-spec', 'E4-diff'];
  const rows = variants.filter((variant) => runs.some((run) => run.variant === variant)).map((variant) => {
    const group = runs.filter((run) => run.variant === variant);
    const hidden = group.map((run) => run.merged.hiddenA.passed + run.merged.hiddenB.passed);
    const total = group[0] ? group[0].merged.hiddenA.total + group[0].merged.hiddenB.total : 0;
    const stages = ['none', 'planning', 'implementation', 'merge'].map((stage) => `${stage} ${group.filter((run) => run.failureStage === stage).length}`).join(', ');
    const fixes = resolved.filter((run) => run.variant === variant);
    const afterResolve = fixes.length ? `${fmt(mean(fixes.map((run) => run.hiddenA.passed + run.hiddenB.passed)), 1)}/${total} (n=${fixes.length}, +$${fmt(mean(fixes.map((run) => run.costUsd ?? 0)), 3)})` : 'n/a';
    return [variant, group.length, `${fmt(mean(hidden), 1)}/${total}`, afterResolve, group.filter((run) => run.merge.conflictFiles.length > 0).length, group.reduce((sum, run) => sum + run.merged.duplicates.length, 0), fmt(mean(group.map((run) => run.costUsd))), fmt(mean(group.map((run) => run.wallMs / 60000)), 1), stages];
  });
  const output = `# Summary E4: two agents, one plan (tasks 1 and 3)\n\n${table(['Variant', 'Runs', 'Mean merged hidden (auto union merge)', 'After an agent resolves the conflict', 'Runs with conflicts', 'Duplicate helper names', 'Avg cost USD', 'Avg minutes', 'Failure began in'], rows)}\n\nEvery two-agent run conflicted in src/routes.ts. The auto union merge keeps both sides of the conflicting lines and breaks the build, so its hidden score is a harness artifact; the resolver column is a follow-up Claude run (resolve-merges.mjs) that fixes the conflict and is the fairer merged score.\n\nStage rule: implementation = an agent failed its own hidden tests or typecheck; merge = conflict or merged failure with both agents passing alone; planning = clean merge but duplicate helpers or more than one helper directory.\n`;
  await writeFile(join(paths.resultsDir, 'summary-e4.md'), output);
  console.log(output);
}

async function summaryE3() {
  const runs = await loadJson(join(paths.resultsDir, 'p3'), (name) => /^R-.*-r\d+\.json$/.test(name));
  const rows = ['R-chk', 'R-evid', 'R-map'].filter((style) => runs.some((run) => run.style === style)).map((style) => {
    const group = runs.filter((run) => run.style === style);
    return [style, group.length, fmt(mean(group.map((run) => run.caughtCount)), 1), fmt(mean(group.map((run) => run.unmatched.filter((finding) => finding.severity !== 'Nit').length)), 1), fmt(mean(group.map((run) => run.severityCounts.Nit)), 1), fmt(mean(group.map((run) => run.costUsd ?? 0)), 3)];
  });
  const output = `# Summary E3: who checks the reviewer\n\nDefects caught is an automatic keyword and location match against 8 seeded defects. Unmatched Blocker/Hardening findings are candidate false findings and were not individually verified.\n\n${table(['Style', 'Runs', 'Defects caught of 8 (mean)', 'Unmatched non-nit findings (mean)', 'Nits (mean)', 'Avg cost USD'], rows)}\n`;
  await writeFile(join(paths.resultsDir, 'summary-e3.md'), output);
  console.log(output);
}

async function summaryE2() {
  const all = await loadJson(paths.resultsDir, (name) => /^(p2-)?[ACD]-t\d-r\d+\.json$/.test(name));
  const noSpec = all.filter((run) => run.tag === 'p2');
  const issue2 = all.filter((run) => !run.tag && !run.excludeFromBaseline);
  const checklist = JSON.parse(await readFile(join(paths.resultsDir, 'checklist-p2.json'), 'utf8'));
  const pointScore = (ids) => {
    const rows = checklist.rows.filter((row) => ids.includes(row.id));
    const applicable = rows.flatMap((row) => row.points).filter((point) => point !== null);
    return applicable.length ? `${applicable.filter(Boolean).length}/${applicable.length}` : 'n/a';
  };
  const rows = [];
  for (const task of [1, 2, 3, 4]) {
    for (const setup of ['A', 'C', 'D']) {
      const mine = noSpec.filter((run) => run.setup === setup && run.task === task);
      const prior = issue2.filter((run) => run.setup === setup && run.task === task);
      const hiddenMean = (group) => (group.length ? `${fmt(mean(group.map((run) => run.hidden.passed)), 1)}/${group[0].hidden.total}` : 'n/a');
      rows.push([`t${task}`, setup, mine.length, hiddenMean(mine), `${mine.filter((run) => run.hidden.passed === run.hidden.total).length}/${mine.length}`, `${mine.filter((run) => run.typecheck.clean).length}/${mine.length}`, `${mine.filter((run) => run.lint.clean).length}/${mine.length}`, task === 2 ? `${mine.filter((run) => isClean(run.audit)).length}/${mine.length}` : '-', pointScore(mine.map((run) => run.id)), fmt(mean(mine.map((run) => run.costUsd ?? 0))), fmt(mean(mine.map((run) => run.wallMs / 60000)), 1), `${hiddenMean(prior)} (n=${prior.length})`]);
    }
  }
  const wrong = noSpec.filter((run) => run.task === 4 && (run.hidden.passed < run.hidden.total || !run.typecheck.clean)).map((run) => `${run.id}: hidden ${run.hidden.passed}/${run.hidden.total}, typecheck ${run.typecheck.clean ? 'clean' : `${run.typecheck.errors} errors`}`);
  const pointNames = checklist.pointNames.join('; ');
  const output = `# Summary E2: no spec, one-line prompts\n\nPrompts frozen before the first run (variants/prompts/oneline/FROZEN.sha256). 3 runs per cell, model claude-sonnet-5-5. Issue #2 column is the full-spec result for the same setup and task (Issue #2 runs, all reps).\n\n${table(['Task', 'Setup', 'Runs', 'Hidden passed (mean)', 'Runs at full marks', 'Typecheck clean', 'Lint clean', 'Audit v2 clean cursor', 'Checklist points met', 'Avg cost USD', 'Avg minutes', 'Issue #2 hidden (mean)'], rows)}\n\nChecklist points are patch heuristics, not judgement (${pointNames}). 'n/a' points are skipped per task.\n\n## Task 4 runs that went wrong\n\n${wrong.length ? wrong.map((line) => `- ${line}`).join('\n') : 'None.'}\n`;
  await writeFile(join(paths.resultsDir, 'summary-e2.md'), output);
  console.log(output);
}

const mode = process.argv[2];
if (mode === 'e2') await summaryE2();
else
if (mode === 'e1') await summaryE1();
else if (mode === 'e3') await summaryE3();
else if (mode === 'e4') await summaryE4();
else throw new Error('usage: summarize-phases.mjs e1|e3|e4');
