import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, CheckCircle2, FileDown, UsersRound, Sprout, Truck, Wallet, Package, Printer, RefreshCcw, ChevronRight, ShieldCheck } from 'lucide-react'
import {DateControl} from './DateControl'
import { money } from './phase3-data'
import { formatDate, isoToday, payrollRows, harvestRows, buyerRows, financeRows, reportFinanceTotals, readReportData, period, type ReportData, type ReportKind } from './report-data'
import './report-print.css'
import {stockReport} from './stock-report'
import { BackupPanel } from './BackupPanel'

type Column={label:string;ratio:number;numeric?:boolean}
type ReportRow={cells:string[];key:string}
type Content={title:string;subtitle:string;columns:Column[];rows:ReportRow[];metrics:{label:string;value:string}[];footnote:string;signature?:boolean}
const specs:{kind:ReportKind;label:string;description:string}[]=[
 {kind:'payroll',label:'Paie des ouvriers',description:'Soldes d’ouverture, gains, versements, signatures.'},
 {kind:'harvest',label:'Récolte quotidienne',description:'Présences, affectations, sacs et rémunérations.'},
 {kind:'buyers',label:'Ventes & acheteurs',description:'Créances, ventes, encaissements et soldes.'},
 {kind:'finance',label:'Bilan financier',description:'Recettes, dépenses, paies et flux financiers.'},
 {kind:'stock',label:'État du stock',description:'Stock initial, production, livraisons, ajustements et solde.'},
]
const reportIcons={payroll:UsersRound,harvest:Sprout,buyers:Truck,finance:Wallet,stock:Package}
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0)
function createContent(data:ReportData,kind:ReportKind,start:string,end:string):Content{
 if(kind==='payroll'){
  const records=payrollRows(data,start,end)
  const t=(key:'opening'|'earned'|'paid'|'closing')=>sum(records.map(r=>r[key]))
  return {
   title:'État de paie des ouvriers',subtitle:'Récapitulatif des rémunérations et des versements, avec émargement.',
   columns:[{label:'Ouvrier',ratio:29},{label:'Solde initial',ratio:16,numeric:true},{label:'Gagné',ratio:15,numeric:true},{label:'Versé net',ratio:16,numeric:true},{label:'Solde final',ratio:15,numeric:true},{label:'Signature',ratio:19}],
   rows:records.map(r=>({key:r.id,cells:[r.name,money(r.opening),money(r.earned),money(r.paid),money(r.closing),'']})),
   metrics:[{label:'Ouvriers concernés',value:String(records.length)},{label:'Gains de la période',value:money(t('earned'))},{label:'Paiements nets',value:money(t('paid'))},{label:'Solde final à payer',value:money(t('closing'))}],
   footnote:'Les signatures attestent la remise des fonds lorsqu’elles sont effectivement recueillies. Une écriture de paie n’est pas une preuve de signature.',
   signature:true
  }
 }
 if(kind==='harvest'){
  const rows=harvestRows(data,start,end)
  const dates=new Map(data.days.map(d=>[d.id,d.work_date]))
  const groups=new Map(data.groups.map(g=>[g.id,g.name]))
  const harvestMap=new Map(data.harvests.map(h=>[h.id,h]))
  const earningByWorkerDay=new Map<string,number>()
  for(const e of data.groupEarnings){
   const h=harvestMap.get(e.harvest_id)
   if(h){const key=h.work_day_id+'|'+e.worker_id;earningByWorkerDay.set(key,(earningByWorkerDay.get(key)??0)+e.amount_cents)}
  }
  for(const i of data.individual){
   const key=i.work_day_id+'|'+i.worker_id
   earningByWorkerDay.set(key,(earningByWorkerDay.get(key)??0)+i.amount_cents)
  }
  const residualById=new Map((data.residuals??[]).map(r=>[r.id,r]))
  const residualWorkerDay=new Map<string,number>()
  for(const e of data.residualEarnings??[]){const r=residualById.get(e.contribution_id);if(r){const key=r.work_day_id+'|'+e.worker_id;earningByWorkerDay.set(key,(earningByWorkerDay.get(key)??0)+e.amount_cents);residualWorkerDay.set(key,(residualWorkerDay.get(key)??0)+e.amount_cents)}}
  const indiv=new Map(data.individual.map(i=>[i.work_day_id+'|'+i.worker_id,i]))
  const attendance=data.attendances.filter(a=>{const date=dates.get(a.work_day_id);return Boolean(date&&period(date,start,end))})
   .sort((a,b)=>(dates.get(a.work_day_id)??'').localeCompare(dates.get(b.work_day_id)??'')||
    (data.workers.find(w=>w.id===a.worker_id)?.full_name??'').localeCompare(data.workers.find(w=>w.id===b.worker_id)?.full_name??'','fr'))
  const sacks=stockReport(data.stockMovements,start,end).harvested,comp=sum(rows.map(r=>r.amount))
  return {
   title:'Journal quotidien de récolte',subtitle:'Une ligne par ouvrier présent et par jour ; les sacs collectifs sont récapitulés en tête.',
   columns:[{label:'Date',ratio:13},{label:'Ouvrier',ratio:26},{label:'Groupe / statut',ratio:27},{label:'Mode',ratio:20},{label:'Gains',ratio:18,numeric:true}],
   rows:attendance.map((a,i)=>{
    const key=a.work_day_id+'|'+a.worker_id
    const solo=indiv.get(key)
    const mode=solo?.mode==='daily'?'Journée':solo?'Au sac':!a.group_id&&residualWorkerDay.has(key)?'Au kilo':'Collectif / en attente'
    return {key:key+i,cells:[dates.get(a.work_day_id)??'',data.workers.find(w=>w.id===a.worker_id)?.full_name??'Ouvrier archivé',
     a.group_id?groups.get(a.group_id)??'Groupe archivé':'Sans groupe',mode+(residualWorkerDay.has(key)&&mode!=='Au kilo'?' + kg':''),money(earningByWorkerDay.get(key)??0)]}
   }),
   metrics:[{label:'Présences pointées',value:String(attendance.length)},{label:'Sacs récoltés',value:String(sacks)},{label:'Gains acquis',value:money(comp)},{label:'Journées actives',value:String(new Set(attendance.map(a=>a.work_day_id)).size)}],
   footnote:'Les sacs collectifs sont comptés une seule fois par groupe. La production supplémentaire est comptée une fois. Les gains incluent les kilos résiduels rémunérés : '+money(sum((data.residuals??[]).filter(r=>period(dates.get(r.work_day_id)??'',start,end)).map(r=>r.amount_cents)))+'. Le nombre de sacs livrés chez les acheteurs est suivi séparément et ne doit pas être additionné aux sacs récoltés.'
  }
 }
 if(kind==='buyers'){
  const rows=buyerRows(data,start,end)
  const t=(key:'opening'|'sold'|'received'|'closing')=>sum(rows.map(r=>r[key]))
  return {
   title:'État des ventes et encaissements',subtitle:'Suivi par acheteur, avec report des soldes antérieurs à la période.',
   columns:[{label:'Acheteur',ratio:32},{label:'Solde initial',ratio:18,numeric:true},{label:'Ventes',ratio:18,numeric:true},{label:'Encaissé',ratio:18,numeric:true},{label:'Solde final',ratio:18,numeric:true}],
   rows:rows.map((r,i)=>({key:String(i),cells:[r.name,money(r.opening),money(r.sold),money(r.received),money(r.closing)]})),
   metrics:[{label:'Acheteurs concernés',value:String(rows.length)},{label:'Ventes période',value:money(t('sold'))},{label:'Encaissements période',value:money(t('received'))},{label:'Reste à encaisser',value:money(t('closing'))}],
   footnote:'Un solde négatif est un crédit ou une avance reçue de l’acheteur. Une vente valorisée n’est pas un paiement reçu.'
  }
 }
 if(kind==='stock'){
  const r=stockReport(data.stockMovements,start,end)
  const reliable=data.stock.enabled&&data.stock.unknown_deliveries===0
  return {
   title:'État du stock d’olives',subtitle:reliable?'Inventaire physique en sacs · clôture quotidienne.':'Stock non confirmé · contrôle non activé ou livraisons incomplètes.',
   columns:[{label:'Date',ratio:20},{label:'Récoltés',ratio:18,numeric:true},{label:'Livrés nets',ratio:18,numeric:true},{label:'Ajustements',ratio:22,numeric:true},{label:'Stock final',ratio:22,numeric:true}],
   rows:r.rows.map(d=>({key:d.date,cells:[d.date,String(d.harvested),String(d.delivered),String(d.adjustments),reliable?String(d.closing):'—']})),
   metrics:[{label:'Stock initial',value:reliable?String(r.opening)+' sacs':'—'},{label:'Récoltés',value:String(r.harvested)+' sacs'},{label:'Livrés nets',value:String(r.delivered)+' sacs'},{label:'Stock final',value:reliable?String(r.closing)+' sacs':'—'}],
   footnote:'Stock final = stock initial + récoltes − livraisons nettes + ajustements signés ('+r.adjustments+' sacs). Les annulations sont comptées à leur date propre. Les quantités livrées négatives représentent des annulations. Les sacs supplémentaires sont inclus une seule fois.'
  }
 }
 const rows=financeRows(data,start,end)
 const f=reportFinanceTotals(data,start,end)
 return {
  title:'Bilan financier de campagne',subtitle:'Mouvements enregistrés sur la période, hors fonds de caisse d’ouverture.',
  columns:[{label:'Date',ratio:13},{label:'Référence / contrepartie',ratio:29},{label:'Ventes',ratio:17,numeric:true},{label:'Encaissé',ratio:17,numeric:true},{label:'Autres frais',ratio:17,numeric:true},{label:'Paies',ratio:17,numeric:true}],
  rows:rows.map((r,i)=>({key:String(i),cells:[r.date,r.detail,...(['sales','received','expense','wages'] as const).map(k=>r[k]===0?'—':money(r[k]))]})),
  metrics:[{label:'Ventes valorisées',value:money(f.sold)},{label:'Encaissements réels',value:money(f.received)},{label:'Dépenses totales payées',value:money(f.totalExpenses)},{label:'Flux financier net',value:money(f.cashFlow)}],
  footnote:'Dépenses totales : '+money(f.workerPaid)+' de paies nettes + '+money(f.otherExpenses)+' d’autres frais. Gains acquis : '+money(f.earned)+'. Résultat estimé sur ventes : '+money(f.estimatedResult)+' (stock invendu non valorisé). Le flux net = encaissements moins dépenses totales. Ce n’est ni le résultat comptable ni le solde des espèces/banque : les apports initiaux et transferts ne sont pas enregistrés.'
 }
}
function paginate(rows:ReportRow[],compact=false):ReportRow[][]{
 const size=14
 const limit=compact?9:size
 if(rows.length===0)return [[]]
 const result:ReportRow[][]=[]
 let page:ReportRow[]=[],units=0
 for(const row of rows){
  const cost=Math.max(1,Math.ceil(Math.max(...row.cells.map(c=>c.length))/48))
  if(page.length&&(units+cost>limit||page.length>=limit)){result.push(page);page=[];units=0}
  page.push(row);units+=cost
 }
 if(page.length)result.push(page)
 return result
}
function Pages({content,start,end,generated}:{content:Content;start:string;end:string;generated:string}){
 const pages=paginate(content.rows,content.title==='Bilan financier de campagne'||content.title==='Journal quotidien de récolte')
 const colwidth=content.columns.reduce((n,c)=>n+c.ratio,0)
 return <div className="report-document">
  {pages.map((page,index)=><article className="report-page" key={index}>
   <header className="report-paper-head">
    <div className="report-brand"><div className="report-emblem">O</div><div><strong>OLIVETRACK</strong><small>CARNET DE CAMPAGNE · ÉDITION DES ÉTATS</small></div></div>
    <div className="report-meta">DOCUMENT DE GESTION<br/><strong>ÉDITION DU {generated}</strong></div>
   </header>
   <div className="report-headline">
    <div className="report-overline">{index===0?'ÉTAT DE GESTION · CAMPAGNE OLÉICOLE':'SUITE DU RAPPORT · PAGE '+(index+1)}</div>
    <h2>{content.title}</h2>
    <p>{content.subtitle}</p>
    <div className="report-period"><CalendarDays size={14}/> Période du <strong>{formatDate(start)}</strong> au <strong>{formatDate(end)}</strong></div>
   </div>
   {index===0&&<div className="report-stat-grid">{content.metrics.map(m=><div key={m.label}><span>{m.label}</span><strong>{m.value}</strong></div>)}</div>}
   <table className={'report-table'+(content.signature?' report-signatures':'')}>
    <colgroup>{content.columns.map((c,i)=><col key={i} style={{width:(100*c.ratio/colwidth)+'%'}}/>)}</colgroup>
    <thead><tr>{content.columns.map((c,i)=><th key={i} className={c.numeric?'report-number':''}>{c.label}</th>)}</tr></thead>
    <tbody>{page.length? page.map(r=><tr key={r.key}>{r.cells.map((cell,i)=><td key={i} className={content.columns[i].numeric?'report-number':''}>{cell||'\u00a0'}</td>)}</tr>):
     <tr className="report-empty-row"><td colSpan={content.columns.length}>Aucune donnée pour cette période.</td></tr>}</tbody>
   </table>
   {index===pages.length-1&&<div className="report-notes"><strong>Note de lecture</strong><p>{content.footnote}</p></div>}
   <footer className="report-footer">
    <div><strong>OLIVETRACK</strong><span>Document généré à partir du registre de campagne</span></div>
    <span>Page {index+1} / {pages.length}</span>
   </footer>
  </article>)}
 </div>
}
const firstDay=()=>isoToday().slice(0,8)+'01'
function errorMessage(e:unknown){return e instanceof Error?e.message:'Impossible de préparer le rapport.'}
export function Reports(){
 const [kind,setKind]=useState<ReportKind>('payroll')
 const [start,setStart]=useState(firstDay)
 const [end,setEnd]=useState(isoToday)
 const [snapshot,setSnapshot]=useState<ReportData|null>(null)
 const [generated,setGenerated]=useState('')
 const [pending,setPending]=useState(false)
 const [error,setError]=useState('')
 const [previewScale,setPreviewScale]=useState(1)
 const moduleRef=useRef<HTMLElement>(null)
 const readyRef=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const element=moduleRef.current;if(!element)return
  const resize=()=>setPreviewScale(Math.min(1,element.clientWidth/(210*96/25.4)))
  resize();const observer=new ResizeObserver(resize);observer.observe(element)
  return()=>observer.disconnect()
 },[])
 const content=useMemo(()=>snapshot?createContent(snapshot,kind,start,end):null,[snapshot,kind,start,end])
 const [prepared,setPrepared]=useState<{start:string;end:string;kind:ReportKind}|null>(null)
 const ready=Boolean(content&&prepared?.start===start&&prepared?.end===end&&prepared?.kind===kind)
 const validPeriod=Boolean(start&&end&&start<=end)
 const pageCount=ready&&content?paginate(content.rows,kind==='finance'||kind==='harvest').length:0
 useEffect(()=>{if(ready)readyRef.current?.scrollIntoView({block:'start'})},[ready])
 function invalidate(){setPrepared(null);setError('')}
 function setPeriod(from:string,to:string){setStart(from);setEnd(to);invalidate()}
 function updateStart(value:string){setStart(value);invalidate()}
 function updateEnd(value:string){setEnd(value);invalidate()}
 async function prepare(){
  if(!start||!end||start>end){setError('La date de début doit précéder la date de fin.');return}
  setPending(true);setError('');setPrepared(null)
  try{
   const data=await readReportData()
   setSnapshot(data);setPrepared({start,end,kind})
   setGenerated(new Date().toLocaleDateString('fr-FR'))
  }catch(e){setError(errorMessage(e));setSnapshot(null);setPrepared(null)}
  finally{setPending(false)}
 }
 function updateKind(k:ReportKind){setKind(k);invalidate()}
 function print(){
  if(!ready)return
  // Refuse to silently print clipped content, regardless of long names or browser font metrics.
  const pages=Array.from(document.querySelectorAll<HTMLElement>('.report-page'))
  const clipped=pages.some(page=>{
   const footer=page.querySelector('.report-footer')?.getBoundingClientRect()
   const body=page.querySelector('.report-notes')??page.querySelector('.report-table')
   const scale=page.getBoundingClientRect().width/page.offsetWidth
   return !footer||!body||body.getBoundingClientRect().bottom>footer.top-4*scale
  })
  if(!pages.length||clipped){setError('Une page dépasse la zone imprimable. Réduis la période ou signale ce rapport avant impression.');return}
  window.print()
 }
 return <section className="reports-module" ref={moduleRef}>
  <div className="reports-intro"><p>Documents de campagne · Format A4</p><h2>Choisir un rapport</h2></div>
  <div className="reports-options" role="group" aria-label="Type de rapport">{specs.map(s=>{const Icon=reportIcons[s.kind];return <button key={s.kind} type="button" disabled={pending} aria-pressed={kind===s.kind} className={kind===s.kind?'chosen':''} onClick={()=>updateKind(s.kind)}><span className="ot-report-icon"><Icon size={20} strokeWidth={1.8}/></span><span className="ot-report-copy"><strong>{s.label}</strong><small>{s.description}</small></span>{kind===s.kind?<CheckCircle2 className="ot-report-selected" size={20}/>:<ChevronRight className="ot-report-chevron" size={17}/>}</button>})}</div>
  <section className="reports-controls" aria-label="Période du rapport"><h2>Période</h2><div className="v2-periods">{(()=>{const today=isoToday(),d=new Date();d.setDate(d.getDate()-6);const week=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');return [{label:'Aujourd’hui',from:today},{label:'7 derniers jours',from:week},{label:'Ce mois',from:firstDay()}].map(r=><button key={r.label} type="button" disabled={pending} aria-pressed={start===r.from&&end===today} onClick={()=>setPeriod(r.from,today)}>{r.label}</button>)})()}</div>
   <div className="ot-report-dates"><label>Du<DateControl label="Du" required disabled={pending} value={start} onChange={updateStart}/></label><label>Au<DateControl label="Au" required disabled={pending} value={end} onChange={updateEnd}/></label></div>
   {!validPeriod&&<p className="data-error" role="alert">Choisis une date de début antérieure ou égale à la date de fin.</p>}
   <button type="button" className="field-primary" disabled={pending||!validPeriod} onClick={()=>void prepare()}><RefreshCcw size={18}/>{pending?'Préparation…':'Générer l’aperçu A4'}</button>
   {error&&!ready&&<p className="data-error" role="alert">{error}</p>}
  </section>
  {ready&&content&&<div className="reports-ready" ref={readyRef}>
   <div className="reports-ready-actions"><div><CheckCircle2 size={21}/><span><strong>Rapport prêt</strong><small>{content.rows.length} {content.rows.length===1?'ligne':'lignes'} · {pageCount} {pageCount===1?'page':'pages'} A4</small></span></div>
    <button type="button" className="reports-print-btn" onClick={print}><FileDown size={19}/> Imprimer / Enregistrer PDF</button>
   </div>
   {error&&<p className="data-error" role="alert">{error}</p>}
   <details className="reports-ios-hint"><summary><ShieldCheck size={16}/> Comment enregistrer le PDF sur iPhone ?</summary><p>Ouvre l’aperçu d’impression, puis utilise Partager → Enregistrer dans Fichiers pour conserver le PDF.</p></details>
   <div className="reports-viewport" style={{height:Math.ceil((pageCount*295*96/25.4+Math.max(0,pageCount-1)*16)*previewScale)}}><div className="reports-zoom" style={{transform:`scale(${previewScale})`}}><Pages content={content} start={start} end={end} generated={generated}/></div></div>
  </div>}
  {!ready&&<div className="reports-empty"><Printer size={22}/><span>{pending?'Lecture des données de campagne…':'Ton aperçu A4 apparaîtra ici.'}</span></div>}
  <BackupPanel/>
 </section>
}
