import {completedPrior} from './structure.js';
import {frames, normalizeKraken, pair} from './market.js';
import {normalizePathname} from './paths.js';

const origin='https://api.kraken.com/0/public/';
const ttl=8000;
export const publicDataHeaders={'cache-control':'no-store','x-content-type-options':'nosniff'};
let quoteCache,quoteRequest;
const cache=new Map(), pending=new Map();
function positive(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n<=0) throw Error('Invalid Kraken quote');
  return n;
}
async function request(path, fetcher) {
  const res = await fetcher(origin+path, {signal:AbortSignal.timeout(9500),headers:{accept:'application/json'}});
  if (!res.ok) throw Error('Kraken unavailable');
  const body=await res.json();
  if (!Array.isArray(body?.error) || body.error.length || !body.result) throw Error('Kraken unavailable');
  return body.result;
}
function tickerFor(fetcher,now){
  // One trusted ticker read feeds all seven timeframes. Injected test fetchers stay isolated.
  if(fetcher!==fetch)return request('Ticker?pair=XBTUSD',fetcher).then(data=>({data,at:now}));
  if(quoteCache&&now-quoteCache.at<ttl)return quoteCache;
  if(!quoteRequest)quoteRequest=request('Ticker?pair=XBTUSD',fetcher)
    .then(data=>{quoteCache={data,at:now};return quoteCache;}).finally(()=>quoteRequest=undefined);
  return quoteRequest;
}
export async function loadMarket(frame, fetcher=fetch, now=Date.now) {
  const startedAt=now();
  if(!Object.hasOwn(frames,frame)) throw Error('Unsupported timeframe');
  const [ohlc,ticker]=await Promise.all([
    request('OHLC?pair=XBTUSD&interval='+frames[frame],fetcher),
    tickerFor(fetcher,startedAt)
  ]);
  const quote=ticker.data.XXBTZUSD??ticker.data.XBTUSD;
  if(!quote) throw Error('BTC/USD ticker unavailable');
  const last=positive(quote.c?.[0]), bid=positive(quote.b?.[0]), ask=positive(quote.a?.[0]);
  if(ask<bid) throw Error('Crossed Kraken quote');
  // Kraken's ticker does not supply a rolling 24h open. Do not label UTC open as rolling change.
  const dayOpen=positive(quote.o);
  return {source:'Kraken Spot',pair,frame,checkedAt:startedAt,tickerAt:ticker.at,ohlcAt:startedAt,bars:normalizeKraken(ohlc,frames[frame],now()),last,bid,ask,dayOpen,dayChange:(last/dayOpen-1)*100};
}
// The archive uses the same canonical Kraken Spot candle parser as Market.
export async function loadClosedCandles(frame,{since,fetcher=fetch,now=Date.now}={}){
  if(!Object.hasOwn(frames,frame))throw Error('Unsupported timeframe');
  const query=new URLSearchParams({pair:'XBTUSD',interval:String(frames[frame])});
  if(Number.isSafeInteger(since)&&since>0)query.set('since',String(since));
  const data=await request('OHLC?'+query,fetcher);
  return normalizeKraken(data,frames[frame],now()).filter(bar=>bar.final===true);
}
let dayCache,dayPending;
async function loadPrior(fetcher,now){
  const asOfDay=Math.floor(now/86_400_000)*86400;
  if(dayCache?.asOfDay===asOfDay&&now-dayCache.checkedAt<60_000)return dayCache;
  if(!dayPending)dayPending=request('OHLC?pair=XBTUSD&interval=1440',fetcher).then(raw=>{
    const daily=normalizeKraken(raw,1440,Date.now());
    return dayCache={asOfDay,checkedAt:now,source:'Kraken Spot daily UTC',prior:completedPrior(daily,1440,Math.floor(now/1000))};
  }).finally(()=>dayPending=undefined);
  const data=await dayPending;
  if(data.asOfDay!==asOfDay)throw Error('Waiting for new UTC period');
  return data;
}
export async function handleMarket(request,enabled,fetcher=fetch) {
  const url=new URL(request.url), pathname=normalizePathname(url.pathname), {searchParams}=url;
  const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
  if(request.method!=='GET') return json({error:'Method not allowed'},405);
  if(pathname==='/api/config') return json(searchParams.get('clock')==='1'?{liveEnabled:enabled,serverTime:Date.now()}:{liveEnabled:enabled});
  if(pathname==='/api/levels'){
    if(!enabled)return json({error:'Live Kraken data is not available on this deployment'},403);
    try{return json(await loadPrior(fetcher,Date.now()));}catch{return json({error:'Prior UTC levels are temporarily unavailable'},502);}
  }
  if(pathname!=='/api/market') return json({error:'Not found'},404);
  const frame=searchParams.get('frame');
  if(!Object.hasOwn(frames,frame)) return json({error:'Unsupported timeframe'},400);
  if(!enabled) return json({error:'Live Kraken data is not available on this deployment'},403);
  const cached=cache.get(frame);
  if(cached && Date.now()-cached.checkedAt<ttl) return json(cached);
  if(!pending.has(frame)) pending.set(frame,loadMarket(frame,fetcher)
    .then(x=>{cache.set(frame,x);return x;}).finally(()=>pending.delete(frame)));
  try{return json(await pending.get(frame));}
  catch{return json({error:'Kraken data temporarily unavailable'},502);}
}
