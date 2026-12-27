// OECD via FRED, Korean 3-month interbank rate, monthly annual percent.
// https://fred.stlouisfed.org/series/IR3TIB01KRM156N
import initial from './krw-rates.json' with {type:'json'};

const day=86400000;
const month=(time,offset=0)=>{
  const d=new Date(time);
  return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset,1)).toISOString().slice(0,7);
};
const key='krw-cash:IR3TIB01KRM156N:v1';

// Preserve historical vintages. Only append consecutive new observations.
export function extendRates(known,csv) {
  const lines=csv.trim().split(/\r?\n/);
  if(!/^(DATE|observation_date),IR3TIB01KRM156N$/.test(lines.shift()))throw Error('Invalid KRW rate source');
  const result={...known};
  let next=month(Date.parse(Object.keys(known).sort().at(-1)+'-01'),1);
  for(const line of lines){
    const [date,value]=line.split(',');
    if(date!==next+'-01')continue;
    if(!value?.trim()||!Number.isFinite(+value)||+value < -10||+value>100)break;
    result[next]=+value;
    next=month(Date.parse(date),1);
  }
  return result;
}

// Price at T includes all interest up to (but excluding) T, weekends included.
// Example: the October observation is applied from December 1 onwards.
export function krwCashRows(start,end,rates=initial){
  const rows=[];
  let balance=100;
  for(let t=Date.UTC(1991,2,1);t<end*1000;){
    const rate=rates[month(t,-2)];
    if(!Number.isFinite(rate))throw Error('KRW_CASH: missing monthly rate '+month(t,-2));
    const boundary=Math.min(Date.parse(month(t,1)+'-01'),end*1000);
    const factor=1+rate/36500;
    while(t<boundary){
      if(t>=start*1000){
        const date=new Date(t);
        if(date.getUTCDay()%6!==0)rows.push({date:date.toISOString().slice(0,10),
          open:balance,high:balance,low:balance,close:balance,raw_close:balance,volume:0,dividends:0});
      }
      balance*=factor;
      t+=day;
    }
  }
  if(!rows.length)throw Error('KRW_CASH: no observations in range');
  return rows;
}

export async function loadKrwCash(env,start,end,request=fetch){
  let rates=initial;
  const required=month(end*1000-1,-2);
  if(required>Object.keys(initial).at(-1)){
    const saved=await env.MARKET_DATA?.get(key);
    if(saved)rates={...JSON.parse(saved),...initial};
    if(!Object.hasOwn(rates,required)){
      const response=await request('https://fred.stlouisfed.org/graph/fredgraph.csv?id=IR3TIB01KRM156N',
        {signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error('KRW_CASH: FRED returned '+response.status);
      rates=extendRates(rates,await response.text());
      if(!Object.hasOwn(rates,required))throw Error('KRW_CASH: missing monthly rate '+required);
      await env.MARKET_DATA?.put(key,JSON.stringify(rates));
    }
  }
  return krwCashRows(start,end,rates);
}
