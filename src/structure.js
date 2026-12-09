const day=86400, week=7*day;
const periodStart=(time,size)=>Math.floor((time-(size===week?4*day:0))/size)*size+(size===week?4*day:0);
export const layers=['pivots','breaks','sweeps','equal','gaps','blocks','prior'];
export const layerNames={pivots:'Swing pivots',breaks:'BOS / CHoCH',sweeps:'Liquidity sweeps',equal:'Equal highs / lows',gaps:'Fair value gaps',blocks:'Order blocks',prior:'Prior UTC levels'};

function previousRange(bars,step,seconds,asOf){
  if (step>seconds||seconds%step||!asOf) return null;
  const end=periodStart(asOf,seconds), start=end-seconds;
  const items=bars.filter(x=>x.time>=start&&x.time<end&&x.final);
  if(items.length!==seconds/step||items.some((x,i)=>x.time!==start+i*step)) return null;
  return {high:Math.max(...items.map(x=>x.high)),low:Math.min(...items.map(x=>x.low)),time:end};
}

export function completedPrior(bars,minutes,asOf){
  const prior=[];
  for(const [span,upper,lower] of [[day,'PDH','PDL'],[week,'PWH','PWL']]){
    const x=previousRange(bars,minutes*60,span,asOf);
    if(x)prior.push({type:'prior',label:upper,price:x.high,time:x.time},{type:'prior',label:lower,price:x.low,time:x.time});
  }
  return prior;
}
export function analyzeStructure(bars,minutes) {
  const step=minutes*60, events=[], zones=[], best={high:null,low:null}, lastPivot={high:null,low:null};
  let trend='', segment=0;
  const event=(type,label,bar,price,side,originTime)=>events.push({type,label,time:bar.time,confirmedAt:bar.time+step,price,side,originTime});
  for (let i=0;i<bars.length;i++){
    const bar=bars[i],prev=bars[i-1];
    if(prev&&(!prev.final||bar.time-prev.time!==step)){
      segment=i;
      best.high=best.low=lastPivot.high=lastPivot.low=null;
      trend='';
      for(const z of zones) if(!z.closedAt) z.closedAt=bar.time;
    }
    if(!bar.final) continue;
    for(const z of zones) if(!z.closedAt&&bar.time>z.time){
      const ended=z.type==='gaps'?(z.side==='up'?bar.low<=z.low:bar.high>=z.high):(z.side==='up'?bar.close<z.low:bar.close>z.high);
      if(ended) z.closedAt=bar.time;
    }
    // Use only swings known before the current close. Confirm new swings below.
    for(const k of ['high','low']){
      const p=best[k], up=k==='high', side=up?'up':'down';
      if(!p||p.broken)continue;
      if(up?bar.close>p.price:bar.close<p.price){
        event('breaks',trend&&trend!==side?'CHoCH':'BOS',bar,p.price,side,p.time);
        p.broken=true;trend=side;
        const origin=bars.slice(Math.max(segment,i-4),i).reverse().find(x=>up?x.close<x.open:x.close>x.open);
        if(origin) zones.push({type:'blocks',label:up?'Bullish OB':'Bearish OB',side,high:origin.high,low:origin.low,originTime:origin.time,time:bar.time,confirmedAt:bar.time+step});
      }else if(!p.swept&&(up?bar.high>p.price&&bar.close<p.price:bar.low<p.price&&bar.close>p.price)){
        p.swept=true;
        event('sweeps',up?'High sweep':'Low sweep',bar,p.price,up?'down':'up',p.time);
      }
    }
    if(i-segment>=2){
      const a=bars[i-2];
      if(bar.low>a.high)zones.push({type:'gaps',label:'Bullish FVG',side:'up',low:a.high,high:bar.low,originTime:a.time,time:bar.time,confirmedAt:bar.time+step});
      if(bar.high<a.low)zones.push({type:'gaps',label:'Bearish FVG',side:'down',low:bar.high,high:a.low,originTime:a.time,time:bar.time,confirmedAt:bar.time+step});
    }
    if(i-segment>=4){
      const w=bars.slice(i-4,i+1), mid=w[2];
      for(const k of ['high','low']){
        const high=k==='high', price=mid[k], side=high?'down':'up';
        if(!w.every((x,j)=>j===2||(high?x[k]<price:x[k]>price))) continue;
        event('pivots',high?'Swing high':'Swing low',bar,price,side,mid.time);
        const previous=lastPivot[k];
        if(previous&&Math.abs(previous.price-price)<=(previous.price+price)*0.0005)
          event('equal',high?'Equal highs':'Equal lows',bar,(price+previous.price)/2,side,mid.time);
        best[k]=lastPivot[k]={price,time:mid.time};
      }
    }
  }
  const last=bars.at(-1), asOf=last?last.time+(last.final?step:0):0;
  const prior=completedPrior(bars,minutes,asOf);
  return {events,zones,prior,trend:trend||'Unconfirmed'};
}

export function replayLength(total,requested){
  if(!Number.isSafeInteger(total)||total<=0)return 0;
  return Math.min(total,Math.max(1,Number.isSafeInteger(requested)?requested:Math.floor(total*.55)));
}

export function ema(bars,length){
  let value;
  const alpha=2/(length+1);
  return bars.map(b=>{value=value===undefined?b.close:b.close*alpha+value*(1-alpha);return {time:b.time,value};});
}

export function riskSize({entry,stop,equity,riskPct,cost=0}){
  if(![entry,stop,equity,riskPct,cost].every(Number.isFinite)||entry<=0||stop<=0||equity<=0||!(riskPct>0&&riskPct<=100)||cost<0||entry===stop)return null;
  const risk=equity*riskPct/100, perBtc=Math.abs(entry-stop)+cost;
  const size=Math.floor(risk/perBtc*1e8)/1e8;
  return Number.isFinite(size)?{risk,perBtc,size}:null;
}
