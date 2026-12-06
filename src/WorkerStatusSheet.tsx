import type {ResidualContribution} from './residual-data'
import {ModalSheet} from './ModalSheet'
import { useState, type FormEvent } from 'react'
import { ArrowRightLeft, Check, LockKeyhole } from 'lucide-react'
import { money, parseRateCents, parseSacks } from './phase3-data'
import type { Worker, Attendance, HarvestGroup, WorkDay } from './phase2-data'
import type { IndividualCompensation } from './phase45-data'
import { changeWorkerDayStatus, type DayStatus } from './phase45-data'

import {changeWorkerStatusWithStock,type ExtraProduction} from './stock-data'

type Props = {
 worker:Worker; day:WorkDay; attendance?:Attendance; individual?:IndividualCompensation
 groups:HarvestGroup[]; residual?:ResidualContribution; lockedGroupIds:string[]; extra?:ExtraProduction|null
 onClose:()=>void; onSaved:()=>Promise<void>
}
function currentStatus(attendance?:Attendance, individual?:IndividualCompensation):DayStatus {
 if(!attendance)return 'absent'
 if(individual)return individual.mode
 if(attendance.group_id)return 'group'
 return 'unassigned'
}
const names:Record<DayStatus,string>={
 absent:'Absent',
 unassigned:'Présent · sans rémunération',
 group:'Collectif au sac · groupe',
 daily:'Payé à la journée',
 individual_sacks:'Individuel au sac',
}
export function WorkerStatusSheet({worker,day,attendance,individual,groups,lockedGroupIds,extra,residual,onClose,onSaved}:Props){
 const initial = currentStatus(attendance,individual)
 const [status,setStatus]=useState<DayStatus>(initial)
 const [groupId,setGroupId]=useState(attendance?.group_id??'')
 const [quantity,setQuantity]=useState(String(individual?.quantity??1))
 const [rate,setRate]=useState(String((individual?.rate_cents??(initial==='individual_sacks'?10000:12000))/100))
 const [pending,setPending]=useState(false)
 const [review,setReview]=useState(false)
 const [error,setError]=useState('')
 const [preserve,setPreserve]=useState(initial==='individual_sacks')
 const originalGroupLocked=Boolean(attendance?.group_id && lockedGroupIds.includes(attendance.group_id))
 const targetGroupLocked=Boolean(status==='group' && groupId && lockedGroupIds.includes(groupId))
 const changed = status!==initial ||
   (status==='group'&&groupId!==(attendance?.group_id??'')) ||
   ((status==='daily'||status==='individual_sacks') &&
     (parseRateCents(rate)!==individual?.rate_cents || (status==='individual_sacks' && parseSacks(quantity)!==individual?.quantity)))
 const qty=status==='daily'?1:status==='individual_sacks'?parseSacks(quantity):null
 const rateCents=status==='daily'||status==='individual_sacks'?parseRateCents(rate):null
 const projected=status==='daily'||status==='individual_sacks'?(qty!==null && rateCents!==null ? qty*rateCents:null):null
 const previous=individual?.amount_cents??0
 const sackDelta=(status==='individual_sacks'?(qty??0):0)-(individual?.mode==='individual_sacks'?individual.quantity:0)
 const nextExtra=(extra?.sacks??0)-sackDelta
 const reclassify=sackDelta!==0&&preserve&&extra!==undefined
 const impossible=reclassify&&(nextExtra<0||nextExtra>100000)
 const invalid=Boolean((status==='group'&&!groupId) || (status==='individual_sacks' && (qty===null||qty<1)) || ((status==='daily'||status==='individual_sacks')&&rateCents===null))
 const otherGroup=attendance?.group_id!==groupId || status!=='group'
 const locked=Boolean((residual&&status!=='individual_sacks'&&status!==initial)||(originalGroupLocked && otherGroup) || (targetGroupLocked && (!attendance?.group_id || attendance.group_id!==groupId)))
 function chooseMode(next:DayStatus){
  setStatus(next);setError('');setReview(false)
  if(next==='daily' && initial!=='daily')setRate('120')
  if(next==='individual_sacks' && initial!=='individual_sacks')setRate('100')
 }
 async function submit(e:FormEvent){
  e.preventDefault()
  if(!changed||invalid||pending||impossible)return
  if(locked){setError('Cette récolte collective est déjà comptabilisée. Il faut d’abord corriger les sacs de ce groupe dans Production.');return}
  setReview(true);setError('')
 }
 const delta=projected===null?-previous:projected-previous

 async function save(){
  if(!changed||invalid||pending||impossible||locked)return
  setPending(true);setError('')
  try{
   const input={dayId:day.id,workerId:worker.id,status,groupId:status==='group'?groupId:null,quantity:qty,rateCents}
   if(reclassify)await changeWorkerStatusWithStock({...input,expectedExtra:extra?.sacks??null,extraSacks:nextExtra,extraNote:extra?.note??''})
   else await changeWorkerDayStatus(input)
   await onSaved()
   onClose()
  }catch(e){setError(e instanceof Error?e.message:'Changement impossible.')}
  finally{setPending(false)}
 }
 return <ModalSheet title={worker.full_name} subtitle={new Date(day.work_date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})} busy={pending} onClose={onClose} className="field-status-sheet">
   {review?<div className="field-sheet-form"><h3>Vérifier le changement</h3><div className="ot-status-transition"><div><small>Statut actuel</small><strong>{names[initial]}</strong></div><ArrowRightLeft size={19}/><div><small>Nouveau statut</small><strong>{names[status]}</strong>{status==='group'&&<span>{groups.find(g=>g.id===groupId)?.name}</span>}</div></div>{(individual||projected!==null)&&<div className="ot-status-amounts">{individual&&<div><span>Ancien gain individuel</span><strong>{money(previous)}</strong></div>}{projected!==null&&<div><span>Nouveau gain individuel</span><strong>{money(projected)}</strong></div>}{delta!==0&&<div><span>Variation du gain</span><strong>{delta>0?'+':'−'}{money(Math.abs(delta))}</strong></div>}</div>}{sackDelta!==0&&<p className="ot-status-impact">{reclassify?'Production physique conservée par reclassement.':`Variation physique : ${sackDelta>0?'+':''}${sackDelta} sacs.`}</p>}<p className="ot-status-impact">Les paiements déjà effectués ne seront pas modifiés. Le solde restant sera recalculé.</p>{error&&<p role="alert" className="data-error">{error}</p>}<button className="field-primary" disabled={pending} onClick={()=>void save()}>{pending?'Enregistrement…':'Appliquer le changement'}</button><button type="button" className="field-quiet-button" disabled={pending} onClick={()=>setReview(false)}>Revenir au formulaire</button></div>:<>   <form onSubmit={e=>void submit(e)} className="field-sheet-form">
    <label>Statut de cet ouvrier
     <select value={status} onChange={e=>chooseMode(e.target.value as DayStatus)}>
      <option value="absent">Absent</option>
      <option value="unassigned">Présent · sans rémunération</option>
      <option value="group">Collectif au sac · groupe</option>
      <option value="daily">À la journée</option>
      <option value="individual_sacks">Individuel au sac</option>
     </select>
    </label>
    {status==='group'&&<label>Groupe
     <select value={groupId} required onChange={e=>setGroupId(e.target.value)}>
      <option value="">Choisir un groupe</option>
      {groups.map(g=><option key={g.id} value={g.id}>{g.name}{lockedGroupIds.includes(g.id)?' · récolte enregistrée':''}</option>)}
     </select>
    </label>}
    {status==='individual_sacks'&&<label>Sacs individuels
     <input type="number" inputMode="numeric" min="1" max="100000" value={quantity} required onChange={e=>setQuantity(e.target.value)}/>
    </label>}
    {(status==='individual_sacks'||status==='daily')&&<label>{status==='daily'?'Tarif journalier (DH)':'Tarif par sac (DH)'}
      <input inputMode="decimal" required value={rate} onChange={e=>setRate(e.target.value)}/>
    </label>}
    {projected!==null&&<div className="field-sheet-preview"><span>Nouveau gain individuel</span><strong>{money(projected)}</strong></div>}
    {initial==='group'&&<div className="field-status-note"><ArrowRightLeft size={17}/> La rémunération collective dépend des sacs du groupe et de tous ses membres. Le montant sera recalculé lors de sa saisie.</div>}
    {residual&&<p className="field-status-note">Un complément de {money(residual.amount_cents)} est enregistré. Annule-le depuis Production avant de changer de mode ou de présence.</p>}{locked&&<div className="field-status-locked"><LockKeyhole size={18}/><span>Une rémunération verrouille cette affectation. Annule d’abord les kilos résiduels éventuels et corrige les sacs du groupe dans Production.</span></div>}
    {individual&&<p className="field-status-note">Gain actuel : {money(individual.amount_cents)}. Le changement remplace ce gain, sans toucher aux versements déjà enregistrés.</p>}
    {sackDelta!==0&&extra!==undefined&&<div className="stock-reclass"><label><input type="checkbox" checked={preserve} onChange={e=>setPreserve(e.target.checked)} disabled={pending}/> Conserver la production physique du jour</label><span>{preserve?impossible?'Pas assez de sacs supplémentaires pour ce reclassement. Décochez uniquement si la production physique doit réellement changer.':`Production supplémentaire : ${extra?.sacks??0} → ${nextExtra} sacs.`:`La production physique changera de ${sackDelta>0?'+':''}${sackDelta} sacs.`}</span></div>}
    {error&&<p className="data-error" role="alert">{error}</p>}
    <button type="submit" className="field-primary" disabled={!changed||invalid||locked||pending||impossible}><Check size={18}/> {pending?'Enregistrement…':'Vérifier le changement'}</button>
   </form></>}
 </ModalSheet>
}
