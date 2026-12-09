export function overlays(bars, period=20) {
  let total=0,squares=0,utcDay=-1,volume=0,notional=0;
  const middle=[],upper=[],lower=[],vwap=[];
  for(const [i,b] of bars.entries()){
    if(i>=period){const price=bars[i-period].close;total-=price;squares-=price*price;}
    total+=b.close;squares+=b.close*b.close;
    if(i>=period-1){
      const mean=total/period, sigma=Math.sqrt(Math.max(0,squares/period-mean*mean));
      middle.push({time:b.time,value:mean});upper.push({time:b.time,value:mean+2*sigma});lower.push({time:b.time,value:mean-2*sigma});
    }
    const nextDay=Math.floor(b.time/86400);
    if(nextDay!==utcDay){utcDay=nextDay;volume=notional=0;}
    const v=b.volume||0;
    volume+=v;notional+=v*(b.high+b.low+b.close)/3;
    if(volume>0)vwap.push({time:b.time,value:notional/volume});
  }
  return {middle,upper,lower,vwap};
}

export function crossed(before,after,level){
  return [before,after,level].every(Number.isFinite)&&((before<level&&after>=level)||(before>level&&after<=level));
}
