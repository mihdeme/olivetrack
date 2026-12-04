import type {Entry} from './phase5-data'
import type {WorkerPayment,WorkerEarning} from './phase4-data'

export type FinanceLine = {
 source:'campaign'|'worker';id:string;date:string;recordedAt:string;
 bucket:'sale'|'receipt'|'expense'|'worker';kind:string;amountCents:number;
 reversalOf:string|null;partyId:string|null;note:string
}
export function financeLines(entries:Entry[],payments:WorkerPayment[]):FinanceLine[]{
 const rows:FinanceLine[]=[
  ...entries.map((e):FinanceLine=>({source:'campaign',id:e.id,date:e.entry_date,recordedAt:e.created_at,
   bucket:e.kind.startsWith('sale')?'sale':e.kind.startsWith('receipt')?'receipt':'expense',
   kind:e.kind,amountCents:e.amount_cents,reversalOf:e.reversal_of,partyId:e.buyer_id,note:e.note})),
  ...payments.map((p):FinanceLine=>({source:'worker',id:p.id,date:p.payment_date,recordedAt:p.recorded_at,
   bucket:'worker',kind:p.kind,amountCents:p.amount_cents,reversalOf:p.reversal_of,partyId:p.worker_id,note:p.note}))
 ]
 return rows.sort((a,b)=>b.date.localeCompare(a.date)||b.recordedAt.localeCompare(a.recordedAt)||a.source.localeCompare(b.source)||a.id.localeCompare(b.id))
}
export function financeTotals(lines:FinanceLine[],earnings:WorkerEarning[]=[]){
 let sold=0,received=0,otherExpenses=0,workerPaid=0
 for(const row of lines){
  if(row.bucket==='sale')sold+=row.amountCents
  else if(row.bucket==='receipt')received+=row.amountCents
  else if(row.bucket==='expense')otherExpenses+=row.amountCents
  else workerPaid+=row.amountCents
 }
 const earned=earnings.reduce((n,e)=>n+e.amount_cents,0)
 const totalExpenses=otherExpenses+workerPaid
 return {sold,received,otherExpenses,workerPaid,earned,totalExpenses,
  cashFlow:received-totalExpenses,buyerBalance:sold-received,workerBalance:earned-workerPaid,
  estimatedResult:sold-earned-otherExpenses}
}
export function financePeriod(lines:FinanceLine[],start:string,end:string){
 return lines.filter(l=>l.date>=start&&l.date<=end)
}
export function financeMatches(line:FinanceLine,filter:'all'|'sale'|'receipt'|'expense'|'worker'){
 return filter==='all'||line.bucket===filter||(filter==='expense'&&line.bucket==='worker')
}
export function financeKey(line:FinanceLine){return line.source+':'+line.id}

/** A sale is valuation, never cash. Reversals invert the cash effect. */
export function financeDisplay(line:FinanceLine):{prefix:string;label:string;tone:'in'|'out'|'neutral'}{
 if(line.bucket==='sale')return {prefix:line.amountCents<0?'− ':'',label:'Vente · hors flux',tone:'neutral'}
 const delta=line.bucket==='receipt'?line.amountCents:-line.amountCents
 return {prefix:delta>0?'+ ':delta<0?'− ':'',label:delta>0?'Entrée':delta<0?'Sortie':'Flux nul',tone:delta>0?'in':delta<0?'out':'neutral'}
}
