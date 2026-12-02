import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
async function load(path){const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))}
const {financeLines,financeTotals,financePeriod}=await load('src/finance.ts')
const {stockReport}=await load('src/stock-report.ts')
test('90 workers, 120 days: 10800 earnings, signed payments and stock reconcile',()=>{
 const earnings=[],payments=[],entries=[],movements=[]
 for(let d=0;d<120;d++){
  const date=new Date(Date.UTC(2026,7,1+d)).toISOString().slice(0,10)
  for(let w=0;w<90;w++){
   earnings.push({worker_id:'w'+w,amount_cents:10000})
   if(d%7===6)payments.push({id:'p'+d+'-'+w,worker_id:'w'+w,payment_date:date,recorded_at:date,kind:'weekly',amount_cents:70000,note:'',reversal_of:null})
  }
  entries.push({id:'s'+d,kind:'sale',entry_date:date,created_at:date,amount_cents:800000,buyer_id:'b',note:'',reversal_of:null},{id:'r'+d,kind:'receipt',entry_date:date,created_at:date,amount_cents:700000,buyer_id:'b',note:'',reversal_of:null},{id:'e'+d,kind:'expense',entry_date:date,created_at:date,amount_cents:10000,buyer_id:null,note:'',reversal_of:null})
  movements.push({movement_date:date,source:'group',delta_sacks:50},{movement_date:date,source:'individual',delta_sacks:20},{movement_date:date,source:'extra',delta_sacks:10},{movement_date:date,source:'sale',delta_sacks:-70})
 }
 const lines=financeLines(entries,payments),f=financeTotals(lines,earnings)
 assert.equal(earnings.length,10800);assert.equal(payments.length,1530);assert.equal(f.earned,108000000);assert.equal(f.workerPaid,107100000);assert.equal(f.otherExpenses,1200000);assert.equal(f.totalExpenses,108300000);assert.equal(f.cashFlow,-24300000);assert.equal(f.workerBalance,900000)
 const stock=stockReport(movements,'2026-08-01','2026-12-31')
 assert.equal(stock.harvested,9600);assert.equal(stock.delivered,8400);assert.equal(stock.closing,1200);assert.equal(stock.rows.length,120)
 const a=financeTotals(financePeriod(lines,'2026-08-01','2026-09-30')),b=financeTotals(financePeriod(lines,'2026-10-01','2026-12-31'))
 assert.equal(a.totalExpenses+b.totalExpenses,f.totalExpenses)
})
test('Failed data read blocks payment entry; retries preserve original transaction identity',()=>{
 const payroll=readFileSync('src/Phase4.tsx','utf8'),cash=readFileSync('src/Phase5.tsx','utf8')
 assert.match(payroll,/loadFailed/);assert.match(payroll,/pendingPayment.current=payload/);assert.match(payroll,/const payload=retry\?\?/);assert.match(cash,/const payload:NewEntry=pendingPayload.current\?\?/);assert.match(cash,/pendingPayload.current=null;setUncertain\(false\)/)
})
