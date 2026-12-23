import { useSyncExternalStore } from 'react';
import { getLiveHr, subscribeLiveHr } from './heartRate';

export const useLiveHeartRate = () => useSyncExternalStore(subscribeLiveHr, getLiveHr);

import {useEffect,useState} from 'react';
import {bpmReminder} from './heartRate';
export function useFreshPulse(){
  const hr=useLiveHeartRate();
  const [,refresh]=useState(0);
  useEffect(()=>{
    if(hr.status!=='live')return;
    const timer=setInterval(()=>refresh(v=>v+1),2000);
    return ()=>clearInterval(timer);
  },[hr.status]);
  const last=hr.samples.at(-1);
  if(hr.status!=='live'||!last||Date.now()-last.t>10000)return null;
  return {bpm:last.bpm,above:bpmReminder!==null&&last.bpm>=bpmReminder};
}
