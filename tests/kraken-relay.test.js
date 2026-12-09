import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleTradeFallback,unpackTradeSnapshot,recentKrakenTrades,relayKrakenTrades} from '../src/kraken-relay.js';
import {marketDisplay} from '../src/market-display.js';
const now=Date.UTC(2026,11,3,16,42,32), frame='1m',time=Math.floor(now/60_000)*60;
const row=(id,price,t=now/1000)=>[String(price),'0.002',t,'b','l','',id];

test('fast trade fallback keeps the same IDs and real price; filters out unrelated and old events',()=>{
 const result=unpackTradeSnapshot({error:[],result:{XXBTZUSD:[row(195,30102),row(194,30101,now/1000-64),row(196,30103)],
   XBTUSDT:[row(197,1)]}},now);
 assert.deepEqual(result.data.map(x=>[x.symbol,x.trade_id,x.price]),[['BTC/USD',195,30102],['BTC/USD',196,30103]]);
 assert.throws(()=>unpackTradeSnapshot({error:['provider unavailable']},now));
});
test('real fallback endpoint checks auth; trades fetch is pinned to Kraken BTC/USD',async()=>{
 const blocked=await handleTradeFallback(new Request('https://btc.example.net/api/market/trades'),false);
 assert.equal(blocked.status,403);
 const r=await recentKrakenTrades(async (url,options)=>{
   const upstream=new URL(url);
   assert.equal(upstream.origin+upstream.pathname,'https://api.kraken.com/0/public/Trades');
   assert.equal(upstream.searchParams.get('pair'),'XBTUSD');
   assert.equal(upstream.searchParams.get('count'),'80');
   // Keep cache control in headers for compatibility with the Sites Worker.
   assert.equal(Object.hasOwn(options,'cache'),false);
   assert.equal(options.headers.accept,'application/json');
   return Response.json({error:[],result:{XXBTZUSD:[row(99,50000)]}});
 },()=>now);
 assert.equal(r.data[0].trade_id,99);
});
test('successive trade polls use advancing, overlapping Kraken cursors',async()=>{
 let clock=now+350;
 const cursors=[];
 // A shared upstream cache will reuse identical URLs, even when the browser polls again.
 const seen=new Set();
 const upstream=async url=>{
   assert.equal(seen.has(url),false);seen.add(url);
   const since=Number(BigInt(new URL(url).searchParams.get('since'))/1_000_000n);
   assert.ok(clock-since>=4000&&clock-since<6000);
   cursors.push(since);
   return Response.json({error:[],result:{XXBTZUSD:[row(99+cursors.length,50000+cursors.length,clock/1000)]}});
 };
 const first=await recentKrakenTrades(upstream,()=>clock);
 clock+=2000;
 const next=await recentKrakenTrades(upstream,()=>clock);
 assert.equal(cursors[1]-cursors[0],2000);
 assert.equal(next.data[0].trade_id,first.data[0].trade_id+1);
});
test('a rejected recent cursor retries the standard Kraken trade snapshot and filters old trades',async()=>{
 const urls=[];
 const snapshot=await recentKrakenTrades(async url=>{
   urls.push(new URL(url));
   if(urls.length===1)return new Response('',{status:403});
   return Response.json({error:[],result:{XXBTZUSD:[row(98,49999,now/1000-61),row(99,50000)]}});
 },()=>now);
 assert.ok(urls[0].searchParams.has('since'));
 assert.equal(urls[1].search, '?pair=XBTUSD&count=80');
 assert.deepEqual(snapshot.data.map(trade=>trade.trade_id),[99]);
});
test('relay uses a fixed Kraken upgrade and streams only the requested pair',async()=>{
 class Socket extends EventTarget {
   accept(){this.accepted=true;}
   send(raw){this.sub=JSON.parse(raw);}
   close(){this.closed=true;}
 }
 const socket=new Socket();
 const response=await relayKrakenTrades(new Request('https://btc.example.net/api/market/stream'),{
   fetcher:async(url,o)=>{
     assert.equal(url,'https://ws.kraken.com/v2');
     assert.equal(o.headers.Upgrade,'websocket');
     return {status:101,webSocket:socket};
   },lifetime:1000,
 });
 const reader=response.body.getReader(), decoder=new TextDecoder();
 assert.match(response.headers.get('content-type'),/event-stream/);
 assert.match(decoder.decode((await reader.read()).value),/kraken relay/);
 assert.equal(socket.accepted,true);assert.deepEqual(socket.sub.params.symbol,['BTC/USD']);
 socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({channel:'trade',type:'update',data:[
   {symbol:'BTC/USDT',trade_id:181,price:10},{symbol:'BTC/USD',trade_id:182,price:101}
 ]})}));
 const x=decoder.decode((await reader.read()).value);
 assert.match(x,/182/);assert.doesNotMatch(x,/181|USDT/);
 await reader.cancel();assert.equal(socket.closed,true);
});
test('relay and direct can be live, but fast polling is not presented as a live socket',()=>{
 const snapshot={frame,checkedAt:now-300,last:100,bars:[{time}]},candle={time,at:now};
 const shared={snapshot,candle,tickerConnected:true,ohlcConnected:true,now};
 const quote={last:101,at:now,channel:'trade',tradeId:2};
 assert.equal(marketDisplay({...shared,ticker:{...quote,transport:'direct'}}).state,'Live');
 const relay=marketDisplay({...shared,ticker:{...quote,transport:'relay'}});
 assert.equal(relay.state,'Live');assert.equal(relay.quote.transport,'relay');
 const poll=marketDisplay({...shared,candle:{...candle,transport:'poll'},ticker:{...quote,transport:'poll'}});
 assert.equal(poll.state,'Snapshot');assert.equal(poll.candleKind,'trade-snapshot');
});

