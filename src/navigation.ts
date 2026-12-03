export type Screen='accueil'|'recolte'|'ouvriers'|'caisse'|'bilans'
export type Route={screen:Screen;sub?:string}
const routes:Record<Screen,string[]>={accueil:[],recolte:['pointage','groupes','gains','stock'],ouvriers:['register','payroll','new'],caisse:['sale','receipt','expense','ledger'],bilans:[]}
export function parseRoute(hash:string):Route{const [screen,sub]=hash.replace(/^#\/?/,'').split('/');if(!Object.hasOwn(routes,screen))return {screen:'accueil'};const key=screen as Screen;return {screen:key,sub:routes[key].includes(sub)?sub:undefined}}
export function readRoute(){return parseRoute(window.location.hash)}
export function routeHash(route:Route){return '#/'+route.screen+(route.sub&&routes[route.screen].includes(route.sub)?'/'+route.sub:'')}
