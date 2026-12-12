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

// the swing marks drawn on the chart. A swing high is HH only when it tops every swing high of the last six (the
// recent top), LH when it is under that top, EH when level with it; a low is LL only under every swing low of the last
// six, HL above that recent bottom, EL level with it. structure() keeps its own marks (each swing against the one just
// before it), which the setup analyzer and the alerts read; only what is drawn follows this rule. Chart review 10 Dec
// 2026: a high under the day's top was marked HH because the swing high before it was lower still.
export function swingMarks(sw) {
  var hs = [], ls = [];
  return sw.map(function (s) {
    var prev = s.type === 'H' ? hs : ls, lab = '';
    if (prev.length) {
      var ex = s.type === 'H' ? Math.max.apply(null, prev) : Math.min.apply(null, prev);
      lab = s.type === 'H' ? (s.p > ex ? 'HH' : s.p < ex ? 'LH' : 'EH') : (s.p < ex ? 'LL' : s.p > ex ? 'HL' : 'EL');
    }
    prev.push(s.p); if (prev.length > 6) prev.shift();
    return lab;
  });
}

export function dayStats(bars, now, range) {
  const day = utcDay(now / 1000) * 86400;
  const current = (bars || []).filter(bar => bar.t >= day);
  const complete = current.length && current[0].t === day &&
    current.at(-1).t >= Math.floor(now / 300000) * 300 - 300 &&
    current.every((bar, i) => bar.t === day + i * 300);
  if (!complete) return {};
  const trades = range?.day === day / 86400 ? range : null;
  return {
    high:Math.max(trades?.high ?? -Infinity,...current.map(bar => bar.h)),
    low:Math.min(trades?.low ?? Infinity,...current.map(bar => bar.l))
  };
}

// Only a continuous range starting at midnight UTC can represent Asia.
export function asiaRanges(bars, step, five = []) {
  const boxes = [];
  const last = bars.at(-1);
  if (!last) return {boxes, last:null};
  const today = utcDay(last.t) * 86400;
  for (let from = 0; from < bars.length; from++) {
    const start = bars[from].t;
    if (start % 86400 !== 0) continue;
    const count = Math.min(21600 / step, bars.length - from);
    const to = from + count - 1;
    const part = bars.slice(from, to + 1);
    if (!part.every((b,i) => b.t === start + i * step && (!b.open || from+i === bars.length-1))) continue;
    const forming = count * step < 21600 || !!bars[to].open;
    boxes.push({from,to,start,forming,hi:Math.max(...part.map(b=>b.h)),lo:Math.min(...part.map(b=>b.l))});
  }
  let range = boxes.at(-1);
  if (range?.start !== today) {
    range = null;
    if (step === 60 && last.t >= today + 21600) {
      const part = five.filter(b=>b.t >= today && b.t < today+21600);
      if (completePeriod(part,today,today+21600,300)) {
        range = {start:today,from:bars.findIndex(b=>b.t>=today),forming:false,
          hi:Math.max(...part.map(b=>b.h)),lo:Math.min(...part.map(b=>b.l))};
      }
    }
  }
  return {boxes,last:range};
}

export function mergeSweeps(minor, major) {
  const unique = new Map();
  for (const s of [...minor,...major]) unique.set([s.i,s.side,s.p].join(':'),s);
  return [...unique.values()].sort((a,b)=>a.i-b.i);
}

export function zoneInputs(closed, atr) {
  const last = closed.at(-1);
  return last && {price:last.c,atr:atr[closed.length-1] || (last.h-last.l) || 1};
}
