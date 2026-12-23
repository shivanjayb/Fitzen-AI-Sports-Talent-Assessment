// Bundled once for offline QuickJS. No camera pixels or network APIs enter this runtime.
import {MotionSession, isAssessedReport} from '../../../packages/engines/src/motion/engine'
import {exerciseById, EXERCISES} from '../../../packages/engines/src/motion/catalog/index'
import {ViewAngleTracker} from '../../../packages/engines/src/motion/viewAngle'
import {assessEvidence} from '../../../packages/engines/src/motion/evidence'
import {bestJumpCm} from '../../../packages/engines/src/athlete/projection'
import {standardReps} from '../../../packages/engines/src/motion/personalize'
import {filtfiltLandmarks, uploadCutoffHz} from '../../../packages/engines/src/motion/filtfilt'
import {analyseIntegrity} from '../../../packages/engines/src/motion/integrity'
import {type PoseFrame} from '../../../packages/engines/src/jump/types'

let session:MotionSession, view:ViewAngleTracker, def:typeof EXERCISES[number]
let samples:PoseFrame[] = []
let ratio = 1
const maxReviewFrames=1200
export function start(id:string) {
  samples=[]
  def=exerciseById(id)!
  session=new MotionSession(def)
  view=new ViewAngleTracker(def)
  return def.camera
}
export function frame(t:number,aspect:number,p:number[]) {
  const points=(offset:number)=>Array.from({length:33},(_,i)=>{
    const n=i*4+offset
    return {x:p[n],y:p[n+1],z:p[n+2],visibility:p[n+3]}
  })
  const landmarks=p.length>=132?points(0):[]
  const world=p.length>=264?points(132):undefined
  ratio=aspect
  samples.push({timestampMs:t,landmarks,world:def.mode==="reps" && samples.length<maxReviewFrames?world:undefined})
  const yaw=view.push(world,true)
  const l=session.push({timestampMs:t,landmarks,world},aspect)
  return JSON.stringify({tracking:l.tracking,angle:yaw?.ok!==false,
    cue:l.mismatch||l.framing||(!l.tracking?'Step into view':yaw?.ok===false?'Check camera angle':l.cue||'Keep going'),
    count:def.mode==='hold'?Math.floor(l.holdMs/1000):def.mode==='event'?l.events.length:l.reps,
    valid:l.validReps,phase:l.phase,score:l.score,zones:l.jointZones})
}
// Keep only a sparse, body-relative stick figure for review. Never save the
// face, background, video, absolute location, depth or full landmark stream.
function trace(series:{t:number,v:number}[]) {
  if(!samples.length || !series.length) return []
  const keys=[11,12,13,14,15,16,23,24,25,26,27,28,31,32]
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  const quant=(x:number)=>alphabet[Math.max(0,Math.min(63,Math.round(31.5+58*x)))]
  let k=0
  return series.map(({t,v})=>{
    const ms=t*1000+samples[0]!.timestampMs
    while(k+1<samples.length && Math.abs(samples[k+1]!.timestampMs-ms)<Math.abs(samples[k]!.timestampMs-ms)) k++
    const p=samples[k]!.landmarks
    const good=keys.filter(i=>(p[i]?.visibility??0)>=.5)
    if(!good.length) return [Math.round(t*1000),v,'']
    const xs=good.map(i=>p[i]!.x),ys=good.map(i=>p[i]!.y)
    const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2
    const size=Math.max(.01,ratio*(Math.max(...xs)-Math.min(...xs)),Math.max(...ys)-Math.min(...ys))
    const pose=keys.map(i=>good.includes(i)?
      quant((p[i]!.x-cx)*ratio/size)+quant((p[i]!.y-cy)/size):'..').join('')
    return [Math.round(t*1000),v,pose]
  })
}

export function finish() {
  const r=session.finish(), evidence=assessEvidence(def,r,view.summary())
  const integrity=analyseIntegrity(samples,{aspect:ratio,mode:def.mode})
  // Do not substitute a larger estimate when the two filters disagree.
  // Re-use the same offline pass as the web video flow for short sets.
  let review=null
  if(r.reps && samples.length>=15 && samples.length<=maxReviewFrames && r.fps>0) {
    const offline=new MotionSession(def,{smoothing:'none'})
    for(const f of filtfiltLandmarks(samples,uploadCutoffHz(def))) offline.push(f,ratio)
    const filtered=offline.finish()
    const count=filtered.reps!.count
    const valid=standardReps(filtered)
    review={count,valid,agrees:count===r.reps.count && valid===standardReps(r)}
  }
  const replay=trace(r.series)
  const driver=def.reps?.driver??def.checks[0]?.angle??def.angles[0]?.id
  const label=def.angles.find(a=>a.id===driver)?.label??'Angle'
  samples=[]
  const jump=bestJumpCm(r)
  const value=jump??standardReps(r)??r.hold?.bestSec??r.events?.length??0
  const unit=jump!=null?'cm':r.reps?'reps':r.hold?'sec':'attempts'
  return JSON.stringify({assessed:isAssessedReport(r),evidence,unit,value,integrity,review,replay,label,view:view.summary(),
    report:{...r,series:undefined}})
}
export {accountRows,cloudReports} from './account'

import {parseMeal, totalPortions, nutrientNote} from '../../web/src/x/food/nutrition'
export function mealEstimate(text:string) {
  const {items,unmatched}=parseMeal(text)
  if(!items.length || unmatched.length)return JSON.stringify({error:'Check the food names and amounts, or enter the label values.'})
  return JSON.stringify({...totalPortions(items),note:nutrientNote(items),
    portions:items.map(i=>i.food.name+' '+Math.round(i.servings*i.food.grams)+' g').join(', ')})
}
