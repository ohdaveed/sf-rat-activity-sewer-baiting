// Copies what was merged to GitHub into Zite. It never publishes.
// Run by .github/workflows/copy-to-zite.yml. See "Working with Zite" in README.md.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const FOLDERS = ['apps/pestec-treatment-report/', 'apps/rat-complaint-reports/', 'automations/', 'packages/', 'context/'];
const FILES = ['package.json', 'tsconfig.json', 'README.md', 'CHANGELOG.md', 'DESIGN.md'];
/** npm writes this one, and Zite rewrites it on its own, so a difference is never somebody's edit. */
const LOCK = 'package-lock.json';
/** Each workspace has its own version of this one, so it is copied only when Zite has none. */
const APP_IDS = 'packages/components/lib/app-ids.ts';
const UPLOAD = '.github-copy.b64';

/** Zite writes `.zite/` and the `zite.*` files itself, so they are never copied or compared. */
export const isCopied = path => (FILES.includes(path) || FOLDERS.some(folder => path.startsWith(folder)))
  && !path.split('/').includes('.zite') && !/(^|\/)zite\.[a-z]+(\.json)?$/.test(path);

/** `git ls-tree -r -z` output as a map of path to content hash. */
export function parseTree(listing) {
  const files = new Map();
  for (const entry of listing.split('\0')) {
    const match = /^\d+ blob ([0-9a-f]+)\t([\s\S]+)$/.exec(entry);
    if (match && (isCopied(match[2]) || match[2] === LOCK)) files.set(match[2], match[1]);
  }
  return files;
}

export class CopyStopped extends Error {}

const quote = text => `'${text.replaceAll("'", "'\\''")}'`;
const list = paths => paths.slice(0, 20).map(path => `  ${path}`).join('\n') + (paths.length > 20 ? `\n  and ${paths.length - 20} more` : '');
const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });

