// Times are UTC seconds. Every feature is evaluated as of the execution candle close.
export function oiHistory(rows,step,now) {
  const result=new Map();
  if(!Array.isArray(rows))return result;
  for(const row of rows) {
    const time=row?.timestamp/1000;
    const size=Number(row?.sumOpenInterest);
    if(row?.symbol!=='BTCUSDT'||!Number.isSafeInteger(row.timestamp)||time%step||time>now||
        !Number.isFinite(size)||size<=0)continue;
    result.set(time,result.has(time)?null:size);
  }
  return result;
}

export function closedMap(rows,step,now) {
  return new Map((rows??[]).filter(b=>b.final===true&&b.time+step<=now).map(b=>[b.time,b]));
}

function windowAt(map,end,step,n) {
  const bars=[];
  for(let k=n;k>0;k--) {
    const b=map.get(end-k*step);
    if(!b)return;
    bars.push(b);
  }
  return bars;
}

function bias(map,step,end) {
  const bars=windowAt(map,Math.floor(end/step)*step,step,10);
  if(!bars)return null;
  return Math.sign(bars.at(-1).close-bars.reduce((sum,b)=>sum+b.close,0)/10);
}

// Compare the price and cumulative delta at the two successive six-bar extremes.
export function evidence(ctx,end) {
  const {base,step,oi}=ctx;
  const bars=windowAt(base,end,step,13);
  if(!bars)return;
  const b=bars.at(-1),prior=bars.slice(0,-1);
  const top=Math.max(...prior.map(c=>c.high)),floor=Math.min(...prior.map(c=>c.low));
  const sweepUp=b.low<floor && b.close>floor && b.close<=top;
  const sweepDown=b.high>top && b.close<top && b.close>=floor;
  const deltas=bars.map(c=>Number.isFinite(c.buy)&&c.buy>=0&&c.buy<=c.volume ? 2*c.buy-c.volume : null);
  let sum=0;
  const cvd=deltas.map(v=>sum+=v??0);
  const inputs=[bias(ctx.middle,ctx.midStep,end),bias(ctx.higher,ctx.highStep,end)];
  // Lag historical OI one whole interval. Never substitute today's OI for missing history.
  const a=oi.get(end-step*2),z=oi.get(end-step);
  const interest=a>0&&z>0?(z/a-1)*100:null;
  const risk=prior.reduce((n,c)=>n+c.high-c.low,0)/prior.length;
  function evaluate(d) {
    const long=d===1,key=long?'low':'high';
    function extreme(start){
      let index=start;
      for(let i=start+1;i<start+6;i++)if(d*(bars[i][key]-bars[index][key])<0)index=i;
      return index;
    }
    const left=extreme(1),right=extreme(7);
    const divergence=deltas.includes(null)?null:
      (bars[right][key]-bars[left][key])*d<0 && (cvd[right]-cvd[left])*d>0;
    const breakout=long?b.close>top:b.close<floor;
    const sweep=sweepUp!==sweepDown&&(long?sweepUp:sweepDown);
    const trigger=breakout?'Range break':sweep?'Sweep & reclaim':null;
    const tests=[
      !!trigger,
      long?b.low>bars.at(-3).high:b.high<bars.at(-3).low,
      deltas.at(-1)==null?null:deltas.at(-1)*d>0,
      deltas.slice(-5).includes(null)?null:(cvd.at(-1)-cvd.at(-6))*d>0,
      divergence,
      ...inputs.map(v=>v==null?null:v===d),
      interest==null?null:interest>0
    ];
    return {d,trigger,tests,score:tests.filter(Boolean).length,complete:!tests.includes(null)};
  }
  return {end,risk,interest,delta:deltas.at(-1),long:evaluate(1),short:evaluate(-1)};
}

export function candidate(e,min) {
  if(!e||!(e.risk>0))return;
  return [e.long,e.short].find(s=>s.complete&&s.trigger&&s.score>=min);
}

export function alertable(e,min,now,armedAt,last,ready) {
  if(!ready||!e||e.end<=Math.max(armedAt,last)||now<e.end||now-e.end>90)return;
  return candidate(e,min);
}

function summary(trades,fee) {
  let net=0,peak=0,dd=0,wins=0;
  for(const t of trades) {
    const r=t.gross-fee/10000*t.entry/t.risk;
    net+=r;
    peak=Math.max(peak,net);
    dd=Math.max(dd,peak-net);
    if(r>0)wins++;
  }
  return {count:trades.length,wins,mean:trades.length?net/trades.length:null,dd,net,fee};
}

// Chronological split, no position crossing the split. Stops win ties and gaps pay the worse open.
export function study(ctx,min,fee) {
  if(![3,4,5,6,7,8].includes(min)||!Number.isFinite(fee)||fee<1||fee>100)throw Error('Invalid study settings');
  const {step,base}=ctx;
  const times=[...base.keys()].sort((a,b)=>a-b);
  if(times.length<60)return;
  const start=times[0],end=times.at(-1)+step,span=end-start;
  const split=start+Math.floor(span/step*0.7)*step;
  const trades=[],costs=[fee,2*fee];
  let busy=start,missing=0,excluded=0,ambiguous=0,signals=0;
  for(const time of times) {
    const close=time+step;
    if(time<start+12*step||close<busy)continue;
    const e=evidence(ctx,close);
    if(!e?.long.complete||!e.short.complete){missing++;continue;}
    const side=candidate(e,min);
    if(!side)continue;
    signals++;
    const limit=time<split?split:end;
    const entry=base.get(close)?.open;
    const d=side.d,risk=e.risk;
    const stop=entry-risk*d,target=entry+2*risk*d;
    let exit,at,tie=false;
    for(let k=0;k<12;k++) {
      const t=close+k*step;
      if(t>=limit)break;
      const bar=base.get(t);
      if(!bar)break;
      const hitStop=d===1?bar.low<=stop:bar.high>=stop;
      const hitTarget=d===1?bar.high>=target:bar.low<=target;
      if((bar.open-stop)*d<=0)exit=bar.open;
      else if(hitStop){exit=stop;tie=hitTarget;}
      else if(hitTarget)exit=target;
      else if(k===11)exit=bar.close;
      if(exit!=null){at=t+step;break;}
    }
    if(!Number.isFinite(exit)){excluded++;busy=Math.min(limit,close+12*step);continue;}
    if(tie)ambiguous++;
    trades.push({time,entry,risk,at,d,score:side.score,gross:(exit-entry)*d/risk});
    busy=at;
  }
  const hold=trades.filter(t=>t.time>=split);
  const holdout=costs.map(f=>summary(hold,f));
  const coverage=times.length*step/span;
  const checks=[span>=730*86400,coverage>=0.95,missing===0&&excluded===0,hold.length>=200,
    holdout.every(s=>s.mean!=null&&s.mean>0)];
  return {start,end,split,coverage,signals,missing,excluded,ambiguous,trades,holdout,checks,
    development:summary(trades.filter(t=>t.time<split),fee),validated:false};
}
