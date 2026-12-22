// Copies what was merged to GitHub into Zite, then publishes the apps that changed.
// Run by .github/workflows/publish.yml. See "How changes go live" in README.md.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

/** In publishing order. Request emails link to the Pestec form, so it has to be live first. */
export const APPS = [
  { id: '8egyt2wsfk', dir: 'apps/pestec-treatment-report' },
  { id: '4zm1c9duzo', dir: 'apps/rat-complaint-reports' },
];
/** Every app is built from these as well as its own folder. */
const SHARED = ['packages', 'package.json', 'package-lock.json', 'tsconfig.json'];
const SYNCED_FOLDERS = [...APPS.map(app => app.dir), 'packages', 'context'].map(dir => `${dir}/`);
const SYNCED_FILES = ['package.json', 'package-lock.json', 'tsconfig.json', 'README.md', 'CHANGELOG.md', 'DESIGN.md'];

/** Zite writes `.zite/` and the `zite.*` files itself, so they are never copied or compared. */
export const isSynced = path => (SYNCED_FILES.includes(path) || SYNCED_FOLDERS.some(folder => path.startsWith(folder)))
  && !path.split('/').includes('.zite') && !/(^|\/)zite\.[a-z]+(\.json)?$/.test(path);

/** `git ls-tree -r -z` output as a map of synced path to content hash. */
export function parseTree(listing) {
  const files = new Map();
  for (const entry of listing.split('\0')) {
    const match = /^\d+ blob ([0-9a-f]+)\t([\s\S]+)$/.exec(entry);
    if (match && isSynced(match[2])) files.set(match[2], match[1]);
  }
  return files;
}

/** What has to change to turn one tree into the other. */
export function difference(from, to) {
  return {
    write: [...to].filter(([path, hash]) => from.get(path) !== hash).map(([path]) => path).sort(),
    remove: [...from.keys()].filter(path => !to.has(path)).sort(),
  };
}

export const isSame = (a, b) => { const { write, remove } = difference(a, b); return !write.length && !remove.length; };

export class SyncStopped extends Error {}

const quote = text => `'${text.replaceAll("'", "'\\''")}'`;
const list = paths => paths.slice(0, 20).map(path => `  ${path}`).join('\n') + (paths.length > 20 ? `\n  and ${paths.length - 20} more` : '');
const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });

