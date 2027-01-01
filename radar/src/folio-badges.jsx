import React from 'react'
import {CircleCheck,Languages,Images,Clock3,CircleDashed} from 'lucide-react'
import {paperStatus} from './folio-state.mjs'

export function FolioBadges({paper,detail=false}){
 const {tx,pic,info,status,finished,idle,more,waiting,live}=paper.work||paperStatus()
 function badge(value,Icon){
  return <span className={'folio-badge '+value.style}>
    <Icon size={13} aria-hidden="true"/>
    <span className="job-long">{value.label}</span><span className="job-short">{value.short}</span>
   </span>
 }
 const Mark=finished?CircleCheck:idle?CircleDashed:Clock3
 return <span className={'folio-flags'+(detail?' folio-detail':'')} title={info} aria-label={info}>
  {status?<span className={'folio-badge '+(finished?'done':idle?'idle':waiting?'paused':'alert')}><Mark size={13}/>{status}</span>:
   <>{waiting&&<Clock3 size={13} aria-label="一括処理待ち"/>}{badge(tx,Languages)}{badge(pic,Images)}{more&&<span className={'folio-badge '+(live?'live':'alert')}>{more}</span>}</>}
  {detail&&paper.progress?.translations>0&&<span className="result-label">訳 {paper.progress.translations}区分</span>}
  {detail&&paper.progress?.figures>0&&<span className="result-label">図 {paper.progress.figures}枚</span>}
 </span>
}
