import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { APPS, isSynced, sync } from './sync-zite.mjs';

const [PESTEC, STAFF] = APPS;
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null' };
let root; let repo; let zite; let server; let state;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' }).trim();
const put = (cwd, path, content) => { mkdirSync(dirname(join(cwd, path)), { recursive: true }); writeFileSync(join(cwd, path), content); };
const save = (cwd, message, files) => {
  for (const [path, content] of Object.entries(files)) { if (content === null) rmSync(join(cwd, path)); else put(cwd, path, content); }
  git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', message);
};
const START = { [`${STAFF.dir}/src/a.ts`]: 'one\n', [`${STAFF.dir}/src/old.ts`]: 'old\n', [`${PESTEC.dir}/src/p.ts`]: 'p\n', 'README.md': 'r\n' };
const zitePush = files => { save(zite, 'edit in Zite', files); git(zite, 'push', '-q', 'origin', 'HEAD:main'); };

/** Stands in for Zite: a real git checkout behind the same calls the script makes. */
function handle(method, path, body) {
  state.calls.push(`${method} ${path}`);
  if (path.endsWith('/sessions')) return { sessionId: 'sbx:1' };
  if (path.endsWith('/bash')) {
    const { stdout, stderr, status } = spawnSync('bash', ['-c', body.script], { cwd: zite, env: ENV, encoding: 'utf8' });
    return { stdout, stderr, exitCode: status };
  }
  if (path.endsWith('/files')) { put(zite, body.path, body.content); return { path: body.path }; }
  if (path.endsWith('/check')) return state.check;
  if (path.endsWith('/commit')) {
    if (state.onCommit) state.onCommit();
    git(zite, 'add', '-A');
    const files = git(zite, 'diff', '--cached', '--name-only').split('\n');
    git(zite, 'commit', '-qm', body.message); git(zite, 'push', '-q', 'origin', 'HEAD:main');
    return { commitSha: git(zite, 'rev-parse', 'HEAD'), changedApps: APPS.filter(app => files.some(file => file.startsWith(app.dir))).map(app => ({ id: app.id })), ...(state.note ? { note: state.note } : {}) };
  }
  if (path.endsWith('/deployments')) { state.published.push(path.split('/')[2]); return { published: true, commitSha: state.builtFrom ?? git(zite, 'rev-parse', 'HEAD') }; }
  if (state.onBuildCheck) { state.onBuildCheck(); state.onBuildCheck = null; }
  return { app: { buildStatus: (state.builds[path.split('/')[2]] ?? ['success']).length > 1 ? state.builds[path.split('/')[2]].shift() : (state.builds[path.split('/')[2]] ?? ['success'])[0], buildError: 'boom' } };
}

const start = () => sync({ repo, apiKey: 'k', workspaceId: 'w', base: `http://127.0.0.1:${server.address().port}`, pollMs: 1, log: () => {} });
const ziteFile = path => readFileSync(join(zite, path), 'utf8');

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'sync-zite-'));
  state = { calls: [], published: [], check: { ok: true, uncheckedApps: null }, builds: {} };
  repo = join(root, 'github'); zite = join(root, 'zite');
  git(root, 'init', '-q', '-b', 'main', repo);
  save(repo, 'first', { ...START, 'PLAN.md': 'plan\n', 'zite.schema.json': 'github copy\n' });
  git(root, 'init', '-q', '--bare', '-b', 'main', join(root, 'origin.git'));
  git(root, 'clone', '-q', join(root, 'origin.git'), zite);
  git(zite, 'checkout', '-q', '-B', 'main');
  zitePush({ ...START, 'zite.schema.json': 'live\n', '.zite/db.ts': 'generated\n' });
  server = createServer((request, response) => {
    let text = ''; request.on('data', part => { text += part; });
    request.on('end', () => {
      if (request.headers.authorization !== 'Bearer k') { response.writeHead(401); response.end('no'); return; }
      const answer = handle(request.method, decodeURIComponent(request.url), text ? JSON.parse(text) : null);
      response.end(JSON.stringify(answer));
    });
  });
  await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
});
afterEach(async () => { server.closeAllConnections(); await new Promise(resolve => { server.close(resolve); }); rmSync(root, { recursive: true, force: true }); });

