import type {Attendance,Worker} from './phase2-data'
import type {GroupHarvest} from './phase3-data'
import type {IndividualCompensation} from './phase45-data'

export function localDay(d=new Date()){
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export function dayIndicators(workers:Worker[],attendance:Attendance[],harvests:GroupHarvest[],individual:IndividualCompensation[],extra:number){
 const present=new Set(attendance.map(a=>a.worker_id))
 const eligible=new Set([...workers.filter(w=>w.is_active).map(w=>w.id),...present])
 return {present:present.size,eligible:eligible.size,sacks:harvests.reduce((n,h)=>n+h.sacks,0)+individual.filter(i=>i.mode==='individual_sacks').reduce((n,i)=>n+i.quantity,0)+extra}
}
export function dashboardMoney(cents:number){
 return (cents/100).toLocaleString('fr-FR',{minimumFractionDigits:cents%100===0?0:2,maximumFractionDigits:2})
}
