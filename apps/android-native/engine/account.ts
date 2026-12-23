// Only typed, derived data crosses the network boundary. Camera images,
// landmark buffers and the local replay trace stay on the device.
import {isAssessedReport, type SessionReport} from '../../../packages/engines/src/motion/engine'
import {exerciseById} from '../../../packages/engines/src/motion/catalog/index'
import {assessEvidence} from '../../../packages/engines/src/motion/evidence'
import {bestJumpCm} from '../../../packages/engines/src/athlete/projection'
import {standardReps} from '../../../packages/engines/src/motion/personalize'

export function accountRows(json:string) {
  const {owner,attempts,entries}=JSON.parse(json)
  const sessions=[],results=[],wellness=[],manual=[]
  for(const attempt of attempts) {
    const {report,view,integrity,review,gesture,gap}=attempt
    const r:SessionReport=report
    if (!r || !exerciseById(r.exerciseId) || !Number.isFinite(Date.parse(r.startedAt))) continue
    const evidence=assessEvidence(exerciseById(r.exerciseId),r,view)
    const comparable=!!(gesture && !gap && review?.agrees!==false && integrity?.verdict==='ok'
      && view && view.offPct<=10 && view.frames>=.75*r.frames && isAssessedReport(r)
      && evidence.level==='strong' && evidence.comparable && !evidence.factors.some(f=>
        ['tracking','gap','noise','view','frameRate','plane','match'].includes(f.id) && f.status!=='good'))
    const id=attempt.id.toLowerCase()
    const base={id,user_id:owner,exercise_id:r.exerciseId,source:'camera',form_score:Math.round(r.formScore)}
    const data={id,source:'camera',report:{...report,series:[]},view,integrity,native:{gesture,gap,comparable,review}}
    sessions.push({...base,started_at:r.startedAt,verdict:integrity?.verdict==='fail'?'suspect':comparable?'genuine':'review',data})
    if (!comparable) continue
    const jump=bestJumpCm(r)
    if(jump!=null && !['countermovement-jump','squat-jump','sai-vertical-jump'].includes(r.exerciseId))continue
    const value=jump??standardReps(r)??r.hold?.bestSec
    if(value!=null && value>0 && value<=(jump!=null?120:r.reps?500:3600))results.push({...base,created_at:r.startedAt,value,
      metric:jump!=null?'jumpHeightCm':r.reps?'reps':'holdSec'})
  }
  const types:Record<string,[string,string,number,number]>={
    bpm:['vitals','rhr',25,240],ms:['vitals','hrv',1,400],kg:['body','weight',15,350],
    hours:['sleep','hours',0,24],kcal:['nutrition','calories',0,10000],'/5':['journal','mood',1,5],
    'heart rate':['vitals','hr',25,240],'%':['vitals','spo2',50,100],steps:['vitals','steps',0,200000]}
  for(const e of entries) {
    if (e.unit==='ml'||(e.manual && ['sec','reps','attempts'].includes(e.unit))) {
      if(e.amount>0 && e.amount<=(e.unit==='ml'?5000:99999)) manual.push({id:e.id.toLowerCase(),user_id:owner,
        title:e.title.slice(0,100),unit:e.unit,amount:e.amount,recorded_at:new Date(e.time).toISOString()})
      continue
    }
    if (!Object.hasOwnProperty.call(types,e.unit))continue
    const [kind,field,min,max]=types[e.unit]
    if(!(e.amount>=min && e.amount<=max)) continue
    const values:Record<string,number>={[field]:e.amount}
    if(kind==='nutrition')for(const k of ['protein','carbs','fat'])if(typeof e[k]==='number'&&e[k]>=0&&e[k]<=1000)values[k]=e[k]
    wellness.push({id:e.id.toLowerCase(),user_id:owner,kind,recorded_on:e.day,title:e.title.slice(0,100),
      note:(e.note||'').slice(0,1000),unit:e.unit,values,updated_at:new Date(e.time).toISOString()})
  }
  return JSON.stringify({sessions,results,wellness,manual})
}

// Remote rows are display-only. They never enter the device's authenticated capture store.
export function cloudReports(json:string) {
  const list=[]
  for(const row of JSON.parse(json)){
    try{
      const {report:r,view,integrity,native}=row.data
      const def=exerciseById(r.exerciseId)
      if(!def || !Array.isArray(r.checks) || !Number.isFinite(Date.parse(row.started_at)))continue
      const jump=bestJumpCm(r)
      list.push({id:row.id,captured:Date.parse(row.started_at),report:r,view,integrity:integrity??{verdict:'unknown',flags:[]},
        assessed:isAssessedReport(r),evidence:assessEvidence(def,r,view),review:native?.review,
        gesture:native?.gesture===true,gap:native?.gap===true,source:row.source,
        value:jump??standardReps(r)??r.hold?.bestSec??r.events?.length??0,
        unit:jump!=null?'cm':r.reps?'reps':r.hold?'sec':'attempts'})
    }catch{continue}
  }
  return JSON.stringify(list)
}
