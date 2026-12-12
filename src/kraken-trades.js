import {frames} from './market.js';
import {mergeStreamBar} from './kraken-stream.js';

const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
export const tradeFreshMs=15_000;

export function isFreshTrade(trade,now,freshMs=tradeFreshMs){
  return Boolean(trade&&now-trade.at<freshMs&&now-trade.time<freshMs);
}

export function readTradeBatch(message,now=Date.now()){
  if(message?.channel!=='trade'||message.type!=='update'||!Array.isArray(message.data))return [];
  return message.data.flatMap(x=>{
    if(x?.symbol!=='BTC/USD'||!positive(x.price)||!positive(x.qty)||!Number.isSafeInteger(x.trade_id)||x.trade_id<0)return [];
    const time=Date.parse(x.timestamp);
    if(!Number.isFinite(time)||time>now+5_000||time<now-tradeFreshMs)return [];
    return [{id:x.trade_id,price:x.price,qty:x.qty,time,at:now}];
  }).sort((a,b)=>a.id-b.id);
}

export function accumulateTrades(previous,batch,frame,now=Date.now()){
  const step=frames[frame]*60, bucket=Math.floor(now/1000/step)*step;
  let last=previous?.last, forming=previous?.forming;
  const accepted=[];
  for(const x of batch){
    if(last&&x.id<=last.id)continue;
    last=x;accepted.push(x);
    const time=Math.floor(x.time/1000/step)*step;
    if(time!==bucket)continue;
    if(!forming||forming.time!==time)forming={time,open:x.price,high:x.price,low:x.price,close:x.price,volume:0,final:false};
    else forming={...forming,high:Math.max(forming.high,x.price),low:Math.min(forming.low,x.price),close:x.price};
  }
  return {last,forming,accepted};
}

// Keep Kraken's OHLC volume and the historical data used by SMC authoritative.
export function displayTradeBars(raw,ohlc,tradeState,{frame,now=Date.now(),freshMs=tradeFreshMs}){
  let bars=raw, source;
  if(ohlc&&now-ohlc.at<freshMs){
    const merged=mergeStreamBar(raw,ohlc.bar);
    if(merged!==raw){bars=merged;source={time:ohlc.bar.time,at:ohlc.at,channel:'ohlc'};}
  }
  const trade=tradeState?.forming, last=tradeState?.last, tail=bars.at(-1);
  if(!tail||!trade||!isFreshTrade(last,now,freshMs))return {bars,source};
  const step=frames[frame]*60, bucket=Math.floor(now/1000/step)*step;
  if(trade.time!==bucket||Math.floor(last.time/1000/step)*step!==bucket||trade.time<tail.time||
    (tail.time===trade.time&&tail.final))return {bars,source};
  if(tail.time===trade.time){
    const next={...tail,high:Math.max(tail.high,trade.high),low:Math.min(tail.low,trade.low),close:trade.close,final:false};
    bars=[...bars.slice(0,-1),next];
  }else{
    bars=[...bars.slice(Math.max(0,bars.length-724)),trade];
  }
  return {bars,source:{time:trade.time,at:last.time,channel:'trade'}};
}