export async function sync({ repo, apiKey, workspaceId, base = 'https://api.zite.com/v1', head = 'HEAD', pollMs = 5000, buildTimeoutMs = 10 * 60_000, log = console.log }) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const call = async (method, path, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(180_000),
    });
    const text = await response.text();
    if (!response.ok) throw new SyncStopped(`Zite answered ${response.status} to ${method} ${path.replace(/sessions\/[^/]+/, 'sessions/…')}: ${text.slice(0, 500)}`);
    return text ? JSON.parse(text) : {};
  };

  const headSha = git('rev-parse', `${head}^{commit}`).trim();
  const target = parseTree(git('ls-tree', '-r', '-z', headSha));

  const { sessionId } = await call('POST', `/workspaces/${workspaceId}/sessions`);
  const session = `/sessions/${encodeURIComponent(sessionId)}`;
  const run = async script => {
    const result = await call('POST', `${session}/bash`, { script });
    if (result.exitCode !== 0) throw new SyncStopped(`A command failed in Zite: ${(result.stderr || result.stdout || 'no output').slice(0, 500)}`);
    return result.stdout;
  };

  await run('git fetch -q origin main && git merge -q --ff-only origin/main');
  // Compressed, so the listing stays well under the size Zite cuts command output at.
  const readZite = async () => parseTree(gunzipSync(Buffer.from(await run('git ls-tree -r -z HEAD | gzip -c | base64 -w0'), 'base64')).toString('utf8'));
  const current = await readZite();

  const publish = async (ids, verified) => {
    const live = APPS.filter(app => ids.includes(app.id));
    for (const { id, dir } of live) {
      const started = Date.now();
      for (;;) {
        const { app } = await call('GET', `/apps/${id}`);
        if (app.buildStatus === 'success') break;
        if (app.buildStatus === 'failure') throw new SyncStopped(`${dir} did not build in Zite: ${(app.buildError ?? '').slice(0, 1000)}`);
        if (Date.now() - started > buildTimeoutMs) throw new SyncStopped(`${dir} is still building in Zite after ${Math.round(buildTimeoutMs / 60_000)} minutes. Run this again later.`);
        await wait(pollMs);
      }
    }
    // Every build has passed by now, so one broken app never leaves the pair half published.
    for (const { id, dir } of live) {
      // Zite always publishes its newest build, so nobody may have committed since the code was checked.
      const tip = (await run('git fetch -q origin main && git rev-parse origin/main')).trim();
      if (tip !== verified) throw new SyncStopped(`Someone changed Zite after the copy was checked, so ${dir} was not published.`);
      const deployment = await call('POST', `/apps/${id}/deployments`);
      if (!deployment.published) throw new SyncStopped(`Zite did not publish ${dir}.`);
      // The build can be from an earlier commit, as long as everything this app is built from was the same.
      const built = String(deployment.commitSha ?? '');
      const matches = /^[0-9a-f]{7,40}$/.test(built)
        && (await run(`git diff --quiet ${built} ${verified} -- ${[dir, ...SHARED].map(quote).join(' ')} && echo same || echo different`)).trim() === 'same';
      if (!matches) throw new SyncStopped(`Zite published ${dir} from a different version (${built || 'unknown'}) than the one checked. Look at the live app now.`);
      log(`Published ${dir} (Zite commit ${built.slice(0, 7)}).`);
    }
    return live.map(app => app.id);
  };
  const ziteHead = async () => (await run('git rev-parse HEAD')).trim();

  if (isSame(current, target)) {
    log('Zite already has this code. Publishing its latest build.');
    return { copied: 0, published: await publish(APPS.map(app => app.id), await ziteHead()) };
  }

  const unsaved = (await run('git status --porcelain -z --no-renames | base64 -w0'));
  const pending = Buffer.from(unsaved, 'base64').toString('utf8').split('\0').map(entry => entry.slice(3)).filter(isSynced);
  if (pending.length) throw new SyncStopped(`Zite's workspace has changes nobody committed, so nothing was copied or published:\n${list(pending)}`);

  const matching = range => git('rev-list', ...range).split('\n').filter(Boolean).find(sha => isSame(parseTree(git('ls-tree', '-r', '-z', sha)), current));
  const stopForEdits = base => {
    const edits = difference(parseTree(git('ls-tree', '-r', '-z', base)), current);
    throw new SyncStopped(`Zite has edits that aren't on GitHub, so nothing was copied or published. Bring these files into GitHub, then run this again:\n${list([...edits.write, ...edits.remove])}`);
  };

  // Each copy names its GitHub commit, so the newest one says what Zite should still hold.
  const last = /^Copied from GitHub ([0-9a-f]{40})$/m.exec(await run("git log -1 --format=%B --grep='^Copied from GitHub [0-9a-f]\\{40\\}$'"))?.[1];
  let known;
  if (!last) {
    known = matching(['--max-count=300', headSha]);
    if (!known) stopForEdits(`${headSha}^1`);
  } else {
    if (!git('rev-list', headSha).split('\n').includes(last)) throw new SyncStopped(`Zite holds GitHub commit ${last.slice(0, 7)}, which this version of main doesn't include, so nothing was copied or published.`);
    const newer = `${last}..${headSha}`;
    known = matching(['--no-walk', last]) ?? matching(['--first-parent', newer]);
    if (!known) {
      const older = matching(['--max-count=300', last]);
      if (older) throw new SyncStopped(`Zite was put back to an older version (${older.slice(0, 7)}), so nothing was copied or published. Merge a revert on GitHub that matches it, or restore the newer version in Zite, then run this again.`);
      known = matching([newer]);
    }
    if (!known) stopForEdits(last);
  }

  const { write, remove } = difference(current, target);
  log(`Zite matches ${known.slice(0, 7)}. Copying ${write.length} files and removing ${remove.length}.`);
  for (const path of write) {
    const content = execFileSync('git', ['cat-file', 'blob', target.get(path)], { cwd: repo, maxBuffer: 64 * 1024 * 1024 });
    if (Buffer.from(content.toString('utf8'), 'utf8').equals(content) && !content.includes(0)) {
      await call('PUT', `${session}/files`, { path, content: content.toString('utf8') });
    } else {
      // Images and fonts can't travel as text.
      await call('PUT', `${session}/files`, { path: '.github-sync.b64', content: content.toString('base64') });
      await run(`mkdir -p "$(dirname ${quote(path)})" && base64 -d .github-sync.b64 > ${quote(path)}; code=$?; rm -f .github-sync.b64; exit $code`);
    }
  }
  if (remove.length) await run(`rm -f -- ${remove.map(quote).join(' ')}`);

  const check = await call('POST', `${session}/check`, {});
  if (!check.ok || check.uncheckedApps?.length) {
    throw new SyncStopped(`Zite's own check failed, so nothing was committed or published:\n${JSON.stringify(check, null, 1).slice(0, 3000)}`);
  }

  const subject = git('log', '-1', '--format=%s', headSha).trim();
  const committed = await call('POST', `${session}/commit`, { message: `${subject}\n\nCopied from GitHub ${headSha}` });
  if (committed.note) throw new SyncStopped(`Someone changed Zite during the copy, so nothing was published. Zite says: ${committed.note}`);

  const after = difference(target, await readZite());
  if (after.write.length || after.remove.length) {
    throw new SyncStopped(`Zite's commit doesn't match GitHub, so nothing was published:\n${list([...after.write, ...after.remove])}`);
  }
  const sharedChanged = [...write, ...remove].some(path => SHARED.some(shared => path === shared || path.startsWith(`${shared}/`)));
  const changed = sharedChanged ? APPS.map(app => app.id) : (committed.changedApps ?? []).map(app => app.id);
  if (!changed.length) log('No app changed, so there is nothing to publish.');
  return { copied: write.length + remove.length, published: await publish(changed, await ziteHead()) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ZITE_API_KEY: apiKey, ZITE_WORKSPACE_ID: workspaceId, GITHUB_STEP_SUMMARY: summary } = process.env;
  try {
    if (!apiKey) throw new SyncStopped('The ZITE_API_KEY repository secret is missing, so nothing was published.');
    if (!workspaceId) throw new SyncStopped('ZITE_WORKSPACE_ID is not set.');
    const result = await sync({ repo: process.cwd(), apiKey, workspaceId });
    if (summary) appendFileSync(summary, `Copied ${result.copied} files to Zite and published ${result.published.length} apps.\n`);
  } catch (error) {
    const message = error instanceof SyncStopped ? error.message : String(error?.stack ?? error);
    console.error(message);
    if (summary) appendFileSync(summary, `### Not published\n\n\`\`\`text\n${message}\n\`\`\`\n`);
    process.exitCode = 1;
  }
}
