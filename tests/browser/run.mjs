import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const out='browser-results';mkdirSync(out,{recursive:true})
const workers=Array.from({length:90},(_,i)=>({id:'w'+i,full_name:'Ouvrier '+String(i+1).padStart(3,'0')+(i===89?' Nom de famille exceptionnellement long pour contrôler le retour à la ligne':' Atlas'),phone:null,notes:null,is_active:true}))
const days=Array.from({length:4},(_,i)=>({id:'d'+i,work_date:'2026-11-0'+(i+1),notes:null}))
const groups=days.flatMap(d=>Array.from({length:3},(_,i)=>({id:d.id+'g'+i,work_day_id:d.id,name:'Équipe '+(i+1)})))
const attendances=days.flatMap(d=>workers.map((w,i)=>({id:d.id+w.id,work_day_id:d.id,worker_id:w.id,group_id:d.id+'g'+Math.floor(i/30)})))
const harvests=groups.map(g=>({id:'h'+g.id,work_day_id:g.work_day_id,group_id:g.id,sacks:30,rate_cents:10000,total_cents:300000}))
const earnings=attendances.map(a=>({harvest_id:'h'+a.group_id,worker_id:a.worker_id,amount_cents:10000}))
const buyers=Array.from({length:15},(_,i)=>({id:'b'+i,name:'Acheteur '+(i+1),phone:null,notes:null,is_active:true}))
const payments=workers.map((w,i)=>({id:'p'+i,worker_id:w.id,payment_date:'2026-11-04',kind:'weekly',amount_cents:10000,note:'',reversal_of:null,recorded_at:'2026-11-04T10:00:00Z'}))
const ledger=buyers.map((b,i)=>({id:'l'+i,kind:'sale',entry_date:'2026-11-04',buyer_id:b.id,harvest_date:null,sacks:2,weight_grams:160000,unit_price_cents:800,amount_cents:128000,category:null,method:null,reference:'BON'+i,note:'',reversal_of:null,created_at:'2026-11-04T11:00:00Z'}))
const movements=[...harvests.map(h=>({movement_date:days.find(d=>d.id===h.work_day_id).work_date,source:'group',source_id:h.id,delta_sacks:h.sacks})),...ledger.map(l=>({movement_date:l.entry_date,source:'sale',source_id:l.id,delta_sacks:-l.sacks}))]
const data={workers,work_days:days,harvest_groups:groups,attendances,group_harvests:harvests,worker_earnings:earnings,worker_day_compensations:[],worker_payments:payments,olives_buyers:buyers,campaign_ledger:ledger,daily_extra_production:[],stock_adjustments:[],stock_movements:movements,stock_daily_balances:[{movement_date:'2026-11-04',closing_sacks:330}],stock_summary:[{enabled:true,activated_at:'2026-11-01',harvested_sacks:360,delivered_sacks:30,adjusted_sacks:0,remaining_sacks:330,unknown_deliveries:0}]}
const origin='http://127.0.0.1:4173/tests/browser/'
const wait=async(locator)=>{await locator.waitFor({state:'visible',timeout:15000})}
async function setup(browser,width=390){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,locale:'fr-FR'})
 const errors=[],calls=[]
 await context.route('https://olivetrack-test.invalid/**',async route=>{
  const req=route.request(),url=new URL(req.url()),name=url.pathname.split('/').at(-1)
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-expose-headers':'content-range','content-type':'application/json'}
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
  if(url.pathname.includes('/rpc/')){calls.push({name,body:req.postDataJSON()});return route.fulfill({status:200,headers,body:'null'})}
  if(req.method()!=='GET' || !(name in data))return route.fulfill({status:400,headers,body:JSON.stringify({message:'Unexpected request '+req.method()+' '+name})})
  let rows=[...data[name]]
  for(const [key,value] of url.searchParams){if(value.startsWith('eq.'))rows=rows.filter(r=>String(r[key])===value.slice(3));else if(value.startsWith('in.('))rows=rows.filter(r=>value.slice(4,-1).split(',').includes(String(r[key])));else if(value.startsWith('lte.'))rows=rows.filter(r=>String(r[key])<=value.slice(4));else if(value.startsWith('gte.'))rows=rows.filter(r=>String(r[key])>=value.slice(4))}
  const range=req.headers().range?.match(/(\d+)-(\d+)/);const offset=Number(url.searchParams.get('offset')??range?.[1]??0),limit=Number(url.searchParams.get('limit')??(range?Number(range[2])-offset+1:1000))
  rows=rows.slice(offset,offset+limit)
  const single=req.headers().accept?.includes('vnd.pgrst.object')
  return route.fulfill({status:200,headers,body:JSON.stringify(single?rows[0]??null:rows)})
 })
 const page=await context.newPage()
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(()=>{sessionStorage.setItem('ot-day','2026-11-04');window.print=()=>{window.__printed=(window.__printed||0)+1}})
 return {context,page,calls,errors}
}
async function firstRosterRows(page,minimum=3){const visible=await page.locator('.field-person').evaluateAll(rows=>{const nav=document.querySelector('.bottom-nav').getBoundingClientRect();const header=document.querySelector('.topbar').getBoundingClientRect();return rows.filter(r=>{const b=r.getBoundingClientRect();return b.top>=header.bottom&&b.bottom<=nav.top}).length});assert.ok(visible>=minimum,'Only '+visible+' complete worker rows visible; expected '+minimum)}
async function noOverflow(page){const sizes=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(sizes.scroll<=sizes.width+1,JSON.stringify(sizes))}
async function geometry(page){const bad=await page.locator('.report-page').evaluateAll(pages=>pages.map((p,i)=>{const f=p.querySelector('.report-footer').getBoundingClientRect(),t=(p.querySelector('.report-notes')||p.querySelector('.report-table')).getBoundingClientRect();return {i,gap:f.top-t.bottom,page:p.getBoundingClientRect().height,table:p.querySelector('.report-table').getBoundingClientRect().height,width:p.getBoundingClientRect().width}}).filter(x=>x.gap<4));assert.deepEqual(bad,[],'Report body overlaps footer')}
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await engine.launch({headless:true})
 try{
  const {context,page,calls,errors}=await setup(browser)
  await page.goto(origin+'#/accueil');await wait(page.getByRole('button',{name:'Pointer l’équipe'}));await wait(page.getByText('sacs disponibles',{exact:true}));await noOverflow(page)
  await page.screenshot({path:out+'/'+name+'-home.png',fullPage:true});await page.screenshot({path:out+'/'+name+'-home-viewport.png'})
  await page.getByRole('button',{name:'Nouvelle opération'}).click();await wait(page.getByRole('dialog',{name:'Nouvelle opération'}));await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));await page.getByRole('button',{name:'Nouvelle opération'}).click();await wait(page.getByRole('dialog',{name:'Nouvelle opération'}));await page.getByRole('button',{name:'Pointer les présences'}).click()
  await wait(page.getByRole('button',{name:'Modifier le statut de Ouvrier 001 Atlas'}));await noOverflow(page)
  await page.getByRole('searchbox',{name:'Rechercher un ouvrier'}).fill('090');assert.equal(await page.locator('.field-person').count(),1);await page.getByRole('searchbox',{name:'Rechercher un ouvrier'}).fill('')
  assert.equal(await page.locator('.field-person').count(),90)
  await firstRosterRows(page);await page.screenshot({path:out+'/'+name+'-roster.png'});await page.getByRole('button',{name:'Modifier le statut de Ouvrier 001 Atlas'}).click();await wait(page.getByRole('dialog',{name:'Ouvrier 001 Atlas'}));await page.screenshot({path:out+'/'+name+'-worker-status.png'});await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog[open]'))
  await page.getByRole('button',{name:'Groupes',exact:true}).click();await wait(page.getByRole('searchbox',{name:'Rechercher un présent'}));await page.getByRole('searchbox',{name:'Rechercher un présent'}).fill('090');assert.equal(await page.locator('.field-assign').count(),1);await page.getByRole('searchbox',{name:'Rechercher un présent'}).fill('');await page.getByLabel('Filtrer les affectations').selectOption('d3g0');assert.equal(await page.locator('.field-assign').count(),30);assert.equal(await page.locator('.field-group-card details[open]').count(),0);await noOverflow(page);await page.screenshot({path:out+'/'+name+'-groups.png'});await page.getByRole('button',{name:'Production',exact:true}).click();await wait(page.locator('.harvest-card').first());assert.equal(await page.locator('.harvest-card details[open]').count(),0);await noOverflow(page);await page.screenshot({path:out+'/'+name+'-production.png'})
  await page.goBack();await wait(page.getByRole('button',{name:'Pointer l’équipe'}))
  await page.getByRole('button',{name:'Paie ou avance'}).click();await wait(page.getByRole('searchbox',{name:'Rechercher un ouvrier à payer'}));await noOverflow(page);await page.screenshot({path:out+'/'+name+'-payroll.png'});await page.getByLabel('Date réelle du versement').fill('2026-11-04');await page.getByRole('searchbox',{name:'Rechercher un ouvrier à payer'}).fill('090');assert.equal(await page.locator('.payroll-worker-grid button').count(),1)
  await page.locator('.payroll-worker-grid button').click();await wait(page.getByText('Historique de '+workers[89].full_name));await page.getByLabel('Type de versement').selectOption('advance');await page.getByLabel('Montant versé (DH)').fill('50');await page.getByRole('button',{name:'Confirmer le paiement réel'}).click();await wait(page.getByRole('dialog',{name:'Confirmer le paiement réel'}));await page.getByRole('button',{name:'Confirmer',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.ok(calls.some(c=>c.name==='record_worker_payment'&&c.body.p_kind==='advance'&&c.body.p_worker_id==='w89'&&c.body.p_amount_cents===5000&&c.body.p_payment_date==='2026-11-04'));await page.getByRole('button',{name:'Annuler',exact:true}).click();await wait(page.getByRole('dialog',{name:'Annuler le paiement'}));await page.getByRole('button',{name:'Confirmer',exact:true}).click()
  await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.ok(calls.some(c=>c.name==='reverse_worker_payment'&&c.body.p_payment_id==='p89'));
  await page.locator('.payroll-history').getByRole('button',{name:'Modifier',exact:true}).click();await wait(page.getByRole('dialog',{name:'Modifier le paiement'}));await page.getByRole('dialog',{name:'Modifier le paiement'}).getByLabel('Montant (DH)').fill('150');await page.getByRole('button',{name:'Enregistrer la correction'}).click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.ok(calls.some(c=>c.name==='correct_worker_payment'&&c.body.p_id==='p89'&&c.body.p_amount===15000));
  await page.getByRole('button',{name:/Paie collective ·/}).click();await wait(page.getByRole('dialog',{name:'Paie collective'}));await page.screenshot({path:out+'/'+name+'-batch.png'});await page.getByRole('searchbox',{name:'Rechercher dans la paie collective'}).fill('090');assert.equal(await page.locator('.v2-batch-list input').count(),1);await page.locator('.v2-batch-list input').first().check();await page.getByLabel('J’ai réellement remis ces montants.').check();await page.getByRole('button',{name:'Enregistrer les paiements'}).click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.ok(calls.some(c=>c.name==='record_weekly_batch'&&c.body.p_rows.length===1&&c.body.p_date==='2026-11-04'&&c.body.p_rows[0].worker_id==='w89'));
  await page.goto(origin+'#/ouvriers/register');await wait(page.getByRole('searchbox',{name:'Rechercher un ouvrier'}));await page.getByRole('searchbox',{name:'Rechercher un ouvrier'}).fill('090');assert.equal(await page.locator('.work-row').count(),1);await page.getByRole('button',{name:'Modifier '+workers[89].full_name}).click();await wait(page.getByRole('dialog',{name:'Fiche ouvrier'}));await page.screenshot({path:out+'/'+name+'-worker-sheet.png'});await page.getByRole('button',{name:'Voir les paiements et le solde'}).click();await wait(page.getByText('Historique de '+workers[89].full_name));await noOverflow(page);
  await page.goto(origin+'#/caisse/sale');await wait(page.getByText('330 sacs disponibles'));assert.equal(await page.locator('.ot-finance-summary[open]').count(),0);await page.screenshot({path:out+'/'+name+'-cash.png'});await page.getByLabel('Poids net (kg) *').fill('800');await page.getByLabel('Prix par kg (DH) *').fill('8');await page.getByLabel('Sacs livrés *').fill('331');assert.equal(await page.getByRole('button',{name:'Enregistrer le bon'}).isDisabled(),true);await page.getByLabel('Sacs livrés *').fill('10');assert.equal(await page.getByRole('button',{name:'Enregistrer le bon'}).isEnabled(),true);await page.getByRole('button',{name:'Enregistrer le bon'}).click();await wait(page.getByRole('dialog',{name:'Confirmer l’opération'}));await page.getByRole('button',{name:'Retour',exact:true}).click();assert.ok(!calls.some(c=>c.name==='record_campaign_entry'));await noOverflow(page)
  await page.goto(origin+'#/recolte/stock');await wait(page.getByText('Mouvements de stock'));await page.waitForFunction(()=>document.querySelectorAll('.stock-movement').length===27);await page.getByLabel('Filtrer les mouvements').selectOption('delivery');await page.waitForFunction(()=>document.querySelectorAll('.stock-movement').length===15);assert.ok(await page.locator('.stock-movement').evaluateAll(rows=>rows.every(r=>r.textContent.includes('Livraison'))));await noOverflow(page);await page.screenshot({path:out+'/'+name+'-stock.png'});
  await page.goto(origin+'#/bilans');await wait(page.getByRole('button',{name:'Générer l’aperçu A4'}));await page.screenshot({path:out+'/'+name+'-reports.png'})
  for(const [id,label] of [['payroll','Paie des ouvriers'],['harvest','Récolte quotidienne'],['buyers','Ventes & acheteurs'],['finance','Bilan financier'],['stock','État du stock']]){
   await page.getByRole('button',{name:new RegExp(label.replace('&','&'))}).click()
   await page.locator('.reports-controls input[type=date]').nth(0).fill('2026-11-01');await page.locator('.reports-controls input[type=date]').nth(1).fill('2026-11-04')
   await page.getByRole('button',{name:'Générer l’aperçu A4'}).click();await wait(page.getByText('Rapport prêt',{exact:true}));await noOverflow(page);await geometry(page)
   await page.evaluate(()=>{window.__printed=0});await page.getByRole('button',{name:'Imprimer / Enregistrer PDF'}).click();assert.equal(await page.evaluate(()=>window.__printed),1)
   if(name==='chromium'){
    const count=await page.locator('.report-page').count();const path=out+'/'+id+'.pdf'
    await page.emulateMedia({media:'print'});await geometry(page);await page.pdf({path,preferCSSPageSize:true,printBackground:true});await page.emulateMedia({media:'screen'})
    const info=execFileSync('pdfinfo',[path],{encoding:'utf8'});assert.equal(Number(info.match(/Pages:\s+(\d+)/)[1]),count);assert.match(info,/Page size:.*A4/);const txt=execFileSync('pdftotext',[path,'-'],{encoding:'utf8'});assert.ok(txt.includes('OLIVETRACK'));assert.ok(txt.includes('Page '+count+' / '+count));execFileSync('pdftoppm',['-f','1','-l','1','-r','100','-png',path,out+'/'+id])
   }
   console.log(name,id,'report OK')
  }
  assert.deepEqual(errors,[]);await context.close()
  const compact=await setup(browser,320);await compact.page.goto(origin+'#/accueil');await wait(compact.page.getByRole('button',{name:'Pointer l’équipe'}));await noOverflow(compact.page);await compact.page.getByRole('button',{name:'Pointer l’équipe'}).click();await wait(compact.page.getByRole('button',{name:'Modifier le statut de Ouvrier 001 Atlas'}));await noOverflow(compact.page);await firstRosterRows(compact.page,2);await compact.page.screenshot({path:out+'/'+name+'-roster-320.png'});assert.deepEqual(compact.errors,[]);await compact.context.close()
 }finally{await browser.close()}
}
