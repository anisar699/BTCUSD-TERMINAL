import {frames,parseBar} from '../src/market.js';
import {requestJsonWithDeadline} from '../src/market-display.js';
import {tradeFreshMs} from '../src/kraken-trades.js';

const root='https://data-api.binance.vision/api/v3/';
const symbol='BTCUSDT';
export const binanceSockets=['wss://data-stream.binance.vision','wss://stream.binance.com:443']
  .map(host=>host+'/stream?streams=btcusdt@trade/btcusdt@bookTicker');

export function binanceHistory(rows,frame,now){
  const step=frames[frame]*60;
  if(!step||!Array.isArray(rows)||!rows.length)throw Error('Missing Binance candles');
  let previous=0;
  const bars=rows.map((row,i)=>{
    if(!Array.isArray(row)||row[6]!==row[0]+step*1000-1||row[0]>now||row[0]<=previous)
      throw Error('Invalid Binance interval');
    previous=row[0];
    const bar=parseBar([row[0]/1000,...row.slice(1,6)],step);
    if(!bar)throw Error('Invalid Binance OHLC');
    // Only a later exchange candle proves closure. Never finalize on the browser clock alone.
    const buy = typeof row[9] === 'string' && row[9].trim() ? Number(row[9]) : NaN;
    return {...bar,...(buy >= 0 && buy <= bar.volume ? {buy} : {}),final:i<rows.length-1};
  });
  const day=Math.floor(now/86400000)*86400;
  return {frame,pair:'BTC/USDT',source:'Binance Spot',checkedAt:now,ohlcAt:now,bars,
    dayOpen:bars.find(b=>b.time===day)?.open};
}

export async function getBinanceHistory(frame,controller,clock=Date.now){
  if(!Object.hasOwn(frames,frame))throw Error('Invalid interval');
  const url=root+'klines?symbol='+symbol+'&interval='+frame.toLowerCase()+'&limit=720';
  return binanceHistory(await requestJsonWithDeadline(url,controller),frame,clock());
}

function trades(rows,now){
  return rows.flatMap(({id,price,qty,time,isBuyerMaker})=>{
    if(typeof price!=='string'||typeof qty!=='string')return [];
    if(!Number.isSafeInteger(id)||id<0||!Number.isSafeInteger(time)||time>now+1000||now-time>=tradeFreshMs||
      !(Number(price)>0&&Number.isFinite(Number(price))&&Number(qty)>0&&Number.isFinite(Number(qty))))return [];
    return [{id,price:Number(price),qty:Number(qty),time,at:now,side:typeof isBuyerMaker==='boolean' ? (isBuyerMaker?'sell':'buy') : undefined}];
  }).sort((a,b)=>a.id-b.id);
}

export function binanceMessage({stream,data},now){
  if(data?.s!==symbol)return;
  if(stream==='btcusdt@trade'&&data.e==='trade')
    return {batch:trades([{id:data.t,price:data.p,qty:data.q,time:data.T,isBuyerMaker:data.m}],now)};
  if(stream==='btcusdt@bookTicker'&&Number(data.b)>0&&Number(data.a)>=Number(data.b)&&Number.isFinite(Number(data.a)))
    return {book:{bid:Number(data.b),ask:Number(data.a),at:now}};
}

export async function pollBinance(controller,clock){
  const rows=await requestJsonWithDeadline(root+'trades?symbol='+symbol+'&limit=100',controller,{timeout:5500});
  return trades(rows,clock());
}

export async function pollBinanceBook(controller,clock){
  const data=await requestJsonWithDeadline(root+'ticker/bookTicker?symbol='+symbol,controller,{timeout:4000});
  return binanceMessage({stream:'btcusdt@bookTicker',
    data:{s:data.symbol,b:data.bidPrice,a:data.askPrice}},clock())?.book;
}
