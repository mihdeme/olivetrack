import {money} from './phase3-data'
import type {ResidualContribution} from './residual-data'
import {kgLabel} from './residual-model'
import {useMutationGuard} from './mutation-guard'
import {DateControl} from './DateControl'
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react'
import {Package,Plus,RefreshCw,Check,ArrowDownLeft,ArrowUpRight} from 'lucide-react'
import {ModalSheet} from './ModalSheet'
import {ActionDialog} from './ActionDialog'
import {adjustmentDetails,reverseAdjustment,type AdjustmentDetail,getStockSummary,listStockMovements,recordStockAdjustment,saveExtraProduction,type StockSummary,type StockMovement,type StockSource,type ExtraProduction} from './stock-data'
import {ensureDay} from './phase2-data'
import './stock.css'
const msg=(e:unknown)=>e instanceof Error?e.message:'Opération impossible.'
const sourceFilters:Record<string,StockSource[]>={production:['group','individual','extra'],delivery:['sale','sale_reversal'],adjustment:['adjustment']}
const labels={group:'Récolte collective',individual:'Récolte individuelle',extra:'Production supplémentaire',sale:'Livraison',sale_reversal:'Annulation de livraison',adjustment:'Ajustement'}
export function ExtraProductionCard({date,extra,groupSacks,soloSacks,residuals=[],onSaved}:{date:string;extra:ExtraProduction|null;groupSacks:number;soloSacks:number;residuals?:ResidualContribution[];onSaved:()=>Promise<void>}){
 const [confirmExtra,setConfirmExtra]=useState(false)
 const [value,setValue]=useState(String(extra?.sacks??0))
 const [note,setNote]=useState(extra?.note??'')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 useEffect(()=>{setValue(String(extra?.sacks??0));setNote(extra?.note??'');setError('')},[date,extra?.sacks,extra?.note])
 const n=Number(value),valid=/^\d+$/.test(value)&&Number.isSafeInteger(n)&&n<=100000
 async function submit(e:FormEvent){
  e.preventDefault();if(!valid||busy)return
  setConfirmExtra(true)
 }
 async function save(){
  if(!valid||busy)throw Error('Quantité invalide.')
  setBusy(true);setError('')
  try{const day=await ensureDay(date);await saveExtraProduction(day.id,n,note);await onSaved()}catch(e){setError(msg(e));throw e}finally{setBusy(false)}
 }
 return <section className="stock-card">{confirmExtra&&<ActionDialog title="Confirmer la production supplémentaire" detail={n+' sacs · '+date+'. Ne compte pas les sacs déjà enregistrés dans les groupes ou les individuels.'} onClose={()=>setConfirmExtra(false)} onConfirm={save}/>}
  <div className="stock-heading"><div><span className="field-kicker">PRODUCTION PHYSIQUE</span><h3>Sacs du jour</h3></div><Package size={21}/></div>
  <div className="stock-line"><span>Collectifs + individuels</span><strong>{groupSacks+soloSacks}</strong></div>
  <form onSubmit={submit} className="stock-form">
   <label>Sacs supplémentaires<input type="number" inputMode="numeric" min="0" max="100000" step="1" required value={value} onChange={e=>setValue(e.target.value)} disabled={busy}/></label>
   <p>Uniquement les sacs non déjà comptés, notamment ceux des journaliers. Laisser à zéro pour les tâches annexes. Le nombre de sacs n’a aucun effet direct sur les salaires. Les kilos résiduels sont rémunérés dans les fiches ci-dessus.</p>
   <div className="ot-residual-recap"><div className="stock-line"><span>Kilos résiduels attribués</span><strong>{kgLabel(residuals.reduce((s,r)=>s+r.weight_grams,0))}</strong></div><div className="stock-line"><span>Gains supplémentaires</span><strong>{money(residuals.reduce((s,r)=>s+r.amount_cents,0))}</strong></div><p>Référence indicative : {valid?kgLabel(n*80000):'—'} pour les sacs supplémentaires (80 kg/sac). Les journaliers et le poids réel peuvent expliquer un écart.</p></div>
   <label>Note (facultative)<input maxLength={400} value={note} onChange={e=>setNote(e.target.value)} disabled={busy}/></label>
   <div className="stock-line stock-total"><span>Total prévu du jour</span><strong>{valid?groupSacks+soloSacks+n:'—'} sacs</strong></div>
   {error&&<p className="data-error" role="alert">{error}</p>}
   <button className="field-primary" disabled={busy||!valid||(n===(extra?.sacks??0)&&note===(extra?.note??''))}><Check size={17}/> {busy?'Enregistrement…':'Enregistrer la production'}</button>
  </form>
 </section>
}
export function StockPanel({date}:{date:string}){
 const [summary,setSummary]=useState<StockSummary|null>(null)
 const [rows,setRows]=useState<StockMovement[]>([])
 const [details,setDetails]=useState<AdjustmentDetail[]>([])
 const [movementDetail,setMovementDetail]=useState<StockMovement|null>(null)
 const [cancel,setCancel]=useState<StockMovement|null>(null)
 const [confirmAdjustment,setConfirmAdjustment]=useState(false)
 const [abandon,setAbandon]=useState(false)
 const [movementFilter,setMovementFilter]=useState('all')
 const [more,setMore]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [adjust,setAdjust]=useState(false)
 const [direction,setDirection]=useState<'plus'|'minus'>('plus')
 const [qty,setQty]=useState('')
 const [reason,setReason]=useState('')
 const [adjustDate,setAdjustDate]=useState(date)
 const request=useRef(crypto.randomUUID())
 const lastPayload=useRef('')
 useMutationGuard(Boolean(lastPayload.current))
 const reload=useCallback(async()=>{
  setBusy(true);setError('');setSummary(null);setRows([]);setDetails([]);setMore(false)
  try{const [s,m]=await Promise.all([getStockSummary(),listStockMovements({sources:sourceFilters[movementFilter]})]);setSummary(s);setRows(m.rows);setMore(m.hasMore);setDetails(await adjustmentDetails(m.rows.filter(x=>x.source==='adjustment').map(x=>x.source_id)))}catch(e){setError(msg(e));setRows([]);setMore(false)}finally{setBusy(false)}
 },[movementFilter])
 useEffect(()=>{void reload()},[reload])
 const n=Number(qty),valid=/^\d+$/.test(qty)&&n>0&&n<=100000&&reason.trim().length>0&&Boolean(adjustDate)
 async function submit(e:FormEvent){
  e.preventDefault();if(!valid||busy||!summary)return
  setConfirmAdjustment(true)
 }
 async function saveAdjustment(){
  if(!valid||busy||!summary)throw Error('Ajustement invalide.')
  const delta=direction==='plus'?n:-n
  const payload=JSON.stringify([adjustDate,delta,reason.trim()])
  if(lastPayload.current&&lastPayload.current!==payload){throw Error('Une tentative précédente a échoué. Vérifie l’historique avant de modifier cette opération.')}
  lastPayload.current=payload
  setBusy(true);setError('')
  try{await recordStockAdjustment({date:adjustDate,delta,reason,requestId:request.current});setAdjust(false);setQty('');setReason('');request.current=crypto.randomUUID();lastPayload.current='';await reload()}catch(e){setError(msg(e));throw e}finally{setBusy(false)}
 }
 async function next(){
  if(busy)return;setBusy(true);setError('')
  try{const page=await listStockMovements({offset:rows.length,sources:sourceFilters[movementFilter]});const d=await adjustmentDetails(page.rows.filter(x=>x.source==='adjustment').map(x=>x.source_id));setRows(prev=>[...prev,...page.rows]);setDetails(prev=>[...prev,...d]);setMore(page.hasMore)}catch(e){setError(msg(e))}finally{setBusy(false)}
 }
 return <section className="stock-panel"> {cancel&&<ActionDialog title="Annuler l’ajustement" detail={"Le mouvement de "+cancel.delta_sacks+" sacs sera inversé à sa date d’origine, sans supprimer l’historique. Un stock négatif reste interdit."} reason danger onClose={()=>setCancel(null)} onConfirm={async why=>{await reverseAdjustment(cancel.source_id,why);await reload()}}/>}
  <div className="stock-card stock-dashboard"><div className="stock-heading"><span>Stock disponible · campagne</span><button type="button" className="field-icon" disabled={busy} onClick={()=>void reload()} aria-label="Actualiser le stock"><RefreshCw size={18}/></button></div>
   <strong className="stock-big">{summary?.enabled&&summary.unknown_deliveries===0?summary.remaining_sacks:'—'} <small>sacs</small></strong>
   {summary&&!summary.enabled&&<p>Contrôle de stock non activé. Les quantités doivent être rapprochées avant la mise en service.</p>}
   {summary&&summary.unknown_deliveries>0&&<p>{summary.unknown_deliveries} livraison(s) sans quantité à régulariser.</p>}
   <div className="stock-metrics"><div><span>Récoltés</span><strong>{summary?.harvested_sacks??'—'}</strong></div><div><span>Livrés nets</span><strong>{summary?.delivered_sacks??'—'}</strong></div><div><span>Ajustements</span><strong>{summary?.adjusted_sacks??'—'}</strong></div></div>
  </div>
  <button type="button" className="field-primary" disabled={busy||!summary} onClick={()=>{setAdjust(true);if(!lastPayload.current)setAdjustDate(date)}}><Plus size={18}/> Ajuster le stock</button>
  {adjust&&<ModalSheet title="Ajuster le stock" busy={busy||confirmAdjustment} onClose={()=>setAdjust(false)}><form className="stock-form" onSubmit={submit}>
   <label>Nature<select value={direction} onChange={e=>setDirection(e.target.value as 'plus'|'minus')} disabled={busy||Boolean(lastPayload.current)}><option value="plus">Entrée / stock initial</option><option value="minus">Sortie / perte</option></select></label>
   <label>Date<DateControl label="Date" required value={adjustDate} onChange={setAdjustDate} disabled={busy||Boolean(lastPayload.current)}/></label>
   <label>Nombre de sacs<input type="number" inputMode="numeric" min="1" max="100000" step="1" value={qty} onChange={e=>setQty(e.target.value)} required disabled={busy||Boolean(lastPayload.current)}/></label>
   <label>Motif obligatoire<input maxLength={400} required value={reason} onChange={e=>setReason(e.target.value)} disabled={busy||Boolean(lastPayload.current)}/></label>
   <p>Une correction ultérieure se fait par un ajustement opposé motivé.</p>
   {error&&<p className="data-error" role="alert">{error}</p>}{lastPayload.current&&<><p>Réessaie le même ajustement. Les champs restent verrouillés pour éviter un doublon.</p><button type="button" className="field-quiet-button" disabled={busy} onClick={()=>setAbandon(true)}>Abandonner et actualiser</button></>}<button className="field-primary" disabled={!valid||busy}>{lastPayload.current?'Réessayer l’ajustement':'Confirmer l’ajustement'}</button>
  </form></ModalSheet>}
  {abandon&&<ActionDialog title="Abandonner l’ajustement" detail="Le mouvement a peut-être déjà été enregistré. Consulte son historique après actualisation avant de ressaisir." danger onClose={()=>setAbandon(false)} onConfirm={async()=>{lastPayload.current='';request.current=crypto.randomUUID();setQty('');setReason('');setAdjust(false);await reload()}}/>}
  {confirmAdjustment&&<ActionDialog title="Confirmer l’ajustement" detail={(direction==='plus'?'＋':'−')+n+' sacs · '+adjustDate+' · '+reason} onClose={()=>setConfirmAdjustment(false)} onConfirm={saveAdjustment}/>}
  {error&&<p className="data-error" role="alert">{error}</p>}
  <div className="ot-stock-history"><div className="stock-heading"><h3>Mouvements de stock</h3></div>
   <label className="ot-pay-date">Filtrer les mouvements<select value={movementFilter} disabled={busy} onChange={e=>setMovementFilter(e.target.value)}><option value="all">Tous les mouvements</option><option value="production">Récolte</option><option value="delivery">Livraisons et annulations</option><option value="adjustment">Ajustements</option></select></label>
   <div className="ot-stock-list">{rows.map(m=>{const d=details.find(x=>x.id===m.source_id);return <button type="button" className="stock-movement" key={m.source+'-'+m.source_id} aria-label={'Détail '+labels[m.source]+' · '+m.movement_date} onClick={()=>setMovementDetail(m)}><span className={'ot-cash-icon '+(m.delta_sacks>0?'ot-cash-in':'')}>{m.delta_sacks>0?<ArrowDownLeft size={19}/>:<ArrowUpRight size={19}/>}</span><span className="ot-stock-copy"><strong>{labels[m.source]}</strong><small>{m.movement_date}{d?.reversed?' · Annulé':''}</small></span><strong className={m.delta_sacks>0?'ot-money-in':''}>{m.delta_sacks>0?'+':''}{m.delta_sacks} <small>sacs</small></strong></button>})}</div>
   {movementDetail&&(()=>{const m=movementDetail,d=details.find(x=>x.id===m.source_id);return <ModalSheet title={labels[m.source]} subtitle={m.movement_date} onClose={()=>setMovementDetail(null)}><div className="ot-transaction-amount"><span>Variation du stock</span><strong>{m.delta_sacks>0?'+':''}{m.delta_sacks} sacs</strong></div>{d&&<p>{d.reason}{d.reversed?' · Annulé':d.reversal_of?' · Annulation':''}</p>}{d&&!d.reversed&&!d.reversal_of&&<button type="button" className="field-destructive" disabled={busy||Boolean(lastPayload.current)} onClick={()=>{setMovementDetail(null);setCancel(m)}}>Annuler l’ajustement</button>}</ModalSheet>})()}
   {!rows.length&&<p role="status">{busy?'Chargement…':'Aucun mouvement correspondant.'}</p>}
   {movementFilter!=='all'&&<p className="quiet">Filtre appliqué à tout l’historique, avec chargement par pages.</p>}
   {more&&<button type="button" className="field-quiet-button" disabled={busy} onClick={()=>void next()}>Afficher la suite</button>}
  </div>
 </section>
}
