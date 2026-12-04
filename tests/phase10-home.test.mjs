import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const home=readFileSync('src/HomeEdition.tsx','utf8'),model=readFileSync('src/home-model.ts','utf8'),app=readFileSync('src/App.tsx','utf8'),css=readFileSync('src/design-v21.css','utf8')
test('Dashboard uses real campaign and day data, without creating a work day',()=>{for(const term of ['listWorkers()','readPayroll()','listLedger()','getStockSummary()','getDay(date)','listAttendance(day.id)','getExtraProduction(day.id)'])assert.ok(home.includes(term));assert.doesNotMatch(home,/ensureDay\(|\.rpc\(/);assert.match(model,/mode==='individual_sacks'/);assert.match(model,/\.\.\.present/)})
test('New dashboard preserves net balance semantics and access to all indicators',()=>{assert.match(home,/financeTotals\(financeLines/);assert.match(home,/Crédit acheteurs/);assert.match(home,/Avances nettes/);assert.match(home,/Flux financier net/);assert.match(home,/Résultat estimé sur ventes/)})
test('V2.1 shell uses settings and scoped screen design, retains logout',()=>{assert.match(app,/aria-label="Paramètres"/);assert.match(app,/onLogout\(\)/);assert.doesNotMatch(app,/Session ouverte :/);assert.match(css,/@media screen/);assert.match(css,/--ds-primary:#173E32/);assert.match(css,/--ds-touch:44px/)})

// Execute the pure model, not just source-pattern assertions.
import ts from 'typescript'
const compiled=ts.transpileModule(model,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const {dayIndicators,dashboardMoney,localDay}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'))
test('Daily output counts physical sacks once and includes archived present workers',()=>{assert.deepEqual(dayIndicators([{id:'a',is_active:true},{id:'b',is_active:true},{id:'c',is_active:false},{id:'d',is_active:false}],[{worker_id:'a'},{worker_id:'c'}],[{sacks:10}],[{mode:'daily',quantity:1},{mode:'individual_sacks',quantity:4}],2),{present:2,eligible:3,sacks:16});assert.deepEqual(dayIndicators([],[],[],[],0),{present:0,eligible:0,sacks:0});assert.equal(localDay(new Date(2026,10,4,12)), '2026-11-04');assert.equal(dashboardMoney(12050),'120,50')})
