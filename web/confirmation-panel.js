import {alertable,candidate,closedMap,evidence,oiHistory,study} from './confirmation.js';

const el=id=>document.getElementById(id);
const date=t=>new Date(t*1000).toISOString().slice(0,16).replace('T',' ');
const set=(id,value)=>{if(el(id).textContent!==value)el(id).textContent=value;};
const format=v=>v==null?'—':v.toFixed(3);
const mark=v=>v==null?'—':v?'Yes':'No';
function row(...cells) {
  const line=document.createElement('div');
  for(const value of cells){
    const span=document.createElement('span');
    span.textContent=value;
    if(value==='Yes'||value==='Met')span.className='met';
    line.append(span);
  }
  return line;
}

function report(result,min,mode) {
  const box=el('cfReport');
  box.replaceChildren();
  if(!result){box.textContent='Waiting for 60 closed execution candles.';return;}
  function note(tag,text){
    const node=document.createElement(tag);
    node.textContent=text;
    box.append(node);
  }
  note('strong',mode.name+' · '+min+'/8 minimum · Unvalidated');
  note('p',date(result.start)+' to '+date(result.end)+' UTC. Holdout starts '+date(result.split)+' UTC.');
  for(const [i,s] of [result.development,...result.holdout].entries()){
    note('strong',(i?'Holdout':'Development')+' · '+s.fee+' bps');
    box.append(row('Trades / wins',s.count+' / '+s.wins),
      row('Mean net R',format(s.mean)),row('Net R / max drawdown',s.count?format(s.net)+' / '+format(s.dd):'—'));
  }
  note('p',result.missing+' bars without full inputs · '+result.excluded+' incomplete or boundary trades · '+result.ambiguous+' stop-first ties.');
  note('strong','Evidence requirements');
  ['Two years of history','95% candle coverage','Complete inputs and outcomes','200 holdout trades','Positive mean at both costs'].forEach((name,i)=>{
    box.append(row(name,result.checks[i]?'Met':'Not met'));
  });
  note('p','Exploratory sample. No independently verified holdout evidence. Changing settings after viewing results can bias them.');
  if(result.trades.length){
    note('strong','Latest simulated trades · UTC');
    for(const t of result.trades.slice(-5).reverse()){
      const net=t.gross-result.development.fee/10000*t.entry/t.risk;
      box.append(row(date(t.time+mode.sec)+' '+(t.d>0?'L':'S')+' '+t.score+'/8',format(net)+'R'));
    }
  }
}

