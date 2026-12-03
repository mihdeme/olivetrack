import {useEffect,useState} from 'react'
import {ArrowRight,ClipboardCheck,UsersRound,Wallet,Package,Printer,RefreshCw} from 'lucide-react'
import {listWorkers} from './phase2-data'
import {readPayroll} from './phase4-data'
import {money} from './phase3-data'
import {listLedger} from './phase5-data'
import {financeLines,financeTotals} from './finance'
import {getStockSummary,type StockSummary} from './stock-data'
import './home-dashboard.css'

type Summary={workers:number;active:number;finance:ReturnType<typeof financeTotals>;stock:StockSummary}
export function HomeEdition({onNavigate,onStock}:{onNavigate:(screen:'recolte'|'ouvriers'|'caisse'|'bilans',sub?:string)=>void;onStock:()=>void}){
 const [stats,setStats]=useState<Summary|null>(null)
 const [error,setError]=useState('')
 const [revision,setRevision]=useState(0)
 useEffect(()=>{
  let live=true
  setStats(null);setError('')
  async function load(){
   const [workers,payroll,ledger,stock]=await Promise.all([listWorkers(),readPayroll(),listLedger(),getStockSummary()])
   if(live)setStats({workers:workers.length,active:workers.filter(w=>w.is_active).length,finance:financeTotals(financeLines(ledger,payroll.payments),payroll.earnings),stock})
  }
  void load().catch(e=>{if(live)setError(e instanceof Error?e.message:'Chargement impossible')})
  return()=>{live=false}
 },[revision])
 const f=stats?.finance,s=stats?.stock
 const reliable=s?.enabled&&s.unknown_deliveries===0
 return <div className="field-home">
  <div className="field-home-intro home-intro"><div><h1>Campagne oléicole</h1><p className="ot-subtitle">Vue d’ensemble</p></div><button type="button" className="field-icon" aria-label="Actualiser les indicateurs" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={18}/></button></div>
  <div className="field-home-cta"><h2 className="ot-section-label">Actions rapides</h2>
   <button onClick={()=>onNavigate('recolte','pointage')}><span><ClipboardCheck size={19}/> Pointer l’équipe</span><ArrowRight size={18}/></button>
   <button onClick={()=>onNavigate('ouvriers','payroll')}><span><UsersRound size={19}/> Paie ou avance</span><ArrowRight size={18}/></button>
   <button onClick={()=>onNavigate('caisse','sale')}><span><Wallet size={19}/> Enregistrer une livraison</span><ArrowRight size={18}/></button>
   <button onClick={()=>onNavigate('recolte','gains')}><span><Package size={19}/> Saisir la récolte</span><ArrowRight size={18}/></button>
   <button className="ot-report-link" onClick={()=>onNavigate('bilans')}><span><Printer size={19}/> Bilans et rapports PDF</span><ArrowRight size={18}/></button>
  </div>
  {error?<div className="field-empty"><p className="data-error">{error}</p><button className="field-quiet-button" onClick={()=>setRevision(n=>n+1)}>Réessayer</button></div>:!stats||!f||!s?<div className="field-empty">Chargement des indicateurs…</div>:<>
   <section className="home-stock">
    <div className="home-stock-top"><span>STOCK D’OLIVES · AUJOURD’HUI</span><Package size={22}/></div>
    <strong>{reliable?s.remaining_sacks:'—'} <small>sacs disponibles</small></strong>
    {!reliable&&<p>Stock non confirmé : contrôle à activer ou livraisons à régulariser.</p>}
    <div className="home-stock-grid"><div><span>Récoltés</span><b>{s.harvested_sacks}</b></div><div><span>Livrés nets</span><b>{s.delivered_sacks}</b></div><div><span>Ajustements</span><b>{s.adjusted_sacks}</b></div></div>
    <button onClick={onStock}>Voir le stock <ArrowRight size={17}/></button>
   </section>
   <section className="home-finance ot-summary-finance">
    <div className="home-section-title"><span className="field-kicker">TRÉSORERIE</span><small>Toutes écritures enregistrées</small></div>
    <div className="home-flow"><span>Flux financier net</span><strong>{money(f.cashFlow)}</strong><small>Encaissements moins dépenses payées</small></div>
    <div className="home-fin-grid"><div><span>Total des ventes</span><strong>{money(f.sold)}</strong></div><div><span>Encaissements</span><strong>{money(f.received)}</strong></div><div><span>Dépenses payées</span><strong>{money(f.totalExpenses)}</strong></div><div><span>Reste à encaisser (net)</span><strong>{money(f.buyerBalance)}</strong></div></div>
    <div className="home-detail"><span>Paies et avances nettes</span><b>{money(f.workerPaid)}</b></div>
    <div className="home-detail"><span>Autres dépenses</span><b>{money(f.otherExpenses)}</b></div>
   </section>
   <section className="home-finance">
    <div className="home-section-title"><span className="field-kicker">ÉQUIPE & RÉSULTAT</span><small>{stats.active} actifs / {stats.workers} inscrits</small></div>
    <div className="home-fin-grid"><div><span>Salaires calculés</span><strong>{money(f.earned)}</strong></div><div><span>Reste à payer (net)</span><strong>{money(f.workerBalance)}</strong></div></div>
    <div className="home-flow"><span>Résultat estimé sur ventes</span><strong>{money(f.estimatedResult)}</strong><small>Ventes − gains acquis − autres dépenses. Stock invendu non valorisé.</small></div>
    <p className="field-home-note">Les soldes nets négatifs représentent des avances. Le résultat estimé n’est pas un bénéfice comptable complet ; le flux net n’est pas le solde physique de caisse.</p>
   </section>
  </>}

 </div>
}
