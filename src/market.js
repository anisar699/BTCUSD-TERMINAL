export const pair = 'BTC/USD';
export const frames = Object.freeze({'1m':1,'5m':5,'15m':15,'30m':30,'1h':60,'4h':240,'1D':1440});
export const staleAfter = 45_000;

export function parseBar(values, step) {
  const [time, open, high, low, close, volume] = values.map(v =>
    typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN);
  if (![time,open,high,low,close,volume].every(Number.isFinite) ||
      !Number.isSafeInteger(time) || time <= 0 || time % step ||
      Math.min(open,high,low,close) <= 0 || volume < 0 ||
      high < Math.max(open,close) || low > Math.min(open,close)) return null;
  return {time,open,high,low,close,volume};
}

export function normalizeKraken(result, interval, now = Date.now()) {
  const raw = result?.XXBTZUSD ?? result?.XBTUSD;
  if (!Array.isArray(raw) || !raw.length) throw Error('BTC/USD candles unavailable');
  const step = interval * 60;
  const seen = new Set();
  const bars = [];
  for (const [i, row] of raw.entries()) {
    if (!Array.isArray(row) || row.length < 8) throw Error('Invalid Kraken candle');
    const x = parseBar([row[0],row[1],row[2],row[3],row[4],row[6]], step);
    if (!x || seen.has(x.time) || x.time > Math.floor(now / 1000 / step) * step) throw Error('Invalid Kraken candle');
    seen.add(x.time);
    // The provider always includes an unfinished candle at the end.
    bars.push({...x, final: i < raw.length - 1 && x.time + step <= now / 1000});
  }
  if (bars.some((x,i) => i && x.time <= bars[i-1].time)) throw Error('Out-of-order Kraken candles');
  return bars;
}

const demoEnd = Date.UTC(2025, 6, 21) / 1000;
let demoBase;
function makeDemoBase() {
  let seed=2107, previous=97381.2;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  return Array.from({length:160*288},(_,i)=>{
    const open=previous;
    const trend=11*Math.sin(i/60)+5*Math.sin(i/515);
    const close=open+(random()-.5)*128+trend;
    return {time:demoEnd+(i-160*288)*300,open,close:(previous=close),
      high:Math.max(open,close)+random()*42,low:Math.min(open,close)-random()*42,
      volume:2+random()*6,final:true};
  });
}

export function demoBars(frame) {
  if (!Object.hasOwn(frames,frame)) throw Error('Unsupported timeframe');
  demoBase??=makeDemoBase();
  if(frame==='1m'){
    return demoBase.slice(-32).flatMap(b=>Array.from({length:5},(_,i)=>{
      const open=b.open+(b.close-b.open)*i/5, close=i===4?b.close:b.open+(b.close-b.open)*(i+1)/5;
      return {time:b.time+i*60,open,close,high:i===1?b.high:Math.max(open,close),
        low:i===3?b.low:Math.min(open,close),volume:b.volume/5,final:true};
    }));
  }
  const count=frames[frame]/5, offset=demoBase.length-160*count;
  return Array.from({length:160},(_,i)=>{
    const first=offset+i*count;
    const out={...demoBase[first]};
    for(let j=1;j<count;j++){
      const b=demoBase[first+j];
      out.high=Math.max(out.high,b.high);out.low=Math.min(out.low,b.low);
      out.close=b.close;out.volume+=b.volume;
    }
    return out;
  });
}

// A pivot is knowable only after both bars on its right have closed.
export function swingLevels(bars, minutes, last, limit=3) {
  if (!Number.isFinite(last)) return [];
  const step=minutes*60, levels=[];
  for(let i=2;i<bars.length-2;i++){
    const window=bars.slice(i-2,i+3), middle=bars[i];
    if(window.some((b,j)=>!b.final || (j && b.time-window[j-1].time!==step))) continue;
    for(const [field,label,sign] of [['high','Swing high',1],['low','Swing low',-1]]){
      if(window.every((b,j)=>j===2 || sign*(middle[field]-b[field])>0)){
        levels.push({price:middle[field], label,time:middle.time,confirmedAt:bars[i+2].time+step});
      }
    }
  }
  return levels.sort((a,b)=>Math.abs(a.price-last)-Math.abs(b.price-last)||b.time-a.time)
    .filter((x,i,arr)=>arr.findIndex(y=>y.price.toFixed(2)===x.price.toFixed(2))===i)
    .slice(0,limit);
}

export function feedState(snapshot, now=Date.now(), failing=false) {
  if (!snapshot) return failing ? 'Unavailable' : 'Connecting';
  const newest = snapshot.bars.at(-1);
  if (failing || now-snapshot.checkedAt>staleAfter) return 'Delayed';
  if (!newest || newest.time+frames[snapshot.frame]*60 < now/1000-90) return 'Delayed';
  return 'Near-live';
}
