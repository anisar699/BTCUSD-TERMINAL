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

export function trueRange(B) {
  return B.map(function (b, i) { if (!i) return b.h - b.l; var pc = B[i - 1].c; return Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc)); });
}
export function wilder(src, n) {
  var out = new Array(src.length).fill(null), prev = null, sum = 0;
  for (var i = 0; i < src.length; i++) {
    if (i < n) { sum += src[i]; if (i === n - 1) { prev = sum / n; out[i] = prev; } }
    else { prev = (prev * (n - 1) + src[i]) / n; out[i] = prev; }
  }
  return out;
}

export function swings(B, n, sec) {
  var out = [];
  for (var i = n; i < B.length - n; i++) {
    if (sec && !contiguous(B, i + n, 2 * n, sec)) continue;
    var hi = true, lo = true;
    for (var k = 1; k <= n; k++) {
      if (B[i - k].h >= B[i].h || B[i + k].h > B[i].h) hi = false;
      if (B[i - k].l <= B[i].l || B[i + k].l < B[i].l) lo = false;
    }
    if (hi) out.push({ i: i, type: 'H', p: B[i].h });
    if (lo) out.push({ i: i, type: 'L', p: B[i].l });
  }
  return out;
}

export function contiguous(B, i, k, sec) { return !sec || B[i].t - B[i - k].t === k * sec; }
