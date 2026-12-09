export const priceTick=price=>Math.round(price*100);
const amount=n=>priceTick(n)/100;
export function groupPriceLevels(items){
  const map=new Map();
  for(const x of items){
    if(!Number.isFinite(x.price)||x.price<=0)continue;
    const tick=priceTick(x.price), existing=map.get(tick)??{price:tick/100,labels:[],sources:[],side:x.side||'prior'};
    if(!existing.labels.includes(x.label))existing.labels.push(x.label);
    if(x.source&&!existing.sources.includes(x.source))existing.sources.push(x.source);
    if(existing.side!==(x.side||'prior'))existing.side='prior';
    map.set(tick,existing);
  }
  return [...map.values()].map(x=>({...x,label:x.labels.join(' / ')}));
}
export function upsertManual(existing,mark,limit=8){
  if(!Number.isFinite(mark.price)||mark.price<=0||!priceTick(mark.price))return {items:existing,status:'invalid'};
  const i=existing.findIndex(x=>priceTick(x.price)===priceTick(mark.price));
  if(i!==-1){
    const items=existing.slice();items[i]={...items[i],watch:items[i].watch||mark.watch};
    return {items,status:'existing'};
  }
  if(existing.length>=limit)return {items:existing,status:'limit'};
  return {items:[...existing,{...mark,price:amount(mark.price)}],status:'added'};
}
export function structureDrawings(events,zones,lastTime){
  const markerMap=new Map(),segments=new Map();
  const addMarker=(time,price,side,label)=>{
    const key=time+'|'+priceTick(price),x=markerMap.get(key)??{time,price:amount(price),side,labels:[]};
    if(!x.labels.includes(label))x.labels.push(label);
    if(x.side!==side)x.side='prior';
    markerMap.set(key,x);
  };
  const segment=(from,to,price,side,style)=>{
    if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||to>lastTime)return;
    const key=from+'|'+to+'|'+priceTick(price);
    const x=segments.get(key)??{key,from,to,price:amount(price),side,style};
    if(x.side!==side)x.side='prior';if(style==='solid')x.style=style;
    segments.set(key,x);
  };
  for(const x of events){
    if(x.type==='pivots'||x.time>lastTime||!(x.price>0))continue;
    addMarker(x.time,x.price,x.side,x.label);
    if(['breaks','sweeps'].includes(x.type))segment(x.originTime,x.time,x.price,x.side,'dashed');
  }
  for(const x of zones.slice(0,2)){
    if(x.time>lastTime)continue;
    for(const v of [x.high,x.low]){
      segment(x.originTime,x.time,v,x.side,'dashed');
      segment(x.time,lastTime,v,x.side,'solid');
    }
    addMarker(x.time,(x.high+x.low)/2,x.side,x.label+' confirmed');
  }
  return {segments:[...segments.values()],markers:[...markerMap.values()].sort((a,b)=>a.time-b.time).map(x=>({...x,label:x.labels.join(' / ')}))};
}
