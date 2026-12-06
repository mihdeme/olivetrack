import {listResidualContributions,type ResidualContribution} from './residual-data'
import {ResidualEditor,type ResidualTarget} from './ResidualEditor'
import {kgLabel} from './residual-model'
import {allowNavigation,useMutationGuard} from './mutation-guard'
import {ModalSheet} from './ModalSheet'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, ChevronRight, Ellipsis, Check, CheckCheck, CircleDollarSign, Clock3, Trash2, Layers3, Pencil, Plus, Search, Sprout, UsersRound } from 'lucide-react'
import {ActionDialog} from './ActionDialog'
import { copyPreviousTeam, deleteEmptyDay, listWorkers, getDay, ensureDay, listGroups, listAttendance, createGroup, renameGroup, deleteEmptyGroup, type Worker, type WorkDay, type HarvestGroup, type Attendance } from './phase2-data'
import { bulkAttendance, listIndividualCompensations, type IndividualCompensation } from './phase45-data'
import { HarvestAccounting } from './Phase3'
import { money } from './phase3-data'
import { getHarvestForDay, type GroupHarvest } from './phase3-data'
import { WorkerStatusSheet } from './WorkerStatusSheet'

import {StockPanel,ExtraProductionCard} from './StockPanel'
import {getExtraProduction,type ExtraProduction} from './stock-data'
import {Package} from 'lucide-react'

type Tab='pointage'|'groupes'|'gains'|'stock'
type Filter='all'|'present'|'absent'|'unassigned'
const localDate=()=>{
 const d=new Date()
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
function adjacentDate(iso:string,days:number){
 const [y,m,d]=iso.split('-').map(Number)
 return new Date(Date.UTC(y,m-1,d+days)).toISOString().slice(0,10)
}
function message(e:unknown){return e instanceof Error?e.message:'Une erreur est survenue.'}
function formatDate(s:string){return new Date(s+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})}

