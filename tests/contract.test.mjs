// Regression checks for the shipped browser demo. Only fixture data reaches the VM.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext, Script } from 'node:vm';

const root = new URL('../apps/demo/', import.meta.url);
const scripts = ['seeds', 'analyze', 'life', 'data', 'workspaces', 'app', 'views', 'dialogs', 'personal']
  .map(name => new Script(readFileSync(new URL(name + '.js', root), 'utf8'), { filename: name + '.js' }));

// Run the actual classic scripts in a fresh browser-like global for each page load.
// Stub UI effects, not the persistence, filtering, graph or import logic.
function boot(storage = new Map()) {
  const context = createContext({
    structuredClone, innerWidth: 1280, document: { querySelector: () => null },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
    },
  });
  const run = source => runInContext(source, context);
  run('globalThis.window = globalThis');
  for (const script of scripts) script.runInContext(context);
  run('closeModal = navigate = render = toast = () => {}');
  return run;
}

test('the initial workspace is Personal and all three views have sound graphs', () => {
  const run = boot();
  assert.equal(run('view'), 'personal');
  assert.equal(run('homeNote()'), 'about');
  for (const [view, notes, links, collections] of [
    ['personal', 37, 83, 6], ['domain', 42, 99, 5], ['connected', 79, 187, 11],
  ]) {
    run(`switchWorkspace('${view}')`);
    assert.ok(run('validDB(db)'));
    assert.equal(run('db.nodes.length'), notes);
    assert.equal(run('db.collections.length'), collections);
    assert.equal(run('db.links.length'), links);
    assert.equal(run('new Set(db.links.map(e => [...e].sort().join("|"))).size'), links);
    assert.equal(run('bridges().length'), view === 'connected' ? 5 : 0);
  }
});

test('legacy edits migrate to Domain Knowledge and the v2 save takes precedence', () => {
  const legacy = boot()('const old = initialData(); old.nodes[0].body = "Legacy edit"; JSON.stringify(old)');
  const storage = new Map([['knowledge-os.workspace.v1', legacy]]);
  const run = boot(storage);
  assert.equal(run('findNotes("Legacy edit").length'), 0);
  run('switchWorkspace("domain")');
  assert.equal(run('note("ml").body'), 'Legacy edit');
  run('note("ml").body = "New edit"; save()');
  assert.equal(boot(storage)('note("ml").body'), 'New edit');
  assert.equal(storage.get('knowledge-os.workspace.v1'), legacy);
});

test('hiding examples keeps authored content and retains hidden edges', () => {
  const run = boot();
  run(`const mine = fresh("Museum", "memories", "A test memory");
       mine.date = "2018-04-12"; connect(mine.id, "mira"); save();
       vault.examples = false; switchWorkspace("personal")`);
  assert.equal(run('db.nodes.length'), 1);
  assert.equal(run('note(mine.id).date'), '2018-04-12');
  assert.equal(run('scopedBackup().links.length'), 0);
  assert.equal(run('findNotes("Mira").length'), 0);
  run('vault.examples = true; switchWorkspace("personal")');
  assert.equal(run('related(mine.id)[0].id'), 'mira');
  assert.equal(run('db.links.length'), 84);
});

test('a narrowed Connected view restricts search and preserves excluded notes and links', () => {
  const storage = new Map();
  const run = boot(storage);
  run(`switchWorkspace("connected"); connect("about", "ml");
       note("ml").body = "Domain-only sentinel"; save();
       vault.included = ["math"]; switchWorkspace("connected");
       note("sound").body = "Edited while scoped"; save()`);
  const reload = boot(storage);
  assert.equal(reload('view'), 'connected');
  assert.equal(reload('db.nodes.length'), 45);
  assert.equal(reload('bridges().length'), 1);
  assert.equal(reload('findNotes("Domain-only sentinel").length'), 0);
  assert.equal(reload('related("sound").some(n => n.id === "graphs")'), true);
  reload('switchWorkspace("personal")');
  assert.equal(reload('note("sound").body'), 'Edited while scoped');
  assert.equal(reload('related("sound").some(n => n.id === "graphs")'), false);
  reload('vault.included = ["ml", "math"]; switchWorkspace("connected")');
  assert.equal(reload('related("about").some(n => n.id === "ml")'), true);
  assert.equal(reload('findNotes("Domain-only sentinel")[0].id'), 'ml');
  assert.ok(reload('isBundle(vault)'));
});

test('deleting a note removes its hidden cross-links and leaves other workspaces intact', () => {
  const run = boot();
  run('deleteNote("sound"); switchWorkspace("connected")');
  assert.equal(run('note("sound")'), undefined);
  assert.equal(run('vault.domain.nodes.length'), 42);
  assert.equal(run('vault.domain.links.length'), 99);
  assert.equal(run('vault.bridges.length'), 4);
  assert.ok(run('isBundle(vault) && validDB(db)'));
});

test('a full JSON backup restores both graphs and rejects dangling bridge endpoints', () => {
  const run = boot();
  run(`let exported; download = (_, data) => { exported = data };
       note("about").body = "Original"; backupAll();
       deleteNote("about"); restoreObj = JSON.parse(exported)`);
  assert.ok(run('isBundle(restoreObj)'));
  run('recoverAll(); switchWorkspace("connected")');
  assert.equal(run('note("about").body'), 'Original');
  assert.equal(run('db.links.length'), 187);
  assert.equal(run('isBundle({...vault, bridges: [["about", "missing"]]})'), false);
});

test('both built-in text examples yield deterministic concept graphs', () => {
  const run = boot();
  for (const [source, nodes, edges] of [['sample', 8, 15], ['personalSample', 9, 18]]) {
    const analyze = () => run(`analyzeText(${source}, 10)`);
    const graph = analyze();
    assert.equal(graph.nodes.length, nodes);
    assert.equal(graph.edges.length, edges);
    assert.deepEqual(graph, analyze());
    for (const { a, b, weight } of graph.edges) {
      assert.ok(a < b && weight > 0);
      assert.ok(graph.nodes[a].sentences.some(s => graph.nodes[b].sentences.includes(s)));
    }
  }
});
