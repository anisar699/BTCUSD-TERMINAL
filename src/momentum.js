export function rsi(bars,n=14){
  let gains=0,losses=0;
  return bars.flatMap((bar,i)=>{
    if(!i)return [];
    const delta=bar.close-bars[i-1].close,up=Math.max(0,delta),down=Math.max(0,-delta);
    if(i<=n){gains+=up;losses+=down;if(i!==n)return [];gains/=n;losses/=n;}
    else{gains=(gains*(n-1)+up)/n;losses=(losses*(n-1)+down)/n;}
    return [{time:bar.time,value:losses===0?(gains===0?50:100):100-100/(1+gains/losses)}];
  });
}
const emaArray=(values,n)=>{
  const k=2/(n+1);let x;
  return values.map(v=>(x=x===undefined?v:v*k+x*(1-k)));
};
export function macd(bars){
  const c=bars.map(x=>x.close),fast=emaArray(c,12),slow=emaArray(c,26);
  const mac=fast.map((v,i)=>v-slow[i]), signal=emaArray(mac,9);
  return bars.flatMap((x,i)=>i<33?[]:[{time:x.time,value:mac[i],signal:signal[i],hist:mac[i]-signal[i]}]);
}
export function fibLevels(events){
  const p=events.filter(x=>x.type==='pivots');
  const current=p.at(-1),past=p.slice(0,-1).reverse().find(x=>x.label!==current?.label);
  if(!past||current.price===past.price)return [];
  return [.382,.5,.618].map(r=>({label:'Fib '+(r*100).toFixed(1)+'%',price:current.price+(past.price-current.price)*r}));
}