describe('publishing to Zite', () => {
  it('copies, removes and publishes only the app that changed', async () => {
    const image = Buffer.from([0, 255, 137, 80]);
    save(repo, "it's a fix", { [`${STAFF.dir}/src/a.ts`]: 'two ’\n', [`${STAFF.dir}/src/old.ts`]: null, [`${STAFF.dir}/src/routes/$id.tsx`]: 'route\n', [`${STAFF.dir}/public/new dir/i.png`]: image, 'PLAN.md': 'changed\n', 'zite.schema.json': 'other\n' });
    assert.deepEqual(await start(), { copied: 4, published: [STAFF.id] });
    assert.equal(ziteFile(`${STAFF.dir}/src/a.ts`), 'two ’\n');
    assert.equal(ziteFile(`${STAFF.dir}/src/routes/$id.tsx`), 'route\n');
    assert.deepEqual(readFileSync(join(zite, STAFF.dir, 'public/new dir/i.png')), image);
    assert.equal(git(zite, 'ls-files', `${STAFF.dir}/src/old.ts`, 'PLAN.md', '.github-sync.b64'), '');
    assert.equal(ziteFile('zite.schema.json'), 'live\n');
  });

  it('publishes the Pestec form before the staff app', async () => {
    save(repo, 'both', { [`${STAFF.dir}/src/a.ts`]: '2\n', [`${PESTEC.dir}/src/p.ts`]: '2\n' });
    state.builds = { [STAFF.id]: ['building', 'building', 'success'] };
    assert.deepEqual((await start()).published, [PESTEC.id, STAFF.id]);
    assert.deepEqual(state.published, [PESTEC.id, STAFF.id]);
  });

  it('stops without touching anything when Zite has edits GitHub lacks', async () => {
    zitePush({ [`${STAFF.dir}/src/a.ts`]: 'edited in Zite\n' });
    save(repo, 'fix', { [`${PESTEC.dir}/src/p.ts`]: '2\n' });
    await assert.rejects(start, error => /edits that aren't on GitHub/.test(error.message) && error.message.includes(`${STAFF.dir}/src/a.ts`) && !error.message.includes('p.ts'));
    assert.ok(!state.calls.some(call => /files|commit|deployments/.test(call)));
    assert.equal(ziteFile(`${STAFF.dir}/src/a.ts`), 'edited in Zite\n');
  });

  it('carries on once a Zite edit was merged through a branch', async () => {
    zitePush({ [`${STAFF.dir}/src/a.ts`]: 'edited in Zite\n' });
    git(repo, 'switch', '-qc', 'bring-back');
    save(repo, 'copy the edit', { [`${STAFF.dir}/src/a.ts`]: 'edited in Zite\n' });
    save(repo, 'and fix it', { [`${STAFF.dir}/src/a.ts`]: 'fixed\n' });
    git(repo, 'switch', '-q', 'main'); git(repo, 'merge', '-q', '--no-ff', '-m', 'merge', 'bring-back');
    assert.deepEqual((await start()).published, [STAFF.id]);
    assert.equal(ziteFile(`${STAFF.dir}/src/a.ts`), 'fixed\n');
  });

  it('publishes the latest build when the code is already in Zite', async () => {
    assert.deepEqual(await start(), { copied: 0, published: [PESTEC.id, STAFF.id] });
    assert.ok(!state.calls.some(call => call.endsWith('/commit')));
  });

  it('publishes nothing when only documents changed', async () => {
    save(repo, 'docs', { 'README.md': 'new\n' });
    assert.deepEqual(await start(), { copied: 1, published: [] });
  });

  it('does not commit when the check fails or is unfinished', async () => {
    save(repo, 'bad', { [`${STAFF.dir}/src/a.ts`]: 'bad\n' });
    state.check = { ok: false, diagnostics: 'TS1' };
    await assert.rejects(start, /check failed/);
    git(zite, 'checkout', '-q', '.');
    state.check = { ok: true, uncheckedApps: [STAFF.dir] };
    await assert.rejects(start, /check failed/);
    assert.ok(!state.calls.some(call => call.endsWith('/commit')));
  });

  it('publishes neither app when one does not build', async () => {
    save(repo, 'both', { [`${STAFF.dir}/src/a.ts`]: '2\n', [`${PESTEC.dir}/src/p.ts`]: '2\n' });
    state.builds = { [STAFF.id]: ['failure'] };
    await assert.rejects(start, /did not build in Zite: boom/);
    assert.deepEqual(state.published, []);
  });

  it('does not publish when someone changes Zite during the copy', async () => {
    save(repo, 'fix', { [`${STAFF.dir}/src/a.ts`]: '2\n' });
    state.note = 'main had moved';
    await assert.rejects(start, /main had moved/);
    assert.deepEqual(state.published, []);
  });

  it('does not publish when the commit differs from GitHub', async () => {
    save(repo, 'fix', { [`${STAFF.dir}/src/a.ts`]: '2\n' });
    state.onCommit = () => put(zite, `${STAFF.dir}/src/a.ts`, 'rewritten\n');
    await assert.rejects(start, /doesn't match GitHub/);
    assert.deepEqual(state.published, []);
  });

  it('stops when Zite was put back to an older version', async () => {
    const before = git(zite, 'rev-parse', 'HEAD');
    save(repo, 'bad release', { [`${STAFF.dir}/src/a.ts`]: 'bad\n' });
    await start();
    git(zite, 'checkout', '-q', before, '--', '.');
    git(zite, 'commit', '-qam', 'Restore'); git(zite, 'push', '-q', 'origin', 'HEAD:main');
    save(repo, 'unrelated', { [`${PESTEC.dir}/src/p.ts`]: '2\n' });
    state.published = [];
    await assert.rejects(start, /put back to an older version/);
    assert.deepEqual(state.published, []);
    assert.equal(ziteFile(`${STAFF.dir}/src/a.ts`), 'one\n');

    // Once main has the revert too, publishing carries on, including for later merges.
    save(repo, 'revert', { [`${STAFF.dir}/src/a.ts`]: 'one\n', [`${PESTEC.dir}/src/p.ts`]: 'p\n' });
    assert.equal((await start()).copied, 0);
    save(repo, 'next', { [`${STAFF.dir}/src/a.ts`]: 'next\n' });
    assert.deepEqual((await start()).published, [STAFF.id]);
  });

  it('carries on after an earlier copy, and still spots new Zite edits', async () => {
    save(repo, 'one', { [`${STAFF.dir}/src/a.ts`]: '2\n' });
    await start();
    save(repo, 'two', { [`${STAFF.dir}/src/a.ts`]: '3\n' });
    assert.deepEqual((await start()).published, [STAFF.id]);
    zitePush({ [`${STAFF.dir}/src/a.ts`]: 'edited in Zite\n' });
    save(repo, 'three', { [`${PESTEC.dir}/src/p.ts`]: '2\n' });
    await assert.rejects(start, error => /edits that aren't on GitHub/.test(error.message) && error.message.includes('a.ts') && !error.message.includes('p.ts'));
  });

  it('refuses to copy an older commit over a newer one', async () => {
    save(repo, 'one', { [`${STAFF.dir}/src/a.ts`]: '2\n' });
    await start();
    git(repo, 'reset', '-q', '--hard', 'HEAD^');
    save(repo, 'other', { [`${STAFF.dir}/src/a.ts`]: '9\n' });
    await assert.rejects(start, /doesn't include/);
  });

  it('does not publish when Zite changes while the build runs', async () => {
    save(repo, 'fix', { [`${STAFF.dir}/src/a.ts`]: '2\n' });
    const other = join(root, 'other');
    state.onBuildCheck = () => {
      git(root, 'clone', '-q', join(root, 'origin.git'), other);
      save(other, 'late edit', { [`${STAFF.dir}/src/a.ts`]: 'late\n' }); git(other, 'push', '-q', 'origin', 'HEAD:main');
    };
    await assert.rejects(start, /Someone changed Zite after/);
    assert.deepEqual(state.published, []);
  });

  it('fails when Zite publishes a different version of the app', async () => {
    state.builtFrom = git(zite, 'rev-parse', 'HEAD');
    save(repo, 'fix', { [`${STAFF.dir}/src/a.ts`]: '2\n' });
    await assert.rejects(start, /from a different version/);
  });

  it('publishes both apps when shared code changes', async () => {
    save(repo, 'shared', { 'packages/components/ui/button.tsx': 'new\n' });
    assert.deepEqual((await start()).published, [PESTEC.id, STAFF.id]);
  });

  it('fails when the published build used older shared code', async () => {
    state.builtFrom = git(zite, 'rev-parse', 'HEAD');
    save(repo, 'shared', { 'packages/components/ui/button.tsx': 'new\n' });
    await assert.rejects(start, /from a different version/);
  });

  it('leaves files Zite manages out of the copy', () => {
    for (const path of ['.zite/db.ts', `${STAFF.dir}/.zite/start.ts`, 'zite.config.json', `${STAFF.dir}/zite.lock`, 'PLAN.md', '.github/workflows/publish.yml', 'apps/sf-rat-activity-survey/src/x.ts']) assert.equal(isSynced(path), false, path);
    for (const path of [`${STAFF.dir}/src/lib/zite-helpers.ts`, 'packages/components/ui/button.tsx', 'package-lock.json']) assert.equal(isSynced(path), true, path);
  });
});
