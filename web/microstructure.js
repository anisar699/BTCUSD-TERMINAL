// Observed BTC fills, kept in a bounded session window. Never synthesize a trade from OHLC.
export function sessionTrades() {
  const rows=[];
  let last=-1, gap=-Infinity, trimmed=false;
  function add(t,source) {
    if(t.id<=last)return;
    if((last>=0 && last+1!==t.id)||source!=='direct'||!t.side)gap=t.time;
    last=t.id;
    if(!t.side)return;
    rows.push(t);
    if(rows.length>50000){rows.splice(0,5000);trimmed=true;}
  }
  function read(now) {
    let i=0;
    while(i<rows.length && rows[i].time<now-3600000)i++;
    if(i)rows.splice(0,i);
    return {rows,partial:trimmed||gap>=now-3600000};
  }
  return {add,read};
}

export function profile(rows,from,to,size) {
  const map=new Map();
  let last,low=Infinity,high=-Infinity,total=0;
  for(const t of rows) {
    if(t.time<from||t.time>=to)continue;
    const p=Math.floor(t.price/size)*size;
    const b=map.get(p)??{p,buy:0,sell:0};
    b[t.side]+=t.qty;
    map.set(p,b);
    total+=t.qty;
    last=t.price;
    low=Math.min(low,t.price);
    high=Math.max(high,t.price);
  }
  if(!total)return null;
  const bins=[...map.values()].sort((a,b)=>a.p-b.p);
  let peak=0;
  for(const [i,b] of bins.entries()) {
    b.vol=b.buy+b.sell;
    if(b.vol>bins[peak].vol)peak=i;
    b.imbalance=b.vol>=0.1 && Math.max(b.buy,b.sell)>=3*Math.min(b.buy,b.sell)
      ? b.buy>b.sell?'buy':'sell':null;
    // High one-sided flow at the extreme with a subsequent move away. Heuristic only.
    b.absorption=b.vol>=1 && (b.imbalance==='sell' && low<b.p+size && last>=b.p+size ||
      b.imbalance==='buy' && high<b.p+size && last<b.p);
  }
  let a=peak,z=peak,covered=bins[peak].vol;
  while(covered<total*0.7 && (a>0||z<bins.length-1)) {
    if((bins[a-1]?.vol??-1)>=(bins[z+1]?.vol??-1))covered+=bins[--a].vol;
    else covered+=bins[++z].vol;
  }
  return {bins,total,poc:bins[peak],val:bins[a].p,vah:bins[z].p+size,size};
}

export function depthStats(book,previous) {
  function side(key) {
    const levels=book[key], old=previous?.[key]??[];
    const top=levels.reduce((best,l)=>l.v>best.v?l:best);
    const avg=levels.reduce((n,l)=>n+l.v,0)/levels.length;
    // Compare only the price range present in both snapshots. Exclude levels rolling out of view.
    const domain=xs=>[Math.min(...xs.map(x=>x.p)),Math.max(...xs.map(x=>x.p))];
    const [l,h]=domain(levels),[a,b]=domain(old);
    const lower=Math.max(l,a),upper=Math.min(h,b);
    let added=0,removed=0;
    const diff=new Map(old.map(x=>[x.p,-x.v]));
    for(const x of levels)diff.set(x.p,(diff.get(x.p)??0)+x.v);
    for(const [p,d] of diff)if(p>=lower&&p<=upper){
      if(d>0)added+=d;
      else removed-=d;
    }
    return {top,wall:top.v>=avg*3,added,removed,comparable:lower<=upper};
  }
  return {bid:side('bids'),ask:side('asks')};
}

export function liquidation(data,now) {
  const o=data?.o;
  if(data?.e!=='forceOrder'||o?.s!=='BTCUSDT'||!['SELL','BUY'].includes(o.S)||
    !Number.isSafeInteger(o.T)||now-o.T>30000||o.T>now+3000)return;
  const price=Number(o.ap),qty=Number(o.z);
  if(!(price>0&&qty>0&&Number.isFinite(price*qty)))return;
  const side=o.S==='SELL'?'long':'short';
  return {time:o.T,side,price,value:price*qty,key:[o.T,o.S,o.ap,o.z].join('/')};
}

export function clusters(events,now,move) {
  const groups=new Map();
  let long=0,short=0;
  for(const t of events) {
    if(t.time<now-300000)continue;
    const price=Math.floor(t.price/50)*50;
    const group=groups.get(price)??{price,value:0,count:0};
    group.value+=t.value;
    group.count++;
    groups.set(price,group);
    if(t.time>=now-60000) {
      if(t.side==='long')long+=t.value;
      else short+=t.value;
    }
  }
  const spike=long+short>=100000;
  let squeeze=null;
  if(spike && Number.isFinite(move)){
    if(move>=0.2 && short>long*2)squeeze='Short';
    if(move<=-0.2 && long>short*2)squeeze='Long';
  }
  return {long,short,spike,squeeze,groups:[...groups.values()].filter(g=>g.count>=2).sort((a,b)=>b.value-a.value)};
}

export function comparison(spot,mark,btc,fx,now) {
  const recent=(q,age)=>q?.price>0 && Number.isFinite(q.price)&&now-q.time<=age&&q.time<=now+3000;
  if(!recent(spot,15000))return {};
  const comparable=recent(mark,6000) && Math.abs(mark.time-spot.time)<=5000;
  return {
    basis:comparable ? 100*(mark.price/spot.price-1):undefined,
    spread:recent(btc,15000)&&recent(fx,60000)?spot.price*fx.price-btc.price:undefined
  };
}
