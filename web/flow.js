// Use only the continuous suffix of confirmed Binance klines. No guessed volume across gaps.
export function closedFlow(bars, step) {
  const points = [];
  for (const bar of bars) {
    if (!bar.final) break;
    if (points.length && bar.time !== points.at(-1).time + step) points.length = 0;
    if (!Number.isFinite(bar.buy) || bar.buy < 0 || bar.buy > bar.volume) {
      points.length = 0;
      continue;
    }
    const delta = 2 * bar.buy - bar.volume;
    points.push({ time:bar.time, delta, cvd:(points.at(-1)?.cvd ?? 0) + delta });
  }
  return points;
}

export function createTape() {
  let last = -1;
  const buckets = new Map(), prints = [];
  function accept(t, transport) {
    if (t.id <= last) return;
    const gap = last !== -1 && t.id !== last + 1;
    last = t.id;
    const second = Math.floor(t.time / 1000);
    const b = buckets.get(second) ?? {buy:0, sell:0, partial:false};
    buckets.set(second,b);
    if (gap || !t.side || transport !== 'direct') b.partial = true;
    if (!t.side) return;
    b[t.side] += t.qty;
    const value = t.price * t.qty;
    if (value < 50000) return;
    const print = {...t,value};
    prints.unshift(print);
    if (prints.length > 200) prints.pop();
    return print;
  }
  function read(now) {
    let buy = 0, sell = 0, partial = false;
    for (const [time,b] of buckets) {
      if (time <= Math.floor(now/1000)-60) { buckets.delete(time); continue; }
      buy += b.buy;
      sell += b.sell;
      partial ||= b.partial;
    }
    while (prints.length && prints.at(-1).time < now-3600000) prints.pop();
    return {buy,sell,partial,prints};
  }
  return {accept,read};
}

export function futureValue(key, raw, now) {
  const row = key === 'accounts' ? raw?.[0] : raw;
  const time = key === 'accounts' ? row?.timestamp : row?.time;
  if (row?.symbol !== 'BTCUSDT' || !Number.isSafeInteger(time) ||
      time > now+5000 || now-time > (key === 'accounts' ? 720000 : 120000)) return;
  const number = v => typeof v === 'string' && v.trim() && Number.isFinite(+v) ? +v : NaN;
  if (key === 'oi') {
    const value = number(row.openInterest);
    if (value > 0) return {time,value};
  } else if (key === 'funding') {
    const value = number(row.lastFundingRate);
    if (Number.isFinite(value)) return {time,value};
  } else if (key === 'accounts') {
    const long = number(row.longAccount), short = number(row.shortAccount);
    if (long >= 0 && short > 0 && long <= 1 && short <= 1 && Math.abs(long+short-1)<0.001)
      return {time,long,short,value:long/short};
  }
}


// Share of observed taker volume, not an indicator vote or a forecast.
export function flowPressure(buy,sell,fresh){
  const total=buy+sell;
  if(!fresh || ![buy,sell,total].every(Number.isFinite) || buy<0 || sell<0 || total<=0)return null;
  const share=100*buy/total;
  return {buy:share,sell:100-share};
}
