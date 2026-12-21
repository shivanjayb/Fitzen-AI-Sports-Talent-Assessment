import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {EXERCISES, MotionSession, simulateExercise, analyseIntegrity, standardReps, bestJumpCm} from '@fitzen/engines'

const bridge = runInNewContext(readFileSync('app/src/main/assets/motion.js','utf8')+';Motion')
const library = JSON.parse(readFileSync('app/src/main/assets/movements.json','utf8'))
assert.deepEqual(library.map(d=>d.id),EXERCISES.map(d=>d.id))
let scored=0
for (const def of EXERCISES) {
  const aspect=Math.fround(16/9)
  const session=new MotionSession(def)
  assert.equal(bridge.start(def.id),def.camera)
  const frames=simulateExercise(def,{reps:3,aspect}).slice(0,def.mode==='hold'?360:1000).map(f=>{
    const points=f.landmarks.map(({x,y,z,visibility})=>({
      x:Math.fround(x),y:Math.fround(y),z:Math.fround(z??0),visibility:Math.fround(visibility)
    }))
    const frame={timestampMs:Math.round(f.timestampMs),landmarks:points}
    const expected=session.push(frame,aspect)
    const observed=JSON.parse(bridge.frame(frame.timestampMs,aspect,points.flatMap(Object.values)))
    assert.equal(observed.valid,expected.validReps,def.id)
    assert.equal(observed.count,def.mode==='reps'?expected.reps:def.mode==='hold'?Math.floor(expected.holdMs/1000):expected.events.length,def.id)
    return frame
  })
  const expected=session.finish()
  const result=JSON.parse(bridge.finish())
  assert.equal(result.report.assessmentStatus,expected.assessmentStatus,def.id)
  assert.equal(result.report.formScore,expected.formScore,def.id)
  assert.equal(result.value,bestJumpCm(expected)??standardReps(expected)??expected.hold?.bestSec??expected.events?.length??0,def.id)
  assert.equal(result.integrity.verdict,analyseIntegrity(frames,{aspect,mode:def.mode}).verdict,def.id)
  if(result.assessed) scored++
  else console.log('Insufficient reference movement',def.id)
}
console.log('Matches across '+EXERCISES.length+' exercises, '+scored+' assessed reference sequences')
