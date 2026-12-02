import type {StockMovement} from './stock-data'

export function stockReport(movements:StockMovement[],start:string,end:string){
 const opening=movements.filter(m=>m.movement_date<start).reduce((n,m)=>n+m.delta_sacks,0)
 const days=new Map<string,{date:string;harvested:number;delivered:number;adjustments:number}>()
 for(const m of movements){
  if(m.movement_date<start||m.movement_date>end)continue
  const d=days.get(m.movement_date)??{date:m.movement_date,harvested:0,delivered:0,adjustments:0}
  if(m.source==='sale'||m.source==='sale_reversal')d.delivered-=m.delta_sacks
  else if(m.source==='adjustment')d.adjustments+=m.delta_sacks
  else d.harvested+=m.delta_sacks
  days.set(d.date,d)
 }
 let balance=opening,harvested=0,delivered=0,adjustments=0
 const rows=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(d=>{
  harvested+=d.harvested;delivered+=d.delivered;adjustments+=d.adjustments
  balance+=d.harvested-d.delivered+d.adjustments
  return {...d,closing:balance}
 })
 return {opening,harvested,delivered,adjustments,closing:balance,rows}
}
