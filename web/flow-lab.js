import {sessionTrades,profile,depthStats,comparison,clusters} from './microstructure.js';
import {streams} from './flow-streams.js';

const el=id=>document.getElementById(id);
const put=(id,s)=>{if(el(id).textContent!==s)el(id).textContent=s;};
const fmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
const utc=t=>new Date(t).toISOString().slice(11,19);
const money=v=>fmt(v/1000,1)+'K';
function row(cls,...values) {
  const div=document.createElement('div');
  div.className=cls;
  for(const text of values){
    const span=document.createElement('span');
    span.textContent=text;
    div.append(span);
  }
  return div;
}

function heatmap(history,now) {
  const frames=history.filter(f=>now-f.time<120000);
  const latest=frames.at(-1),prev=frames.at(-2);
  const fresh=latest&&now-latest.time<5000;
  const span=Math.max(10000,Math.min(120000,Math.ceil((now-(frames[0]?.time??now)+1000)/10000)*10000));
  put('filmStatus',latest?'20 levels · '+span/1000+'s · '+utc(latest.time)+' UTC'+(fresh?'':' · Stale'):'Waiting for depth');
  if(fresh){
    const {bid,ask}=depthStats(latest,prev && latest.time-prev.time<2500?prev:null);
    for(const [key,d] of [['Bid',bid],['Ask',ask]])
      put('wall'+key,key+(d.wall?' wall':' peak')+' · '+fmt(d.top.v,4)+' BTC @ '+fmt(d.top.p));
    const change=d=>d.comparable?'+'+fmt(d.added)+' / −'+fmt(d.removed):'—';
    put('bookChange','Stack / pull · BTC since prior snapshot · bids '+change(bid)+' · asks '+change(ask));
  }else for(const id of ['wallBid','wallAsk','bookChange'])put(id,'');
  if(!el('depthFilm').closest('details').open)return;
  const ctx=el('depthFilm').getContext('2d');
  ctx.clearRect(0,0,660,320);
  if(!latest)return;
  const low=Math.min(...frames.map(f=>f.bids.at(-1).p)),high=Math.max(...frames.map(f=>f.asks.at(-1).p));
  const peak=Math.max(...frames.flatMap(f=>[...f.bids,...f.asks].map(l=>l.v)));
  for(const f of frames){
    const x=548-548*(now-f.time)/span;
    for(const levels of [f.bids,f.asks]){
      ctx.fillStyle=levels===f.bids?'#29efc4':'#ff695e';
      for(const l of levels){
        ctx.globalAlpha=0.08+0.92*Math.sqrt(l.v/peak);
        ctx.fillRect(x-548000/span,8+274*(high-l.p)/(high-low),548000/span+0.5,5);
      }
    }
  }
  ctx.globalAlpha=1;
  ctx.fillStyle='#efdaac';ctx.font='20px monospace';
  ctx.fillText(fmt(high),554,22);ctx.fillText(fmt(low),554,286);
  ctx.fillText('−'+span/1000+'s',6,312);ctx.fillText('−'+span/2000+'s',250,312);ctx.fillText('Now',510,312);
}

function ladder(foot,range) {
  const levels=(foot?.bins??[]).slice(-500).reverse().map(b=>{
    const div=row('ladder',fmt(b.sell,4)+(b.imbalance==='sell'?' ▼':''),b.p+(b.absorption?' A':''),fmt(b.buy,4)+(b.imbalance==='buy'?' ▲':''));
    for(const [cell,amount,color] of [[div.firstChild,b.sell,'--down'],[div.lastChild,b.buy,'--up']])
      cell.style.background='color-mix(in srgb,var('+color+') '+(amount/foot.poc.vol*38)+'%,transparent)';
    return div;
  });
  el('footprint').replaceChildren(...levels);
  if(!foot)put('footprint','No observed fills');
  put('valueArea',range?'POC '+range.poc.p+'  ·  VAH '+range.vah+'  ·  VAL '+range.val:'No observed fills');
  el('profileRows').replaceChildren(...(range?.bins??[]).slice(-500).reverse().map(b=>{
    const div=row('band'+(b===range.poc?' peak':''),b.p,fmt(b.vol,4));
    const bar=document.createElement('i');
    bar.style.width=100*b.vol/range.poc.vol+'%';
    bar.style.background='linear-gradient(90deg,var(--up) '+100*b.buy/b.vol+'%,var(--down) 0)';
    div.insertBefore(bar,div.lastChild);
    return div;
  }));
}

