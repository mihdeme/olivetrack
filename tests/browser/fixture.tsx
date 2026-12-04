// Test-only Vite entry. The production build has only root index.html as entry.
import {createRoot} from 'react-dom/client'
import type {User} from '@supabase/supabase-js'
import {App,Workspace} from '../../src/App'
import '../../src/styles.css'
import '../../src/v2.css'
import '../../src/design-v21.css'
import '../../src/design-field.css'
import '../../src/design-finance.css'
import '../../src/design-reports.css'
const user={id:'fixture-owner',email:'fixture@example.invalid'} as User
createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).has('auth')?<App/>:<Workspace user={user} onLogout={()=>{}}/>)
