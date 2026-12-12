import {priceTick} from './level-render.js';
import {PAT_TEXT} from './chart-patterns.js';

// Responsive layer sets adapted from the Gold Terminal's Smart view.
const desktop = {
  minute:['sr','conf','piv','sess','swp','ms','rsi','setups'],
  intraday:['sr','conf','piv','sess','swp','eq','ms','ob','fvg','rsi','setups'],
  mid:['sr','conf','piv','swp','eq','ms','ob','fvg','rsi','setups'],
  swing:['sr','conf','piv','eq','ms','ob','fvg','rsi','setups']
};
const phone = {
  minute:['sr','conf','piv','swp','rsi','setups'],
  intraday:['sr','conf','piv','swp','eq','ob','fvg','rsi','setups'],
  mid:['sr','conf','piv','eq','ms','ob','fvg','rsi','setups'],
  swing:desktop.swing
};
export function smartLayers(frame,narrow,history){
  const group=frame==='1m'?'minute':frame==='1H'||frame==='30m'?'mid':frame==='4H'||frame==='1D'?'swing':'intraday';
  const suggested=(narrow?phone:desktop)[group];
  const layers=frame==='1D'?suggested.filter(layer=>layer!=='conf'):suggested;
  return history?[...layers,'seth']:layers;
}

export function nearestOverlayZones(zones,price){
  let above,below;
  for(const zone of zones){
    if(zone.bot>price&&(!above||zone.bot<above.bot))above=zone;
    if(zone.top<price&&(!below||zone.top>below.top))below=zone;
  }
  return zones.filter(zone=>zone===above||zone===below||(zone.bot<=price&&price<=zone.top));
}

export function mergeOverlayLabels(labels){
  const output=[],prices=new Map();
  for(const source of labels){
    const label={...source,also:[]};
    const price=Number.isFinite(label.price)?priceTick(label.price):null;
    if(price===null){output.push(label);continue;}
    const i=prices.get(price);
    if(i===undefined){
      prices.set(price,output.length);
      output.push(label);
      continue;
    }
    const earlier=output[i];
    const withPriority=label.pr<earlier.pr;
    const winner=withPriority?label:earlier, extra=withPriority?earlier:label;
    const combined=[...winner.also,extra,...extra.also];
    winner.also=combined.filter((item,index)=>item.text!==winner.text&&combined.findIndex(x=>x.text===item.text)===index);
    output[i]=winner;
  }
  return output;
}

const explanations={
  asia:'The range traded from 00:00 to 06:00 UTC. Bitcoin trades around the clock.',
  session:'An activity window for Asia, London or New York on the 24/7 BTC market.',
  conf:'Support or resistance zones that overlap across several timeframes.',
  'eq:H':'Two swing highs at nearly the same price. The chart estimates potential liquidity above them.',
  'eq:L':'Two swing lows at nearly the same price. The chart estimates potential liquidity below them.',
  heat:'A hypothetical liquidation level based on assumed leverage.',
  'vp:POC':'The highest estimated BTC volume in the visible chart range.',
  'vp:VAH':'Upper edge of the price range containing about 70% of estimated visible volume.',
  'vp:VAL':'Lower edge of the price range containing about 70% of estimated visible volume.',
  'sweep:buy':'Price traded above a confirmed swing high and closed back below it.',
  'sweep:sell':'Price traded below a confirmed swing low and closed back above it.',
  'ms:BOS:1':'A candle closed above a confirmed swing high in the direction of the current structure.',
  'ms:BOS:-1':'A candle closed below a confirmed swing low in the direction of the current structure.',
  'ms:CHoCH:1':'A close above a swing high reversed the previous bearish structure.',
  'ms:CHoCH:-1':'A close below a swing low reversed the previous bullish structure.',
  'sw:HH':'A confirmed swing high above the highest of up to six preceding swing highs.',
  'sw:HL':'A confirmed swing low above the lowest of up to six preceding swing lows.',
  'sw:LH':'A confirmed swing high below the highest of up to six preceding swing highs.',
  'sw:LL':'A confirmed swing low below the lowest of up to six preceding swing lows.',
  'sw:EH':'A confirmed swing high near the highest of up to six preceding swing highs.',
  'sw:EL':'A confirmed swing low near the lowest of up to six preceding swing lows.',
  'ob:1':'The last down candle before a confirmed upward displacement.',
  'ob:-1':'The last up candle before a confirmed downward displacement.',
  fvg:'An imbalance between the first and third candle. The faint area was already traded through by later closed candles.',
  fib:'Fibonacci retracements of the loaded 150-candle range.',
  manual:'A price level you placed. It stays at that price when you change timeframes.'
};
export function overlayMeaning(key){
  if(!key)return null;
  const [type,value,period,state]=key.split(':');
  if(type==='msM')return 'Major swing (12 candles each side, 9 on daily). '+explanations['ms:'+value+':'+period];
  if(type==='pat'&&Object.hasOwn(PAT_TEXT,value)){
    const status={forming:'It is still forming.',broken:'A candle closed beyond the key line. The arrow marks the break.',
      failed:'A later close crossed the other side of the shape. The measured target no longer applies.'};
    return PAT_TEXT[value]+' '+(status[period]||'')+' This describes closed-candle prices.';
  }
  if(type==='tl'){
    const up=value==='up', direction=up?'Rising':'Falling';
    const points=up?'two swing lows, the later one higher':'two swing highs, the later one lower';
    const broke=state==='b'?' It broke after a candle closed more than a quarter ATR '+(up?'below':'above')+' it.':'';
    return direction+' trend line through '+points+'. '+period+' touches.'+broke+' Swing labels use up to six previous swings of the same kind.';
  }
  if(type==='fvg')return (value==='1'?'Bullish gap. ':value==='-1'?'Bearish gap. ':'')+
    'An imbalance between the first and third candle. The faint dashed outline shows the original gap and the stronger edges show the part still open.';
  if(type==='sr'){
    if(value==='flip')return 'A level that previously acted from the opposite side of price.';
    if(value==='R')return 'A resistance band made by clustering prior confirmed highs.';
    if(value==='S')return 'A support band made by clustering prior confirmed lows.';
    return 'A zone with confirmed turns on both sides.';
  }
  if(type==='piv'){
    if(value.startsWith('PD')||value.startsWith('PW')){
      return 'The '+(value.endsWith('H')?'high':'low')+' of the previous complete UTC '+(value.startsWith('PD')?'day.':'week.');
    }
    const source={D:'day',W:'week',M:'month'}[period]??'period';
    return 'A floor pivot calculated from the previous complete UTC '+source+' high, low and close.';
  }
  return Object.hasOwn(explanations,key)?explanations[key]:null;
}

// Gold's gap lifecycle, applied exclusively to completed Kraken candles.
export function trimFairValueGap(gap,closed,start,minimum){
  const {dir,top0=gap.top,bot0=gap.bot}=gap;
  let top=top0,bot=bot0;
  for(let i=start;i<closed.length;i++){
    const bar=closed[i];
    if(dir===1)top=Math.min(top,bar.l);
    else bot=Math.max(bot,bar.h);
    if(top<=bot)return null;
  }
  const width=top-bot, filled=1-width/(top0-bot0);
  return filled<0.8&&(filled===0||width>=minimum)?{...gap,top,bot,top0,bot0,filled}:null;
}