test('native outbound socket works as a fallback if HTTP upgrade is unavailable',async()=>{
 class Socket extends EventTarget{
  send(raw){this.sent=JSON.parse(raw);}
  close(){this.closed=true;}
 }
 const ws=new Socket();
 const result=await relayKrakenTrades(new Request('https://btc.example.net/api/market/stream'),{
   fetcher:async()=>new Response('Route unsupported',{status:502}),
   socketFactory:url=>{assert.equal(url,'wss://ws.kraken.com/v2');queueMicrotask(()=>ws.dispatchEvent(new Event('open')));return ws;},lifetime:1000,
 });
 assert.equal(ws.sent.params.channel,'trade');
 const reader=result.body.getReader(); await reader.read(); await reader.cancel();assert.equal(ws.closed,true);
});
test('unsupported relay returns a terminal SSE event so the UI can cool down retries',async()=>{
 const result=await relayKrakenTrades(new Request('https://btc.example.net/api/market/stream'),{fetcher:async()=>new Response('',{status:502})});
 assert.match(await result.text(),/event: relay-unavailable/);
});
test('rate limiting respects Kraken Retry-After and skips a second handshake',async()=>{
 const req=new Request('https://btc.example.net/api/market/stream');
 const fetcher=async()=>new Response('',{status:429,headers:{'retry-after':'300'}});
 const socketFactory=()=>assert.fail('A throttled Kraken connection must not be retried immediately');
 const result=await relayKrakenTrades(req,{fetcher,socketFactory});
 assert.equal(await result.text(),'event: relay-unavailable\ndata: 300000\n\n');
});
test('a trailing slash keeps the relay on the SSE transport',async()=>{
  const request=new Request('https://btc.example.test/api/market/stream/');
  const result=await handleTradeFallback(request,true,async (url,options)=>{
    assert.equal(url,'https://ws.kraken.com/v2');
    assert.equal(options.headers.Upgrade,'websocket');
    return new Response('',{status:502});
  });
  assert.match(result.headers.get('content-type'),/^text\/event-stream/);
  assert.match(await result.text(),/event: relay-unavailable/);
});
