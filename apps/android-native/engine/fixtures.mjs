// Replay the same float samples in the reference engine and the Android runtime.
import {exerciseById, simulateExercise, MotionSession, analyseIntegrity} from '@fitzen/engines'
import {gzipSync} from 'node:zlib'
import {writeFileSync} from 'node:fs'
// Match the 24 fps portrait curl case in motion/validation/accuracy.test.ts.
// Keep the reference seed and sampling order, including noise on dropped frames.
function degradedCurl(exercise) {
  let seed=124
  function random() {
    seed=(seed+0x6d2b79f5)>>>0
    let t=seed
    t=Math.imul(t^(t>>>15),t|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  }
  const noise=()=>.01*Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random())
  return simulateExercise(exercise,{seed:0,fps:24}).flatMap((f,i,frames)=>{
    const timestampMs=1000+f.timestampMs+(random()-.5)*4
    const keep=i===0 || i===frames.length-1 || random()>=.1
    const landmarks=f.landmarks.map(p=>({...p,
      x:.5+((p.x-.5)*(16/9)*.5+noise())/(9/16),y:.5+(p.y-.5)*.5+noise()
    }))
    return keep?[{timestampMs,landmarks}]:[]
  })
}
const tests=[]
for (const id of ['bodyweight-squat','push-up','plank','countermovement-jump','frozen','missing','dumbbell-curl']) {
  const exercise=exerciseById(['missing','frozen'].includes(id)?'bodyweight-squat':id)
  const s=new MotionSession(exercise)
  const portrait=id==='dumbbell-curl'
  const aspect=Math.fround(portrait?9/16:16/9)
  const raw=portrait?degradedCurl(exercise):simulateExercise(exercise,{reps:3}).slice(0,id==='plank'?270:360)
  const samples=raw.map(({landmarks,timestampMs})=>{
    const points=id==='missing'?[]:id==='frozen'?raw[0].landmarks:landmarks
    const frame={timestampMs:Math.round(timestampMs),landmarks:points.map(p=>({
      x:Math.fround(p.x),y:Math.fround(p.y),z:Math.fround(p.z??0),visibility:Math.fround(p.visibility)
    }))}
    s.push(frame,aspect)
    return frame
  })
  const r=s.finish()
  tests.push({aspect,id:exercise.id,name:id,score:r.formScore,reps:r.reps?.count??0,valid:r.reps?.valid??0,
    events:r.events?.length??0,seconds:r.hold?.bestSec??0,status:r.assessmentStatus,
    integrity:analyseIntegrity(samples,{aspect,mode:exercise.mode}).verdict,
    frames:samples.map(f=>[f.timestampMs,...f.landmarks.flatMap(p=>Object.values(p))])})
}
writeFileSync('app/src/androidTest/assets/replay.json.bin',gzipSync(JSON.stringify(tests)))
console.table(tests.map(({frames,...t})=>t))
