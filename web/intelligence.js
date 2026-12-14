import {createTape, futureValue, flowPressure} from './flow.js';

const byId = id => document.getElementById(id);
const set = (id,text) => {
  const el = byId(id);
  if (el.textContent !== text) el.textContent = text;
};
const fmt = (n,d=2) => n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const utc = time => new Date(time).toISOString().slice(11,19);
const endpoints = {
  oi:'fapi/v1/openInterest?symbol=BTCUSDT',
  funding:'fapi/v1/premiumIndex?symbol=BTCUSDT',
  accounts:'futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=5m&limit=1'
};

function meter(a,b,bar,left,right,n,m) {
  const share = n+m > 0 ? n/(n+m)*100 : null;
  set(a,left+' '+(share === null ? '—' : fmt(share,1)+'%'));
  set(b,right+' '+(share === null ? '—' : fmt(100-share,1)+'%'));
  byId(bar).parentElement.hidden = share === null;
  byId(bar).style.width = (share ?? 0)+'%';
}

export function intelligence(now, notify, redraw) {
  const tape = createTape(), future = {};
  let active = false, controller, next = 0, lastAlert = 0, lastList = '', lastPrint;
  const minimum = () => Number(byId('whaleMin').value);
  async function refresh() {
    const request = controller = new AbortController();
    const timer = setTimeout(()=>request.abort(),8500);
    next = Date.now()+60000;
    await Promise.all(Object.entries(endpoints).map(async ([key,path])=>{
      try {
        const res = await fetch('https://fapi.binance.com/'+path,{signal:request.signal,cache:'no-store',credentials:'omit'});
        if (!res.ok) throw Error();
        const raw = await res.json();
        if (controller === request) future[key] = raw;
      } catch {
        if (controller === request) delete future[key];
      }
    }));
    clearTimeout(timer);
    if (controller === request) { controller = null; render(); }
  }
  function render() {
    if (!active) return;
    if (document.hidden) { tape.read(now()); return; }
    if (!controller && Date.now() >= next && navigator.onLine) void refresh();
    const clock = now(), {buy,sell,partial,prints} = tape.read(clock);
    const fresh = navigator.onLine && lastPrint && clock-lastPrint.time < 15000;
    meter('buyPct','sellPct','buyBar','Buy','Sell',buy,sell);
    set('tapeState','Taker volume · '+fmt(buy+sell,4)+' BTC observed in 60s'+
      (fresh ? '' : ' · '+(lastPrint?'Stale':'Waiting'))+(partial?' · Sampled':''));
    const pressure=flowPressure(buy,sell,fresh);
    set('quickBuy',pressure?fmt(pressure.buy,1)+'%':'—');
    set('quickSell',pressure?fmt(pressure.sell,1)+'%':'—');
    byId('quickFlowBar').hidden=!pressure;
    byId('quickFlowFill').style.width=(pressure?.buy??0)+'%';
    set('flowShortcutValue','Binance Spot · Observed in 60s' + (pressure ? (partial?' · sampled':'')
      : fresh ? ' · no observed volume' : lastPrint ? ' · feed stale' : ' · waiting for trades'));
    const list = prints.filter(t=>t.value>=minimum()).slice(0,4);
    const key = list.map(t=>t.id).join(',') || 'empty';
    if (key !== lastList) {
      lastList = key;
      byId('prints').replaceChildren(...list.map(t=>{
        const row = document.createElement('div');
        row.className = 'flowPair '+t.side;
        for (const part of [utc(t.time), t.side.toUpperCase(),fmt(t.price),fmt(t.value/1000,1)+'K']) {
          const span = document.createElement('span');
          span.textContent = part;
          row.append(span);
        }
        return row;
      }));
      if (!list.length) set('prints','No qualifying trades observed');
      redraw();
    }
    const oi = futureValue('oi',future.oi,clock);
    const funding = futureValue('funding',future.funding,clock);
    const ratio = futureValue('accounts',future.accounts,clock);
    set('oiValue',oi ? fmt(oi.value)+' BTC' : '—');
    set('fundingValue',funding ? fmt(funding.value*100,5)+'%' : '—');
    set('ratioValue',ratio ? fmt(ratio.value,3) : '—');
    meter('longPct','shortPct','longBar','Long','Short',ratio?.long,ratio?.short);
    byId('quickFutures').hidden=!(oi||funding);
    set('quickFunding',funding?fmt(funding.value*100,5)+'%':'—');
    set('quickOi',oi?fmt(oi.value,1)+' BTC':'—');
    const stamps = [oi,funding,ratio].filter(Boolean).map(v=>v.time);
    set('futureState',(stamps.length ? 'Oldest snapshot '+utc(Math.min(...stamps))+' UTC' : '')+
      (stamps.length === 3 ? '' : controller ? ' Updating…' : ' Some data unavailable or stale'));
  }
  byId('whaleMin').onchange = () => { render(); redraw(); };
  setInterval(render,1000);
  document.addEventListener('visibilitychange',render);
  return {
    enable(enabled) {
      active = enabled;
      byId('intel').hidden = !enabled;
      byId('futuresIntel').hidden = !enabled;
      if (!enabled) {
        set('flowShortcutValue','Binance Spot · Trade feed unavailable');
        for(const id of ['quickBuy','quickSell','quickFunding','quickOi','quickDelta','quickCvd'])set(id,'—');
        for(const id of ['quickFlowBar','quickFutures','quickClosedFlow'])byId(id).hidden=true;
      }
      if (!active) { controller?.abort(); controller = null; next = 0; }
      render();
    },
    trade(t, transport) {
      if (!active) return;
      const print = tape.accept(t,transport);
      lastPrint = t;
      if (print && now()-print.time < 5000 && print.value >= minimum() && byId('whaleToast').checked &&
          !document.hidden && now()-lastAlert > 5000) {
        lastAlert = now();
        notify('Binance '+print.side+' · '+fmt(print.value,0)+' USDT at '+fmt(t.price),4000);
      }
    },
    closed(points, frame, step) {
      const end = points.at(-1);
      set('flowFrame',frame+' · Binance');
      set('flowDelta',end ? fmt(end.delta,4) : '—');
      set('flowCvd',end ? fmt(end.cvd,4) : '—');
      byId('quickClosedFlow').hidden=!active||!end;
      set('quickDeltaLabel',frame+' closed Δ');
      set('quickDelta',end?fmt(end.delta,2)+' BTC':'—');
      set('quickCvd',end?fmt(end.cvd,2)+' BTC':'—');
      set('flowRange',end ? points.length+' closed bars · through '+new Date((end.time+step)*1000).toISOString().slice(0,16).replace('T',' ')+' UTC' : 'Waiting for closed bars');
    },
    draw(ctx, step, x, y, colors) {
      const limit = minimum();
      ctx.save();
      for (const t of tape.read(now()).prints) {
        if (t.value < limit) continue;
        const px = x(Math.floor(t.time/1000/step)*step), py = y(t.price);
        if (px == null || py == null) continue;
        ctx.strokeStyle = ctx.fillStyle = t.side === 'buy' ? colors.up : colors.down;
        ctx.beginPath();
        ctx.arc(px,py,t.value>=1e6?14:t.value>=5e5?10:t.value>=1e5?7:4,0,2*Math.PI);
        ctx.globalAlpha = 0.22;
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.stroke();
      }
      ctx.restore();
    }
  };
}
