import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const foods=vm.runInNewContext(readFileSync(new URL('../app/src/main/assets/foods.js',import.meta.url),'utf8')+';Foods')
const lookup=(text,n=1)=>JSON.parse(foods.lookup(text,n))
test('names and aliases, gram order and adjustable serving sizes',()=>{
  assert.equal(lookup('chapati').calories,120)
  assert.equal(lookup('2 roti').calories,240)
  assert.equal(lookup('roti',.5).calories,60)
  assert.equal(lookup('paneer 100 g').protein,18)
  assert.equal(lookup('100 g paneer').calories,266)
  assert.equal(lookup('2 eggs and 1 banana').calories,261)
  assert.equal(lookup('roti and dal').portions,'Roti 40 g · Dal 200 g')
})
test('partial names and unsupported meals never auto-log a guess',()=>{
  assert.equal(lookup('rot').suggestions[0].label,'Roti')
  assert.equal(lookup('2 rot').suggestions[0].text,'2 Roti')
  for (const q of ['Rudy','0 g rice','-5 roti','30 roti','2 eggs and zzunknown','1/0 apple']) assert.ok(lookup(q).error,q)
})
test('all single dishes keep their catalog calories and macros',async()=>{
  const {buildSync}=await import('esbuild')
  const catalog=buildSync({entryPoints:[new URL('../../web/src/x/food/nutrition.ts',import.meta.url).pathname],
    write:false,format:'iife',globalName:'Catalog',bundle:true})
  const {FOODS}=vm.runInNewContext(catalog.outputFiles[0].text+';Catalog')
  for(const food of FOODS){
    const result=lookup(food.name)
    assert.equal(result.calories,food.kcal,food.name)
    for(const key of ['protein','carbs','fat']) assert.equal(result[key],Math.round(food[key]*10)/10,food.name)
  }
})
test('ambiguous ingredients require review rather than a partial calorie total',()=>{
  for(const q of ['beanxyz rice','butter roti','2 roti 2 dal']) assert.ok(lookup(q).error,q)
})
