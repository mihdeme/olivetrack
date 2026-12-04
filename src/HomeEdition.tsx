import {useEffect,useState} from 'react'
import {ArrowDownLeft,ArrowUpRight,ChevronRight,UsersRound,Sprout,Package,Plus,RefreshCw} from 'lucide-react'
import {listWorkers,getDay,listAttendance} from './phase2-data'
import {readPayroll} from './phase4-data'
import {money,getHarvestForDay} from './phase3-data'
import {listIndividualCompensations} from './phase45-data'
import {listLedger} from './phase5-data'
import {financeLines,financeTotals} from './finance'
import {getStockSummary,getExtraProduction,type StockSummary} from './stock-data'
import {dayIndicators,localDay,dashboardMoney} from './home-model'

type Summary={workers:number;active:number;finance:ReturnType<typeof financeTotals>;stock:StockSummary;today:ReturnType<typeof dayIndicators>}
type Props={onNavigate:(screen:'recolte'|'ouvriers'|'caisse'|'bilans',sub?:string)=>void;onToday:(sub:'pointage'|'gains')=>void;onStock:()=>void;onQuick:()=>void}
export function HomeEdition({onNavigate,onToday,onStock,onQuick}:Props){
 const [stats,setStats]=useState<Summary|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0)
 const [date,setDate]=useState(localDay)
 useEffect(()=>{const sync=()=>setDate(localDay());window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync);const timer=window.setInterval(sync,60000);return()=>{window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);window.clearInterval(timer)}},[])
 useEffect(()=>{
  let live=true;setStats(null);setError('')
  async function load(){
   const [workers,payroll,ledger,stock,day]=await Promise.all([listWorkers(),readPayroll(),listLedger(),getStockSummary(),getDay(date)])
   const [attendance,harvest,individual,extra]=day?await Promise.all([listAttendance(day.id),getHarvestForDay(day.id),listIndividualCompensations(day.id),getExtraProduction(day.id)]):[[],{harvests:[],earnings:[]},[],null] as const
   if(live)setStats({workers:workers.length,active:workers.filter(w=>w.is_active).length,finance:financeTotals(financeLines(ledger,payroll.payments),payroll.earnings),stock,today:dayIndicators(workers,[...attendance],[...harvest.harvests],[...individual],extra?.sacks??0)})
  }
  void load().catch(e=>{if(live)setError(e instanceof Error?e.message:'Chargement impossible')})
  return()=>{live=false}
 },[date,revision])
 const f=stats?.finance,s=stats?.stock,today=stats?.today
 const reliable=s?.enabled&&s.unknown_deliveries===0
 const percent=today?.eligible?Math.round(today.present/today.eligible*100):0
 const refresh=()=>{setDate(localDay());setRevision(n=>n+1)}
 return <div className="ot-home">
  <header className="ot-home-intro"><div><p className="ot-eyebrow">{new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})}</p><h1>Ma campagne</h1></div><button type="button" className="ot-refresh" aria-label="Actualiser les indicateurs" onClick={refresh}><RefreshCw size={18}/></button></header>
  {error?<section className="ot-home-message" role="alert"><strong>Indicateurs indisponibles</strong><p>{error}</p><button onClick={refresh}>Réessayer</button></section>:null}
  {!stats&&!error&&<p className="ot-home-loading" role="status">Actualisation des indicateurs…</p>}
  <button type="button" className="ot-stock-card" onClick={onStock} aria-label="Voir le stock">
   <span className="ot-stock-heading"><span>Stock disponible</span><Package size={21} strokeWidth={1.7}/></span>
   <span className="ot-stock-main"><strong>{reliable?s.remaining_sacks:'—'}</strong><span>sacs disponibles</span></span>
   {s&&!reliable&&<span className="ot-stock-warning">Stock à régulariser</span>}
   <span className="ot-stock-stats"><span><span>Récoltés</span><b>{s?.harvested_sacks??'—'}</b></span><span><span>Livrés nets</span><b>{s?.delivered_sacks??'—'}</b></span><ChevronRight size={18}/></span>
   {s&&s.adjusted_sacks!==0&&<span className="ot-stock-adjust">Ajustements : {s.adjusted_sacks>0?'+':''}{s.adjusted_sacks} sacs</span>}
  </button>
  <div className="ot-home-balances">
   <button type="button" className="ot-balance-card" onClick={()=>onNavigate('caisse','receipt')}><ArrowDownLeft size={20} strokeWidth={1.8}/><span>{f&&f.buyerBalance<0?'Crédit acheteurs':'À encaisser (net)'}</span><strong>{f?dashboardMoney(Math.abs(f.buyerBalance)):'—'} <small>DH</small></strong></button>
   <button type="button" className="ot-balance-card" onClick={()=>onNavigate('ouvriers','payroll')}><UsersRound size={20} strokeWidth={1.8}/><span>{f&&f.workerBalance<0?'Avances nettes':'À payer (net)'}</span><strong>{f?dashboardMoney(Math.abs(f.workerBalance)):'—'} <small>DH</small></strong></button>
  </div>
  <section className="ot-today"><div className="ot-today-heading"><h2>Aujourd’hui</h2><span>État de la journée</span></div><div className="ot-today-card">
   <button type="button" className="ot-today-row" aria-label="Pointer l’équipe" onClick={()=>onToday('pointage')}><span className="ot-today-icon"><UsersRound size={21} strokeWidth={1.8}/></span><span className="ot-today-copy"><strong>Équipe présente</strong><span>{today?today.present+' ouvriers sur '+today.eligible:'—'}</span></span><ChevronRight size={18}/></button>
   <div className="ot-today-progress" aria-label="Progression du pointage" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:percent+'%'}}/></div>
   <button type="button" className="ot-today-row ot-harvest-row" aria-label="Saisir la récolte" onClick={()=>onToday('gains')}><span className="ot-today-icon"><Sprout size={22} strokeWidth={1.8}/></span><span className="ot-today-copy"><strong>Récolte du jour</strong><span>{today?today.sacks+' sacs enregistrés':'—'}</span></span><ChevronRight size={18}/></button>
  </div></section>
  <button type="button" className="ot-home-primary" onClick={onQuick}><Plus size={22}/> Nouvelle opération</button>
  <details className="ot-campaign-detail"><summary>Indicateurs de campagne <ChevronRight size={18}/></summary>
   {f&&stats&&s?<><dl>{[['Flux financier net',f.cashFlow],['Total des ventes',f.sold],['Encaissements',f.received],['Dépenses payées',f.totalExpenses],['Reste à encaisser (net)',f.buyerBalance],['Paies et avances nettes',f.workerPaid],['Autres dépenses',f.otherExpenses],['Salaires calculés',f.earned],['Reste à payer (net)',f.workerBalance],['Résultat estimé sur ventes',f.estimatedResult]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{money(Number(value))}</dd></div>)}</dl><p>{stats.active} ouvriers actifs sur {stats.workers} inscrits · Ajustements de stock : {s.adjusted_sacks} sacs.</p><p>Les soldes nets peuvent masquer des avances ou crédits individuels. Le flux net ne représente pas la caisse physique. Le résultat estimé ne valorise pas les stocks invendus.</p></>:<p>Indicateurs non disponibles.</p>}
  </details>
 </div>
}
