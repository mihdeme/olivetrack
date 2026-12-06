import {supabase} from './supabase'
export type ResidualContribution={id:string;work_day_id:string;group_id:string|null;worker_id:string|null;weight_grams:number;reference_grams:number;rate_cents:number;amount_cents:number;revision:number}
export type ResidualEarning={contribution_id:string;worker_id:string;amount_cents:number}
export type ResidualInput={dayId:string;groupId:string|null;workerId:string|null;grams:number;reference:number;rate:number;revision:number;requestId:string}
function db(){if(!supabase)throw Error('Supabase non configuré');return supabase}
async function pages<T>(table:'residual_contributions'|'residual_earnings',dayId?:string):Promise<T[]>{
 const result:T[]=[]
 for(let offset=0;;offset+=500){
  const q=db().from(table).select('*')
  const filtered=dayId?q.eq('work_day_id',dayId):q
  const ordered=table==='residual_earnings'?filtered.order('contribution_id').order('worker_id'):filtered.order('id')
  const {data,error}=await ordered.range(offset,offset+499)
  if(error)throw Error(error.message)
  const rows=(data??[]) as T[];result.push(...rows)
  if(rows.length<500)return result
  if(result.length>=50000)throw Error('Historique résiduel trop volumineux.')
 }
}
export const listResidualContributions=(dayId?:string)=>pages<ResidualContribution>('residual_contributions',dayId)
export const listResidualEarnings=()=>pages<ResidualEarning>('residual_earnings')
export async function saveResidual(input:ResidualInput){
 const {error}=await db().rpc('save_residual_contribution',{p_day:input.dayId,p_group:input.groupId,p_worker:input.workerId,p_grams:input.grams,p_reference:input.reference,p_rate:input.rate,p_expected_revision:input.revision,p_request:input.requestId})
 if(error)throw Error(error.message)
}
