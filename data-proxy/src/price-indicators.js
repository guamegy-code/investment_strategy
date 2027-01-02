// Compile nested price-series calls into a shared graph. Only the final value
// of each expression participates in warm-up; intermediate nodes may be sparse.
export function compileSeries(def){
  const nodes=[],ids=new Map(),outputs=new Set();
  const call=/\b(lag|sma_gap|percentile_rank|bars_since_low|peak_before_low|sma|ema|std|rms|highest|lowest|log_return|returns|roc)\(\s*([A-Z][A-Z0-9_]*)\.([a-z][\w]*)(?:\s*,\s*(\d+|parameters\.\w+))?(?:\s*,\s*(-?\d+(?:\.\d+)?))?\s*\)/g;
  function compile(text){
    if(typeof text!=='string'||!text.includes('('))return text;
    let prev;
    do{
      prev=text;
      text=text.replace(call,(_,fn,symbol,input,period,fallback)=>{
        const unary=fn==='log_return'||fn==='returns';
        const length=unary?1:Number(period?.startsWith('parameters.')?def.parameters?.[period.slice(11)]:period);
        if(!Number.isInteger(length)||length<1||length>10000||(unary&&period)||(fn==='std'&&length<2))
          throw Error('Invalid period in '+_);
        const id=JSON.stringify([fn,symbol,input,length,fallback]);
        if(!ids.has(id)){
          const key='series'+nodes.length;
          nodes.push({fn,symbol,input,length,key,fallback:fallback===undefined?NaN:Number(fallback)});
          ids.set(id,key);
        }
        return symbol+'.'+ids.get(id);
      });
    }while(prev!==text);
    for(const m of text.matchAll(/\b[A-Z][A-Z0-9_]*\.(series\d+)\b/g))outputs.add(m[1]);
    return text;
  }
  const walk=v=>Array.isArray(v)?v.map(walk):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)])):compile(v);
  const compiled={...def};
  for(const key of ['variables','state','target','rebalance','execution'])if(def[key])compiled[key]=walk(def[key]);
  return {compiled,nodes,outputs};
}

export function preparePriceIndicators(data,tickers,fields,after='',memory={},def={}){
  const {nodes,outputs}=compileSeries(def);
  const aliases={},enriched={...data};
  const mean=xs=>xs.reduce((s,v)=>s+v,0)/xs.length;
  function update(node,state,value){
    const {fn,length:n,fallback}=node;
    if(!Number.isFinite(value)){state.buf=[];delete state.ema;return fallback;}
    if(fn==='ema'){
      const alpha=2/(n+1);
      return state.ema=state.ema==null?value:state.ema*(1-alpha)+value*alpha;
    }
    const a=state.buf??=[];
    a.push(value);
    if(['lag','returns','log_return','roc'].includes(fn)){
      if(a.length<=n)return fallback;
      const prior=a.shift();
      if(fn==='lag')return prior;
      if(!prior)return fallback;
      return fn==='log_return'?Math.log(value/prior):value/prior-1;
    }
    if(fn==='percentile_rank'){
      if(a.length<=n)return fallback;
      let count=0;
      for(let i=0;i<n;i++)if(a[i]<=value)count++;
      a.shift();
      return 100*count/n;
    }
    if(a.length>n)a.shift();
    if(a.length<n)return fallback;
    if(fn==='sma_gap'){
      const sum=a.reduce((s,x)=>s+x,0);
      return sum?value*n/sum-1:fallback;
    }
    if(fn==='peak_before_low'||fn==='bars_since_low'){
      const low=a.lastIndexOf(Math.min(...a));
      return fn==='bars_since_low'?n-1-low:Math.max(...a.slice(0,low+1));
    }
    if(fn==='highest')return Math.max(...a);
    if(fn==='lowest')return Math.min(...a);
    if(fn==='sma')return mean(a);
    if(fn==='rms')return Math.sqrt(mean(a.map(x=>x*x)));
    const m=mean(a);
    return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(n-1));
  }
  let last;
  for(const ticker of tickers){
    const alias=ticker.replace(/^\^/,'');
    if(alias!==ticker&&fields[alias]){
      if(tickers.includes(alias))throw Error('Ambiguous market symbol '+alias);
      aliases[ticker]=alias;
      fields[ticker]=fields[alias];
      delete fields[alias];
    }
    const plan=nodes.filter(node=>node.symbol===alias);
    if(!plan.length)continue;
    if(last===undefined){
      const dates=tickers.map(t=>new Set(data[t].map(r=>r.Date)));
      last=data[tickers[0]].findLast(r=>dates.every(ds=>ds.has(r.Date)))?.Date||'';
    }
    const windows=memory.windows??={};
    if(after&&!windows[ticker])throw Error('Missing series history. Rebuild strategy snapshot.');
    const states=windows[ticker]??={};
    const signature=JSON.stringify(plan);
    if(after&&states.signature!==signature)throw Error('Series parameters changed. Rebuild strategy snapshot.');
    states.signature=signature;
    for(const node of plan)if(outputs.has(node.key))(fields[ticker]??=new Set()).add(node.key);
    enriched[ticker]=[];
    for(const row of data[ticker]){
      if(row.Date<=after||row.Date>last)continue;
      if(!(Number(row.Close)>0))throw Error('Invalid close for '+ticker+' on '+row.Date);
      const values=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.toLowerCase(),Number(v)]));
      const out={...row};
      for(const node of plan){
        const v=update(node,states[node.key]??={},values[node.input]);
        values[node.key]=v;
        if(outputs.has(node.key))out[node.key]=v;
      }
      for(const item of def.notifications?.market||[]){
        if(item.ticker!==ticker)continue;
        const k=item.field;
        if(!/^roc\d+$|^drawdown\d+$/.test(k))continue;
        const length=Number(k.match(/\d+/)[0]),roc=k.startsWith('roc');
        const v=update({fn:roc?'roc':'highest',length,fallback:NaN},states[k]??={},values.close);
        out[k]=roc?100*v:values.close/v-1;
      }
      enriched[ticker].push(out);
    }
  }
  function attach(rows,marketRow,observations){
    const inputs=Object.keys(fields);
    const single=inputs.length===1&&(observations?.includes(inputs[0])||aliases[inputs[0]])&&enriched[inputs[0]]!==data[inputs[0]]?inputs[0]:null;
    let j=0;
    for(const row of rows){
      for(const [ticker,alias] of Object.entries(aliases))row.market[alias]=row.market[ticker];
      if(!single)continue;
      const series=enriched[single];
      while(j<series.length&&series[j].Date<row.date){
        const prior=series[j++],values=marketRow(prior);
        if([...fields[single]].every(k=>Number.isFinite(values[k])))
          (row.warmup??=[]).push({date:prior.Date,market:{signalOnly:true,[single]:values,[aliases[single]||single]:values}});
      }
      if(series[j]?.Date===row.date)j++;
    }
    return rows;
  }
  return {data:enriched,attach};
}
