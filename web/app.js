import { CandlestickSeries, ColorType, LineStyle, createChart } from 'lightweight-charts';
import {demoBars, feedState, frames, parseBar, swingLevels} from '../src/market.js';
import './style.css';

const id = x=>document.getElementById(x);
const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const msg = (x,value)=>{id(x).textContent=value;};
const pressed = (x,on)=>id(x).setAttribute('aria-pressed',on);
const utc = (s)=>new Date(s*1000).toISOString().slice(0,16).replace('T',' ')+' UTC';
const chart = createChart(id('chart'), {
  autoSize:true,
  localization:{locale:"en-US"},
  layout:{background:{type:ColorType.Solid,color:'#14171c'},textColor:'#a6b0bf',fontSize:12,attributionLogo:true},
  grid:{vertLines:{color:'#242933'},horzLines:{color:'#242933'}},
  rightPriceScale:{borderColor:'#313846',minimumWidth:76},
  timeScale:{borderColor:'#313846',timeVisible:true,secondsVisible:false}
});
const series=chart.addSeries(CandlestickSeries,{
  upColor:'#36c6a0',downColor:'#f1797e',wickUpColor:'#36c6a0',wickDownColor:'#f1797e',
  borderVisible:false,priceFormat:{type:'price',precision:2,minMove:.01}
});

let frame='1h',mode='demo',view='clean',bars=[],lines=[],snapshot,liveEnabled=false,
  error=false, request=null,generation=0,target,previousQuote,recording=null,fit=true,displayPrice;
let panelOpen=matchMedia('(min-width: 960px)').matches;

function showPanel(on) {
  panelOpen=on;
  id('panel').hidden=!on;
  id('workspace').classList.toggle('with-panel',on);
  id('panel-toggle').setAttribute('aria-expanded',on);
}
showPanel(panelOpen);
function setExpanded(on){
  id('workspace').classList.toggle('expanded',on);
  document.body.classList.toggle('expanded-chart',on);
  pressed('expand',on);
  id('expand').setAttribute('aria-label',on?'Exit expanded chart':'Expand chart');
}
id('expand').onclick=()=>setExpanded(id('expand').getAttribute('aria-pressed')!=='true');
document.addEventListener('keydown',e=>{if(e.key==='Escape')setExpanded(false);});
id('panel-toggle').onclick=()=>showPanel(!panelOpen);
id('panel-close').onclick=()=>{showPanel(false);id('panel-toggle').focus();};

function candleText(b) {
  msg('candle',b?`O ${money.format(b.open)} · H ${money.format(b.high)} · L ${money.format(b.low)} · C ${money.format(b.close)}`:'');
}
chart.subscribeCrosshairMove(p=>candleText(p.seriesData.get(series)||bars.at(-1)));

function draw() {
  series.setData(bars);
  if(fit&&bars.length){chart.timeScale().fitContent();fit=false;}
  candleText(bars.at(-1));
}
function drawLevels() {
  for(const line of lines) series.removePriceLine(line);
  lines=[];
  const list=id('levels');
  list.replaceChildren();
  for(const x of swingLevels(bars,frames[frame],displayPrice)){
    const li=document.createElement('li'), label=document.createElement('span'), value=document.createElement('strong');
    label.textContent=x.label;value.textContent=money.format(x.price);
    li.title='Confirmed at '+utc(x.confirmedAt);
    li.append(label,value);list.append(li);
    if(view==='standard') lines.push(series.createPriceLine({
      price:x.price,color:x.label==='Swing high'?'#e3a44d':'#59b9b5',lineWidth:1,
      lineStyle:LineStyle.Dashed,axisLabelVisible:true,title:x.label
    }));
  }
  if(!list.childElementCount){const li=document.createElement('li');li.textContent='No confirmed levels';list.append(li);}
}
function chooseView(next) {
  view=next;pressed('clean',view==='clean');pressed('standard',view==='standard');drawLevels();
}
id('clean').onclick=()=>chooseView('clean');id('standard').onclick=()=>chooseView('standard');

function label(state,kind) {
  msg('status',state);id('status').dataset.mode=kind;
}
function renderStatus() {
  if(mode==='demo') return;
  const state=feedState(snapshot,Date.now(),error);
  label(state,state==='Near-live'?'live':'warn');
  msg('feed-note',state==='Near-live'?'Kraken Spot snapshot. Refreshes about every 15 seconds.':
    snapshot?'Last available snapshot shown. Price watch paused until the feed recovers.':
    error?'Kraken feed unavailable. Retrying automatically; Demo is still available.':'Connecting to the Kraken Spot feed…');
}
function paint() {
  id('chart-message').hidden=bars.length>0;
  msg('chart-message',mode==='demo'?'No recording for this timeframe. Choose another timeframe or return to the practice demo.':
    error?'Could not load BTC/USD candles.':'Loading BTC/USD candles…');
  draw();drawLevels();
  msg('quote',Number.isFinite(displayPrice)?money.format(displayPrice):'—');
}
function paintDemo() {
  bars=recording?(recording.frame===frame?recording.bars:[]):demoBars(frame);
  displayPrice=bars.at(-1)?.close;
  label(recording?'Recording':'Demo','demo');
  msg('source',recording?'Imported recording · Not live':'Synthetic demo · Not market data');
  msg('change','—');msg('spread','—');
  msg('feed-note',recording?`Imported recording · ${utc(recording.bars[0].time)} to ${utc(recording.bars.at(-1).time)}`:
    'Synthetic candles to explore the interface. Import a recording from the Levels panel.');
  paint();
}

