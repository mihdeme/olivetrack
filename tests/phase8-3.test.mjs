import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const src=readFileSync('src/finance.ts','utf8')
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const {financeLines,financeTotals,financePeriod,financeMatches,financeKey}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const e=(id,kind,amount,date='2026-12-01',reversal_of=null)=>({id,kind,amount_cents:amount,entry_date:date,created_at:date+'T12:00:00Z',buyer_id:null,note:'',reversal_of})
const p=(id,kind,amount,date='2026-12-01',reversal_of=null)=>({id,kind,amount_cents:amount,payment_date:date,recorded_at:date+'T12:00:00Z',worker_id:'w1',note:'',reversal_of})
test('Consolidation counts advances, all payment types and other expenses exactly once',()=>{
 const lines=financeLines([e('s','sale',10000000),e('r','receipt',8000000),e('e','expense',500000)],[p('a','advance',200000),p('w','weekly',1500000),p('p','partial',300000),p('f','final',200000)])
 const t=financeTotals(lines,[{worker_id:'w1',amount_cents:3000000}])
 assert.equal(t.workerPaid,2200000)
 assert.equal(t.totalExpenses,2700000)
 assert.equal(t.cashFlow,5300000)
 assert.equal(t.workerBalance,800000)
 assert.equal(t.buyerBalance,2000000)
 assert.equal(t.estimatedResult,6500000)
 assert.equal(lines.length,7)
})
test('Signed reversals cancel their own original amounts, on their own dates',()=>{
 const lines=financeLines([e('s','sale',10000),e('r','receipt',8000),e('e','expense',1000),e('er','expense_reversal',-1000,'2026-12-02','e')],[p('a','advance',500),p('ar','reversal',-500,'2026-12-02','a')])
 assert.equal(financeTotals(lines).totalExpenses,0)
 assert.equal(financeTotals(lines).cashFlow,8000)
 assert.equal(financeTotals(financePeriod(lines,'2026-12-01','2026-12-01')).totalExpenses,1500)
 assert.equal(financeTotals(financePeriod(lines,'2026-12-02','2026-12-02')).totalExpenses,-1500)
 assert.equal(lines.filter(l=>financeMatches(l,'expense')).length,4)
 assert.equal(lines.filter(l=>financeMatches(l,'worker')).length,2)
})
test('Accrued wages are not cash movements; advances may exceed earnings',()=>{
 const t=financeTotals(financeLines([],[p('a','advance',1000)]),[{worker_id:'w1',amount_cents:500}])
 assert.equal(t.workerBalance,-500)
 assert.equal(t.cashFlow,-1000)
 assert.equal(t.estimatedResult,-500)
 assert.equal(financeTotals(financeLines([],[])).totalExpenses,0)
})
test('Source-qualified identifiers and deterministic ordering avoid journal collisions',()=>{
 const lines=financeLines([e('same','expense',100)],[p('same','weekly',200)])
 assert.equal(new Set(lines.map(financeKey)).size,2)
 assert.equal(lines[0].source,'campaign')
})
test('Caisse consumes canonical totals, no duplicate write or cross-ledger reversal',()=>{
 const ui=readFileSync('src/Phase5.tsx','utf8')
 assert.match(ui,/financeTotals\(lines,earnings\)/)
 assert.match(ui,/metric\(finance.totalExpenses\)/)
 assert.match(ui,/metric\(finance.cashFlow\)/)
 assert.match(ui,/target.source==='worker'\)await reversePayment/);assert.match(ui,/else await reverseEntry/)
 assert.match(ui,/financeMatches\(l,journalFilter\)/)
 assert.match(ui,/journal.slice\(0,journalLimit\)/)
 assert.doesNotMatch(ui,/recordPayment\(/)
})
