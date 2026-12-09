import {frames} from './market.js';

export const utcDay = seconds => Math.floor(seconds / 86_400);
export const utcWeek = seconds => Math.floor((utcDay(seconds) + 3) / 7);

export function terminalBars(bars) {
  return bars.map(bar => ({t:bar.time, o:bar.open, h:bar.high, l:bar.low, c:bar.close, v:bar.volume, open:bar.final !== true}));
}

export function closedPrefix(bars = []) {
  const firstOpen = bars.findIndex(bar => bar.open !== false);
  return firstOpen === -1 ? bars : bars.slice(0, firstOpen);
}

export function barsAt(bars, frame, cutoff) {
  const step = frames[frame] * 60;
  return bars.filter(bar => bar.final === true && bar.time + step <= cutoff);
}

export function completePeriod(bars, start, end, step) {
  return bars.length === (end - start) / step && bars.every((bar, index) => bar.t === start + index * step && bar.open === false);
}

export function marketRegime(closed,atr){
  const end=closed.length-1, span=20;
  if(end<span)return null;
  let path=0;
  for(let i=end-span+1;i<=end;i++)path+=Math.abs(closed[i].c-closed[i-1].c);
  const net=closed[end].c-closed[end-span].c;
  const efficiency=path>0?Math.abs(net)/path:0;
  const kind=efficiency>=0.35?(net>0?'Trending up':'Trending down'):efficiency<=0.15?'Ranging':'Mixed';
  const current=atr[end], earlier=atr.slice(0,end).filter(Number.isFinite);
  const percentile=Number.isFinite(current)&&earlier.length>=100?
    Math.round(100*earlier.filter(value=>value<current).length/earlier.length):null;
  const volatility=percentile===null?null:percentile>=80?'High':percentile<=20?'Low':'Normal';
  return {kind,efficiency,percentile,volatility};
}