function watch(x) {
  if (!target || feedState(x)!=='Near-live' || document.hidden) {previousQuote=undefined;return;}
  if (previousQuote!==undefined && ((previousQuote<target && x.last>=target)||(previousQuote>target && x.last<=target))) {
    msg('watch-state',`Price crossed ${money.format(target)} · ${utc(x.checkedAt/1000)}`);
    target=undefined;
  }
  previousQuote=x.last;
}
id('watch-form').onsubmit=e=>{
  e.preventDefault();
  const v=id('watch-price').valueAsNumber;
  if(mode!=='live'||!liveEnabled){msg('watch-state','Switch to Kraken to set a live price watch.');return;}
  if(!Number.isFinite(v)||v<=0)return;
  target=v;previousQuote=snapshot&&feedState(snapshot)==='Near-live'?snapshot.last:undefined;
  msg('watch-state',`Watching ${money.format(v)} in this tab.`);
};

async function pull() {
  if(mode!=='live'||!liveEnabled||request||document.hidden)return;
  const tag=generation, controller=new AbortController();
  request=controller;
  try {
    const r=await fetch('/api/market?frame='+encodeURIComponent(frame),{signal:controller.signal,cache:'no-store'});
    if(!r.ok)throw Error('Market unavailable');
    const x=await r.json();
    if(tag!==generation||x.frame!==frame||x.pair!=='BTC/USD')return;
    snapshot=x;error=false;bars=x.bars;displayPrice=x.last;
    msg('source',`Kraken Spot · Checked ${utc(x.checkedAt/1000)}`);
    msg('change',`${x.dayChange>0?'+':''}${x.dayChange.toFixed(2)}%`);
    id('change').dataset.direction=x.dayChange>=0?'up':'down';
    msg('spread',`${money.format(x.bid)} / ${money.format(x.ask)}`);
    watch(x);paint();
  } catch(e) {
    if(tag===generation && e.name!=='AbortError'){
      error=true;previousQuote=undefined;
      if(!snapshot)paint();
    }
  } finally {
    if(request===controller) request=null;
    if(tag===generation)renderStatus();
  }
}
function reset(nextMode,nextFrame){
  generation++;request?.abort();request=null;bars=[];snapshot=undefined;previousQuote=undefined;error=false;
  frame=nextFrame;mode=nextMode;fit=true;
  pressed('live',mode==='live');pressed('demo',mode==='demo');
  for(const b of id('frames').querySelectorAll('button')) b.setAttribute('aria-pressed',b.dataset.frame===frame);
  if(mode==='demo'){paintDemo();return;}
  displayPrice=undefined;msg('source','Kraken Spot');msg('change','—');msg('spread','—');
  paint();renderStatus();void pull();
}
id('frames').onclick=e=>{if(Object.hasOwn(frames,e.target.dataset.frame)&&frame!==e.target.dataset.frame)reset(mode,e.target.dataset.frame);};
id('live').onclick=()=>{if(liveEnabled && mode!=='live')reset('live',frame);};
id('demo').onclick=()=>{if(mode!=='demo')reset('demo',frame);};
id('import-candles').onchange=async(e)=>{
  const file=e.target.files?.[0];if(!file)return;
  try {
    if(file.size>2_000_000)throw Error();
    const x=JSON.parse(await file.text());
    if (x.pair!=='BTC/USD'||!Object.hasOwn(frames,x.frame)||!Array.isArray(x.bars)||x.bars.length<5||x.bars.length>2000)throw Error();
    const parsed=x.bars.map(b=>b&&parseBar([b.time,b.open,b.high,b.low,b.close,b.volume??0],frames[x.frame]*60));
    if(parsed.some((b,i)=>!b||(i&&b.time<=parsed[i-1].time)))throw Error();
    recording={frame:x.frame,bars:parsed.map(b=>({...b,final:true}))};
    id('clear-recording').hidden=false;msg('import-state','Recording loaded locally.');reset('demo',x.frame);
  }catch{msg('import-state','Invalid BTC/USD recording. See the README for the JSON format.');}
  e.target.value='';
};
id('clear-recording').onclick=()=>{
  recording=null;id('clear-recording').hidden=true;msg('import-state','');reset('demo',frame);
};
paintDemo();
fetch('/api/config',{cache:'no-store'}).then(r=>r.json()).then(x=>{
  liveEnabled=x.liveEnabled===true;
  id('live').disabled=!liveEnabled;
  if(!liveEnabled)id('live').title='Kraken preview is disabled on this deployment';
}).catch(()=>{id('live').title='Kraken preview is unavailable';});
setInterval(()=>void pull(),15_000);
setInterval(renderStatus,1000);
document.addEventListener('visibilitychange',()=>{previousQuote=undefined;if(!document.hidden)void pull();});
