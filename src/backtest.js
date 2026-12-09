import {parseBar} from './market.js';
const step=300, twoYears=730*86400;
const modes=Object.freeze([{id:'scalp',label:'Scalp',hold:6,reward:1.5},{id:'intraday',label:'Intraday',hold:24,reward:2}]);
export function parseBacktestCsv(csv,now=Date.now()){
  if(typeof csv!=='string'||csv.length>30_000_000)throw Error('Use an uncompressed CSV under 30 MB.');
  const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  const fields=lines.shift()?.toLowerCase().split(',').map(s=>s.trim());
  if(!fields||fields.length<5||fields.length>6||fields[0]!=='time'||['open','high','low','close'].some((key,i)=>fields[i+1]!==key)||(fields.length===6&&fields[5]!=='volume'))
    throw Error('Expected columns: time,open,high,low,close[,volume].');
  if(lines.length<100||lines.length>650_000)throw Error('Use 100 to 650,000 closed five-minute candles.');
  const out=[];
  for(const [i,line] of lines.entries()){
    const raw=line.split(',').map(s=>s.trim());
    if(raw.length!==fields.length||!/^\d{9,11}$/.test(raw[0]))throw Error('Invalid row '+(i+2)+'. Time must be UTC Unix seconds.');
    const bar=parseBar([raw[0],raw[1],raw[2],raw[3],raw[4],raw[5]??0],step);
    if(!bar||(out.length&&bar.time<=out.at(-1).time))throw Error('Invalid, duplicate or out-of-order candle at row '+(i+2)+'.');
    if(bar.time+step>now/1000)throw Error('Candle at row '+(i+2)+' has not closed yet.');
    out.push(bar);
  }
  return out;
}

function structuralSignals(bars){
  const found=[];let segment=0,high=null,low=null;
  for(let i=0;i<bars.length;i++){
    const b=bars[i];
    if(i&&b.time-bars[i-1].time!==step){segment=i;high=low=null;}
    if(high!==null&&b.close>high){
      if(low!==null)found.push({i,side:1,stop:low});
      high=null;
    }else if(low!==null&&b.close<low){
      if(high!==null)found.push({i,side:-1,stop:high});
      low=null;
    }
    if(i-segment<4)continue;
    const c=bars[i-2];
    let h=true,l=true;
    for(let j=i-4;j<=i;j++)if(j!==i-2){h&&=bars[j].high<c.high;l&&=bars[j].low>c.low;}
    if(h)high=c.high;if(l)low=c.low;
  }
  return found;
}

function evaluate(bars,signals,mode,cost,splitTime){
  let count=0,total=0,wins=0,incomplete=0,lastExit=-1;
  for(const signal of signals){
    const j=signal.i+1;
    const next=bars[j];
    if(!next||next.time<splitTime||j<=lastExit)continue;
    if(next.time-bars[signal.i].time!==step){incomplete++;continue;}
    const direction=signal.side, entry=next.open, unit=(entry-signal.stop)*direction;
    if(!Number.isFinite(unit)||unit<=0)continue;
    const target=entry+direction*unit*mode.reward;
    let exit,gap=false;
    for(let n=j;n<j+mode.hold;n++){
      const b=bars[n];lastExit=n;
      if(!b||(n>j&&b.time-bars[n-1].time!==step)){gap=true;break;}
      // For a bar touching both boundaries, assume the stop executes first.
      const loss=direction===1?b.low<=signal.stop:b.high>=signal.stop;
      const gain=direction===1?b.high>=target:b.low<=target;
      if(loss){exit=direction===1?Math.min(b.open,signal.stop):Math.max(b.open,signal.stop);break;}
      if(gain){exit=target;break;}
      if(n===j+mode.hold-1)exit=b.close;
    }
    if(gap||!Number.isFinite(exit)){incomplete++;continue;}
    const r=((exit-entry)*direction-cost)/unit;
    total+=r;wins+=r>0?1:0;count++;
  }
  return {count,meanR:count?total/count:null,wins,incomplete};
}
export function runBacktest(bars,costs){
  if(!Array.isArray(bars)||bars.length<100||!Array.isArray(costs)||costs.length!==2||
    costs.some(x=>!Number.isFinite(x)||x<=0||x>5000)||costs[1]<=costs[0])throw Error('Enter two positive USD cost assumptions in increasing order.');
  const from=bars[0].time,to=bars.at(-1).time,span=to+step-from;
  const coverage=bars.length/(span/step);
  const splitTime=from+Math.floor(span*.7/step)*step;
  const signals=structuralSignals(bars);
  const rows=modes.map(mode=>{
    const rounds=costs.map(cost=>({cost,...evaluate(bars,signals,mode,cost,splitTime)}));
    return {mode:mode.label,rounds,meetsNumericalRule:span>=twoYears&&coverage>=.95&&rounds.every(r=>r.count>=200&&r.meanR>0&&r.incomplete===0)};
  });
  return {from,to,coverage,span,splitTime,candles:bars.length,fullHistory:span>=twoYears,
    strategy:'Confirmed swing break (BOS), private research only',rows,validated:false};
}
