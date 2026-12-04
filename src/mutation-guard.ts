import {useLayoutEffect,useRef} from 'react'
const pending=new Set<symbol>()
/** Keep the mounted retry payload until acknowledged or explicitly abandoned. */
export function useMutationGuard(blocked:boolean){
 const id=useRef(Symbol())
 useLayoutEffect(()=>{const key=id.current;if(blocked)pending.add(key);else pending.delete(key);return()=>{pending.delete(key)}},[blocked])
}
export function mutationBlocked(){return pending.size>0}
export function allowNavigation(){
 if(!mutationBlocked())return true
 window.dispatchEvent(new Event('ot-navigation-blocked'))
 return false
}
