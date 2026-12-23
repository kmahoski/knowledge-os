// Generate reproducible inputs solely from the bundled synthetic seeds, without browser state.
import { createContext, runInContext } from 'node:vm';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const sandbox = createContext({ structuredClone });
runInContext(`
  globalThis.window = globalThis;
  const localStorage = { getItem: () => null };
  Date.now = () => Date.parse("2026-12-23T10:00:00.000Z");
`, sandbox);
for (const file of ['seeds','life','data','workspaces']) {
  const code = readFileSync(new URL('../apps/demo/' + file + '.js', import.meta.url), 'utf8');
  runInContext(code, sandbox, { filename: file + '.js' });
}

const cases = [
  ['legacy-domain-v1.json', 'vault.domain'],
  ['personal-only-v1.json', '({...vault.personal, workspace:"personal"})'],
  ['all-workspaces-v2.json', 'vault'],
  ['math-only-view-v2.json', '({...vault, view:"connected", included:["math"]})'],
];
for (const [name, expr] of cases) {
  const url = new URL('../fixtures/' + name, import.meta.url);
  const expected = runInContext('JSON.stringify(' + expr + ', null, 2)', sandbox) + '\n';
  if (process.argv.includes('--write')) writeFileSync(url, expected);
  else assert.ok(readFileSync(url, 'utf8') === expected, 'Synthetic fixture mismatch in ' + name);
}
console.log('Verified ' + cases.length + ' synthetic inputs against the bundled JS.');
