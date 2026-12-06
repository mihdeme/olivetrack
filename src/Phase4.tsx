import {useMutationGuard} from './mutation-guard'
import {DateControl} from './DateControl'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Banknote, BookOpenText, CheckCircle2, RotateCcw, ShieldAlert, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import {WeeklyBatch} from './WeeklyBatch'
import {EditPaymentDialog} from './EditTransaction'
import {ActionDialog} from './ActionDialog'
import type { Worker } from './phase2-data'
import { money } from './phase3-data'
import { parsePaymentCents, paymentLabels, readPayroll, recordPayment, reversePayment, summarizeWorker, type PaymentKind, type WorkerPayment, type WorkerEarning } from './phase4-data'

function todayLocal() {
  const now = new Date()
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
}
function errorText(e: unknown) { return e instanceof Error ? e.message : 'Une erreur est survenue.' }
const kinds: {value:Exclude<PaymentKind,'reversal'>;label:string}[] = [
  {value:'weekly',label:'Paie du mercredi'},
  {value:'advance',label:'Avance'},
  {value:'partial',label:'Versement partiel'},
  {value:'final',label:'Solde de départ'},
]

export function WorkerPayroll({ workers,initialWorkerId='' }: { workers:Worker[];initialWorkerId?:string }) {
  const [payments,setPayments] = useState<WorkerPayment[]>([])
  const [earnings,setEarnings] = useState<WorkerEarning[]>([])
  const [selected,setSelected] = useState(initialWorkerId)
  const [batch,setBatch]=useState(false)
  const [onlyDue,setOnlyDue]=useState(false)
  const [confirmPayment,setConfirmPayment]=useState(false)
  const [abandon,setAbandon]=useState(false)
  const [search,setSearch]=useState('')
  const [cancel,setCancel]=useState<WorkerPayment|null>(null)
  const [edit,setEdit]=useState<WorkerPayment|null>(null)
  const [date,setDate] = useState(todayLocal)
  const [amount,setAmount] = useState('')
  const [kind,setKind] = useState<Exclude<PaymentKind,'reversal'>>('weekly')
  const [note,setNote] = useState('')
  const [busy,setBusy] = useState(false)
  const [loading,setLoading] = useState(true)
  const [loadFailed,setLoadFailed]=useState(false)
  const [error,setError] = useState('')
  const [success,setSuccess] = useState('')
  // A stable idempotency key is reused on retries until the form changes or succeeds.
  const requestId = useRef(crypto.randomUUID())
  const pendingPayment=useRef<Parameters<typeof recordPayment>[0]|null>(null)
  const [uncertain,setUncertain]=useState(false)
 useMutationGuard(busy||uncertain)
  const refresh = useCallback(async () => {
    setLoading(true);setLoadFailed(false)
    try {
      const rows = await readPayroll()
      setPayments(rows.payments)
      setEarnings(rows.earnings)
      setError('')
    } catch(e) { setError(errorText(e));setLoadFailed(true) }
    finally { setLoading(false) }
  },[])
  useEffect(()=>{void refresh()},[refresh])
  useEffect(()=>{if(selected&&workers.length&&!workers.some(w=>w.id===selected))setSelected('')},[workers,selected])
  const selectedWorker = workers.find(w=>w.id===selected)
  const stats = useMemo(() => summarizeWorker(selected,earnings,payments),[selected,earnings,payments])
  const totals = useMemo(() => workers.reduce((acc,w)=>{
    const s = summarizeWorker(w.id,earnings,payments)
    return {earned:acc.earned+s.earned,paid:acc.paid+s.paid,due:acc.due+s.due}
  },{earned:0,paid:0,due:0}),[workers,earnings,payments])
  const candidates=workers.filter(w=>w.is_active).map(w=>({id:w.id,name:w.full_name,due:summarizeWorker(w.id,earnings,payments).due})).filter(w=>w.due>0)
  const inputCents = parsePaymentCents(amount)
  const alreadyReversed = new Set(payments.filter(p=>p.reversal_of).map(p=>p.reversal_of))
  const workerPayments = payments.filter(p=>p.worker_id===selected)
  const dailyWeekly = payments.filter(p=>p.payment_date===date && p.kind==='weekly' && !alreadyReversed.has(p.id))
  const paidWeekly = dailyWeekly.reduce((sum,p)=>sum+p.amount_cents,0)
  function clearRequest() { if(pendingPayment.current)return; requestId.current = crypto.randomUUID(); setError('');setSuccess('') }
  async function submit(e:FormEvent) {
    e.preventDefault()
    if(pendingPayment.current){await savePayment();return}
    if(busy||loading||loadFailed||!selectedWorker||!inputCents||!date)return
    if(kind!=='advance'&&inputCents>stats.due){setError('Ce paiement dépasse le solde disponible. Choisis Avance si tu verses plus que le montant gagné restant.');return}
    setConfirmPayment(true)
  }
  async function savePayment(propagate=false) {
    if(busy || loading || loadFailed || (!pendingPayment.current&&(!selectedWorker || !inputCents))) return
    const retry=pendingPayment.current
    if(!retry&&(!selectedWorker||!inputCents))return
    if(!retry&&kind!=='advance' && inputCents!>stats.due) { setError('Ce paiement dépasse le solde disponible. Choisis Avance si tu verses plus que le montant gagné restant.');return }
    setBusy(true);setError('');setSuccess('')
    try {
      const payload=retry??{workerId:selected,amountCents:inputCents!,kind,date,note:note.trim(),requestId:requestId.current}
      pendingPayment.current=payload;setUncertain(true)
      await recordPayment(payload)
      pendingPayment.current=null;setUncertain(false)
      requestId.current=crypto.randomUUID()
      setAmount('');setNote('')
      await refresh()
      setSuccess('Paiement enregistré. Vérifie les soldes après actualisation.')
    } catch(e){setError(errorText(e));if(propagate)throw e}
    finally{setBusy(false)}
  }
  async function cancelPayment(p:WorkerPayment,why:string){
    if(busy || uncertain || loading || loadFailed || p.kind==='reversal' || alreadyReversed.has(p.id))throw Error('Ce paiement ne peut pas être annulé.')
    setBusy(true);setError('');setSuccess('')
    try{await reversePayment({paymentId:p.id,note:why,requestId:crypto.randomUUID()});await refresh();setSuccess('Paiement annulé. L’historique est conservé.')}finally{setBusy(false)}
  }
  function payFullBalance() {
    if(stats.due<=0)return
    setAmount((stats.due/100).toFixed(2))
    clearRequest()
  }
  return <section className="payroll">{confirmPayment&&<ActionDialog title="Confirmer le paiement réel" detail={`${selectedWorker?.full_name??'Ouvrier'} · ${money(inputCents??0)} · ${date} · ${paymentLabels[kind]}. Confirme uniquement si l’argent a réellement été remis.`} onClose={()=>setConfirmPayment(false)} onConfirm={()=>savePayment(true)}/>} {abandon&&<ActionDialog title="Abandonner la tentative" detail="Le paiement a peut-être déjà été enregistré. Vérifie son historique avant de ressaisir." danger onClose={()=>setAbandon(false)} onConfirm={async()=>{pendingPayment.current=null;setUncertain(false);clearRequest();setAmount('');await refresh()}}/>} {batch&&<WeeklyBatch date={date} candidates={candidates} onClose={()=>{setBatch(false);void refresh()}} onSaved={refresh}/>}{edit&&<EditPaymentDialog payment={edit} name={selectedWorker?.full_name??"Ouvrier"} onClose={()=>{setEdit(null);void refresh()}} onSaved={refresh}/>}{cancel&&<ActionDialog title="Annuler le paiement" detail={money(cancel.amount_cents)+" · "+cancel.payment_date+". Le montant sera retiré des paiements nets, sans effacer l’historique."} reason danger onClose={()=>setCancel(null)} onConfirm={why=>cancelPayment(cancel,why)}/>}
    {!selectedWorker&&<div className="ot-payroll-hero"><div className="ot-payroll-hero-main"><span>Solde global net</span><Banknote size={21}/><strong>{loading||loadFailed?'—':money(totals.due)}</strong></div><div className="ot-payroll-hero-breakdown"><div><span>Gains acquis</span><strong>{loading||loadFailed?'—':money(totals.earned)}</strong></div><div><span>Versé net</span><strong>{loading||loadFailed?'—':money(totals.paid)}</strong></div></div></div>}
    {error && <p className="data-error" role="alert">{error}</p>}
    {success && <p className="payroll-success" role="status"><CheckCircle2 size={17}/>{success}</p>}
    {loading ? <p className="quiet">Chargement du journal…</p> : loadFailed ? <button type="button" className="field-quiet-button" onClick={()=>void refresh()}>Réessayer le chargement</button> : workers.length===0 ? <div className="muted-panel">Ajoute d'abord des ouvriers dans le registre.</div> : <>
      <label className="ot-pay-date" htmlFor="pay-date"><span>Date réelle du versement</span><DateControl id="pay-date" label="Date réelle du versement" disabled={busy||uncertain} required value={date} onChange={value=>{if(value){setDate(value);clearRequest()}}}/></label>
      <button type="button" className="field-primary" disabled={busy||uncertain||!date||!candidates.length} onClick={()=>setBatch(true)}><Banknote size={20}/> Paie collective · {candidates.length} à régler</button>{!selectedWorker&&<section className="payroll-worker-choices">
        <h3>Soldes par ouvrier</h3>
        <label className="field-search"><Search size={18}/><input type="search" aria-label="Rechercher un ouvrier à payer" placeholder="Rechercher un ouvrier" value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="ot-due-filter"><input type="checkbox" checked={onlyDue} onChange={e=>setOnlyDue(e.target.checked)}/> Uniquement les soldes positifs</label><div className="payroll-worker-grid">{workers.filter(w=>w.full_name.toLocaleLowerCase("fr").includes(search.toLocaleLowerCase("fr"))&&(!onlyDue||summarizeWorker(w.id,earnings,payments).due>0)).map(w => {
          const ws = summarizeWorker(w.id,earnings,payments)
          return <button type="button" key={w.id} disabled={busy||uncertain} className={selected===w.id?'chosen':''} onClick={()=>{setSelected(w.id);setAmount('');setNote('');clearRequest();window.scrollTo(0,0)}}>
            <span>{w.full_name}{!w.is_active?' (archivé)':''}</span>
            <strong className={ws.due<0?'payroll-negative':''}>{money(ws.due)}</strong><ChevronRight size={15}/>
          </button>
        })}</div>
      </section>}
      {selectedWorker&&<><section className="editor payroll-editor">
        <button type="button" className="ot-pay-back" disabled={busy||uncertain} onClick={()=>{setSelected('');setAmount('');setNote('');clearRequest();window.scrollTo(0,0)}}><ChevronLeft size={18}/> Tous les ouvriers</button><h3 className="ot-selected-worker">{selectedWorker.full_name}</h3>
        <div className="payroll-balance">
          <div><small>Gagné</small><strong>{money(stats.earned)}</strong></div>
          <div><small>Déjà versé</small><strong>{money(stats.paid)}</strong></div>
          <div><small>{stats.due<0?'Avance nette':'Reste à payer'}</small><strong className={stats.due<0?'payroll-negative':''}>{money(stats.due)}</strong></div>
        </div>
        {earnings.some(e=>e.worker_id===selected&&e.source==='residual')&&<p className="quiet">Dont kilos résiduels : {money(earnings.filter(e=>e.worker_id===selected&&e.source==='residual').reduce((s,e)=>s+e.amount_cents,0))}</p>}
        {uncertain&&<div className="muted-panel"><p>Versement à confirmer. Le bouton renvoie exactement le paiement initial, sans créer un nouveau paiement. Vérifie l’historique avant tout abandon.</p><button type="button" disabled={busy} onClick={()=>setAbandon(true)}>Abandonner et actualiser</button></div>}
        <form onSubmit={submit} className="payroll-form">
          <label htmlFor="pay-kind">Type de versement</label>
          <select id="pay-kind" disabled={busy||uncertain} value={kind} onChange={e=>{setKind(e.target.value as Exclude<PaymentKind,'reversal'>);clearRequest()}}>{kinds.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select>
          <label htmlFor="pay-amount">Montant versé (DH)</label>
          <div className="payroll-amount"><input id="pay-amount" disabled={busy||uncertain} inputMode="decimal" required value={amount} onChange={e=>{setAmount(e.target.value);clearRequest()}} placeholder="Ex. 150,00"/><button type="button" className="text-action" disabled={busy||uncertain||stats.due<=0} onClick={payFullBalance}>Solde entier</button></div>
          <label htmlFor="pay-note">Note facultative</label>
          <textarea id="pay-note" disabled={busy||uncertain} rows={2} maxLength={400} value={note} onChange={e=>{setNote(e.target.value);clearRequest()}} placeholder="Ex. versement en espèces"/>
          <button disabled={busy || (!uncertain&&(!inputCents || !selected))} formNoValidate={uncertain} type="submit" className="small-action payroll-save"><Banknote size={17}/> {uncertain?'Réessayer le même paiement':'Confirmer le paiement réel'}</button>
        </form>
        {kind==='final' && <p className="quiet"><ShieldAlert size={15}/> Le solde de départ est un type de paiement. Archive séparément l'ouvrier dans le registre après son départ.</p>}
      </section>
      <section className="payroll-history">
        <h3><BookOpenText size={18}/> Historique de {selectedWorker?.full_name}</h3>
        {workerPayments.length===0?<p className="quiet">Aucun versement enregistré pour cet ouvrier.</p>:
        <div className="payroll-list">{workerPayments.map(p=><div key={p.id} className="payroll-row">
          <div className="payroll-row-main"><strong>{paymentLabels[p.kind]}</strong><small>{p.payment_date}{p.note?' · '+p.note:''}</small>
            {alreadyReversed.has(p.id) && <small className="payroll-cancelled">Paiement annulé</small>}
          </div>
          <div className="payroll-row-right"><strong className={p.amount_cents<0?'payroll-negative':''}>{p.amount_cents<0?'− ':''}{money(Math.abs(p.amount_cents))}</strong>
            {p.kind!=='reversal'&&!alreadyReversed.has(p.id)&&<><button type="button" className="payroll-reverse" disabled={busy||uncertain} onClick={()=>setEdit(p)}>Modifier</button><button type="button" className="payroll-reverse" disabled={busy||uncertain} onClick={()=>setCancel(p)}><RotateCcw size={13}/> Annuler</button></>}
          </div>
        </div>)}</div>}
      </section></>}
      <details className="payroll-weekly ot-disclosure"><summary>Récapitulatif de la paie hebdomadaire</summary><h3>Paie hebdomadaire — {date}</h3><p>Versements enregistrés comme « Paie du mercredi » à cette date. La feuille A4 est disponible dans Bilans.</p><div className="payroll-weekly-total"><span>{dailyWeekly.length} versement(s)</span><strong>{money(paidWeekly)}</strong></div></details>
      <details className="ot-disclosure"><summary>Comprendre les soldes</summary><p className="quiet">Un solde négatif signifie qu’une avance reste à récupérer sur les gains futurs, ou qu’une correction des gains est nécessaire.</p></details>
    </>}
  </section>
}
