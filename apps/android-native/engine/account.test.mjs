import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import vm from 'node:vm';
const motion=vm.runInNewContext(readFileSync(new URL('../app/src/main/assets/motion.js',import.meta.url),'utf8')+';Motion');
const fixtures=JSON.parse(gunzipSync(readFileSync(new URL('../app/src/androidTest/assets/replay.json.bin',import.meta.url))));
test('all synthetic reports survive account sync without replay, raw poses or video',()=>{
  const attempts=fixtures.map(({frames,id,aspect},index)=>{
    motion.start(id);
    for(const [ms,...p] of frames)motion.frame(ms,aspect,p);
    return {...JSON.parse(motion.finish()),id:'session-'+index,gesture:false,video:'never_upload',image:'never_upload'};
  });
  const plan=JSON.parse(motion.accountRows(JSON.stringify({owner:'owner',attempts,entries:[]})));
  assert.equal(plan.sessions.length,7);
  assert.equal(plan.results.length,0);
  assert.doesNotMatch(JSON.stringify(plan),/never_upload|"replay"|"landmarks"/);
  const reports=JSON.parse(motion.cloudReports(JSON.stringify(plan.sessions)));
  assert.equal(reports.length,7);
  assert.equal(reports[0].report.reps.valid,2);
  assert.equal(reports.at(-1).review.agrees,false);
  assert.equal(reports[2].report.hold.bestSec,6.867);
  for(const a of attempts) {a.gesture=true;a.gap=true}
  assert.equal(JSON.parse(motion.accountRows(JSON.stringify({owner:'owner',attempts,entries:[]}))).results.length,0);
});
test('only supported readings within range enter the sync plan',()=>{
 const entries=['bpm','kg','ml','reps','kcal'].map(unit=>({unit,id:unit,title:unit,amount:80,day:'2026-01-01',time:0}));
 const plan=JSON.parse(motion.accountRows(JSON.stringify({owner:'owner',attempts:[],entries})));
 assert.deepEqual(plan.wellness.map(r=>r.values),[{rhr:80},{weight:80},{calories:80}]);
});
test('manual entries and water never count as scores',()=>{
 const entries=['ml','reps'].map(unit=>({unit,id:unit,manual:unit==='reps',title:unit,amount:10,time:1000}));
 const plan=JSON.parse(motion.accountRows(JSON.stringify({owner:'owner',attempts:[],entries})));
 assert.equal(plan.manual.length,2);
 assert.equal(plan.results.length,0);
 assert.equal(plan.sessions.length,0);
});
test('meal estimation preserves portions and rejects unknown ingredients',()=>{
 const pair=JSON.parse(motion.mealEstimate('2 eggs and 1 banana'));
 assert.equal(pair.calories,261);
 assert.match(pair.note,/2\/2 foods/);
 assert.ok(JSON.parse(motion.mealEstimate('2 eggs and zzunknown')).error);
});
