import {parseDepth} from './overview.js';
import {liquidation} from './microstructure.js';

// These read-only subscriptions never write to the Spot price or candle feed.
export function streams(now) {
  const data={events:[],film:[],quotes:{}};
  const sockets=new Map();
  let request, next=0;
  function socket(name,url,hello,receive) {
    let state=sockets.get(name);
    if(!state){state={retry:0,delay:1000};sockets.set(name,state);}
    const time=Date.now();
    if(state.ws) {
      if(time-state.seen>18000)state.ws.close();
      return;
    }
    if(time<state.retry)return;
    state.seen=time;
    state.retry=time+state.delay;
    state.delay=Math.min(60000,state.delay*2);
    let ws;
    try { ws=new WebSocket(url); } catch {return;}
    state.ws=ws;
    ws.onopen=()=>{if(hello && state.ws===ws)ws.send(JSON.stringify(hello));};
    ws.onmessage=event=>{
      if(state.ws!==ws)return;
      try {
        receive(JSON.parse(event.data));
        state.seen=Date.now();
        state.delay=2000;
      } catch { /* Ignore malformed messages. Existing samples age out. */ }
    };
    ws.onclose=()=>{
      if(state.ws!==ws)return;
      state.ws=null;
      state.retry=Date.now()+state.delay;
      if(name==='perp')data.confirmed=false;
    };
    ws.onerror=()=>ws.close();
  }
  async function premium() {
    const current=request=new AbortController();
    const timeout=setTimeout(()=>current.abort(),6500);
    next=Date.now()+60000;
    try {
      const r=await fetch('https://fapi.binance.com/fapi/v1/premiumIndexKlines?symbol=BTCUSDT&interval=1m&limit=2',
        {signal:current.signal,credentials:'omit',cache:'no-store'});
      if(!r.ok)return;
      const [bar,nextBar]=await r.json();
      if(current===request && bar[6]+1===nextBar[0] && typeof bar[4]==='string' && bar[4].trim() &&
        Number.isFinite(+bar[4]) && bar[6]<=now())data.premium={time:bar[6],value:+bar[4]*100};
    } catch { /* optional reference */ }
    finally {clearTimeout(timeout);if(current===request)request=null;}
  }
  function tick() {
    if(!navigator.onLine)return stop();
    if(!request&&Date.now()>=next)void premium();
    socket('depth','wss://data-stream.binance.vision/ws/btcusdt@depth20',null,msg=>{
      if(!Number.isSafeInteger(msg.lastUpdateId)||msg.lastUpdateId<=data.film.at(-1)?.id)return;
      data.film.push({...parseDepth(msg,'binance'),time:now(),id:msg.lastUpdateId});
      if(data.film.length>125)data.film.shift();
    });
    socket('kraken','wss://ws.kraken.com/v2',{method:'subscribe',params:{channel:'ticker',event_trigger:'bbo',symbol:['BTC/USD','USDT/USD']}},msg=>{
      if(msg.channel!=='ticker')return;
      for(const q of msg.data)if(['BTC/USD','USDT/USD'].includes(q.symbol)&&q.bid>0&&q.ask>=q.bid&&Number.isFinite(q.ask+q.bid))
        data.quotes[q.symbol]={price:(q.bid+q.ask)/2,time:now()};
    });
    socket('perp','wss://fstream.binance.com/market/stream?streams=btcusdt@forceOrder/btcusdt@markPrice@1s',
      {method:'LIST_SUBSCRIPTIONS',id:3},msg=>{
        if(msg.id===3)data.confirmed=Array.isArray(msg.result)&&msg.result.includes('btcusdt@forceOrder');
        const e=msg.data;
        if(e?.e==='markPriceUpdate'&&e.s==='BTCUSDT'&&+e.p>0&&Number.isFinite(+e.p)&&Number.isSafeInteger(e.E)&&Math.abs(e.E-now())<=5000)
          data.mark={price:+e.p,time:e.E};
        const t=liquidation(e,now());
        if(t&&!data.events.some(x=>x.key===t.key)){
          data.confirmed=true;
          data.events.unshift(t);
          if(data.events.length>3600)data.events.pop();
        }
      });
  }
  function stop() {
    for(const state of sockets.values()){state.ws?.close();state.ws=null;}
    sockets.clear();
    request?.abort();request=null;
    data.confirmed=false;
    data.mark=null;
    data.quotes={};
  }
  return {data,tick,stop};
}