export function flowLab(now,frame,notify,redraw) {
  const tape=sessionTrades(),feed=streams(now),data=feed.data;
  let active=false,range,spot,spike=false,lastAlert=-Infinity;
  const marks=[];
  function update() {
    if(!active||document.hidden){feed.stop();return;}
    feed.tick();
    const clock=now(),{rows,partial}=tape.read(clock);
    const size=Number(el('binSize').value), seconds=Number(el('rangeMode').value);
    const step=frame()*1000;
    const start=Math.floor(clock/step)*step-Number(el('footBars').value)*step;
    const foot=profile(rows,start,start+step,size);
    put('footTime',utc(start)+' UTC · '+step/60000+'m · observed BTC'+(partial?' · Sampled':''));
    let from=clock-seconds*1000,to=clock+1;
    if(!seconds){
      const day=Math.floor(clock/86400000)*86400000;
      to=day+el('labTo').valueAsNumber;
      if(to>clock)to-=86400000;
      from=Math.floor(to/86400000)*86400000+el('labFrom').valueAsNumber;
      if(from>to)from-=86400000;
    }
    const valid=to>from&&to-from<=3600001&&from>=clock-3600000;
    range=valid?profile(rows,from,to,size):null;
    put('profileState',!valid?'Choose a range within the last hour':(seconds?'Developing':'Fixed')+' · '+fmt(range?.total,4)+' BTC · '+(partial?'Sampled':'Observed')+
      (rows.length?' since '+utc(rows[0].time)+' UTC':''));
    if(el('footprint').closest('details').open) ladder(foot,range);
    if(!el('flow-book').hidden && !el('pane-flow').hidden)heatmap(data.film,clock);
    const btc=data.quotes['BTC/USD'],fx=data.quotes['USDT/USD'],mark=data.mark;
    const {basis,spread}=comparison(spot,mark,btc,fx,clock);
    const fresh=mark&&clock-mark.time<=6000;
    put('spotRef',fmt(spot&&clock-spot.time<=15000?spot.price:null));
    put('perpRef',fmt(fresh?mark.price:null));
    put('basisPct',basis==null?'—':fmt(basis,4)+'%');
    put('premiumPct',data.premium&&clock-data.premium.time<150000?fmt(data.premium.value,4)+'%':'—');
    put('krakenMid',fmt(btc&&clock-btc.time<=15000?btc.price:null));
    put('krakenGap',fmt(spread));
    put('compareNote',(Math.abs(basis)>=0.1?'Divergence ≥ 0.10% · ':'')+
      (spread==null?'Awaiting synchronized quotes':'Converted at '+fmt(fx.price,5)+' USD per USDT')+' · Premium uses last closed minute.');
    if(!fresh || (marks.length && mark.time-marks.at(-1).time>6000))marks.length=0;
    if(fresh&&marks.at(-1)?.time!==mark.time)marks.push(mark);
    while(marks.length&&marks[0].time<clock-60000)marks.shift();
    const move=fresh&&marks.length&&clock-marks[0].time>=55000?100*(mark.price/marks[0].price-1):null;
    while(data.events.length&&data.events.at(-1).time<clock-3600000)data.events.pop();
    const result=clusters(data.events,clock,move);
    const ready=fresh&&data.confirmed;
    put('liqFeed',ready?'Subscribed · sampled · last 60s':'Feed unavailable or connecting · reports may be missing');
    const total=v=>ready||v?money(v):'—';
    put('longLiq','Long '+total(result.long));
    put('shortLiq','Short '+total(result.short));
    put('spikeState',result.spike?'Spike observed'+(result.squeeze&&ready?' · Possible '+result.squeeze.toLowerCase()+' squeeze':''):ready?'Below spike threshold':'Waiting for feed');
    if(ready&&result.spike&&!spike&&el('spikeAlert').checked&&clock-lastAlert>60000){
      lastAlert=clock;notify('Liquidation spike · '+money(result.long+result.short)+' USDT reported',5000);
    }
    spike=result.spike;
    el('liqClusters').replaceChildren(...result.groups.slice(0,3).map(g=>row('flowPair',g.price+'–'+(g.price+50),g.count+' reports',money(g.value))));
    el('liqReports').replaceChildren(...data.events.slice(0,5).map(e=>row('flowPair '+(e.side==='long'?'sell':'buy'),utc(e.time),e.side,fmt(e.price),money(e.value))));
    if(!result.groups.length)put('liqClusters','None observed');
    if(!data.events.length)put('liqReports','No reports observed');
    redraw();
  }
  for(const id of ['labFrom','labTo','footBars','binSize'])el(id).onchange=update;
  el('rangeMode').onchange=()=>{
    el('fixedBounds').hidden=el('rangeMode').value!=='fixed';
    el('labFrom').value=utc(now()-300000);
    el('labTo').value=utc(now());
    update();
  };
  setInterval(()=>{if(active&&!document.hidden)update();},1000);
  document.addEventListener('visibilitychange',update);
  return {
    enable(value){active=value;el('flowLab').hidden=!value;el('futuresLab').hidden=!value;update();},
    trade(t,source){if(active){tape.add(t,source);spot=t;}},
    draw(ctx,W,H,on,x,y,colors){
      if(!active)return;
      ctx.save();
      if(on.traded&&range){
        for(const b of range.bins){
          const top=y(b.p+range.size),bottom=y(b.p);
          if(top==null||bottom==null||bottom<0||top>H)continue;
          const width=W*0.22*b.vol/range.poc.vol;
          ctx.globalAlpha=0.4;
          ctx.fillStyle=colors.down;ctx.fillRect(W-width,top,width,Math.max(1,bottom-top-1));
          ctx.fillStyle=colors.up;ctx.fillRect(W-width,top,width*b.buy/b.vol,Math.max(1,bottom-top-1));
        }
        ctx.globalAlpha=0.92;ctx.fillStyle=colors.gold;ctx.font='11px monospace';
        const labels=[];
        for(const [label,p] of [['POC',range.poc.p],['VAH',range.vah],['VAL',range.val]]){
          const py=y(p);
          if(py==null||py<0||py>H)continue;
          ctx.fillRect(W*0.78,py,W*0.22,1);
          if(labels.every(y=>Math.abs(y-py)>13)){
            ctx.fillText(label,W*0.78-24,py+3);
            labels.push(py);
          }
        }
      }
      if(on.forced)for(const t of data.events){
        const px=x(Math.floor(t.time/1000/frame())*frame()),py=y(t.price);
        if(px==null||py==null||py<0||py>H)continue;
        ctx.strokeStyle=t.side==='long'?colors.down:colors.up;
        ctx.lineWidth=2;ctx.beginPath();ctx.arc(px,py,Math.min(18,4+Math.sqrt(t.value/5000)),0,Math.PI*2);ctx.stroke();
        ctx.fillStyle=ctx.strokeStyle;ctx.font='bold 10px monospace';ctx.fillText(t.side==='long'?'L':'S',px-3,py+3);
      }
      ctx.restore();
    }
  };
}
