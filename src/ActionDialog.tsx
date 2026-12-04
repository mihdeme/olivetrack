import {ModalSheet} from './ModalSheet'
import {useState,type FormEvent} from 'react'
export function ActionDialog({title,detail,reason=false,danger=false,onClose,onConfirm}:{title:string;detail:string;reason?:boolean;danger?:boolean;onClose:()=>void;onConfirm:(note:string)=>Promise<void>}){
 const [note,setNote]=useState('Erreur de saisie'),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(e:FormEvent){e.preventDefault();if(busy||(reason&&!note.trim()))return;setBusy(true);setError('');try{await onConfirm(note.trim());onClose()}catch(e){setError(e instanceof Error?e.message:'Opération impossible.')}finally{setBusy(false)}}
 return <ModalSheet title={title} busy={busy} onClose={onClose}><form className="field-sheet-form" onSubmit={submit}><p>{detail}</p>{reason&&<label>Motif<input required maxLength={400} disabled={busy} value={note} onChange={e=>setNote(e.target.value)}/></label>}{error&&<p className="data-error" role="alert">{error}</p>}<button type="submit" className={'field-primary'+(danger?' v2-danger':'')} disabled={busy||(reason&&!note.trim())}>{busy?'Enregistrement…':'Confirmer'}</button><button type="button" className="field-quiet-button" disabled={busy} onClick={onClose}>Retour</button></form></ModalSheet>
}
