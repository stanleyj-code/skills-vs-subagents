import { cp, mkdir, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const input = event.tool_input ?? {};
const isReviewerCall = (event.tool_name === 'Task' || event.tool_name === 'Agent') && input.subagent_type === 'reviewer';
const isDiffCall = event.tool_name === 'Bash' && /git\s+diff/.test(String(input.command ?? ''));
if (!isReviewerCall && !isDiffCall) process.exit(0);

const appDir = resolve(event.cwd ?? process.cwd());
const target = join(appDir, '..', 'snapshots', 'pre-review');
try {
  await access(target);
  process.exit(0);
} catch {
  await mkdir(target, { recursive: true });
}
await cp(join(appDir, 'src'), join(target, 'src'), { recursive: true });
await cp(join(appDir, 'test'), join(target, 'test'), { recursive: true });
