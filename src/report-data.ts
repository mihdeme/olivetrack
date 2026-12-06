import {listResidualContributions,listResidualEarnings,type ResidualContribution,type ResidualEarning} from './residual-data'
import {kgLabel} from './residual-model'
import { supabase } from './supabase'
import { listWorkers, type Worker } from './phase2-data'
import { listBuyers, listLedger, type Buyer, type Entry } from './phase5-data'
import { readPayroll, paymentLabels, type WorkerPayment, type PaymentKind } from './phase4-data'
import {getStockSummary,listStockMovements,type StockMovement,type StockSummary} from './stock-data'
import {financeLines,financePeriod,financeTotals} from './finance'
import {categoryLabels,kindLabels,type ExpenseCategory} from './phase5-data'

export type ReportKind='payroll'|'harvest'|'buyers'|'finance'|'stock'
export type Day={id:string;work_date:string}
export type Group={id:string;work_day_id:string;name:string}
export type AttendanceRow={work_day_id:string;worker_id:string;group_id:string|null}
export type Harvest={id:string;work_day_id:string;group_id:string;sacks:number;rate_cents:number;total_cents:number}
export type GroupEarning={harvest_id:string;worker_id:string;amount_cents:number}
export type Individual={work_day_id:string;worker_id:string;mode:string;quantity:number;rate_cents:number;amount_cents:number}
export type ReportData={
 workers:Worker[];buyers:Buyer[];ledger:Entry[];payments:WorkerPayment[];
 days:Day[];groups:Group[];attendances:AttendanceRow[];
 harvests:Harvest[];groupEarnings:GroupEarning[];individual:Individual[];
 residuals?:ResidualContribution[];residualEarnings?:ResidualEarning[];
 stock:StockSummary;stockMovements:StockMovement[]
}
function db(){if(!supabase)throw Error('Supabase non configuré.');return supabase}
type Table='work_days'|'harvest_groups'|'attendances'|'group_harvests'|'worker_earnings'|'worker_day_compensations'
async function pages<T>(table:Table,columns:string,sort:string):Promise<T[]>{
 const result:T[]=[]
 for(let offset=0;;offset+=500){
  const query=db().from(table).select(columns).order(sort)
  const ordered=table==='worker_earnings'?query.order('worker_id'):query
  const {data,error}=await ordered.range(offset,offset+499)
  if(error)throw Error(error.message)
  const rows=(data??[]) as T[]
  result.push(...rows)
  if(rows.length<500)return result
  if(result.length>50000)throw Error('Trop de lignes : choisis une période plus courte.')
 }
}
async function allStockMovements():Promise<StockMovement[]>{
 const rows:StockMovement[]=[]
 for(let offset=0;;offset+=100){
  const page=await listStockMovements({offset,limit:100});rows.push(...page.rows)
  if(!page.hasMore)return rows
  if(rows.length>=50000)throw Error('Historique de stock trop volumineux.')
 }
}
export async function readReportData():Promise<ReportData>{
 const [workers,buyers,ledger,payroll,days,groups,attendances,harvests,groupEarnings,individual,stock,stockMovements,residuals,residualEarnings]=await Promise.all([
  listWorkers(),listBuyers(),listLedger(),readPayroll(),
  pages<Day>('work_days','id,work_date','id'),
  pages<Group>('harvest_groups','id,work_day_id,name','id'),
  pages<AttendanceRow>('attendances','work_day_id,worker_id,group_id','id'),
  pages<Harvest>('group_harvests','id,work_day_id,group_id,sacks,rate_cents,total_cents','id'),
  pages<GroupEarning>('worker_earnings','harvest_id,worker_id,amount_cents','harvest_id'),
  pages<Individual>('worker_day_compensations','work_day_id,worker_id,mode,quantity,rate_cents,amount_cents','id'),
  getStockSummary(),allStockMovements(),listResidualContributions(),listResidualEarnings(),
 ])
 return {workers,buyers,ledger,payments:payroll.payments,days,groups,attendances,harvests,groupEarnings,individual,stock,stockMovements,residuals,residualEarnings}
}
export function period(date:string,start:string,end:string){return date>=start&&date<=end}
export function isoToday(){
 const d=new Date()
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export function formatDate(date:string){
 return new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric'})
}

export function payrollRows(data:ReportData,start:string,end:string){
 const daysById=new Map(data.days.map(d=>[d.id,d.work_date]))
 const harvestById=new Map(data.harvests.map(h=>[h.id,h]))
 const earned=new Map<string,{before:number;during:number}>()
 const paid=new Map<string,{before:number;during:number}>()
 const add=(map:Map<string,{before:number;during:number}>,workerId:string,date:string,amount:number)=>{
  if(date>end)return
  const previous=map.get(workerId)??{before:0,during:0}
  if(date<start)previous.before+=amount
  else previous.during+=amount
  map.set(workerId,previous)
 }
 for(const e of data.groupEarnings){
  const harvest=harvestById.get(e.harvest_id)
  const date=harvest?daysById.get(harvest.work_day_id):undefined
  if(date)add(earned,e.worker_id,date,e.amount_cents)
 }
 for(const e of data.individual){
  const date=daysById.get(e.work_day_id)
  if(date)add(earned,e.worker_id,date,e.amount_cents)
 }
 const residualById=new Map((data.residuals??[]).map(r=>[r.id,r]))
 for(const e of data.residualEarnings??[]){const r=residualById.get(e.contribution_id);const date=r?daysById.get(r.work_day_id):undefined;if(date)add(earned,e.worker_id,date,e.amount_cents)}
 for(const p of data.payments)add(paid,p.worker_id,p.payment_date,p.amount_cents)
 return data.workers.map(w=>{
  const e=earned.get(w.id)??{before:0,during:0}
  const p=paid.get(w.id)??{before:0,during:0}
  return {id:w.id,name:w.full_name,opening:e.before-p.before,earned:e.during,paid:p.during,closing:e.before-p.before+e.during-p.during}
 }).filter(r=>r.opening!==0||r.earned!==0||r.paid!==0||r.closing!==0)
  .sort((a,b)=>a.name.localeCompare(b.name,'fr'))
}
export function harvestRows(data:ReportData,start:string,end:string){
 const dayIds=new Set(data.days.filter(d=>period(d.work_date,start,end)).map(d=>d.id))
 const dates=new Map(data.days.map(d=>[d.id,d.work_date]))
 const groupById=new Map(data.groups.map(g=>[g.id,g]))
 const harvested=data.harvests.filter(h=>dayIds.has(h.work_day_id)).map(h=>({
  date:dates.get(h.work_day_id)??'',label:groupById.get(h.group_id)?.name??'Groupe archivé',
  mode:'Collectif au sac',sacks:h.sacks,amount:h.total_cents,
 }))
 const solo=data.individual.filter(i=>dayIds.has(i.work_day_id)).map(i=>({
  date:dates.get(i.work_day_id)??'',label:data.workers.find(w=>w.id===i.worker_id)?.full_name??'Ouvrier archivé',
  mode:i.mode==='daily'?'À la journée':'Individuel au sac',
  sacks:i.mode==='individual_sacks'?i.quantity:0,amount:i.amount_cents,
 }))
 const residual=(data.residuals??[]).filter(r=>dayIds.has(r.work_day_id)).map(r=>({date:dates.get(r.work_day_id)??'',label:r.group_id?groupById.get(r.group_id)?.name??'Groupe archivé':data.workers.find(w=>w.id===r.worker_id)?.full_name??'Ouvrier archivé',mode:'Kilos résiduels · '+kgLabel(r.weight_grams),sacks:0,amount:r.amount_cents}))
 return [...harvested,...solo,...residual].sort((a,b)=>a.date.localeCompare(b.date)||a.label.localeCompare(b.label,'fr'))
}
export function buyerRows(data:ReportData,start:string,end:string){
 return data.buyers.map(b=>{
  const entries=data.ledger.filter(l=>l.buyer_id===b.id&&l.entry_date<=end)
  const sums=(names:string[],filter:(date:string)=>boolean)=>entries.filter(l=>names.includes(l.kind)&&filter(l.entry_date)).reduce((v,l)=>v+l.amount_cents,0)
  const sales=['sale','sale_reversal'],receipts=['receipt','receipt_reversal']
  return {name:b.name,opening:sums(sales,d=>d<start)-sums(receipts,d=>d<start),
   sold:sums(sales,d=>d>=start),received:sums(receipts,d=>d>=start),
   closing:sums(sales,()=>true)-sums(receipts,()=>true)}
 }).filter(b=>b.opening!==0||b.sold!==0||b.received!==0||b.closing!==0)
  .sort((a,b)=>a.name.localeCompare(b.name,'fr'))
}
export function financeRows(data:ReportData,start:string,end:string){
 const entries=new Map(data.ledger.map(e=>[e.id,e]))
 const buyers=new Map(data.buyers.map(b=>[b.id,b.name]))
 const names=new Map(data.workers.map(w=>[w.id,w.full_name]))
 return financePeriod(financeLines(data.ledger,data.payments),start,end).reverse().map(l=>{
  const e=l.source==='campaign'?entries.get(l.id):undefined
  const label=l.source==='worker'?paymentLabels[l.kind as PaymentKind]:e?kindLabels[e.kind]:''
  const party=l.source==='worker'?names.get(l.partyId??'')??'Ouvrier archivé':e?.buyer_id?buyers.get(e.buyer_id)??'Acheteur archivé':e?.category?categoryLabels[e.category as ExpenseCategory]:''
  return {date:l.date,kind:l.kind,detail:[label,party].filter(Boolean).join(' · '),
   sales:l.bucket==='sale'?l.amountCents:0,
   received:l.bucket==='receipt'?l.amountCents:0,
   expense:l.bucket==='expense'?l.amountCents:0,
   wages:l.bucket==='worker'?l.amountCents:0}
 })
}
export function reportFinanceTotals(data:ReportData,start:string,end:string){
 const earnings=payrollRows(data,start,end).map(r=>({worker_id:r.id,amount_cents:r.earned}))
 return financeTotals(financePeriod(financeLines(data.ledger,data.payments),start,end),earnings)
}
