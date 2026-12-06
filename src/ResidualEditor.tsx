import {useState,useRef,type FormEvent} from 'react'
import {ModalSheet} from './ModalSheet'
import {ActionDialog} from './ActionDialog'
import {useMutationGuard} from './mutation-guard'
import {money,parseRateCents} from './phase3-data'
import {parseGrams,residualAmount,kgLabel} from './residual-model'
import {saveResidual,type ResidualContribution,type ResidualInput} from './residual-data'
export type ResidualTarget={dayId:string;groupId:string|null;workerId:string|null;name:string;rate:number;members:number;existing?:ResidualContribution}
export function ResidualEditor({target,onClose,onSaved}:{target:ResidualTarget;onClose:()=>void;onSaved:()=>Promise<void>}){
 const old=target.existing
 const [kg,setKg]=useState(String((old?.weight_grams??0)/1000))
 const [reference,setReference]=useState(String((old?.reference_grams??80000)/1000))
 const [rate,setRate]=useState(String((old?.rate_cents??target.rate)/100))
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState(false),[uncertain,setUncertain]=useState(false),[abandon,setAbandon]=useState(false)
 const payload=useRef<ResidualInput|null>(null)
 useMutationGuard(busy||uncertain)
 const grams=parseGrams(kg),ref=parseGrams(reference,1000000),cents=parseRateCents(rate)
 const valid=grams!==null&&ref!==null&&ref>=1000&&cents!==null&&cents>=1&&cents<=1000000&&(grams===0||target.members>0)
 const amount=valid?residualAmount(grams!,ref!,cents!):0
 const changed=grams!==(old?.weight_grams??0)||(grams!==0&&(ref!==(old?.reference_grams??80000)||cents!==(old?.rate_cents??target.rate)))
 async function save(){
  if(busy||!valid)return
  const input=payload.current??{dayId:target.dayId,groupId:target.groupId,workerId:target.workerId,grams:grams!,reference:ref!,rate:cents!,revision:old?.revision??0,requestId:crypto.randomUUID()}
  payload.current=input;setBusy(true);setError('')
  try{await saveResidual(input);payload.current=null;setUncertain(false);onClose();await onSaved()}catch(e){setError(e instanceof Error?e.message:'Enregistrement impossible');setUncertain(true);throw e}finally{setBusy(false)}
 }
 function submit(e:FormEvent){e.preventDefault();if(valid&&!busy&&(changed||uncertain))setConfirm(true)}
 return <ModalSheet title="Kilos résiduels" subtitle={target.name} busy={busy||uncertain||confirm} onClose={onClose}>
  <form className="field-sheet-form ot-residual-form" onSubmit={submit}>
   <p className="quiet">Complément de rémunération uniquement. Les sacs physiques sont comptés séparément.</p>
   <label>Kilos résiduels (kg)<input inputMode="decimal" value={kg} onChange={e=>setKg(e.target.value)} disabled={busy||uncertain}/></label>
   <div className="ot-residual-fields"><label>Référence sac (kg)<input inputMode="decimal" value={reference} onChange={e=>setReference(e.target.value)} disabled={busy||uncertain}/></label><label>Tarif / sac (DH)<input inputMode="decimal" value={rate} onChange={e=>setRate(e.target.value)} disabled={busy||uncertain}/></label></div>
   <div className="field-sheet-preview"><span>Gain supplémentaire</span><strong>{valid?money(amount):'—'}</strong></div>
   {target.members>1&&valid&&<p className="quiet">Réparti au centime entre {target.members} ouvriers · environ {money(Math.floor(amount/target.members))} chacun.</p>}
   {old&&<p className="quiet">Enregistré : {kgLabel(old.weight_grams)} · {money(old.amount_cents)}. Les paiements déjà effectués ne changent pas.</p>}
   {error&&<p className="data-error" role="alert">{error}</p>}
   {uncertain&&<><p>Réessaie la même écriture ou actualise avant toute nouvelle saisie.</p><button type="button" className="field-quiet-button" disabled={busy} onClick={()=>setAbandon(true)}>Abandonner et actualiser</button></>}
   <button className="field-primary" disabled={!valid||busy||(!changed&&!uncertain)}>{uncertain?'Réessayer le même surplus':grams===0&&old?'Annuler le surplus':'Enregistrer le surplus'}</button>
  </form>
  {confirm&&<ActionDialog title={grams===0?'Annuler les kilos résiduels':'Confirmer les kilos résiduels'} detail={target.name+' · '+kgLabel(grams??0)+' · '+money(amount)+'. Aucun mouvement de stock ni paiement réel.'} danger={grams===0} onClose={()=>setConfirm(false)} onConfirm={save}/>}
  {abandon&&<ActionDialog title="Actualiser le surplus" detail="La tentative a peut-être été enregistrée. Vérifie la contribution actualisée avant de recommencer." onClose={()=>setAbandon(false)} onConfirm={async()=>{payload.current=null;setUncertain(false);onClose();await onSaved()}}/>}
 </ModalSheet>
}
