import {normalizePathname} from './paths.js';

// Same-origin market-data fallback. Neither endpoint can submit orders.
const wsUrl='https://ws.kraken.com/v2';
const tradesUrl='https://api.kraken.com/0/public/Trades?pair=XBTUSD&count=80';
const tradeCacheMs=1800;
const relaySubscription={method:'subscribe',params:{channel:'trade',symbol:['BTC/USD'],snapshot:false}};
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
let tradeCache,pending;
let relayRetryAt=0;

export function unpackTradeSnapshot(payload,now=Date.now()){
  if(!Array.isArray(payload?.error)||payload.error.length)throw Error('Kraken trades unavailable');
  const rows=payload?.result?.XXBTZUSD??payload?.result?.XBTUSD;
  if(!Array.isArray(rows))throw Error('Kraken BTC/USD not available');
  const data=rows.slice(-80).flatMap(x=>{
    if(!Array.isArray(x))return [];
    const [p,q,t,,,,i]=x,price=Number(p),qty=Number(q),at=Number(t)*1000,id=Number(i);
    if(!Number.isFinite(price)||price<=0||!Number.isFinite(qty)||qty<=0||!Number.isSafeInteger(id)||id<0||
      !Number.isFinite(at)||at<now-60_000||at>now+5000)return [];
    return [{symbol:'BTC/USD',trade_id:id,price,qty,timestamp:new Date(at).toISOString()}];
  });
  return {channel:'trade',type:'update',data};
}

export async function recentKrakenTrades(fetcher=fetch,clock=Date.now){
  const now=clock();
  if(fetcher===fetch&&tradeCache&&now-tradeCache.at<tradeCacheMs)return tradeCache.data;
  // Use an overlapping recent cursor so upstream caches cannot replay a fixed URL.
  // Kraken pages forward from `since`, so keep the window short even during heavy trading.
  const since=BigInt(Math.floor(now/2000)*2000-4000)*1_000_000n;
  const fetchPage=async (url,timeout)=>{
    const r=await fetcher(url,{signal:AbortSignal.timeout(timeout),headers:{accept:'application/json'}});
    if(!r.ok)throw Error('Kraken trades unavailable');
    return unpackTradeSnapshot(await r.json(),clock());
  };
  const load=async()=>{
    try{return await fetchPage(tradesUrl+'&since='+since,2100);}
    catch{return fetchPage(tradesUrl,2300);}
  };
  if(fetcher!==fetch)return load();
  if(!pending)pending=load().then(data=>{tradeCache={at:clock(),data};return data;}).finally(()=>pending=undefined);
  return pending;
}

async function connectSocket(request,fetcher,socketFactory){
  const handshake=new AbortController(), abort=()=>handshake.abort();
  const timeout=setTimeout(abort,4500);
  request.signal.addEventListener('abort',abort,{once:true});
  try{
    if(request.signal.aborted)abort();
    const r=await fetcher(wsUrl,{headers:{Upgrade:'websocket'},signal:handshake.signal});
    if(r.status===101&&r.webSocket)return {ws:r.webSocket,accept:true};
    if(r.status===429){
      const header=r.headers.get('retry-after');
      const delay=header&&(/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-Date.now());
      return {retryMs:Number.isFinite(delay)?Math.max(120_000,delay):600_000};
    }
  }catch{}
  finally{clearTimeout(timeout);request.signal.removeEventListener('abort',abort);}
  if(!socketFactory||request.signal.aborted)return null;
  return new Promise(resolve=>{
    let ws;
    try{ws=socketFactory('wss://ws.kraken.com/v2');}catch{resolve(null);return;}
    let done=false;
    function finish(ok){
      if(done)return;done=true;clearTimeout(timer);
      request.signal.removeEventListener('abort',fail);
      ws.removeEventListener('open',open);ws.removeEventListener('error',fail);ws.removeEventListener('close',fail);
      if(!ok)try{ws.close();}catch{}
      resolve(ok?{ws,accept:false}:null);
    }
    const fail=()=>finish(false),open=()=>finish(true);
    const timer=setTimeout(fail,3500);
    request.signal.addEventListener('abort',fail,{once:true});
    ws.addEventListener('open',open,{once:true});ws.addEventListener('error',fail,{once:true});ws.addEventListener('close',fail,{once:true});
    if(request.signal.aborted)fail();else if(ws.readyState===1)open();
  });
}
const sseHeaders={'content-type':'text/event-stream; charset=utf-8','cache-control':'no-store, no-transform',
  'x-content-type-options':'nosniff','x-accel-buffering':'no'};

