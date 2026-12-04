import {ModalSheet} from './ModalSheet'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, CircleHelp, Landmark, Pencil, Plus, CalendarDays, RotateCcw, Search, Truck, ChevronLeft, ChevronRight, UsersRound, RefreshCw } from 'lucide-react'
import { listBuyers, saveBuyer, deleteUnusedBuyer, listLedger, createEntry, reverseEntry, totals, parseKg, parseDh, formatKg, expectedSale, methodLabels, categoryLabels, kindLabels, type Buyer, type Entry, type ExpenseCategory, type PaymentMethod, type NewEntry } from './phase5-data'
import {EditEntryDialog,EditPaymentDialog} from './EditTransaction'
import {ActionDialog} from './ActionDialog'
import { readPayroll,reversePayment,paymentLabels,type WorkerPayment,type WorkerEarning,type PaymentKind } from './phase4-data'
import {listWorkers,type Worker} from './phase2-data'
import {financeLines,financeTotals,financeMatches,financeKey,financeDisplay, type FinanceLine} from './finance'
import { money } from './phase3-data'
import { parseFixed } from './phase5-data'
import './phase5.css'
import {getStockSummary,getStockAtDate,type StockSummary} from './stock-data'
import './stock.css'
type Section='sale'|'receipt'|'expense'|'ledger'
const sections:{id:Section;label:string}[]=[{id:'sale',label:'Pesées & ventes'},{id:'receipt',label:'Encaissements'},{id:'expense',label:'Dépenses'},{id:'ledger',label:'Journal'}]
const categories=Object.entries(categoryLabels) as [ExpenseCategory,string][]
const methods=Object.entries(methodLabels) as [PaymentMethod,string][]
const dateNow=()=>{const x=new Date();return [x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-')}
const errorText=(e:unknown)=>e instanceof Error?e.message:'Une erreur est survenue.'
const isReversal=(kind:string)=>kind.endsWith('_reversal')

// iOS Safari's native date text has an intrinsic width larger than narrow forms.
// Keep the native picker for touch interaction, but paint its value ourselves in a
// bounded wrapper so the browser cannot widen the field beyond its card.
function DateControl({value,onChange,required=false,label}:{
 value:string;onChange:(value:string)=>void;required?:boolean;label:string
}){
 const formatted=value?new Date(value+'T12:00:00').toLocaleDateString('fr-FR',{
  day:'numeric',month:'short',year:'numeric'
 }):'Choisir une date'
 return <span className="p5-date-control">
  <span className={'p5-date-value'+(value?'':' p5-date-placeholder')} aria-hidden="true">{formatted}</span>
  <CalendarDays size={18} aria-hidden="true"/>
  <input aria-label={label} type="date" value={value} required={required}
   onChange={e=>onChange(e.target.value)} />
 </span>
}

type BuyerSheetProps={buyer?:Buyer;onClose:()=>void;onSaved:(id:string)=>Promise<void>}
function BuyerSheet({buyer,onClose,onSaved}:BuyerSheetProps){
 const [name,setName]=useState(buyer?.name??'')
 const [phone,setPhone]=useState(buyer?.phone??'')
 const [note,setNote]=useState(buyer?.notes??'')
 const [active,setActive]=useState(buyer?.is_active??true)
 const [remove,setRemove]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 async function submit(e:FormEvent){
  e.preventDefault();setBusy(true);setError('')
  try{const id=await saveBuyer({id:buyer?.id,name:name.trim(),phone:phone.trim()||null,notes:note.trim()||null,is_active:active});await onSaved(id);onClose()}
  catch(err){setError(errorText(err))}finally{setBusy(false)}
 }
 return <><ModalSheet title={buyer?'Modifier l’acheteur':'Nouvel acheteur'} busy={busy||remove} onClose={onClose}>   <form className="field-sheet-form" onSubmit={e=>void submit(e)}>
    <label>Nom de l’acheteur *<input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Ex. Coopérative Atlas"/></label>
    <label>Téléphone<input type="tel" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)}/></label>
    <label>Notes<input maxLength={400} value={note} onChange={e=>setNote(e.target.value)}/></label>
    {buyer&&<button className="field-destructive" type="button" disabled={busy} onClick={()=>setRemove(true)}>Supprimer l’acheteur</button>}{buyer&&<label className="p5-checkbox"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/> Acheteur actif</label>}
    {error&&<p className="data-error" role="alert">{error}</p>}
    <button type="submit" className="field-primary" disabled={busy||name.trim().length<2}><Check size={17}/> Enregistrer l’acheteur</button>
   </form>
 </ModalSheet>{remove&&buyer&&<ActionDialog title="Supprimer l’acheteur" detail={buyer.name+" : uniquement s’il n’a aucun historique."} danger onClose={()=>setRemove(false)} onConfirm={async()=>{setBusy(true);try{await deleteUnusedBuyer(buyer.id);await onSaved('');onClose()}finally{setBusy(false)}}}/>}</>
}

