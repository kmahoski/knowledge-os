import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { Script } from 'node:vm';
import test from 'node:test';
import { createDemoServer } from '../tools/serve.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const json = path => JSON.parse(read(path).toString('utf8'));

test('the VS Code preview task and launch configuration agree on the server', () => {
  const { tasks } = json('.vscode/tasks.json');
  const config = json('.vscode/launch.json').configurations[0];
  const task = tasks.find(t => t.label === config.preLaunchTask);
  assert.equal(task.command, 'node');
  assert.deepEqual(task.args, ['tools/serve.mjs']);
  assert.equal(config.url, 'http://127.0.0.1:4173/');
  assert.ok(new RegExp(task.problemMatcher.background.endsPattern).test('Knowledge OS ready at ' + config.url));
  assert.equal(tasks.find(t => t.group?.isDefault)?.script, 'verify');
  assert.match(json('package.json').scripts.verify, /npm test/);
  json('.vscode/settings.json');
});

test('the scoped fixture retains every excluded record and link', () => {
  const full = json('fixtures/all-workspaces-v2.json');
  const scoped = json('fixtures/math-only-view-v2.json');
  assert.deepEqual(scoped, { ...full, view: 'connected', included: ['math'] });
  assert.deepEqual(full.domain, json('fixtures/legacy-domain-v1.json'));
  assert.deepEqual({ ...full.personal, workspace: 'personal' }, json('fixtures/personal-only-v1.json'));
  const math = new Set(full.domain.nodes.filter(n => n.c === 'math').map(n => n.id));
  assert.equal(full.domain.links.filter(e => e.every(id => math.has(id))).length, 13);
  assert.deepEqual(full.bridges.filter(e => e.some(id => math.has(id))), [['sound','graphs']]);
});

test('the preview serves the complete local app and no project documents', async t => {
  const server = createDemoServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const root = 'http://127.0.0.1:' + server.address().port;
  const home = await fetch(root);
  assert.equal(home.status, 200);
  const html = await home.text();
  const assets = new Set([...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]));
  const scripts = [];
  for (const file of assets) {
    assert.match(file, /^[a-zA-Z0-9_.-]+$/);
    const response = await fetch(root + '/' + file);
    assert.equal(response.status, 200, file);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), read('apps/demo/' + file));
    if (file.endsWith('.js')) {
      assert.match(response.headers.get('content-type'), /javascript/);
      scripts.push(file);
    }
  }
  assert.equal(scripts.at(-1), 'actions.js');
  assert.ok(assets.has('Inter.woff2') && assets.has('app.css') && assets.has('mark.svg'));
  new Script(scripts.map(file => read('apps/demo/' + file).toString()).join('\n'));
  for (const path of ['/AGENTS.md','/fixtures/all-workspaces-v2.json','/.env','/package.json']) {
    assert.equal((await fetch(root+path)).status, 404);
  }
  assert.equal((await fetch(root, { method: 'POST' })).status, 405);
  assert.equal((await fetch(root, { method: 'HEAD' })).status, 200);
});
