import {allowNavigation,mutationBlocked} from './mutation-guard'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { LayoutDashboard, Sprout, Users, Wallet, Printer, LogOut, ShieldCheck, LockKeyhole, ArrowRight, LoaderCircle, Leaf, AlertCircle, Settings, Plus } from 'lucide-react'
import { configured, supabase, ownerUserId } from './supabase'
import { WorkerRegister } from './Phase2'
import { FieldDay } from './FieldDay'
import { HomeEdition } from './HomeEdition'
import { Phase5 } from './Phase5'
import { Reports } from './Reports'
import './field-edition.css'
import './mobile-overflow.css'
import {readRoute,routeHash,type Route} from './navigation'
import {QuickActions} from './QuickActions'
import {ModalSheet} from './ModalSheet'
import {localDay} from './home-model'

type Screen = 'accueil' | 'recolte' | 'ouvriers' | 'caisse' | 'bilans'
const tabs: { id: Screen; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'accueil', label: 'Accueil', icon: LayoutDashboard },
  { id: 'recolte', label: 'Récolte', icon: Sprout },
  { id: 'ouvriers', label: 'Ouvriers', icon: Users },
  { id: 'caisse', label: 'Caisse', icon: Wallet },
  { id: 'bilans', label: 'Bilans', icon: Printer },
]
const descriptions: Record<Screen, { heading: string; description: string }> = {
  accueil: { heading: 'Vue d’ensemble', description: 'Retrouve ici les indicateurs essentiels de la campagne.' },
  recolte: { heading: 'Carnet de récolte', description: 'Pointage, groupes et rémunérations : toute la journée en un endroit.' },
  ouvriers: { heading: 'Les ouvriers', description: 'Ton équipe, ses fiches et les règlements en quelques gestes.' },
  caisse: { heading: 'Caisse & ventes', description: 'Livraisons, encaissements réels, dépenses et soldes des acheteurs.' },
  bilans: { heading: 'Rapports & impressions', description: 'Rapports A4 de récolte, paie, ventes et finances, prêts pour le PDF.' },
}

function Brand() {
  return <div className="brand"><span className="brand-mark"><Leaf size={24} strokeWidth={2.3} /></span><span><strong>OliveTrack</strong><small>Gestion de campagne oléicole</small></span></div>
}

function SignIn({ onLogin }: { onLogin: (u: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setPending(true); setError('')
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (authError) {
        const errorCode = authError.code ?? 'unknown'
        const httpStatus = authError.status ?? 'unknown'
        const providerMessage = authError.message || 'Aucun détail fourni'
        // Show the provider's machine-readable diagnostic without exposing passwords or session tokens.
        setError(`Échec de connexion (HTTP ${httpStatus}, code ${errorCode}) : ${providerMessage}. ${httpStatus === 0 ? 'La requête réseau vers Supabase a échoué : vérifie la connexion au service, et non ton mot de passe.' : ''}`)
        return
      }
      if (!data.user) { setError('Connexion sans utilisateur retourné. Réessaie.'); return }
      if (!ownerUserId || data.user.id !== ownerUserId) {
        await supabase.auth.signOut()
        setError('Ce compte n’est pas autorisé à accéder à OliveTrack.')
        return
      }
      onLogin(data.user)
    } catch {
      setError('Impossible de joindre Supabase. Vérifie ta connexion et réessaie.')
    } finally {
      setPending(false)
    }
  }
  return <main className="auth-screen">
    <div className="auth-top"><Brand /><span className="tag"><ShieldCheck size={14} /> Accès privé</span></div>
    <section className="auth-card">
      <div className="auth-icon"><LockKeyhole size={25} /></div>
      <h1>Bienvenue sur OliveTrack</h1>
      <p>Connecte-toi pour accéder à ton espace de gestion.</p>
      <form onSubmit={submit}>
        <label htmlFor="email">Adresse e-mail</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="adresse@exemple.com" />
        <label htmlFor="password">Mot de passe</label>
        <input id="password" type="password" autoComplete="current-password" minLength={6} required value={password} onChange={e => setPassword(e.target.value)} placeholder="Ton mot de passe" />
        {error && <p className="form-error" role="alert"><AlertCircle size={16} />{error}</p>}
        <button className="primary-button" disabled={pending} type="submit">{pending ? <LoaderCircle size={18} className="spin" /> : <ArrowRight size={18} />} Se connecter</button>
      </form>
      <div className="footnote">Pas d’inscription publique depuis l’application.</div>
    </section>
  </main>
}

