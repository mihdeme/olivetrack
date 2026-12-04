import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync('src/'+p,'utf8')
test('Stock is integrated into harvest without new main navigation',()=>{
 const ui=read('FieldDay.tsx')
 assert.match(ui,/id:'stock',label:'Stock'/)
 assert.match(ui,/<StockPanel date=\{localDate\(\)\}/)
 assert.match(ui,/<ExtraProductionCard/)
 assert.match(ui,/groupSacks\+soloSacks\+\(extra\?\.sacks\?\?0\)/)
})
test('Delivery fails closed until activated and date-specific stock is known',()=>{
 const ui=read('Phase5.tsx')
 assert.match(ui,/stock\?\.enabled&&stock\.unknown_deliveries===0&&stockAt\?\.date===date/)
 assert.match(ui,/sackNumber<=stockAt\.balance/)
 assert.match(ui,/validSacks && stockFits/)
 assert.match(ui,/Sacs livrés \*<input required/)
})
test('Corrections distinguish physical production from pay-mode reclassification',()=>{
 assert.match(read('WorkerStatusSheet.tsx'),/await changeWorkerStatusWithStock/)
 assert.match(read('Phase3.tsx'),/await saveGroupHarvestWithStock/)
 assert.match(read('StockPanel.tsx'),/Uniquement les sacs non déjà comptés/)
 assert.match(read('StockPanel.tsx'),/recordStockAdjustment/)
 assert.match(read('StockPanel.tsx'),/offset:rows.length/)
})
