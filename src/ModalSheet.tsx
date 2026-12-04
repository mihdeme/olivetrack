import {useEffect,useRef,type ReactNode} from 'react'
import {X} from 'lucide-react'

/** Native modal: focus containment, inert background, Escape handling, consistent close action. */
export function ModalSheet({title,accessibleName,subtitle,busy=false,onClose,children,className=''}:{
 title:string;accessibleName?:string;subtitle?:string;busy?:boolean;onClose:()=>void;children:ReactNode;className?:string
}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close()}},[])
 return <dialog ref={ref} className={'v2-dialog ot-modal '+className} aria-label={accessibleName??title} onCancel={e=>{e.preventDefault();e.stopPropagation();if(!busy)onClose()}} onClick={e=>e.stopPropagation()}>
  <header className="ot-modal-header"><div>{subtitle&&<p className="ot-modal-subtitle">{subtitle}</p>}<h2>{title}</h2></div><button type="button" disabled={busy} aria-label="Fermer" onClick={onClose}><X size={20}/></button></header>
  {children}
 </dialog>
}
