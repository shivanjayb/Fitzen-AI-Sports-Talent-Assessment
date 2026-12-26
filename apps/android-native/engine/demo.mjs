// Generate offline examples using synthetic poses, never personal records or camera footage.
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync,gzipSync} from 'node:zlib'
import vm from 'node:vm'
const asset=name=>new URL('../app/src/main/assets/'+name,import.meta.url)
const motion=vm.runInNewContext(readFileSync(asset('motion.js'),'utf8')+';Motion')
const examples=JSON.parse(gunzipSync(readFileSync(new URL('../app/src/androidTest/assets/replay.json.bin',import.meta.url))))
const reports=examples.slice(0,4).map(({id,aspect,frames})=>{
  motion.start(id)
  for(const [time,...points] of frames) motion.frame(time,aspect,points)
  const data=JSON.parse(motion.finish())
  if(!data.assessed || !data.replay?.length || data.report.exerciseId!==id) throw Error(id)
  delete data.report.startedAt
  return {...data,id:'demo-'+id,source:'demo',gesture:false}
})
writeFileSync(asset('demo.bin'),gzipSync(JSON.stringify(reports)))
