export function parseGrams(raw:string,max=100000000):number|null{
 const v=raw.trim().replace(',','.')
 if(!/^\d{1,6}(?:\.\d{1,3})?$/.test(v))return null
 const [whole,fraction='']=v.split('.')
 const n=Number(whole)*1000+Number(fraction.padEnd(3,'0'))
 return Number.isSafeInteger(n)&&n>=0&&n<=max?n:null
}
export function residualAmount(grams:number,reference:number,rate:number):number{
 if(!Number.isSafeInteger(grams)||grams<0||grams>100000000||!Number.isSafeInteger(reference)||reference<1000||reference>1000000||!Number.isSafeInteger(rate)||rate<1||rate>1000000)throw Error('Quantité ou tarif invalide')
 return Math.floor((grams*rate+Math.floor(reference/2))/reference)
}
export const kgLabel=(grams:number)=>(grams/1000).toLocaleString('fr-FR',{maximumFractionDigits:3})+' kg'
