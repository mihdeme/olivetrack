import { supabase } from './supabase'

export type StockSource='group'|'individual'|'extra'|'sale'|'sale_reversal'|'adjustment'
export type StockSummary={
 enabled:boolean;activated_at:string|null;harvested_sacks:number;
 delivered_sacks:number;adjusted_sacks:number;remaining_sacks:number;unknown_deliveries:number
}
export type StockMovement={movement_date:string;source:StockSource;source_id:string;delta_sacks:number}
export type ExtraProduction={id:string;work_day_id:string;sacks:number;note:string;updated_at:string}
function db(){if(!supabase)throw Error('Connexion Supabase non configurée.');return supabase}
function checkSacks(value:number,allowNegative=false){
 if(!Number.isSafeInteger(value)||Math.abs(value)>100000||(!allowNegative&&value<0))throw Error('Nombre de sacs invalide.')
}
function checkDate(date:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Date invalide.')}
export async function getStockSummary():Promise<StockSummary>{
 const {data,error}=await db().from('stock_summary')
  .select('enabled,activated_at,harvested_sacks,delivered_sacks,adjusted_sacks,remaining_sacks,unknown_deliveries').single()
 if(error)throw Error(error.message)
 return data as StockSummary
}
// Paginate history in the UI. One query per page, never one query per worker.
export async function listStockMovements(input:{from?:string;to?:string;offset?:number;limit?:number;sources?:StockSource[]}={}):Promise<{rows:StockMovement[];hasMore:boolean}>{
 const offset=input.offset??0,limit=input.limit??50
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Pagination invalide.')
 let query=db().from('stock_movements').select('movement_date,source,source_id,delta_sacks')
 if(input.sources?.length)query=query.in('source',input.sources)
 if(input.from){checkDate(input.from);query=query.gte('movement_date',input.from)}
 if(input.to){checkDate(input.to);query=query.lte('movement_date',input.to)}
 const {data,error}=await query.order('movement_date',{ascending:false}).order('source').order('source_id').range(offset,offset+limit)
 if(error)throw Error(error.message)
 const rows=(data??[]) as StockMovement[]
 return {rows:rows.slice(0,limit),hasMore:rows.length>limit}
}
// End-of-day balance before a proposed change; the SQL transaction remains authoritative.
export async function getStockAtDate(date:string):Promise<number>{
 checkDate(date)
 const {data,error}=await db().from('stock_daily_balances').select('closing_sacks')
  .lte('movement_date',date).order('movement_date',{ascending:false}).limit(1).maybeSingle()
 if(error)throw Error(error.message)
 return data?.closing_sacks??0
}
export async function getExtraProduction(dayId:string):Promise<ExtraProduction|null>{
 const {data,error}=await db().from('daily_extra_production')
  .select('id,work_day_id,sacks,note,updated_at').eq('work_day_id',dayId).maybeSingle()
 if(error)throw Error(error.message)
 return data as ExtraProduction|null
}
export async function saveExtraProduction(dayId:string,sacks:number,note=''):Promise<void>{
 checkSacks(sacks)
 const {error}=await db().rpc('save_daily_extra_production',{p_day_id:dayId,p_sacks:sacks,p_note:note.trim()})
 if(error)throw Error(error.message)
}
export async function recordStockAdjustment(input:{date:string;delta:number;reason:string;requestId:string}):Promise<void>{
 checkDate(input.date);checkSacks(input.delta,true)
 if(input.delta===0||!input.reason.trim())throw Error('Quantité non nulle et motif obligatoires.')
 const {error}=await db().rpc('record_stock_adjustment',{p_date:input.date,p_delta:input.delta,p_reason:input.reason.trim(),p_request_id:input.requestId})
 if(error)throw Error(error.message)
}
// Called only after explicit stock reconciliation; never on app startup.
export async function activateStockControl():Promise<void>{
 const {error}=await db().rpc('activate_stock_control')
 if(error)throw Error(error.message)
}

export async function changeWorkerStatusWithStock(input:{
 dayId:string;workerId:string;status:'absent'|'unassigned'|'group'|'daily'|'individual_sacks';
 groupId:string|null;quantity:number|null;rateCents:number|null;
 expectedExtra:number|null;extraSacks:number;extraNote:string
}):Promise<void>{
 checkSacks(input.extraSacks)
 const {error}=await db().rpc('change_worker_status_with_stock',{
 p_day_id:input.dayId,p_worker_id:input.workerId,p_status:input.status,p_group_id:input.groupId,
 p_quantity:input.quantity,p_rate_cents:input.rateCents,p_expected_extra:input.expectedExtra,
 p_extra_sacks:input.extraSacks,p_extra_note:input.extraNote.trim()})
 if(error)throw Error(error.message)
}
export async function saveGroupHarvestWithStock(input:{
 groupId:string;sacks:number;rateCents:number;expectedExtra:number|null;extraSacks:number;extraNote:string
}):Promise<void>{
 checkSacks(input.sacks);checkSacks(input.extraSacks)
 const {error}=await db().rpc('save_group_harvest_with_stock',{
 p_group_id:input.groupId,p_sacks:input.sacks,p_rate_cents:input.rateCents,
 p_expected_extra:input.expectedExtra,p_extra_sacks:input.extraSacks,p_extra_note:input.extraNote.trim()})
 if(error)throw Error(error.message)
}

export type AdjustmentDetail={id:string;reason:string;reversal_of:string|null;reversed:boolean}
export async function adjustmentDetails(ids:string[]):Promise<AdjustmentDetail[]>{if(!ids.length)return [];const [original,inverse]=await Promise.all([db().from('stock_adjustments').select('id,reason,reversal_of').in('id',ids),db().from('stock_adjustments').select('reversal_of').in('reversal_of',ids)]);if(original.error)throw Error(original.error.message);if(inverse.error)throw Error(inverse.error.message);const reversed=new Set((inverse.data??[]).map(x=>x.reversal_of));return (original.data??[]).map(x=>({...x,reversed:reversed.has(x.id)}))}
export async function reverseAdjustment(id:string,reason:string){const {error}=await db().rpc('reverse_stock_adjustment',{p_id:id,p_reason:reason});if(error)throw Error(error.message)}
