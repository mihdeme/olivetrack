import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const home=readFileSync('src/HomeEdition.tsx','utf8'),model=readFileSync('src/home-model.ts','utf8'),app=readFileSync('src/App.tsx','utf8'),css=readFileSync('src/design-v21.css','utf8')
test('Dashboard uses real campaign and day data, without creating a work day',()=>{for(const term of ['listWorkers()','readPayroll()','listLedger()','getStockSummary()','getDay(date)','listAttendance(day.id)','getExtraProduction(day.id)'])assert.ok(home.includes(term));assert.doesNotMatch(home,/ensureDay\(|\.rpc\(/);assert.match(model,/mode==='individual_sacks'/);assert.match(model,/\.\.\.present/)})
test('New dashboard preserves net balance semantics and access to all indicators',()=>{assert.match(home,/financeTotals\(financeLines/);assert.match(home,/Crédit acheteurs/);assert.match(home,/Avances nettes/);assert.match(home,/Flux financier net/);assert.match(home,/Résultat estimé sur ventes/)})
test('V2.1 shell uses settings and scoped screen design, retains logout',()=>{assert.match(app,/aria-label="Paramètres"/);assert.match(app,/onLogout\(\)/);assert.doesNotMatch(app,/Session ouverte :/);assert.match(css,/@media screen/);assert.match(css,/--ds-primary:#173E32/);assert.match(css,/--ds-touch:44px/)})