export function Phase5({initialSection='ledger'}:{initialSection?:Section}={}){
 const [section,setSection]=useState<Section>(initialSection)
 const [detailLine,setDetailLine]=useState<FinanceLine|null>(null)
 const [buyerList,setBuyerList]=useState(false)
 const [editEntry,setEditEntry]=useState<Entry|null>(null)
 const [editPayment,setEditPayment]=useState<WorkerPayment|null>(null)
 const [confirmEntry,setConfirmEntry]=useState<{label:string;value:number}|null>(null)
 const [abandon,setAbandon]=useState(false)
 const [correction,setCorrection]=useState<{source:'campaign'|'worker';id:string;amount:number}|null>(null)
 const [buyers,setBuyers]=useState<Buyer[]>([])
 const [entries,setEntries]=useState<Entry[]>([])
 const [stock,setStock]=useState<StockSummary|null>(null)
 const [stockAt,setStockAt]=useState<{date:string;balance:number}|null>(null)
 const [stockError,setStockError]=useState('')
 const [stockRevision,setStockRevision]=useState(0)
 const [payments,setPayments]=useState<WorkerPayment[]>([])
 const [earnings,setEarnings]=useState<WorkerEarning[]>([])
 const [workers,setWorkers]=useState<Worker[]>([])
 const [loaded,setLoaded]=useState(false)
 const [loadFailed,setLoadFailed]=useState(false)
 const [journalLimit,setJournalLimit]=useState(50)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [buyerSheet,setBuyerSheet]=useState<Buyer|'new'|null>(null)
 const [buyerId,setBuyerId]=useState('')
 const [date,setDate]=useState(dateNow)
 const [harvestDate,setHarvestDate]=useState('')
 const [weight,setWeight]=useState('')
 const [price,setPrice]=useState('')
 const [sacks,setSacks]=useState('')
 const [amount,setAmount]=useState('')
 const [category,setCategory]=useState<ExpenseCategory>('transport')
 const [method,setMethod]=useState<PaymentMethod>('cash')
 const [reference,setReference]=useState('')
 const [note,setNote]=useState('')
 const [search,setSearch]=useState('')
 const [journalFilter,setJournalFilter]=useState<'all'|'sale'|'receipt'|'expense'|'worker'>('all')
 const requestKey=useRef(crypto.randomUUID())
 const pendingPayload=useRef<NewEntry|null>(null)
 const [uncertain,setUncertain]=useState(false)
 const refresh=useCallback(async()=>{
  setLoaded(false);setLoadFailed(false)
  try{
   const [b,e,p,w]=await Promise.all([listBuyers(),listLedger(),readPayroll(),listWorkers()])
   setBuyers(b);setEntries(e);setPayments(p.payments);setEarnings(p.earnings);setWorkers(w);setError('')
   setBuyerId(id=>id&&b.some(y=>y.id===id)?id:(b.find(y=>y.is_active)?.id??b[0]?.id??''))
  }catch(err){setError(errorText(err));setLoadFailed(true)}finally{setLoaded(true)}
 },[])
 useEffect(()=>{void refresh()},[refresh])
 useEffect(()=>{
  let active=true;setStock(null);setStockAt(null);setStockError('')
  if(section==='sale'&&date)void Promise.all([getStockSummary(),getStockAtDate(date)]).then(([s,balance])=>{if(active){setStock(s);setStockAt({date,balance})}}).catch(e=>{if(active)setStockError(errorText(e))})
  return()=>{active=false}
 },[section,date,stockRevision])
 const summary=useMemo(()=>totals(entries),[entries])
 const lines=useMemo(()=>financeLines(entries,payments),[entries,payments])
 const finance=useMemo(()=>financeTotals(lines,earnings),[lines,earnings])
 const workerNames=useMemo(()=>new Map(workers.map(w=>[w.id,w.full_name])),[workers])
 const entryMap=useMemo(()=>new Map(entries.map(e=>[e.id,e])),[entries])
 const reversedPayments=useMemo(()=>new Set(payments.map(p=>p.reversal_of).filter(Boolean)),[payments])
 const metric=(n:number)=>loaded&&!loadFailed?money(n):'—'
 useEffect(()=>{setJournalLimit(50)},[search,journalFilter])
 const buyerBalances=useMemo(()=>buyers.map(b=>{
  const data=totals(entries.filter(e=>e.buyer_id===b.id))
  return {buyer:b,...data}
 }).sort((a,b)=>b.outstanding-a.outstanding),[buyers,entries])
 const currentBuyer=buyerBalances.find(b=>b.buyer.id===buyerId)
 const reversedIds=useMemo(()=>new Set(entries.filter(e=>e.reversal_of).map(e=>e.reversal_of)),[entries])
 const parsedWeight=parseKg(weight)
 const parsedPrice=parseFixed(price,100,10000000)
 const parsedAmount=parseDh(amount)
 const sackNumber=sacks.trim()===''?null:Number(sacks)
 const validSacks=sackNumber!==null&&Number.isSafeInteger(sackNumber)&&sackNumber>=1&&sackNumber<=100000
 const stockReady=Boolean(stock?.enabled&&stock.unknown_deliveries===0&&stockAt?.date===date)
 const stockFits=stockReady&&sackNumber!==null&&stockAt!==null&&sackNumber<=stockAt.balance
 const saleValue=parsedWeight!==null&&parsedPrice!==null?expectedSale(parsedWeight,parsedPrice):null
 const saveReady=Boolean(date)&&(section==='sale'?Boolean(buyerId && parsedWeight && parsedPrice && saleValue && saleValue<=1000000000000 && validSacks && stockFits):
  section==='receipt'?Boolean(buyerId&&parsedAmount):section==='expense'?Boolean(parsedAmount):false)
 const clean=()=>{setWeight('');setPrice('');setSacks('');setAmount('');setReference('');setNote('');setHarvestDate('');requestKey.current=crypto.randomUUID()}
 function switchTab(next:Section){if(busy)return;if(pendingPayload.current){setError('Une écriture reste à confirmer. Réessaie avec les mêmes données avant de changer de rubrique.');return;}setSection(next);setError('');setNotice('');clean();window.scrollTo(0,0)}
 async function submit(e:FormEvent){
  e.preventDefault()
  if(busy||!loaded||loadFailed||(!saveReady&&!pendingPayload.current))return
  const label=section==='sale'?'bon de pesée':section==='receipt'?'encaissement réellement reçu':'dépense réellement payée'
  const value=section==='sale'?saleValue!:parsedAmount!
  if(!pendingPayload.current){setConfirmEntry({label,value});return}
  await saveEntry()
 }
 async function saveEntry(propagate=false){
  if(busy||!loaded||loadFailed||(!saveReady&&!pendingPayload.current))throw Error('Vérifie les informations avant de confirmer.')
  const payload:NewEntry=pendingPayload.current??{
   kind:section as NewEntry['kind'],date,
   buyerId:section==='expense'?null:buyerId,
   weightGrams:section==='sale'?parsedWeight:null,priceCents:section==='sale'?parsedPrice:null,
   sacks:section==='sale'?sackNumber:null,harvestDate:section==='sale'?harvestDate||null:null,
   amountCents:section==='sale'?null:parsedAmount,
   category:section==='expense'?category:null,method:section==='sale'?null:method,
   reference:reference.trim(),note:note.trim(),requestId:requestKey.current,
  }
  pendingPayload.current=payload
  setUncertain(true)
  setBusy(true);setError('');setNotice('')
  try{
   await createEntry(payload);pendingPayload.current=null;setUncertain(false);clean();setStockRevision(x=>x+1);await refresh()
   setNotice('Écriture enregistrée et soldes actualisés.');setSection('ledger');setJournalFilter('all');setSearch('');window.scrollTo(0,0)
  }catch(err){setError(errorText(err)+' — Vérifie le journal avant toute nouvelle saisie.');if(propagate)throw err}finally{setBusy(false)}
 }
 async function undo(target:{source:'campaign'|'worker';id:string},why:string){
  if(busy||uncertain||loadFailed||!loaded)throw Error('Actualise le journal avant de corriger.')
  setBusy(true);setError('');setNotice('')
  try{
   if(target.source==='worker')await reversePayment({paymentId:target.id,note:why,requestId:crypto.randomUUID()})
   else await reverseEntry(target.id,why,crypto.randomUUID())
   setStockRevision(x=>x+1);await refresh();setNotice('Opération annulée. L’historique est conservé.')
  }finally{setBusy(false)}
 }
 const journal=lines.filter(l=>{
  if(!financeMatches(l,journalFilter))return false
  if(!search.trim())return true
  const e=l.source==='campaign'?entryMap.get(l.id):undefined
  const party=l.source==='worker'?workerNames.get(l.partyId??''):buyers.find(b=>b.id===l.partyId)?.name
  const label=l.source==='worker'?paymentLabels[l.kind as PaymentKind]:e?kindLabels[e.kind]:''
  return [party,l.note,e?.reference,label,e?.category?categoryLabels[e.category as ExpenseCategory]:'',l.date,l.source==='worker'?'Paiements ouvriers':''].join(' ').toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr'))
 })
 return <div className="p5" data-section={section}>{confirmEntry&&<ActionDialog title="Confirmer l’opération" detail={`${confirmEntry.label} · ${money(confirmEntry.value)} · ${date}. Cette écriture restera dans le journal.`} onClose={()=>setConfirmEntry(null)} onConfirm={()=>saveEntry(true)}/>} {abandon&&<ActionDialog title="Abandonner la tentative" detail="Elle a peut-être déjà été enregistrée. Vérifie le journal avant toute nouvelle saisie." danger onClose={()=>setAbandon(false)} onConfirm={async()=>{pendingPayload.current=null;setUncertain(false);clean();await refresh();setSection('ledger')}}/>} {editEntry&&<EditEntryDialog entry={editEntry} buyers={buyers} onClose={()=>{setEditEntry(null);setStockRevision(x=>x+1);void refresh()}} onSaved={refresh}/>}{editPayment&&<EditPaymentDialog payment={editPayment} name={workerNames.get(editPayment.worker_id)??"Ouvrier"} onClose={()=>{setEditPayment(null);void refresh()}} onSaved={refresh}/>}{correction&&<ActionDialog title="Annuler l’opération" detail={money(correction.amount)+". Le stock et les soldes concernés seront recalculés. L’opération originale restera visible."} reason danger onClose={()=>setCorrection(null)} onConfirm={why=>undo(correction,why)}/>}
  {section==='ledger'?<>
  <div className="ot-cash-hero"><div className="ot-cash-label"><span>Flux financier net</span><Landmark size={21}/></div><strong className="ot-cash-value">{metric(finance.cashFlow)}</strong><div className="ot-cash-split"><div><span>Encaissements</span><strong>{metric(finance.received)}</strong></div><div><span>Dépenses payées</span><strong>{metric(finance.totalExpenses)}</strong></div></div></div>
  <div className="ot-cash-actions" aria-label="Opérations financières">{sections.filter(t=>t.id!=='ledger').map(t=>{const Icon=t.id==='sale'?Truck:t.id==='receipt'?ArrowDownLeft:ArrowUpRight;return <button type="button" key={t.id} aria-label={t.label} disabled={busy||uncertain} onClick={()=>switchTab(t.id)}><span><Icon size={23} strokeWidth={1.8}/></span>{t.id==='sale'?'Livraison':t.id==='receipt'?'Encaisser':'Dépense'}</button>})}</div>
  <button type="button" className="ot-cash-buyers" onClick={()=>setBuyerList(true)} disabled={!loaded||loadFailed}><span className="ot-cash-icon"><UsersRound size={20}/></span><span><strong>Acheteurs</strong><small>{buyers.length} fiche(s) · {finance.buyerBalance<0?'Crédit net':'À encaisser (net)'}</small></span><b>{metric(Math.abs(finance.buyerBalance))}</b><ChevronRight size={16}/></button>
  <details className="ot-disclosure ot-finance-summary"><summary>Indicateurs de campagne</summary><dl className="ot-finance-facts"><div><dt>Ventes valorisées</dt><dd>{metric(finance.sold)}</dd></div><div><dt>Poids livré</dt><dd>{loaded&&!loadFailed?formatKg(summary.weight):'—'}</dd></div><div><dt>Sacs livrés renseignés</dt><dd>{loaded&&!loadFailed?summary.sacks:'—'}</dd></div><div><dt>Paies et avances nettes</dt><dd>{metric(finance.workerPaid)}</dd></div><div><dt>Autres dépenses</dt><dd>{metric(finance.otherExpenses)}</dd></div><div><dt>Total des dépenses payées</dt><dd>{metric(finance.totalExpenses)}</dd></div></dl><p className="p5-disclaimer"><CircleHelp size={15}/> Flux net = encaissements − dépenses payées, ouvriers inclus, tous moyens confondus. Ce n’est pas le solde physique des espèces ni un relevé bancaire.</p></details>
  </>:<button type="button" className="ot-cash-back" disabled={busy||uncertain} onClick={()=>switchTab('ledger')}><ChevronLeft size={18}/> Journal de caisse</button>}
  {buyerList&&<ModalSheet title="Acheteurs" onClose={()=>setBuyerList(false)}><button className="field-primary" type="button" onClick={()=>{setBuyerList(false);setBuyerSheet('new')}}><Plus size={18}/> Ajouter un acheteur</button><div className="ot-buyer-list">{buyerBalances.map(b=><button type="button" key={b.buyer.id} className="p5-balance-row" onClick={()=>{setBuyerList(false);setBuyerSheet(b.buyer)}}><span>{b.buyer.name}<small>{b.buyer.is_active?'Actif':'Archivé'} · {b.outstanding<0?'Crédit':'Solde dû'}</small></span><strong>{money(b.outstanding)}</strong><ChevronRight size={16}/></button>)}</div></ModalSheet>}
  {detailLine&&(()=>{const l=detailLine,e=l.source==='campaign'?entryMap.get(l.id):undefined,payment=l.source==='worker'?payments.find(p=>p.id===l.id):undefined;const display=financeDisplay(l);const reversed=l.source==='worker'?reversedPayments.has(l.id):reversedIds.has(l.id);return <ModalSheet title={e?kindLabels[e.kind]:paymentLabels[l.kind as PaymentKind]} subtitle={l.date} onClose={()=>setDetailLine(null)} className="ot-transaction-sheet"><div className="ot-transaction-amount"><span>{display.label}</span><strong className={display.tone==='in'?'ot-money-in':''}>{display.prefix}{money(Math.abs(l.amountCents))}</strong>{reversed&&<small>Opération annulée</small>}{l.reversalOf&&<small>Écriture d’annulation</small>}</div><dl className="ot-finance-facts"><div><dt>{l.source==='worker'?'Ouvrier':e?.buyer_id?'Acheteur':'Catégorie'}</dt><dd>{l.source==='worker'?workerNames.get(l.partyId??'')??'Ouvrier':buyers.find(b=>b.id===e?.buyer_id)?.name??(e?.category?categoryLabels[e.category as ExpenseCategory]:'—')}</dd></div>{e?.weight_grams!=null&&<div><dt>Poids net</dt><dd>{formatKg(e.weight_grams)}</dd></div>}{e?.unit_price_cents!=null&&<div><dt>Prix / kg</dt><dd>{money(e.unit_price_cents)}</dd></div>}{e?.sacks!=null&&<div><dt>Sacs livrés</dt><dd>{e.sacks}</dd></div>}{e?.harvest_date&&<div><dt>Date de récolte</dt><dd>{e.harvest_date}</dd></div>}{e?.method&&<div><dt>Moyen de paiement</dt><dd>{methodLabels[e.method as PaymentMethod]}</dd></div>}{e?.reference&&<div><dt>Référence</dt><dd>{e.reference}</dd></div>}{l.note&&<div><dt>Remarque</dt><dd>{l.note}</dd></div>}</dl>{!l.reversalOf&&!reversed&&l.kind!=='reversal'&&!isReversal(l.kind)&&<><button type="button" className="field-primary" disabled={busy||uncertain} onClick={()=>{setDetailLine(null);if(e)setEditEntry(e);else if(payment)setEditPayment(payment)}}><Pencil size={17}/> Modifier</button><button type="button" className="field-destructive" disabled={busy||uncertain} onClick={()=>{setDetailLine(null);setCorrection({source:l.source,id:l.id,amount:l.amountCents})}}><RotateCcw size={16}/> Annuler l’opération</button></>}</ModalSheet>})()}

  {error&&<p className="data-error" role="alert">{error}</p>}
  {notice&&<p className="payroll-success" role="status"><Check size={16}/>{notice}</p>}
  {!loaded?<div className="field-empty">Chargement du livre de campagne…</div>:loadFailed?<div className="field-empty"><button className="field-quiet-button" onClick={()=>void refresh()}>Réessayer le chargement</button></div>:<>
   {(section==='sale'||section==='receipt')&&<div className="p5-buyers">
    <div className="p5-section-heading"><h3>Acheteur</h3><div className="ot-buyer-actions">{currentBuyer&&<button type="button" className="p5-subaction" disabled={busy||uncertain} aria-label="Modifier l’acheteur" onClick={()=>setBuyerSheet(currentBuyer.buyer)}><Pencil size={16}/> Modifier</button>}<button className="p5-subaction" disabled={busy||uncertain} onClick={()=>setBuyerSheet('new')}><Plus size={17}/> Ajouter</button></div></div>
    {buyers.length===0?<p className="p5-help">Ajoute d’abord un acheteur pour enregistrer un bon ou un encaissement.</p>:<>
     <label className="p5-field"><select aria-label="Acheteur" disabled={busy||uncertain} value={buyerId} onChange={e=>setBuyerId(e.target.value)}>{buyers.map(b=><option key={b.id} value={b.id}>{b.name}{!b.is_active?' (archivé)':''}</option>)}</select></label>
     {currentBuyer&&<details className="ot-disclosure ot-buyer-balance"><summary>{currentBuyer.outstanding>=0?'Reste à encaisser':'Crédit acheteur'} : {money(Math.abs(currentBuyer.outstanding))}</summary><p>Vendu : {money(currentBuyer.sold)} · Reçu : {money(currentBuyer.received)}</p></details>}
    </>}
   </div>}
   {section==='expense'&&<details className="p5-form finance-breakdown"><summary>Dépenses consolidées · {metric(finance.totalExpenses)}</summary>
    
    <div className="stock-line"><span>Paiements ouvriers nets</span><strong>{metric(finance.workerPaid)}</strong></div>
    <div className="stock-line"><span>Autres dépenses payées</span><strong>{metric(finance.otherExpenses)}</strong></div>
    <div className="stock-line stock-total"><span>Total payé</span><strong>{metric(finance.totalExpenses)}</strong></div>
    <small>Les avances et paies sont reprises automatiquement depuis Ouvriers. Ne les ressaisis pas ici.</small>
    <button type="button" className="field-quiet-button" onClick={()=>{switchTab('ledger');setJournalFilter('worker')}}>Voir les paiements ouvriers</button>
   </details>}
   {uncertain&&<section className="p5-form"><strong>Écriture à confirmer</strong><p>La réponse du serveur est incertaine. Réessaie exactement la même écriture avec sa clé initiale, ou vérifie le journal avant de l’abandonner.</p><button type="button" className="field-quiet-button" disabled={busy} onClick={()=>setAbandon(true)}>Vérifier le journal et abandonner la tentative</button></section>}
   {section!=='ledger'&&<form className="p5-form" onSubmit={e=>void submit(e)}><fieldset className="ot-cash-fields" disabled={busy||uncertain}>
    <div className="p5-section-heading"><div><h3>{section==='sale'?'Nouveau bon de pesée':section==='receipt'?'Nouvel encaissement':'Nouvelle dépense hors paie'}</h3></div></div>
    <label className="p5-field">Date de {section==='sale'?'livraison':section==='receipt'?'réception':'paiement'}<DateControl label="Date de l'opération" required value={date} onChange={setDate}/></label>
    {section==='sale'&&<>
     <div className="p5-two">
      <label className="p5-field">Poids net (kg) *<input required inputMode="decimal" placeholder="Ex. 123,450" value={weight} onChange={e=>setWeight(e.target.value)}/></label>
      <label className="p5-field">Prix par kg (DH) *<input required inputMode="decimal" placeholder="Ex. 8,50" value={price} onChange={e=>setPrice(e.target.value)}/></label>
     </div>
     <div className="p5-two ot-delivery-quantity">
      <label className="p5-field">Sacs livrés *<input required type="number" min="1" max="100000" inputMode="numeric" value={sacks} onChange={e=>setSacks(e.target.value)} placeholder="Ex. 6"/></label>
      <label className="p5-field">Date de récolte (facultative)<DateControl label="Date de récolte facultative" value={harvestDate} onChange={setHarvestDate}/></label>
     </div>
     <div className="stock-delivery" aria-live="polite"><div className="ot-stock-check-head"><strong>Stock à la date de livraison</strong><button type="button" className="ot-shell-icon" aria-label="Actualiser le stock de livraison" disabled={busy} onClick={()=>setStockRevision(x=>x+1)}><RefreshCw size={16}/></button></div><p>{stockError?'Stock indisponible : '+stockError:!stock?'Vérification…':!stock.enabled?'Contrôle non activé. Livraison bloquée jusqu’au rapprochement initial.':stock.unknown_deliveries>0?'Des livraisons historiques restent à régulariser.':stockAt?.date!==date?'Vérification…':stockAt.balance+' sacs disponibles'}</p>{stockReady&&validSacks&&stockAt&&<p>{stockFits?'Solde prévu à cette date : '+(stockAt.balance-sackNumber!)+' sacs':'Quantité supérieure au stock disponible.'}</p>}<small>Le serveur vérifie également toutes les dates suivantes.</small></div>
     <div className="p5-calculation"><span>Valeur du bon</span><strong>{saleValue?money(saleValue):'—'}</strong><small>Arrondi au centime, à partir du poids net et du prix.</small></div>
    </>}
    {section==='expense'&&<label className="p5-field">Catégorie de dépense<select value={category} onChange={e=>setCategory(e.target.value as ExpenseCategory)}>{categories.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
    {section!=='sale'&&<>
     <label className="p5-field">Montant réellement {section==='receipt'?'reçu':'payé'} (DH) *<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Ex. 250,00"/></label>
     <label className="p5-field">Moyen de paiement<select value={method} onChange={e=>setMethod(e.target.value as PaymentMethod)}>{methods.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    </>}
    <details className="ot-cash-optional"><summary>Référence et remarque (facultatives)</summary><label className="p5-field">Référence du justificatif (facultative)<input maxLength={80} value={reference} onChange={e=>setReference(e.target.value)} placeholder="Numéro de bon / reçu"/></label>
    <label className="p5-field">Remarque (facultative)<textarea rows={2} maxLength={400} value={note} onChange={e=>setNote(e.target.value)}/></label></details>
    </fieldset><button type="submit" className="field-primary" formNoValidate={uncertain} disabled={(!saveReady&&!pendingPayload.current)||busy||!loaded||loadFailed}><Check size={18}/> {busy?'Enregistrement…':uncertain?'Réessayer la même écriture':section==='sale'?'Enregistrer le bon':section==='receipt'?'Confirmer l’argent reçu':'Enregistrer la dépense'}</button>
   </form>}
   {(section==='sale'||section==='receipt')&&buyerBalances.length>0&&<details className="p5-balances ot-disclosure"><summary>Soldes par acheteur · {buyerBalances.length}</summary>
    {buyerBalances.map(b=><button type="button" key={b.buyer.id} className="p5-balance-row" disabled={busy||uncertain} onClick={()=>setBuyerId(b.buyer.id)}><span>{b.buyer.name}<small>{money(b.sold)} vendus · {money(b.received)} encaissés</small></span><strong className={b.outstanding<0?'p5-credit':''}>{money(b.outstanding)}</strong><ArrowRight size={16}/></button>)}
   </details>}
   {section==='ledger'&&<section className="p5-journal">
    <div className="p5-section-heading"><h3>Dernières opérations</h3><button type="button" className="ot-shell-icon" aria-label="Actualiser le journal" disabled={busy||uncertain} onClick={()=>void refresh()}><RefreshCw size={18}/></button></div>
    <label className="field-search"><Search size={17}/><input aria-label="Rechercher une écriture" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Ouvrier, acheteur, référence…"/><span>{journal.length}</span></label>
    <div className="p5-filter">{(['all','sale','receipt','expense','worker'] as const).map(x=><button key={x} aria-pressed={journalFilter===x} className={journalFilter===x?'active':''} onClick={()=>setJournalFilter(x)}>{({all:'Tout',sale:'Ventes',receipt:'Encaissements',expense:'Dépenses',worker:'Paies'})[x]}</button>)}</div>
    <div className="p5-entry-list">{journal.slice(0,journalLimit).map((l,i)=>{
     const e=l.source==='campaign'?entryMap.get(l.id):undefined
     const d=financeDisplay(l),reversed=l.source==='worker'?reversedPayments.has(l.id):reversedIds.has(l.id)
     const title=l.source==='worker'?paymentLabels[l.kind as PaymentKind]:e?kindLabels[e.kind]:'Écriture'
     const party=l.source==='worker'?workerNames.get(l.partyId??'')??'Ouvrier archivé':buyers.find(b=>b.id===l.partyId)?.name??(e?.category?categoryLabels[e.category as ExpenseCategory]:'—')
     const Icon=l.bucket==='sale'?Truck:l.bucket==='worker'?UsersRound:d.tone==='in'?ArrowDownLeft:ArrowUpRight
     return <div key={financeKey(l)} className="ot-journal-item">{(i===0||journal[i-1].date!==l.date)&&<h4 className="ot-journal-date">{new Date(l.date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</h4>}<button type="button" className="p5-entry ot-transaction-row" aria-label={'Détail '+title+' · '+party} onClick={()=>setDetailLine(l)}>
      <span className={'ot-cash-icon '+(d.tone==='in'?'ot-cash-in':'')}><Icon size={19}/></span><span className="p5-entry-body"><strong>{title}</strong><small>{party}</small>{reversed&&<small className="p5-reversed">Opération annulée</small>}</span><span className="p5-entry-right"><strong className={d.tone==='in'?'ot-money-in':''}>{d.prefix}{money(Math.abs(l.amountCents))}</strong><small>{d.label}</small></span><ChevronRight size={15}/>
     </button></div>
    })}</div>
    {journal.length>journalLimit&&<button className="field-quiet-button" type="button" onClick={()=>setJournalLimit(n=>n+50)}>Afficher la suite ({journal.length-journalLimit})</button>}
    {journal.length===0&&<div className="field-empty">{lines.length===0?'Aucune opération enregistrée. Utilise Livraison, Encaisser ou Dépense pour commencer.':'Aucune écriture correspondante.'}</div>}
   </section>}

  </>}
  {buyerSheet&&<BuyerSheet buyer={buyerSheet==='new'?undefined:buyerSheet} onClose={()=>setBuyerSheet(null)} onSaved={async id=>{await refresh();setBuyerId(id)}}/>}
 </div>
}
