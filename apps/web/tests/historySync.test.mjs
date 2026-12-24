import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/store.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022,
} }).outputText.replace(/^import .*$/gm, '');
const storage = new Map();
let user = 'a';
const writes = [];
let cloud = [];
globalThis.historyFixture = {
  isMissingSchema: () => false, isLowEndDevice: () => false, isAssessedReport: () => false,
  storageOwner: () => user, window: new EventTarget(),
  localStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) },
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: user } } } }) },
    from: table => ({
      select(){ return this; }, eq(){ return this; }, order(){ return this; },
      maybeSingle: async () => ({ data: null }), limit: async () => ({ data: cloud }),
      delete(){ return this; },
      upsert: async row => { writes.push({table,row}); return {error:null}; },
    }),
  },
};
const bindings = 'const {' + Object.keys(globalThis.historyFixture).join(',') + '} = globalThis.historyFixture;';
const store = await import('data:text/javascript;base64,' + Buffer.from(bindings + js).toString('base64'));
const session = id => ({id, cloudId:id, source:'camera', report:{exerciseId:'squat', startedAt:'2026-01-01',formScore:80}});
test('switching accounts during a save cannot send the first athlete’s set to the next account', async () => {
  store.saveSession(session('offline'));
  user = 'b';
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, []);
  assert.deepEqual(store.getHistory(), []);
});
test('a full page of mobile reports preserves a pending web set and retries with its original ID', async () => {
  user = 'a';
  storage.set("fitzen.history.a", JSON.stringify([session("offline")]));
  cloud = Array.from({length:60}, (_,i) => ({id:String(i),data:{...session(String(i)),report:{...session(String(i)).report,startedAt:'2026-02-01'}}}));
  await store.syncHistory();
  await store.syncHistory();
  assert.deepEqual(writes.map(w=>[w.table,w.row.user_id,w.row.id]), [['sessions','a','offline']]);
  assert.equal(store.getHistory().filter(s => s.id === '1').length, 1);
});
test('a queued deletion stays hidden during the pull preceding the server delete', async () => {
  user = 'b';
  cloud = ["1","2"].map(id => ({id,data:session(id)}));
  storage.set('fitzen.deletions.b', JSON.stringify(['1']));
  await store.syncHistory();
  assert.equal(store.getSession('1'), undefined);
  assert.ok(store.getSession('2'));
});
