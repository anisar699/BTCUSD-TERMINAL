import {frames,parseBar} from './market.js';

export function ohlcSubscription(frame,method='subscribe'){
  if(!Object.hasOwn(frames,frame))throw Error('Unsupported timeframe');
  return {method,params:{channel:'ohlc',symbol:['BTC/USD'],interval:frames[frame],...(method==='subscribe'?{snapshot:true}:{})}};
}

export function subscription(frame){
  return [{method:'subscribe',params:{channel:'ticker',symbol:['BTC/USD'],event_trigger:'bbo',snapshot:true}},
    ohlcSubscription(frame),
    {method:'subscribe',params:{channel:'trade',symbol:['BTC/USD'],snapshot:false}}];
}
export function normalizeStream(event,frame,now=Date.now()){
  if(!Object.hasOwn(frames,frame)||!event||!['snapshot','update'].includes(event.type)||!Array.isArray(event.data))return null;
  const min=frames[frame],step=min*60;
  const entries=event.data.filter(x=>x?.symbol==='BTC/USD');
  if(event.channel==='ticker'){
    const x=entries.at(-1),last=x?.last,bid=x?.bid,ask=x?.ask;
    if(![last,bid,ask].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)||ask<bid)return null;
    return {kind:'ticker',last,bid,ask,at:now};
  }
  if(event.channel!=='ohlc')return null;
  const rows=entries.filter(x=>x.interval===min).map(x=>{
    const time=Date.parse(x.interval_begin)/1000;
    const bar=parseBar([time,x.open,x.high,x.low,x.close,x.volume],step);
    const bucket=Math.floor(now/1000/step)*step;
    return bar&&bar.time===bucket?{...bar,final:false}:null;
  }).filter(Boolean);
  if(!rows.length)return null;
  return {kind:'bar',bar:rows.reduce((a,b)=>a.volume>b.volume?a:b),at:now};
}

// WebSocket updates can update only the forming tail. REST remains authoritative for closed candles.
export function mergeStreamBar(bars,current,limit=725){
  if(!current||current.final||!bars.length)return bars;
  const tail=bars.at(-1);
  if(current.time<tail.time)return bars;
  if(current.time===tail.time){
    if(tail.final||current.volume<tail.volume||current.high<tail.high||current.low>tail.low)return bars;
    return [...bars.slice(0,-1),current];
  }
  return [...bars.slice(Math.max(0,bars.length-limit+1)),current];
}
