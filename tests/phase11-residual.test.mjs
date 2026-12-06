import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
const js=ts.transpileModule(readFileSync('src/residual-model.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const {parseGrams,residualAmount}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
test('Residual kilograms parse exactly to grams, without exponent, negative or excessive precision',()=>{for(const [raw,expected] of [['25,5',25500],['0',0],['0.001',1],['80',80000],['100000',100000000],['100001',null],['-1',null],['1e2',null],['1.0001',null],['',null]])assert.equal(parseGrams(raw),expected)})
test('Residual preview matches PostgreSQL positive half-up rounding',()=>{for(const [g,ref,rate,cents] of [[60000,80000,10000,7500],[25500,80000,10000,3188],[1,80000,40000,1],[1,80000,39999,0],[80000,80000,12000,12000],[100000000,1000,1000000,100000000000]])assert.equal(residualAmount(g,ref,rate),cents);assert.throws(()=>residualAmount(1,0,10000));assert.throws(()=>residualAmount(1,80000,1000001))})