export function FieldDay({initialTab='pointage'}:{initialTab?:Tab}={}){
 const [date,setDate]=useState(()=>{try{return sessionStorage.getItem('ot-day')||localDate()}catch{return localDate()}})
 useEffect(()=>{try{sessionStorage.setItem('ot-day',date)}catch{/* stockage facultatif */}},[date])
 const [day,setDay]=useState<WorkDay|null>(null)
 const [workers,setWorkers]=useState<Worker[]>([])
 const [groups,setGroups]=useState<HarvestGroup[]>([])
 const [attendance,setAttendance]=useState<Attendance[]>([])
 const [individual,setIndividual]=useState<IndividualCompensation[]>([])
 const [harvests,setHarvests]=useState<GroupHarvest[]>([])
 const [extra,setExtra]=useState<ExtraProduction|null>(null)
 const [residuals,setResiduals]=useState<ResidualContribution[]>([])
 const [residualTarget,setResidualTarget]=useState<ResidualTarget|null>(null)
 const [tab,setTab]=useState<Tab>(initialTab)
 const [filter,setFilter]=useState<Filter>('all')
 const [search,setSearch]=useState('')
 const [selected,setSelected]=useState<string[]>([])
 const [selectMode,setSelectMode]=useState(false)
 const [groupName,setGroupName]=useState('')
 const [newGroup,setNewGroup]=useState(false)
 const [individualSearch,setIndividualSearch]=useState('')
 const assignmentRef=useRef<HTMLDivElement>(null)
 const [assignSearch,setAssignSearch]=useState('')
 const [assignFilter,setAssignFilter]=useState('all')
 const [toolsOpen,setToolsOpen]=useState(false)
 const [dayAction,setDayAction]=useState<'copy'|'delete'|null>(null)
 const [confirmation,setConfirmation]=useState<{title:string;detail:string;danger?:boolean;task:()=>Promise<void>}|null>(null)
 const [rename,setRename]=useState<{id:string;name:string}|null>(null)
 const [editing,setEditing]=useState<Worker|null>(null)
 const [undoPresence,setUndoPresence]=useState<{dayId:string;workerId:string;name:string}|null>(null)
 const [busy,setBusy]=useState(false)
 useMutationGuard(busy)
 const [loading,setLoading]=useState(true)
 const [dayReady,setDayReady]=useState(false)
 const [error,setError]=useState('')
 const refreshVersion=useRef(0)
 const refresh=useCallback(async()=>{
  const version=++refreshVersion.current
  setLoading(true);setDayReady(false)
  try{
   const [ws,wd]=await Promise.all([listWorkers(),getDay(date)])
   const [gs,at,ic,ha,ep,rs]=wd?await Promise.all([listGroups(wd.id),listAttendance(wd.id),listIndividualCompensations(wd.id),getHarvestForDay(wd.id).then(x=>x.harvests),getExtraProduction(wd.id),listResidualContributions(wd.id)]):[[],[],[],[],null,[]]
   if(version!==refreshVersion.current)return
   setWorkers(ws);setDay(wd);setGroups(gs);setAttendance(at);setIndividual(ic);setHarvests(ha);setExtra(ep);setResiduals(rs);setDayReady(true);setError('')
  }catch(e){if(version===refreshVersion.current){setDay(null);setAttendance([]);setGroups([]);setHarvests([]);setIndividual([]);setExtra(null);setResiduals([]);setError(message(e))}}finally{if(version===refreshVersion.current)setLoading(false)}
 },[date])
 useEffect(()=>{void refresh()},[refresh])
 useEffect(()=>{setSelected([]);setSelectMode(false);setSearch('');setFilter('all');setEditing(null);setResidualTarget(null);setUndoPresence(null);setConfirmation(null);setRename(null);setToolsOpen(false);setNewGroup(false);setIndividualSearch('');setAssignSearch('');setAssignFilter('all')},[date])
 async function perform(task:()=>Promise<void>,propagate=false){
  setBusy(true);setError('');setUndoPresence(null)
  try{await task();await refresh();setSelected([])}
  catch(e){setError(message(e));if(propagate)throw e}
  finally{setBusy(false)}
 }
 const activeWorkers=workers.filter(w=>w.is_active||attendance.some(a=>a.worker_id===w.id))
 const presentIds=useMemo(()=>new Set(attendance.map(a=>a.worker_id)),[attendance])
 const groupedIds=useMemo(()=>new Set(attendance.filter(a=>a.group_id).map(a=>a.worker_id)),[attendance])
 const visible=activeWorkers.filter(w=>{
  if(search&&!w.full_name.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')))return false
  if(filter==='present'&&!presentIds.has(w.id))return false
  if(filter==='absent'&&presentIds.has(w.id))return false
  if(filter==='unassigned'&&(!presentIds.has(w.id)||groupedIds.has(w.id)||individual.some(p=>p.worker_id===w.id)))return false
  return true
 })
 async function changePresence(workerId:string){
  const isPresent=presentIds.has(workerId)
  if(isPresent && (individual.some(p=>p.worker_id===workerId) || residuals.some(r=>r.worker_id===workerId) ||
      attendance.some(a=>a.worker_id===workerId && a.group_id && (harvests.some(h=>h.group_id===a.group_id)||residuals.some(r=>r.group_id===a.group_id))))){
    const worker=workers.find(w=>w.id===workerId)
    if(worker)setEditing(worker)
    return
  }
  const task=async()=>{
   const target=day??await ensureDay(date)
   await bulkAttendance({dayId:target.id,workerIds:[workerId],action:isPresent?'absent':'present'})
   if(!isPresent)setUndoPresence({dayId:target.id,workerId,name:workers.find(w=>w.id===workerId)?.full_name??'Ouvrier'})
  }
  if(isPresent){setConfirmation({title:'Marquer absent',detail:(workers.find(w=>w.id===workerId)?.full_name??'Ouvrier')+' sera marqué absent pour cette journée.',danger:true,task});return}
  await perform(task)
 }
 async function bulk(action:'present'|'absent'|'assign',groupId:string|null=null){
  if(!selected.length)return
  const ids=action==='assign'?selected.filter(id=>presentIds.has(id)):selected
  if(ids.length===0){setError('Aucun ouvrier présent sélectionné pour cette affectation.');return}
  const task=async()=>{const target=day??await ensureDay(date);await bulkAttendance({dayId:target.id,workerIds:ids,action,groupId})}
  if(action==='absent'){setConfirmation({title:'Marquer absents',detail:ids.length+' ouvriers sélectionnés. Une rémunération existante bloque cette action.',danger:true,task});return}
  await perform(task)
 }
 async function copyPrevious(){
  if(busy||loading||!dayReady)return
  setBusy(true);setError('');try{const previous=await getDay(adjacentDate(date,-1));if(!previous)throw Error('Aucune journée enregistrée la veille.');const roster=await listAttendance(previous.id);const ids=roster.map(a=>a.worker_id).filter(id=>workers.some(w=>w.id===id&&w.is_active)&&!presentIds.has(id));if(!ids.length)throw Error('Aucun nouveau présent à reprendre.');setConfirmation({title:'Reprendre les présents',detail:'Ajouter '+ids.length+' présents de la veille ? Aucun salaire ni sac ne sera copié.',task:async()=>{const target=day??await ensureDay(date);await bulkAttendance({dayId:target.id,workerIds:ids,action:'present'})}})}catch(e){setError(message(e))}finally{setBusy(false)}
 }
 async function createNewGroup(e:FormEvent){
  e.preventDefault()
  if(!groupName.trim())return
  await perform(async()=>{const target=day??await ensureDay(date);await createGroup(target.id,groupName.trim());setGroupName('');setNewGroup(false)})
 }
 const assignmentRows=attendance.filter(a=>{const w=workers.find(w=>w.id===a.worker_id);return (!assignSearch||w?.full_name.toLocaleLowerCase('fr').includes(assignSearch.trim().toLocaleLowerCase('fr')))&&(assignFilter==='all'||(assignFilter==='unassigned'?!a.group_id&&!individual.some(p=>p.worker_id===a.worker_id):a.group_id===assignFilter))})
 const groupSacks=harvests.reduce((s,h)=>s+h.sacks,0)
 const soloSacks=individual.filter(x=>x.mode==='individual_sacks').reduce((s,x)=>s+x.quantity,0)
 const earningsTotal=harvests.reduce((s,h)=>s+h.total_cents,0)+individual.reduce((s,x)=>s+x.amount_cents,0)+residuals.reduce((s,x)=>s+x.amount_cents,0)
 const individualRows=attendance.filter(a=>!a.group_id).map(a=>({worker:workers.find(w=>w.id===a.worker_id),pay:individual.find(x=>x.worker_id===a.worker_id)})).filter((x):x is {worker:Worker,pay:IndividualCompensation|undefined}=>Boolean(x.worker))
 return <div className="field-day" data-tab={tab}>{confirmation&&<ActionDialog title={confirmation.title} detail={confirmation.detail} danger={confirmation.danger} onClose={()=>setConfirmation(null)} onConfirm={()=>perform(confirmation.task,true)}/>} {rename&&<RenameGroupDialog name={rename.name} onClose={()=>setRename(null)} onSave={name=>perform(()=>renameGroup(rename.id,name),true)}/>} {dayAction&&<ActionDialog title={dayAction==="copy"?"Reprendre les groupes de la veille":"Supprimer la journée vide"} detail={dayAction==="copy"?"Les ouvriers actifs et leurs groupes seront repris, sans salaire ni sac. La journée doit être vide.":"Aucun groupe, présence ni production ne doit rester."} danger={dayAction==="delete"} onClose={()=>setDayAction(null)} onConfirm={async()=>{if(dayAction==="copy")await copyPreviousTeam(date);else if(day)await deleteEmptyDay(day.id);await refresh()}}/>}
  {tab!=='stock'&&<div className="field-date-row ot-day-date"><button className="field-icon on-dark" disabled={busy||loading||Boolean(editing)} onClick={()=>{if(allowNavigation())setDate(d=>adjacentDate(d,-1))}} aria-label="Jour précédent"><ArrowLeft size={20}/></button>
     <label className="field-date-label"><CalendarDays size={17}/><span className="ot-date-text" aria-hidden="true">{formatDate(date)}</span><span className="ot-date-short" aria-hidden="true">{new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'})}</span><input aria-label="Date de récolte" type="date" disabled={busy||loading||Boolean(editing)} value={date} onChange={e=>{if(e.target.value&&allowNavigation())setDate(e.target.value)}}/></label>
     <button className="field-icon on-dark" disabled={busy||loading||Boolean(editing)} onClick={()=>{if(allowNavigation())setDate(d=>adjacentDate(d,1))}} aria-label="Jour suivant"><ArrowRight size={20}/></button></div>}
  {tab!=='stock'&&<section className="field-hero ot-day-hero">
   <div className="field-hero-stats"><div><span>Présents</span><strong>{dayReady?attendance.length:'—'}<small> / {dayReady?activeWorkers.length:'—'}</small></strong></div><div><span>Sacs</span><strong>{dayReady?groupSacks+soloSacks+(extra?.sacks??0):'—'}</strong></div><div><span>Gains du jour</span><strong>{dayReady?money(earningsTotal):'—'}</strong></div></div>
   <div className="ot-day-progress" role="progressbar" aria-label="Progression des présences" aria-valuemin={0} aria-valuemax={100} aria-valuenow={dayReady&&activeWorkers.length?Math.round(attendance.length/activeWorkers.length*100):0}><span style={{width:(dayReady&&activeWorkers.length?attendance.length/activeWorkers.length*100:0)+'%'}}/></div>
  </section>}
  <nav className="field-segments" aria-label="Opérations de la journée">
   {([{id:'pointage',label:'Pointage',icon:CheckCheck},{id:'groupes',label:'Groupes',icon:Layers3},{id:'gains',label:'Production',icon:CircleDollarSign},{id:'stock',label:'Stock',icon:Package}] as const).map(t=>{
    const Icon=t.icon;return <button type="button" key={t.id} onClick={()=>{if(!allowNavigation())return;setTab(t.id);setSelected([]);setSelectMode(false)}} aria-current={tab===t.id?'page':undefined} className={tab===t.id?'active':''}><Icon size={17}/>{t.label}</button>
   })}
  </nav>
  {error&&<p className="data-error" role="alert">{error}</p>}
  {loading?<div className="field-empty">Synchronisation des données…</div>:!dayReady?<div className="field-empty"><button type="button" className="field-quiet-button" onClick={()=>void refresh()}>Réessayer la synchronisation</button></div>:tab==='pointage'?<section className="field-panel">
   <div className="field-heading ot-roster-heading"><h2>Présences</h2><div className="ot-roster-actions"><button className="field-quiet-button" aria-pressed={selectMode} onClick={()=>{setSelectMode(v=>!v);setSelected([])}}>{selectMode?'Terminer':'Sélection multiple'}</button><button type="button" className="ot-shell-icon" aria-label="Actions de la journée" onClick={()=>setToolsOpen(true)}><Ellipsis size={23}/></button></div></div>
   {undoPresence&&<div className="v2-notice" role="status"><span>{undoPresence.name} marqué présent</span><button disabled={busy||loading} onClick={()=>void perform(()=>bulkAttendance({dayId:undoPresence.dayId,workerIds:[undoPresence.workerId],action:"absent"}))}>Annuler</button></div>}
   {toolsOpen&&<ModalSheet title="Actions de la journée" onClose={()=>setToolsOpen(false)}><div className="ot-day-actions"><button disabled={busy||loading} onClick={()=>{setToolsOpen(false);void copyPrevious()}}>Reprendre les présents de la veille</button><button disabled={busy||loading||attendance.length>0||groups.length>0||Boolean(extra)} onClick={()=>{setToolsOpen(false);setDayAction("copy")}}>Reprendre les groupes</button>{day&&attendance.length===0&&groups.length===0&&!extra&&<button disabled={busy||loading} onClick={()=>{setToolsOpen(false);setDayAction("delete")}}>Supprimer la journée vide</button>}</div></ModalSheet>}
   <div className="field-search"><Search size={19}/><input type="search" placeholder="Rechercher un ouvrier…" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Rechercher un ouvrier"/><span>{visible.length}</span></div>
   <div className="field-filters">{([{id:'all',label:'Tous'},{id:'present',label:'Présents'},{id:'absent',label:'Absents'},{id:'unassigned',label:'À affecter'}] as const).map(f=><button key={f.id} onClick={()=>setFilter(f.id)} aria-pressed={filter===f.id} className={filter===f.id?'active':''}>{f.label}</button>)}</div>
   {selectMode&&<div className="field-bulk-line"><button onClick={()=>setSelected(visible.map(w=>w.id))}>Tout sélectionner ({visible.length})</button><button onClick={()=>setSelected([])}>Effacer</button></div>}
   {selectMode&&selected.length>0&&<div className="field-bulk-bar"><strong>{selected.length} sélectionné(s)</strong><div><button disabled={busy} onClick={()=>void bulk('present')}>Présents</button><button disabled={busy} onClick={()=>void bulk('absent')}>Absents</button>{groups.length>0&&<select aria-label="Affecter au groupe" disabled={busy} value="" onChange={e=>e.target.value&&void bulk('assign',e.target.value)}><option value="">Affecter présents au groupe…</option>{groups.map(g=><option value={g.id} key={g.id}>{g.name}</option>)}</select>}</div></div>}
   <div className="field-roster">{visible.map(w=>{
    const row=attendance.find(a=>a.worker_id===w.id)
    const group=groups.find(g=>g.id===row?.group_id)
    const hasPay=individual.some(x=>x.worker_id===w.id)
    return <div className="field-person" key={w.id}>
      
      <button type="button" className="field-person-name field-person-edit" aria-label={'Modifier le statut de '+w.full_name} disabled={!day||busy||loading} onClick={()=>setEditing(w)}><span className="ot-person-copy"><strong>{w.full_name}</strong><small>{!row?'Absent':group?.name??(hasPay?'Rémunération individuelle':'Présent · sans groupe')}</small></span><ChevronRight className="ot-person-chevron" size={16}/></button>
      {selectMode?<input type="checkbox" aria-label={'Sélectionner '+w.full_name} checked={selected.includes(w.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,w.id]:ids.filter(id=>id!==w.id))}/>:
      <button disabled={busy} className={row?'field-present active':'field-present'} aria-pressed={Boolean(row)} aria-label={(row?'Marquer absent : ':'Marquer présent : ')+w.full_name} onClick={()=>void changePresence(w.id)}>{row?<Check size={18}/>:<Plus size={18}/>}<span className="ot-sr-only">{row?'Présent':'Pointer'}</span></button>}
    </div>
   })}</div>
   {visible.length===0&&<div className="field-empty">{activeWorkers.length===0?'Ajoute tes ouvriers dans le registre pour commencer le pointage.':'Aucun ouvrier ne correspond à ce filtre.'}</div>}

  </section>:tab==='groupes'?<section className="field-panel">
   <div className="field-heading"><div><h3>Groupes de récolte</h3><small className="ot-section-meta">{groups.length} groupes</small></div><button type="button" className="small-action" onClick={()=>{setError('');setGroupName('');setNewGroup(true)}}><Plus size={17}/> Créer</button></div>
   {newGroup&&<ModalSheet title="Créer un groupe" busy={busy} onClose={()=>setNewGroup(false)}><form className="field-sheet-form" onSubmit={e=>void createNewGroup(e)}><label>Nom du groupe<input required value={groupName} maxLength={80} placeholder="Ex. Équipe 1" onChange={e=>setGroupName(e.target.value)}/></label>{error&&<p role="alert" className="data-error">{error}</p>}<button className="field-primary" disabled={busy||!groupName.trim()} type="submit">Créer le groupe</button></form></ModalSheet>}
   <button type="button" className="field-quiet-button ot-assignment-jump" onClick={()=>assignmentRef.current?.scrollIntoView({block:'start'})}>Affecter les présents · {attendance.length} <ArrowRight size={16}/></button><div className="field-group-cards">{groups.map(g=>{
    const members=attendance.filter(a=>a.group_id===g.id)
    return <div className="field-group-card" key={g.id}><div><span className="field-group-icon"><UsersRound size={20}/></span><div><strong>{g.name}</strong><small>{members.length} ouvriers · {harvests.some(h=>h.group_id===g.id)?'Récolte enregistrée':'En cours'}</small></div></div>
    <details className="ot-group-manage"><summary>Gérer le groupe <ChevronRight size={15}/></summary><div className="v2-group-actions"><button disabled={busy} onClick={()=>setRename({id:g.id,name:g.name})}><Pencil size={16}/> Renommer</button><button disabled={busy||members.length>0||harvests.some(h=>h.group_id===g.id)} onClick={()=>setConfirmation({title:'Supprimer le groupe',detail:'Supprimer « '+g.name+' » ? Seuls les groupes vides peuvent être supprimés.',danger:true,task:()=>deleteEmptyGroup(g.id)})}><Trash2 size={16}/> Supprimer</button></div></details>
    <details className="ot-disclosure"><summary>Voir les {members.length} membres</summary><div className="field-group-members">{members.map(m=><span key={m.id}>{workers.find(w=>w.id===m.worker_id)?.full_name}</span>)}</div></details></div>
   })}</div>
   {groups.length===0&&<div className="field-empty">Crée ton premier groupe pour cette date.</div>}
   <div className="field-heading ot-assignment-heading" ref={assignmentRef}><h3>Affecter les présents</h3><span className="field-count">{assignmentRows.length}/{attendance.length}</span></div>
   <div className="ot-assignment-tools"><label className="field-search"><Search size={18}/><input type="search" aria-label="Rechercher un présent" placeholder="Nom de l’ouvrier" value={assignSearch} onChange={e=>setAssignSearch(e.target.value)}/></label><select aria-label="Filtrer les affectations" value={assignFilter} onChange={e=>setAssignFilter(e.target.value)}><option value="all">Tous les présents</option><option value="unassigned">À affecter</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
   <div className="field-assign-list">{assignmentRows.map(a=>{
    const w=workers.find(x=>x.id===a.worker_id)
    return <div key={a.id} className="field-assign"><span>{w?.full_name??'Ouvrier'}</span><button type="button" className="field-assignment-action" disabled={!w||busy} aria-label={'Modifier statut et groupe de '+(w?.full_name??'ouvrier')} onClick={()=>w&&setEditing(w)}><span>{groups.find(g=>g.id===a.group_id)?.name??(individual.some(p=>p.worker_id===a.worker_id)?'Individuel':'Sans groupe')}</span><Pencil size={15}/></button></div>
   })}</div>
   {attendance.length===0?<div className="field-empty">Pointe d’abord la présence des ouvriers.</div>:assignmentRows.length===0&&<div className="field-empty">Aucun présent ne correspond à ce filtre.</div>}
  </section>:tab==='stock'?<StockPanel date={localDate()}/>:<section className="field-panel">
   <div className="field-heading"><h3>Production et gains</h3></div>

   <div className="field-mode-summary"><div><Layers3 size={18}/><span>Collectif au sac</span><strong>{money(harvests.reduce((s,x)=>s+x.total_cents,0)+residuals.filter(r=>r.group_id).reduce((s,r)=>s+r.amount_cents,0))}</strong></div><div><Sprout size={18}/><span>Individuel / journée</span><strong>{money(individual.reduce((s,x)=>s+x.amount_cents,0)+residuals.filter(r=>r.worker_id).reduce((s,r)=>s+r.amount_cents,0))}</strong></div></div>
   <h4 className="field-subheading">Récolte collective au sac</h4>
   <HarvestAccounting day={day} groups={groups} attendance={attendance} workers={workers} extra={extra} residuals={residuals} onResidual={setResidualTarget} onChanged={refresh} compact/>
   <h4 className="field-subheading">Travail seul ou à la journée <small className="ot-section-meta">· {individualRows.length}</small></h4>
   <p className="field-help">Seuls les ouvriers présents sans groupe peuvent être rémunérés individuellement. Un mode par personne et par jour.</p>
   {individualRows.length>8&&<label className="field-search ot-individual-search"><Search size={18}/><input type="search" aria-label="Rechercher une rémunération individuelle" placeholder="Rechercher un ouvrier" value={individualSearch} onChange={e=>setIndividualSearch(e.target.value)}/></label>}
   <div className="field-individual-list">{individualRows.filter(({worker})=>worker.full_name.toLocaleLowerCase('fr').includes(individualSearch.trim().toLocaleLowerCase('fr'))).map(({worker,pay})=>{const r=residuals.find(x=>x.worker_id===worker.id);return <div className="ot-individual-residual" key={worker.id}><button type="button" onClick={()=>day&&setEditing(worker)}><div><strong>{worker.full_name}</strong><small>{pay?(pay.mode==='daily'?'À la journée':pay.quantity+' sac(s) individuels'):r?'Au kilo uniquement':'Mode non défini'}</small></div><span>{pay||r?money((pay?.amount_cents??0)+(r?.amount_cents??0)):'Définir'} <ArrowRight size={16}/></span></button>{day&&pay?.mode!=='daily'&&<button type="button" className="ot-residual-row" onClick={()=>setResidualTarget({dayId:day.id,groupId:null,workerId:worker.id,name:worker.full_name,rate:pay?.rate_cents??10000,members:1,existing:r})}><span><strong>Kilos résiduels</strong><small>{r?kgLabel(r.weight_grams)+' · '+money(r.amount_cents):'Ajouter un complément'}</small></span><span>{r?'Modifier':'+'}</span></button>}</div>})}</div>
   {individualRows.length===0&&<div className="field-empty">Aucun ouvrier présent sans groupe.</div>}
   <ExtraProductionCard key={date} date={date} extra={extra} groupSacks={groupSacks} soloSacks={soloSacks} residuals={residuals} onSaved={refresh}/>
   <p className="field-footnote"><Clock3 size={16}/> Les montants sont des gains acquis, pas des paiements réellement effectués.</p>
  </section>}
  {!loading&&dayReady&&editing&&day&&<WorkerStatusSheet key={editing.id+'-'+date} worker={editing} day={day} attendance={attendance.find(a=>a.worker_id===editing.id)} individual={individual.find(x=>x.worker_id===editing.id)} groups={groups} extra={extra} residual={residuals.find(r=>r.worker_id===editing.id)} lockedGroupIds={[...harvests.map(h=>h.group_id),...residuals.flatMap(r=>r.group_id?[r.group_id]:[])]} onClose={()=>setEditing(null)} onSaved={refresh}/>}
  {residualTarget&&<ResidualEditor target={residualTarget} onClose={()=>setResidualTarget(null)} onSaved={refresh}/>}
 </div>
}

function RenameGroupDialog({name,onClose,onSave}:{name:string;onClose:()=>void;onSave:(name:string)=>Promise<void>}){
 const [value,setValue]=useState(name),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(e:FormEvent){e.preventDefault();if(busy||!value.trim()||value.trim()===name)return;setBusy(true);setError('');try{await onSave(value.trim());onClose()}catch(e){setError(message(e))}finally{setBusy(false)}}
 return <ModalSheet title="Renommer le groupe" busy={busy} onClose={onClose}><form className="field-sheet-form" onSubmit={submit}><label>Nouveau nom<input value={value} onChange={e=>setValue(e.target.value)} required maxLength={80} disabled={busy}/></label>{error&&<p role="alert" className="data-error">{error}</p>}<button className="field-primary" disabled={busy||!value.trim()||value.trim()===name}>{busy?'Enregistrement…':'Enregistrer'}</button><button type="button" className="field-quiet-button" disabled={busy} onClick={onClose}>Retour</button></form></ModalSheet>
}
