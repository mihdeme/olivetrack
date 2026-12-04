import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync('src/'+p,'utf8')
const ui=read('Phase5.tsx'),date=read('DateControl.tsx'),css=read('design-reports.css')
test('All standard operation dates share the bounded native picker',()=>{
 for(const file of ['Phase5.tsx','Phase4.tsx','Reports.tsx','StockPanel.tsx','EditTransaction.tsx']){assert.match(read(file),/import \{DateControl\}/);assert.match(read(file),/<DateControl/);assert.doesNotMatch(read(file),/<input[^>]*type="date"/)}
 assert.match(ui,/value=\{date\} onChange=\{setDate\}/)
 assert.match(ui,/value=\{harvestDate\} onChange=\{setHarvestDate\}/)
 assert.match(date,/type="date"/);assert.match(date,/toLocaleDateString\('fr-FR'/)
})
test('Native iOS input is bounded, accessible and interactive',()=>{
 assert.match(css,/\.ot-date-control\{/);assert.match(css,/overflow:hidden/)
 assert.match(css,/position:absolute!important;inset:0!important/)
 assert.match(css,/width:100%!important;max-width:100%!important;min-width:0!important/)
 assert.match(css,/opacity:0!important/);assert.match(css,/focus-within/)
 assert.match(date,/aria-label=\{label\}/);assert.match(date,/onChange=\{e=>onChange\(e.target.value\)\}/)
})
test('Report date columns are bounded independently; finance filters fit in one row',()=>{
 assert.match(css,/\.ot-report-dates\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
 assert.match(css,/\.p5-filter\{display:grid;grid-template-columns:repeat\(5,minmax\(0,auto\)\)/)
})