export function Workspace({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [route,setRoute]=useState<Route>(readRoute)
  const [quick,setQuick]=useState(false)
  const [settings,setSettings]=useState(false)
  const [navNotice,setNavNotice]=useState(false)
  const currentRoute=useRef(route)
  useEffect(()=>{const change=()=>{const next=readRoute();if(routeHash(next)===routeHash(currentRoute.current))return;if(!allowNavigation()){history.replaceState(null,'',routeHash(currentRoute.current));return}currentRoute.current=next;setRoute(next);setQuick(false);setSettings(false)};const blocked=()=>{setNavNotice(true);window.scrollTo(0,0)};const unload=(e:BeforeUnloadEvent)=>{if(mutationBlocked()){e.preventDefault();e.returnValue=''}};window.addEventListener('hashchange',change);window.addEventListener('ot-navigation-blocked',blocked);window.addEventListener('beforeunload',unload);return()=>{window.removeEventListener('hashchange',change);window.removeEventListener('ot-navigation-blocked',blocked);window.removeEventListener('beforeunload',unload)}},[])
  const navigate=(screen:Screen,sub?:string)=>{if(!allowNavigation())return;const next={screen,sub};const hash=routeHash(next);currentRoute.current=next;if(window.location.hash!==hash)window.location.hash=hash;setRoute(next);setQuick(false);setSettings(false);setNavNotice(false);window.scrollTo(0,0)}
  const navigateToday=(sub:'pointage'|'gains')=>{if(!allowNavigation())return;try{sessionStorage.setItem('ot-day',localDay())}catch{/* optional */}navigate('recolte',sub)}
  const screen=route.screen
  const current = descriptions[screen]
  return <div className="app-shell v2 v21" data-screen={screen}>
    <header className="topbar"><Brand /><div className="ot-header-actions">{screen!=='accueil'&&<button type="button" className="ot-shell-icon" aria-label="Nouvelle opération" onClick={()=>{if(allowNavigation())setQuick(true)}}><Plus size={22}/></button>}<button type="button" className="ot-shell-icon ot-settings" aria-label="Paramètres" onClick={()=>{if(allowNavigation())setSettings(true)}}><Settings size={20} strokeWidth={1.8}/></button></div></header>
    <main className="content">{navNotice&&<div className="ot-nav-notice" role="alert"><span>Une opération reste à confirmer. Termine-la ou vérifie son historique avant de changer d’écran.</span><button type="button" onClick={()=>setNavNotice(false)}>Fermer</button></div>}
      
      {screen!=='accueil'&&<h1>{screen==='recolte'?'Récolte':screen==='ouvriers'?'Ouvriers':screen==='caisse'?'Caisse':screen==='bilans'?'Bilans':current.heading}</h1>}
      
      {screen === 'accueil' && <HomeEdition onNavigate={navigate} onToday={navigateToday} onStock={()=>navigate('recolte','stock')} onQuick={()=>setQuick(true)}/>}
      {screen === 'ouvriers' && <WorkerRegister key={routeHash(route)} initialView={route.sub==='payroll'?'payroll':'register'} startNew={route.sub==='new'}/>}
      {screen === 'recolte' && <FieldDay key={routeHash(route)} initialTab={route.sub==='stock'||route.sub==='groupes'||route.sub==='gains'?route.sub:'pointage'}/>}
      {screen === 'caisse' && <Phase5 key={routeHash(route)} initialSection={route.sub==='sale'||route.sub==='receipt'||route.sub==='expense'?route.sub:'ledger'}/>}
      {screen === 'bilans' && <Reports/>}
    </main>
    {settings&&<ModalSheet title="Paramètres" onClose={()=>setSettings(false)}><div className="ot-account"><span>Compte connecté</span><strong>{user.email}</strong></div><button type="button" className="v2-action" onClick={()=>{setSettings(false);navigate('bilans')}}><Printer size={20}/> Bilans et sauvegarde</button><button type="button" className="v2-action" onClick={()=>{if(allowNavigation()){setSettings(false);onLogout()}}}><LogOut size={20}/> Se déconnecter</button><p className="ot-version">OliveTrack · V2.1</p></ModalSheet>}
    {quick&&<QuickActions onClose={()=>setQuick(false)} onChoose={(target,sub)=>{if(target==='recolte'&&(sub==='pointage'||sub==='gains')&&screen==='accueil')navigateToday(sub);else navigate(target,sub)}}/>}
    <nav className="bottom-nav" aria-label="Navigation principale">{tabs.map(tab => { const Icon=tab.icon; return <button key={tab.id} onClick={() => navigate(tab.id)} aria-current={screen === tab.id ? 'page' : undefined} className={screen === tab.id ? 'active' : ''}><Icon size={21}/><span>{tab.label}</span></button> })}</nav>
  </div>
}

export function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState('')
  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    let alive = true
    let generation=0
    let timer:ReturnType<typeof setTimeout>|undefined
    // getUser performs server-side verification rather than trusting cached session data.
    const verify=async()=>{
      const version=++generation
      try{
        const {data,error}=await supabase!.auth.getUser()
        if(!alive||version!==generation)return
        const missing=error?.name==='AuthSessionMissingError'||error?.code==='session_not_found'||/session missing/i.test(error?.message??'')
        setSessionError(error&&!missing?'Vérification de session indisponible. Réessaie plus tard.':'')
        setUser(data.user?.id === ownerUserId ? data.user : null)
      }catch{if(alive&&version===generation){setUser(null);setSessionError('Impossible de contacter le service de connexion.')}}
      finally{if(alive&&version===generation)setLoading(false)}
    }
    const {data:subscription}=supabase.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT'){generation++;clearTimeout(timer);setUser(null);setLoading(false);setSessionError('')}
      // Supabase holds an auth lock inside this callback. Never call its API synchronously here.
      if(event==='INITIAL_SESSION'||event==='SIGNED_IN'||event==='TOKEN_REFRESHED'||event==='USER_UPDATED'){
        clearTimeout(timer);timer=setTimeout(()=>{if(alive)void verify()},0)
      }
    })
    return()=>{alive=false;generation++;clearTimeout(timer);subscription.subscription.unsubscribe()}
  }, [])
  async function logout() { try{const result=await supabase?.auth.signOut({scope:'local'});setUser(null);if(result?.error)setSessionError('Déconnexion non confirmée. Vérifie ta connexion puis réessaie.')}catch{setUser(null);setSessionError('Déconnexion non confirmée. Vérifie ta connexion puis réessaie.')} }
  if (!configured || !ownerUserId) return <main className="setup-screen"><Brand/><div className="setup-card"><h1>Configuration requise</h1><p>Les paramètres publics de connexion Supabase doivent être fournis au moment du déploiement.</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_PUBLISHABLE_KEY</code><code>VITE_OWNER_USER_ID</code></div></main>
  if (loading) return <main className="loading-screen"><Leaf size={36}/><p>Vérification de la session…</p></main>
  if (sessionError) return <main className="setup-screen"><Brand/><div className="setup-card"><h1>Connexion indisponible</h1><p>{sessionError}</p><button className="primary-button" onClick={() => window.location.reload()}>Réessayer</button></div></main>
  return user ? <Workspace user={user} onLogout={logout}/> : <SignIn onLogin={setUser}/>
}
