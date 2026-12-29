import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { copy, isCopied } from './copy-to-zite.mjs';

const STAFF = 'apps/rat-complaint-reports';
const PESTEC = 'apps/pestec-treatment-report';
const APP_IDS = 'packages/components/lib/app-ids.ts';
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null' };
let root; let repo; let zite; let server; let state;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' }).trim();
const put = (cwd, path, content) => { mkdirSync(dirname(join(cwd, path)), { recursive: true }); writeFileSync(join(cwd, path), content); };
const save = (cwd, message, files) => {
  for (const [path, content] of Object.entries(files)) { if (content === null) rmSync(join(cwd, path)); else put(cwd, path, content); }
  git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', message);
};
const START = { [`${STAFF}/src/a.ts`]: 'one\n', [`${STAFF}/src/old.ts`]: 'old\n', [`${PESTEC}/src/p.ts`]: 'p\n', 'README.md': 'r\n', 'package-lock.json': 'lock 1\n' };
const editInZite = files => { save(zite, 'edit in Zite', files); git(zite, 'push', '-q', 'origin', 'HEAD:main'); };
const inZite = path => readFileSync(join(zite, path), 'utf8');
/** Merges a pull request the way GitHub's squash button does: its own commits survive only under refs/pull. */
const squashMerge = (number, commits) => {
  git(repo, 'switch', '-qc', `pr-${number}`);
  for (const files of commits) save(repo, 'work', files);
  git(repo, 'update-ref', `refs/remotes/pull/${number}`, 'HEAD');
  git(repo, 'switch', '-q', 'main');
  git(repo, 'merge', '-q', '--squash', `pr-${number}`);
  git(repo, 'commit', '-qm', `Change (#${number})`);
  git(repo, 'branch', '-qD', `pr-${number}`);
};

/** Stands in for Zite: a real git checkout behind the same calls the script makes. */
function handle(method, path, body) {
  state.calls.push(`${method} ${path}`);
  if (path.endsWith('/sessions')) return { sessionId: 'sbx:1' };
  if (path.endsWith('/bash')) {
    if (body.script.startsWith('npm ')) { state.installs += 1; return { stdout: '', stderr: '', exitCode: 0 }; }
    const { stdout, stderr, status } = spawnSync('bash', ['-c', body.script], { cwd: zite, env: ENV, encoding: 'utf8' });
    return { stdout, stderr, exitCode: status };
  }
  if (path.endsWith('/files')) { put(zite, body.path, body.content); return { path: body.path }; }
  if (path.endsWith('/check')) return state.check;
  if (path.endsWith('/commit')) {
    state.onCommit?.();
    git(zite, 'add', '-A'); git(zite, 'commit', '-qm', body.message); git(zite, 'push', '-q', 'origin', 'HEAD:main');
    return { commitSha: git(zite, 'rev-parse', '--short', 'HEAD'), changedApps: [{ id: 'app1', name: 'Staff app', buildStatus: 'building' }] };
  }
  if (path === '/apps/app1') return { app: { buildStatus: state.builds.length > 1 ? state.builds.shift() : state.builds[0], buildError: 'boom' } };
  throw new Error(`The script made a call it shouldn't: ${method} ${path}`);
}

const start = options => copy({ repo, apiKey: 'k', workspaceId: 'w', base: `http://127.0.0.1:${server.address().port}`, pollMs: 1, log: () => {}, ...options });
const changedZite = () => state.calls.some(call => /\/(files|commit)$/.test(call));

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'copy-to-zite-'));
  state = { calls: [], installs: 0, check: { ok: true, uncheckedApps: null }, builds: ['building', 'success'] };
  repo = join(root, 'github'); zite = join(root, 'zite');
  git(root, 'init', '-q', '-b', 'main', repo);
  save(repo, 'first', { ...START, 'PLAN.md': 'plan\n', 'zite.schema.json': 'github copy\n' });
  git(root, 'init', '-q', '--bare', '-b', 'main', join(root, 'origin.git'));
  git(root, 'clone', '-q', join(root, 'origin.git'), zite);
  git(zite, 'checkout', '-q', '-B', 'main');
  editInZite({ ...START, 'zite.schema.json': 'live\n', '.zite/db.ts': 'generated\n' });
  server = createServer((request, response) => {
    let text = ''; request.on('data', part => { text += part; });
    request.on('end', () => {
      if (request.headers.authorization !== 'Bearer k') { response.writeHead(401); response.end('no'); return; }
      try { response.end(JSON.stringify(handle(request.method, decodeURIComponent(request.url), text ? JSON.parse(text) : null))); }
      catch (error) { response.writeHead(500); response.end(error.message); }
    });
  });
  await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
});
afterEach(async () => { server.closeAllConnections(); await new Promise(resolve => { server.close(resolve); }); rmSync(root, { recursive: true, force: true }); });

