// Build separately so typing a meal never loads the pose engine.
import {FOODS,normalize,searchFoods,parseMeal,totalPortions,nutrientNote} from '../../web/src/x/food/nutrition'

export function lookup(input:string, multiplier=1) {
  const text=input.trim().toLowerCase().replace(/(\d),(\d)/g,'$1.$2')
    .replace(/(^|[,;+&]|\band\b|\bwith\b|\bplus\b)\s*([a-z][a-z ]*?)\s+(\d+(?:\.\d+)?)\s*(g|gm|gms|grams?|kg|ml)\b/g, '$1 $3 $4 $2').trim()
  // Treat catalog names such as "fish and chips" as one dish.
  const match=text.match(/^(?:(\d+(?:\.\d+)?)\s*(?:(g|gm|gms|grams?|kg)\s+)?)?([a-z][a-z ]*)$/)
  const exact=match && FOODS.find(f=>f.name.toLowerCase()===match[3])
  const tail=exact ? text : text.split(/(?:[,;+&]|\band\b|\bwith\b|\bplus\b)\s*/).pop()!.trim()
  const query=tail.replace(/^\d+(?:\.\d+)?\s*(?:(?:g|gm|grams?|kg|ml|cups?|bowls?|servings?)\b\s*)?/, '')
  const options=query.length<2 ? [] : searchFoods(query==='rudy' ? 'roti' : query,5)
  const suggestions=options.map(f=>({
    label:f.name, serving:f.serving, calories:f.kcal,
    text:text.slice(0,text.length-query.length)+f.name
  }))
  const failure=(error:string)=>JSON.stringify({suggestions,error})
  if(!text || !Number.isFinite(multiplier) || multiplier<=0 ||
      /(?:^|\s)[-−]|(?:^|\s)0+(?:\.0+)?\s*(?:[a-z]|$)|\/0\b|(?:^|\s)\.\d/.test(text))
    return failure('Check the amount. Try “2 roti” or “100 g paneer”.')
  if(query==='rudy') return failure('Did you mean roti? Select it below to confirm.')
  const {items,unmatched}=exact && match && (!match[1] || match[2] || exact.name.includes(' and ') || exact.name==='Cup cakes')
    ? {items:[{food:exact,servings:Number(match[1]||1)*(match[2] ? (match[2]==='kg'?1000:1)/exact.grams : 1),text}],unmatched:[]}
    : parseMeal(text)
  if(!items.length || unmatched.length)
    return failure('Choose a match or use the nutrition label.')
  // The shared parser may recognize only part of a dish. Never silently
  // discard unrecognized ingredients or apply one quantity to two foods.
  for(const part of new Set(items.map(i=>i.text))) {
    const names=items.filter(i=>i.text===part)
    let rest=part.replace(/½/g,' ').replace(/\b\d+(?:[./]\d+)?/g,' ')
    for(const {food} of names) {
      const terms=[food.name,...food.aliases].map(normalize).filter(Boolean).sort((a,b)=>b.length-a.length)
      for(const term of terms) {
        const pattern=new RegExp('\\b'+term+'(?:e?s)?\\b')
        if(pattern.test(rest)) { rest=rest.replace(pattern,' '); break }
      }
    }
    rest=normalize(rest).replace(/\b(?:g|gms?|grams?|kg|ml|l|litres?|liters?|tsp|tbsp|an?|of|one|two|three|four|five|six|seven|eight|nine|ten|half|quarter|couple|few|small|medium|large|big|bowls?|plates?|cups?|katoris?|glass(?:es)?|pieces?|pcs?|nos?|slices?|servings?|portions?|handfuls?|scoops?)\b/g,'').trim()
    if(rest || (names.length>1 && /\d/.test(part)))
      return failure('Check each food and separate portions with “and”, or use label values.')
  }
  if(items.some(i=>!Number.isFinite(i.servings) || i.servings<=0 || i.servings>=20))
    return failure('Check the portion or enter the nutrition values manually.')
  const scaled=items.map(i=>({...i,servings:i.servings*multiplier}))
  const totals=totalPortions(scaled)
  if(totals.calories<=0 || totals.calories>10000)
    return failure('Check the portion size.')
  return JSON.stringify({...totals, suggestions,
    portions:scaled.map(i=>i.food.name+' '+Math.round(i.food.grams*i.servings*10)/10+' g').join(' · '),
    note:nutrientNote(scaled)})
}
