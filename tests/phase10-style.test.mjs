import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('V2.1 feature styles have one ordered entry sequence shared by production and browser fixture',()=>{
 const files=['design-v21.css','design-field.css','design-finance.css','design-reports.css']
 for(const entry of ['src/main.tsx','tests/browser/fixture.tsx']){
 const text=read(entry);const indexes=files.map(f=>text.indexOf(f));assert.ok(indexes.every((n,i)=>n>=0&&(i===0||n>indexes[i-1])));assert.ok(!text.includes('home-dashboard.css'))
 }
 assert.ok(!existsSync('src/home-dashboard.css'))
})
test('A4 document geometry is isolated from app controls and legacy dashboard selectors are removed',()=>{
 const paper=read('src/report-print.css');assert.match(paper,/\.report-page\{[^}]*width:210mm/);assert.doesNotMatch(paper,/\.reports-controls\{[^}]*background/);assert.match(paper,/\.backup-panel\{display:none!important\}/)
 for(const f of ['src/v2.css','src/phase5.css','src/field-edition.css','src/mobile-overflow.css']){assert.doesNotMatch(read(f),/\.p5-tabs(?:\b|[ >])/);assert.doesNotMatch(read(f),/\.field-home-cta(?:\b|[ >])/)}
})