export function confirmationPanel({now,snapshots,mode,visible,ready,fire}) {
  const cache=new Map(),lastAlert=new Map();
  let active=false,armedAt=0,context,modeId,previous,stamp;
  const min=()=>Number(el('cfMin').value);
  async function fetchOI(m,state) {
    state.busy=true;
    state.next=now()+60;
    const controller=new AbortController();
    state.request=controller;
    const timer=setTimeout(()=>controller.abort(),10000);
    try {
      const path='https://fapi.binance.com/futures/data/openInterestHist?symbol=BTCUSDT&period='+m.ex+'&limit=500';
      async function get(suffix){
        const r=await fetch(path+suffix,{credentials:'omit',cache:'no-store',signal:controller.signal});
        if(!r.ok)throw Error();
        return oiHistory(await r.json(),m.sec,now());
      }
      const latest=await get('');
      if(!latest.size)return;
      const first=Math.min(...latest.keys());
      if(!state.older && first>snapshots.get(m.ex)?.bars[0]?.time){
        const older=await get('&endTime='+(first*1000-1)).catch(()=>new Map());
        state.older=older.size>0;
        for(const [t,v] of older)if(t<first)latest.set(t,v);
      }
      if(controller.signal.aborted)return;
      state.oi=new Map([...state.oi,...latest].filter(([t])=>t>=now()-m.sec*800));
    } catch { /* Missing historical samples remain unknown. */ }
    finally { clearTimeout(timer);state.busy=false;state.request=null; }
  }
  function reset(){
    el('cfReport').replaceChildren();
    armedAt=now();
    previous=null;
  }
  function update(){
    if(!active||document.hidden||(!visible()&&!el('cfAlert').checked))return;
    const m=mode(),clock=now();
    if(modeId!==m.id){
      if(modeId)el('cfAlert').checked=false;
      modeId=m.id;
      reset();
    }
    if(!cache.has(m.id))cache.set(m.id,{oi:new Map(),next:0});
    const state=cache.get(m.id);
    const refs=[m.ex,m.liq,m.bias].map(k=>snapshots.get(k));
    if(!state.busy&&clock>=state.next&&refs[0]&&navigator.onLine)void fetchOI(m,state);
    const inputs=[...refs,state.oi,Math.floor(clock/m.sec)];
    if(!previous||inputs.some((x,i)=>previous[i]!==x)){
      previous=inputs;
      const maps=refs.map((s,i)=>closedMap(s?.bars,[m.sec,m.lsec,m.bsec][i],clock));
      context={base:maps[0],middle:maps[1],higher:maps[2],step:m.sec,midStep:m.lsec,highStep:m.bsec,oi:state.oi};
      const end=Math.max(...context.base.keys())+m.sec;
      stamp=evidence(context,end);
      const names=['Sweep or break','Fair value gap','Taker delta','5-bar CVD','CVD divergence',m.liq+' trend',m.bias+' trend','Open interest rising'];
      el('cfMatrix').replaceChildren(row('Closed bars','Long','Short'),...names.map((name,i)=>
        row(name,mark(stamp?.long.tests[i]),mark(stamp?.short.tests[i]))));
      for(const [id,side] of [['cfLong',stamp?.long],['cfShort',stamp?.short]])
        set(id,side?side.score+' / 8':'—');
      set('cfMetrics','Spot Δ '+format(stamp?.delta)+' BTC · lagged OI '+format(stamp?.interest)+'%');
    }
    const current=stamp?.end===Math.floor(clock/m.sec)*m.sec;
    const side=candidate(stamp,min());
    const ok=current&&navigator.onLine&&ready(m);
    set('cfTime',m.ex+' · '+(stamp?date(stamp.end)+' UTC'+(current?'':' · Stale'):'Waiting for 13 continuous closed bars'));
    set('cfSignal',!stamp?'Waiting for history':!stamp.long.complete?'Partial score · awaiting missing inputs':
      side?(side.d>0?'Long':'Short')+' · '+side.trigger+' · '+side.score+'/8':'No qualifying trigger at this close');
    if(!current && stamp)set('cfSignal','Stale close · historical scores only');
    const armed=el('cfAlert').checked;
    set('cfStatus',!armed?'Alerts off · selected mode only':ok&&stamp?.long.complete?'Armed for new closes while visible':'Paused · waiting for fresh quotes and full inputs');
    const signal=alertable(stamp,min(),clock,armedAt,lastAlert.get(m.id)??0,armed&&ok);
    if(signal){
      lastAlert.set(m.id,stamp.end);
      fire('Binance '+m.ex+' · '+(signal.d>0?'Long':'Short')+' research alert',
        signal.trigger+' · '+signal.score+'/8 · Unvalidated');
    }
  }
  el('cfRun').onclick=()=>{
    update();
    const cost=el('cfFee').valueAsNumber;
    if(!el('cfFee').checkValidity()||!Number.isFinite(cost)){
      set('cfReport','Enter a whole round-trip cost of 1–100 basis points.');
      return;
    }
    if(!active||!context?.oi.size){set('cfReport','OI history unavailable. Retry when loaded.');return;}
    report(study(context,min(),cost),min(),mode());
  };
  el('cfFee').oninput=()=>el('cfReport').replaceChildren();
  el('cfAlert').onchange=()=>{armedAt=now();update();};
  el('cfMin').onchange=()=>{reset();update();};
  document.addEventListener('visibilitychange',()=>{armedAt=now();update();});
  setInterval(update,1000);
  return {
    enable(value){
      active=value;
      el('confirmation').hidden=!active;
      if(!active){
        for(const state of cache.values())state.request?.abort();
        el('cfAlert').checked=false;
        context=null;cache.clear();reset();
      }
      update();
    },
    update,
    score(setup){
      if(!active||!context||setup.mode!==modeId)return '';
      const ev=evidence(context,setup.t);
      const side=setup.d>0?ev?.long:ev?.short;
      if(!side?.complete)return 'Flow at signal close · incomplete';
      const matches=['Structure','FVG','Delta','CVD','Divergence','Trend '+mode().liq,'Trend '+mode().bias,'Rising OI']
        .filter((_,i)=>side.tests[i]);
      return 'Flow at signal close · '+side.score+'/8'+(matches.length?' · '+matches.join(', '):'');
    }
  };
}
