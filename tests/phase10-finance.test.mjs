import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
const js=ts.transpileModule(readFileSync('src/finance.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const {financeDisplay,financeTotals}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
test('Cash presentation never treats sales as receipts and reversals invert the sign',()=>{for(const [bucket,amount,prefix,tone] of [['sale',100,'','neutral'],['sale',-100,'− ','neutral'],['receipt',100,'+ ','in'],['receipt',-100,'− ','out'],['expense',100,'− ','out'],['expense',-100,'+ ','in'],['worker',100,'− ','out'],['worker',-100,'+ ','in']]){const result=financeDisplay({bucket,amountCents:amount});assert.equal(result.prefix,prefix);assert.equal(result.tone,tone)}assert.equal(financeTotals([{bucket:'sale',amountCents:100},{bucket:'worker',amountCents:50}]).cashFlow,-50)})