describe('copying to Zite', () => {
  it('writes and removes what the merge changed, and leaves the rest alone', async () => {
    const image = Buffer.from([0, 255, 137, 80]);
    save(repo, "it's a fix", { [`${STAFF}/src/a.ts`]: 'two ’\n', [`${STAFF}/src/old.ts`]: null, [`${STAFF}/src/routes/$id[.]png.ts`]: 'route\n', [`${STAFF}/public/new dir/i.png`]: image, 'PLAN.md': 'changed\n', 'zite.schema.json': 'other\n' });
    assert.equal((await start()).copied, 4);
    assert.equal(inZite(`${STAFF}/src/a.ts`), 'two ’\n');
    assert.equal(inZite(`${STAFF}/src/routes/$id[.]png.ts`), 'route\n');
    assert.deepEqual(readFileSync(join(zite, STAFF, 'public/new dir/i.png')), image);
    assert.equal(git(zite, 'ls-files', `${STAFF}/src/old.ts`, 'PLAN.md', '.github-copy.b64'), '');
    assert.equal(inZite('zite.schema.json'), 'live\n');
    assert.match(git(zite, 'log', '-1', '--format=%B'), new RegExp(`^it's a fix\\n\\nCopied from GitHub ${git(repo, 'rev-parse', 'HEAD')}$`));
  });

  it('never publishes', async () => {
    save(repo, 'fix', { [`${STAFF}/src/a.ts`]: '2\n' });
    await start();
    assert.ok(!state.calls.some(call => /deploy|publish/.test(call)));
    assert.doesNotMatch(readFileSync(new URL('./copy-to-zite.mjs', import.meta.url), 'utf8'), /\/deployments/);
  });

  it('commits nothing when Zite already has the code', async () => {
    assert.deepEqual(await start(), { copied: 0 });
    assert.ok(!changedZite());
  });

  it('stops without touching anything when a file was edited in Zite', async () => {
    editInZite({ [`${STAFF}/src/a.ts`]: 'edited in Zite\n' });
    save(repo, 'fix', { [`${PESTEC}/src/p.ts`]: '2\n' });
    await assert.rejects(start, error => /edits that aren't on GitHub/.test(error.message) && error.message.includes(`${STAFF}/src/a.ts`) && !error.message.includes('p.ts'));
    assert.ok(!changedZite());
    assert.equal(inZite(`${STAFF}/src/a.ts`), 'edited in Zite\n');
  });

  it('stops when a file was added or removed in Zite', async () => {
    await start();
    save(repo, 'one', { [`${STAFF}/src/a.ts`]: '2\n' });
    await start();
    editInZite({ [`${STAFF}/src/new.ts`]: 'new\n', [`${STAFF}/src/old.ts`]: null });
    save(repo, 'two', { [`${STAFF}/src/a.ts`]: '3\n' });
    await assert.rejects(start, error => error.message.includes('src/new.ts') && error.message.includes('src/old.ts') && !error.message.includes('src/a.ts'));
  });

  it('carries on once the Zite edit was merged and improved in a squashed pull request', async () => {
    save(repo, 'one', { [`${PESTEC}/src/p.ts`]: '2\n' });
    await start();
    editInZite({ [`${STAFF}/src/a.ts`]: 'edited in Zite\n' });
    squashMerge(12, [{ [`${STAFF}/src/a.ts`]: 'edited in Zite\n' }, { [`${STAFF}/src/a.ts`]: 'fixed\n' }]);
    await start();
    assert.equal(inZite(`${STAFF}/src/a.ts`), 'fixed\n');
  });

  it('carries on when someone copied part of a merge by hand', async () => {
    save(repo, 'one', { [`${PESTEC}/src/p.ts`]: '2\n' });
    await start();
    save(repo, 'two', { [`${STAFF}/src/a.ts`]: '2\n', 'README.md': 'r2\n' });
    editInZite({ 'README.md': 'r2\n' });
    save(repo, 'three', { 'README.md': 'r3\n' });
    await start();
    assert.equal(inZite('README.md'), 'r3\n');
    assert.equal(inZite(`${STAFF}/src/a.ts`), '2\n');
  });

  it('stops when Zite was put back to an older version', async () => {
    save(repo, 'one', { [`${STAFF}/src/a.ts`]: 'bad\n' });
    await start();
    editInZite({ [`${STAFF}/src/a.ts`]: 'one\n' });
    save(repo, 'two', { [`${PESTEC}/src/p.ts`]: '2\n' });
    await assert.rejects(start, /edits that aren't on GitHub/);
    assert.equal(inZite(`${STAFF}/src/a.ts`), 'one\n');
  });

  it("copies the lock file only when GitHub changed it, and never stops for Zite's own version", async () => {
    save(repo, 'one', { [`${STAFF}/src/a.ts`]: '2\n' });
    await start();
    editInZite({ 'package-lock.json': 'written by Zite\n' });
    save(repo, 'two', { [`${STAFF}/src/a.ts`]: '3\n' });
    await start();
    assert.equal(inZite('package-lock.json'), 'written by Zite\n');
    assert.equal(state.installs, 0);
    save(repo, 'three', { 'package-lock.json': 'lock 2\n' });
    await start();
    assert.equal(inZite('package-lock.json'), 'lock 2\n');
    assert.equal(state.installs, 1);
  });

  it("adds the app ids file when Zite has none, then leaves Zite's own version alone", async () => {
    save(repo, 'one', { [APP_IDS]: 'staging ids\n' });
    assert.equal((await start()).copied, 1);
    assert.equal(inZite(APP_IDS), 'staging ids\n');
    editInZite({ [APP_IDS]: 'live ids\n' });
    save(repo, 'two', { [APP_IDS]: 'staging ids, new comment\n', [`${STAFF}/src/a.ts`]: '2\n' });
    assert.equal((await start()).copied, 1);
    assert.equal(inZite(`${STAFF}/src/a.ts`), '2\n');
    assert.equal(inZite(APP_IDS), 'live ids\n');
    save(repo, 'three', { [APP_IDS]: null });
    assert.deepEqual(await start(), { copied: 0 });
    assert.equal(inZite(APP_IDS), 'live ids\n');
  });

  it('refuses to copy an older commit over a newer one', async () => {
    save(repo, 'one', { [`${STAFF}/src/a.ts`]: '2\n' });
    await start();
    git(repo, 'reset', '-q', '--hard', 'HEAD^');
    save(repo, 'other', { [`${STAFF}/src/a.ts`]: '9\n' });
    await assert.rejects(start, /doesn't include/);
  });

  it("does not commit when Zite's check fails or is unfinished", async () => {
    save(repo, 'bad', { [`${STAFF}/src/a.ts`]: 'bad\n' });
    state.check = { ok: false, diagnostics: 'TS1' };
    await assert.rejects(start, /check failed[\s\S]*TS1/);
    git(zite, 'checkout', '-q', '.');
    state.check = { ok: true, uncheckedApps: [STAFF] };
    await assert.rejects(start, /check failed/);
    assert.ok(!state.calls.some(call => call.endsWith('/commit')));
  });

  it('says so when the saved files differ from GitHub', async () => {
    save(repo, 'fix', { [`${STAFF}/src/a.ts`]: '2\n', [`${STAFF}/src/b.ts`]: 'b\n' });
    state.onCommit = () => { put(zite, `${STAFF}/src/a.ts`, 'rewritten\n'); rmSync(join(zite, STAFF, 'src/b.ts')); };
    await assert.rejects(start, /don't match GitHub[\s\S]*a\.ts\n[\s\S]*b\.ts/);
  });

  it('says so when an app does not build in Zite', async () => {
    save(repo, 'fix', { [`${STAFF}/src/a.ts`]: '2\n' });
    state.builds = ['building', 'failure'];
    await assert.rejects(start, /Staff app did not build there: boom/);
  });

  it('leaves files Zite manages out of the copy', () => {
    for (const path of ['.zite/db.ts', `${STAFF}/.zite/start.ts`, 'zite.config.json', `${STAFF}/zite.lock`, 'automations/x/zite.config.json', 'PLAN.md', '.github/workflows/test.yml', 'apps/sf-rat-activity-survey/src/x.ts']) assert.equal(isCopied(path), false, path);
    for (const path of [`${STAFF}/src/lib/zite-helpers.ts`, 'packages/components/ui/button.tsx', 'automations/x/src/index.ts', 'context/overview.md']) assert.equal(isCopied(path), true, path);
  });
});
