import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
const src=readFileSync('src/stock-report.ts','utf8')
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const {stockReport}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const m=(movement_date,source,delta_sacks)=>({movement_date,source,delta_sacks})
test('Stock period carries opening balance and counts extra production exactly once',()=>{
 const r=stockReport([m('2026-11-30','adjustment',10),m('2026-12-01','group',20),m('2026-12-01','individual',5),m('2026-12-01','extra',8),m('2026-12-02','sale',-25),m('2026-12-02','adjustment',-2),m('2026-12-03','sale_reversal',25),m('2026-12-04','group',100)],'2026-12-01','2026-12-03')
 assert.equal(r.opening,10);assert.equal(r.harvested,33);assert.equal(r.delivered,0);assert.equal(r.adjustments,-2);assert.equal(r.closing,41)
 assert.deepEqual(r.rows.map(d=>d.closing),[43,16,41])
})
test('Empty period preserves opening balance; future movements excluded',()=>{
 const r=stockReport([m('2026-11-30','group',10),m('2026-12-04','sale',-3)],'2026-12-01','2026-12-03')
 assert.equal(r.opening,10);assert.equal(r.closing,10);assert.equal(r.rows.length,0)
})
test('Reversal in a later period is a negative net delivery, not new production',()=>{
 const r=stockReport([m('2026-11-29','group',20),m('2026-11-30','sale',-10),m('2026-12-02','sale_reversal',10)],'2026-12-01','2026-12-03')
 assert.equal(r.opening,10);assert.equal(r.harvested,0);assert.equal(r.delivered,-10);assert.equal(r.closing,20)
})
test('Dashboard and reports share financial engine and hide unconfirmed stock',()=>{
 const home=readFileSync('src/HomeEdition.tsx','utf8'), report=readFileSync('src/Reports.tsx','utf8'),data=readFileSync('src/report-data.ts','utf8')
 assert.match(home,/financeTotals\(financeLines/)
 assert.match(home,/s\?\.enabled&&s.unknown_deliveries===0/)
 assert.match(home,/reliable\?s.remaining_sacks:'—'/)
 assert.match(report,/kind==='stock'/)
 assert.match(report,/reliable\?String\(d.closing\):'—'/)
 assert.match(report,/stockReport\(data.stockMovements,start,end\).harvested/)
 assert.match(report,/money\(f.totalExpenses\)/)
 assert.match(report,/money\(f.cashFlow\)/)
 assert.match(data,/financeTotals\(financePeriod\(financeLines/)
})
