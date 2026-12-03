import {frames, normalizeKraken, pair} from './market.js';

const origin='https://api.kraken.com/0/public/';
const ttl=8000;
const cache=new Map(), pending=new Map();
function positive(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n<=0) throw Error('Invalid Kraken quote');
  return n;
}
async function request(path, fetcher) {
  const res = await fetcher(origin+path, {signal:AbortSignal.timeout(5500),headers:{accept:'application/json'}});
  if (!res.ok) throw Error('Kraken unavailable');
  const body=await res.json();
  if (!Array.isArray(body?.error) || body.error.length || !body.result) throw Error('Kraken unavailable');
  return body.result;
}
export async function loadMarket(frame, fetcher=fetch, now=Date.now) {
  const startedAt=now();
  if(!Object.hasOwn(frames,frame)) throw Error('Unsupported timeframe');
  const [ohlc,ticker]=await Promise.all([
    request('OHLC?pair=XBTUSD&interval='+frames[frame],fetcher),
    request('Ticker?pair=XBTUSD',fetcher)
  ]);
  const quote=ticker.XXBTZUSD??ticker.XBTUSD;
  if(!quote) throw Error('BTC/USD ticker unavailable');
  const last=positive(quote.c?.[0]), bid=positive(quote.b?.[0]), ask=positive(quote.a?.[0]);
  if(ask<bid) throw Error('Crossed Kraken quote');
  // Kraken's ticker does not supply a rolling 24h open. Do not label UTC open as rolling change.
  const dayOpen=positive(quote.o);
  return {source:'Kraken Spot',pair,frame,checkedAt:startedAt,bars:normalizeKraken(ohlc,frames[frame],now()),last,bid,ask,dayChange:(last/dayOpen-1)*100};
}
export async function handleMarket(request,enabled,fetcher=fetch) {
  const {pathname,searchParams}=new URL(request.url);
  const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
  if(request.method!=='GET') return json({error:'Method not allowed'},405);
  if(pathname==='/api/config') return json({liveEnabled:enabled});
  if(pathname!=='/api/market') return json({error:'Not found'},404);
  const frame=searchParams.get('frame');
  if(!Object.hasOwn(frames,frame)) return json({error:'Unsupported timeframe'},400);
  if(!enabled) return json({error:'Kraken preview is disabled on this deployment'},403);
  const cached=cache.get(frame);
  if(cached && Date.now()-cached.checkedAt<ttl) return json(cached);
  if(!pending.has(frame)) pending.set(frame,loadMarket(frame,fetcher)
    .then(x=>{cache.set(frame,x);return x;}).finally(()=>pending.delete(frame)));
  try{return json(await pending.get(frame));}
  catch{return json({error:'Kraken data temporarily unavailable'},502);}
}
