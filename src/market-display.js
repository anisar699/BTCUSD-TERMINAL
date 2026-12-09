import {frames,parseBar,staleAfter} from './market.js';
import {isFreshTrade,tradeFreshMs} from './kraken-trades.js';
export const wsFreshMs=tradeFreshMs;

export async function requestJsonWithDeadline(url,controller,{timeout=10_000,fetcher=fetch}={}){
  let rejectAbort;
  const cancelled=new Promise((_,reject)=>{rejectAbort=()=>reject(controller.signal.reason??new DOMException('Cancelled','AbortError'));
    if(controller.signal.aborted)rejectAbort();else controller.signal.addEventListener('abort',rejectAbort,{once:true});});
  const timer=setTimeout(()=>controller.abort(new DOMException('Market request timed out','TimeoutError')),timeout);
  try{
    return await Promise.race([cancelled,Promise.resolve().then(async()=>{
      if(controller.signal.aborted)throw controller.signal.reason;
      const r=await fetcher(url,{signal:controller.signal,cache:'no-store'});
      if(!r.ok)throw Error('Market source unavailable');
      return r.json();
    })]);
  }finally{clearTimeout(timer);controller.signal.removeEventListener('abort',rejectAbort);}
}

export function marketDisplay({snapshot,ticker,candle,tickerConnected,ohlcConnected,error,now=Date.now()}){
  const receipt=snapshot?.tickerAt??snapshot?.checkedAt;
  const restAt=snapshot?.ohlcAt??snapshot?.checkedAt;
  const interval=frames[snapshot?.frame]*60;
  const tail=snapshot?.bars?.at(-1);
  const restQuote=snapshot&&Number.isFinite(snapshot.last)&&Number.isFinite(receipt)?
    {last:snapshot.last,bid:snapshot.bid,ask:snapshot.ask,at:receipt,source:'snapshot',fresh:!snapshot.offlineSaved&&now-receipt<=staleAfter}:null;
  const wsQuote=ticker&&Number.isFinite(ticker.last)?
    {last:ticker.last,bid:ticker.bid,ask:ticker.ask,at:ticker.at,source:'stream',channel:ticker.channel,transport:ticker.transport,tradeId:ticker.tradeId,executionAt:ticker.executionAt,
      fresh:Boolean(tickerConnected&&isFreshTrade({at:ticker.at,time:ticker.executionAt??ticker.at},now))}:null;
  const quote=wsQuote?.fresh?wsQuote:restQuote?.fresh?restQuote:
    [restQuote,wsQuote].filter(Boolean).sort((a,b)=>b.at-a.at)[0]??null;
  const historyFresh=Boolean(snapshot&&!snapshot.offlineSaved&&tail&&restAt&&now-restAt<=staleAfter&&tail.time+interval>=now/1000-90);
  const candleLive=Boolean(candle&&ohlcConnected&&now-candle.at<wsFreshMs&&(candle.time+interval>now/1000));
  const candleSnapshot=historyFresh&&!candle;
  const candleKind=candleLive?(candle.transport==='poll'?'trade-snapshot':'stream'):candleSnapshot?'snapshot':tail?'delayed':'unavailable';
  const liveTrade=quote?.channel==='trade'&&quote.transport!=='poll';
  const state=quote?.fresh?(liveTrade?'Live':'Snapshot'):(quote||tail?'Stale':error?'Unavailable':'Connecting');
  return {quote,state,historyFresh,candleKind,candleAt:candle?.at??restAt,restAt};
}

export function nextWatch(previous,quote,target){
  if(!quote?.fresh||!Number.isFinite(target))return {previous:undefined,crossed:false};
  if(!previous||previous.source!==quote.source||previous.channel!==quote.channel)return {previous:quote,crossed:false};
  const tradeSequence=Number.isSafeInteger(quote.tradeId)&&Number.isSafeInteger(previous.tradeId);
  if(tradeSequence?quote.tradeId<=previous.tradeId:quote.at<=previous.at)return {previous,crossed:false};
  return {previous:quote,crossed:(previous.last<target&&quote.last>=target)||(previous.last>target&&quote.last<=target)};
}

export function parseRecording(x,now=Date.now()){
  if(!x||x.pair!=='BTC/USD'||!Object.hasOwn(frames,x.frame)||!Array.isArray(x.bars)||x.bars.length<5||x.bars.length>2000)
    throw Error('Expected BTC/USD, a supported frame, and 5–2,000 closed candles.');
  const step=frames[x.frame]*60;
  const bars=x.bars.map((b,i)=>{
    const at='Row '+(i+1)+': ';
    if(!b||typeof b!=='object')throw Error(at+'invalid candle.');
    for(const key of ['final','closed','isFinal','isClosed'])if(Object.hasOwn(b,key)&&b[key]!==true)throw Error(at+'candle is not explicitly closed.');
    for(const key of ['openFlag','isOpen'])if(Object.hasOwn(b,key)&&b[key]!==false)throw Error(at+'candle is still open.');
    const bar=parseBar([b.time,b.open,b.high,b.low,b.close,b.volume??0],step);
    if(!bar)throw Error(at+'invalid or unaligned OHLC candle.');
    if(bar.time+step>now/1000)throw Error(at+'candle does not close until later.');
    return {...bar,final:true};
  });
  for(let i=1;i<bars.length;i++)if(bars[i].time<=bars[i-1].time)throw Error('Row '+(i+1)+': timestamps must be strictly increasing.');
  return {frame:x.frame,bars};
}