/** What GitHub knows: the files to end up with, and every version of each file that is safe to replace. */
export function readGitHub(repo, head, lastCopied) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const headSha = git('rev-parse', `${head}^{commit}`).trim();
  if (lastCopied && !git('rev-list', headSha).split('\n').includes(lastCopied)) {
    throw new CopyStopped(`Zite holds GitHub commit ${lastCopied.slice(0, 7)}, which this version of main doesn't include, so nothing was copied.`);
  }
  const tree = commit => parseTree(git('ls-tree', '-r', '-z', commit));
  const since = lastCopied ? [`^${lastCopied}`] : [];

  // A squash merge drops the pull request's own commits, and Zite may hold a version from one of them.
  const merged = [...git('log', '--format=%s', headSha, ...since).matchAll(/\(#(\d+)\)$/gm)].map(match => `refs/remotes/pull/${match[1]}`);
  const fetched = new Set(git('for-each-ref', '--format=%(refname)', 'refs/remotes/pull').split('\n'));
  const commits = [headSha, ...merged.filter(ref => fetched.has(ref))];

  const base = lastCopied ? tree(lastCopied) : new Map();
  const known = new Set([...base].map(([path, hash]) => `${hash} ${path}`));
  const parts = git('log', '--format=', '--raw', '-z', '-m', '--no-abbrev', '--no-renames', ...commits, ...since).split('\0');
  parts.forEach((part, index) => {
    const hash = /^\n?:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [A-Z]/.exec(part)?.[1];
    if (hash) known.add(`${/^0+$/.test(hash) ? 'none' : hash} ${parts[index + 1]}`);
  });
  return { headSha, subject: git('log', '-1', '--format=%s', headSha).trim(), base, target: tree(headSha), known };
}

/** Which files to write and remove, and which ones Zite has that GitHub has never seen. */
export function plan({ base, target, known }, zite) {
  const edits = []; const write = []; const remove = [];
  for (const path of new Set([...target.keys(), ...zite.keys(), ...base.keys()])) {
    const [now, wanted] = [zite.get(path), target.get(path)];
    if (now === wanted) continue;
    if (path === LOCK) { if (wanted && wanted !== base.get(path)) write.push(path); continue; }
    if (path === APP_IDS) { if (!now) write.push(path); continue; }
    // A file Zite doesn't have is an edit only when the last copy put it there.
    const safe = now ? known.has(`${now} ${path}`) : !base.has(path) || known.has(`none ${path}`);
    if (!safe) edits.push(path);
    else if (wanted) write.push(path);
    else remove.push(path);
  }
  return { edits: edits.sort(), write: write.sort(), remove: remove.sort() };
}

/** The files to write, as one compressed archive that can travel as text. */
export const pack = (repo, commit, paths) => execFileSync('git', ['archive', '--format=tar.gz', commit, '--', ...paths.map(path => `:(literal)${path}`)], { cwd: repo, maxBuffer: 256 * 1024 * 1024 }).toString('base64');

export const READ_ZITE = "git ls-tree -r -z HEAD | gzip -c | base64 -w0";
export const LAST_COPY = "git log -1 --format=%B --grep='^Copied from GitHub [0-9a-f]\\{40\\}$'";
export const unpackScript = ({ write, remove }) => [
  'set -e',
  ...(write.length ? [`base64 -d < ${UPLOAD} | tar -xzf -`, `rm -f ${UPLOAD}`] : []),
  ...(remove.length ? [`rm -f -- ${remove.map(quote).join(' ')}`] : []),
].join('\n');
export const commitMessage = ({ subject, headSha }) => `${subject}\n\nCopied from GitHub ${headSha}`;

export async function copy({ repo, apiKey, workspaceId, base = 'https://api.zite.com/v1', head = 'HEAD', pollMs = 5000, buildTimeoutMs = 10 * 60_000, log = console.log }) {
  const call = async (method, path, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(180_000),
    });
    const text = await response.text();
    if (!response.ok) throw new CopyStopped(`Zite answered ${response.status} to ${method} ${path.replace(/sessions\/[^/]+/, 'sessions/…')}: ${text.slice(0, 500)}`);
    return text ? JSON.parse(text) : {};
  };

  const { sessionId } = await call('POST', `/workspaces/${workspaceId}/sessions`);
  const session = `/sessions/${encodeURIComponent(sessionId)}`;
  const run = async script => {
    const result = await call('POST', `${session}/bash`, { script });
    if (result.exitCode !== 0) throw new CopyStopped(`A command failed in Zite: ${(result.stderr || result.stdout || 'no output').slice(0, 500)}`);
    return result.stdout;
  };
  // Compressed, so the listing stays well under the size Zite cuts command output at.
  const unzip = text => gunzipSync(Buffer.from(text, 'base64')).toString('utf8');

  // Zite's checkout holds only recent history, and the note that names the last copy can be older.
  await run('git fetch -q --deepen=500 origin main && git merge -q --ff-only origin/main');
  const lastCopied = /^Copied from GitHub ([0-9a-f]{40})$/m.exec(await run(LAST_COPY))?.[1];
  const github = readGitHub(repo, head, lastCopied);
  const { edits, write, remove } = plan(github, parseTree(unzip(await run(READ_ZITE))));

  if (edits.length) {
    throw new CopyStopped(`Zite has edits that aren't on GitHub, so nothing was copied:\n${list(edits)}\n\nBring these files into GitHub in a pull request. When it is merged, the copy carries on by itself.`);
  }
  if (!write.length && !remove.length) {
    log('Zite already has this code.');
    return { copied: 0 };
  }

  log(`Copying ${write.length} files and removing ${remove.length}.`);
  if (write.length) await call('PUT', `${session}/files`, { path: UPLOAD, content: pack(repo, github.headSha, write) });
  await run(unpackScript({ write, remove }));
  if (write.some(path => path === LOCK || path.endsWith('package.json'))) await run('npm install --ignore-scripts --no-audit --no-fund --loglevel=error');

  const check = await call('POST', `${session}/check`, {});
  if (!check.ok || check.uncheckedApps?.length) {
    throw new CopyStopped(`Zite's own check failed, so nothing was copied. If this needs a new table or field, add it in Zite and run this again.\n${JSON.stringify(check, null, 1).slice(0, 3000)}`);
  }

  const committed = await call('POST', `${session}/commit`, { message: commitMessage(github) });
  const saved = parseTree(unzip(await run(READ_ZITE.replace('HEAD', quote(committed.commitSha)))));
  const different = [...new Set([...saved.keys(), ...github.target.keys()])].filter(path => path !== LOCK && path !== APP_IDS && saved.get(path) !== github.target.get(path));
  if (different.length) {
    throw new CopyStopped(`The copy is in Zite (commit ${committed.commitSha}), but these files don't match GitHub. Someone may have changed Zite at the same time:\n${list(different)}`);
  }

  for (const { id, name } of committed.changedApps ?? []) {
    const started = Date.now();
    for (;;) {
      const { app } = await call('GET', `/apps/${id}`);
      if (app.buildStatus === 'success') break;
      if (app.buildStatus === 'failure') throw new CopyStopped(`The copy is in Zite, but ${name ?? id} did not build there: ${(app.buildError ?? '').slice(0, 1000)}`);
      if (Date.now() - started > buildTimeoutMs) throw new CopyStopped(`The copy is in Zite, but ${name ?? id} is still building after ${Math.round(buildTimeoutMs / 60_000)} minutes.`);
      await wait(pollMs);
    }
  }
  return { copied: write.length + remove.length, ziteCommit: committed.commitSha };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ZITE_API_KEY: apiKey, ZITE_WORKSPACE_ID: workspaceId, GITHUB_STEP_SUMMARY: summary } = process.env;
  const say = text => { console.log(text); if (summary) appendFileSync(summary, `${text}\n`); };
  try {
    if (!apiKey) throw new CopyStopped('The ZITE_API_KEY repository secret is missing, so nothing was copied. README.md says how to add it.');
    if (!workspaceId) throw new CopyStopped('ZITE_WORKSPACE_ID is not set.');
    const { copied, ziteCommit } = await copy({ repo: process.cwd(), apiKey, workspaceId });
    say(copied ? `Copied ${copied} files to Zite (commit ${ziteCommit}). Nothing was published.` : 'Zite already has this code. Nothing was copied or published.');
  } catch (error) {
    const message = error instanceof CopyStopped ? error.message : String(error?.stack ?? error);
    console.error(message);
    if (summary) appendFileSync(summary, `### The copy stopped\n\n\`\`\`text\n${message}\n\`\`\`\n`);
    process.exitCode = 1;
  }
}