export async function relayKrakenTrades(request,{fetcher=fetch,lifetime=115_000,socketFactory,shared=false}={}){
  const useCooldown=fetcher===fetch&&!socketFactory;
  const unavailable=(delay='retry later')=>new Response('event: relay-unavailable\ndata: '+delay+'\n\n',{headers:sseHeaders});
  if(useCooldown&&Date.now()<relayRetryAt)return unavailable(relayRetryAt-Date.now());
  const factory=socketFactory??(fetcher===fetch&&globalThis.WebSocket?url=>new WebSocket(url):null);
  const upstream=await connectSocket(request,fetcher,factory);
  if(!upstream)return unavailable();
  if(upstream.retryMs){
    if(useCooldown)relayRetryAt=Date.now()+upstream.retryMs;
    return unavailable(upstream.retryMs);
  }
  const {ws,accept}=upstream;
  const encoder=new TextEncoder();
  let cleanup=()=>{};
  const body=new ReadableStream({
    start(controller){
      let ended=false,heartbeat,expiry;
      const push=line=>{
        if(ended)return;
        try{if(controller.desiredSize<=0){cleanup();return;}controller.enqueue(encoder.encode(line));}catch{cleanup();}
      };
      cleanup=()=>{
        if(ended)return;
        ended=true;
        clearInterval(heartbeat);clearTimeout(expiry);
        request.signal.removeEventListener('abort',cleanup);
        try{ws.close(1000,'Relay closed');}catch{}
        try{controller.close();}catch{}
      };
      ws.addEventListener('message',e=>{
        if(typeof e.data!=='string'||e.data.length>128_000)return;
        try{
          const x=JSON.parse(e.data);
          const polled=shared&&x.type==='poll'&&x.transport==='poll';
          if(x.channel==='trade'&&(x.type==='update'||polled)&&Array.isArray(x.data)&&x.data.length>0){
            const data=x.data.filter(y=>y?.symbol==='BTC/USD');
            if(data.length)push('data: '+JSON.stringify({channel:'trade',type:x.type,data,...(polled?{transport:'poll'}:{})})+'\n\n');
          }else if(x.method==='subscribe'&&x.success===false)cleanup();
        }catch{}
      });
      ws.addEventListener('close',cleanup);
      ws.addEventListener('error',cleanup);
      request.signal.addEventListener('abort',cleanup,{once:true});
      if(request.signal.aborted){cleanup();return;}
      try{if(accept)ws.accept();if(!shared)ws.send(JSON.stringify(relaySubscription));}catch{cleanup();return;}
      push('retry: 3800\n: kraken relay\n\n');
      heartbeat=setInterval(()=>push(': keepalive\n\n'),12_000);
      expiry=setTimeout(cleanup,lifetime);
    },
    cancel(){cleanup();}
  },{highWaterMark:128});
  return new Response(body,{headers:sseHeaders});
}

export async function handleTradeFallback(req,enabled,fetcher=fetch){
  if(req.method!=='GET')return json({error:'Method not allowed'},405);
  if(!enabled)return json({error:'Kraken market access is disabled'},403);
  try{
    if(normalizePathname(new URL(req.url).pathname)==='/api/market/stream')return await relayKrakenTrades(req,{fetcher});
    return json(await recentKrakenTrades(fetcher));
  }catch{return json({error:'Kraken trade fallback temporarily unavailable'},503);}
}
