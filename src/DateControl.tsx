import {CalendarDays} from 'lucide-react'

/** Visible date is independent of native iOS intrinsic sizing. The real input remains interactive. */
export function DateControl({value,onChange,label,id,required=false,disabled=false,min,max}:{value:string;onChange:(value:string)=>void;label:string;id?:string;required?:boolean;disabled?:boolean;min?:string;max?:string}){
 const formatted=value?new Date(value+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}):'Choisir une date'
 return <span className={'ot-date-control'+(value?'':' ot-date-placeholder')}>
  <CalendarDays size={17} aria-hidden="true"/>
  <span className="ot-date-value" aria-hidden="true">{formatted}</span>
  <input id={id} aria-label={label} type="date" value={value} required={required} disabled={disabled} min={min} max={max} onChange={e=>onChange(e.target.value)}/>
 </span>
}
