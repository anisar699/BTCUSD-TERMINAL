// The flat texture doubles as a low-power fallback for browsers without WebGL.
function face() {
  const image=document.createElement('canvas');
  image.width=image.height=512;
  const c=image.getContext('2d');
  c.translate(256,256);
  const glow=c.createRadialGradient(0,0,30,0,0,255);
  glow.addColorStop(0,'#011535'); glow.addColorStop(.86,'#004172'); glow.addColorStop(1,'#00baff');
  c.arc(0,0,254,0,Math.PI*2); c.fillStyle=glow;c.fill();c.clip();
  c.strokeStyle='#00baff80';
  for(let i=-256;i<=256;i+=16){
    c.beginPath();c.moveTo(-256,i);c.lineTo(256,i);c.moveTo(i,-256);c.lineTo(i,256);c.stroke();
  }
  for(const r of [251,240,215,206]){
    c.strokeStyle='#49edff';c.lineWidth=3;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
  }
  for(let i=0;i<120;i++){
    c.rotate(Math.PI/60);c.fillStyle='#00cfff';c.fillRect(221,0,i%5?9:16,4);
  }
  c.font='bold 368px system-ui';c.textAlign='center';c.textBaseline='middle';
  c.shadowBlur=16;c.shadowColor='#00ccff';c.fillStyle='#00acff77';c.fillText('₿',0,7);
  c.strokeStyle='#80ffff';c.lineWidth=4;c.strokeText('₿',0,7);
  return image;
}

export function parseDepth(data,venue){
  const book=venue==='binance'?data:data?.result?.XXBTZUSD;
  function rows(levels,dir){
    if(!Array.isArray(levels)||!levels.length)throw Error('Missing levels');
    let previous;
    return levels.slice(0,20).map(([price,size])=>{
      const p=Number(price),v=Number(size);
      if(!(p>0&&v>0&&Number.isFinite(p+v))||previous&&(p-previous)*dir<=0)throw Error('Invalid level');
      previous=p;
      return {p,v};
    });
  }
  const bids=rows(book?.bids,-1),asks=rows(book?.asks,1);
  if(bids[0].p>=asks[0].p)throw Error('Crossed book');
  return {bids,asks};
}

function depth(panel,venue){
  const canvas=panel.querySelector('canvas'),ctx=canvas.getContext('2d');
  const clock=document.getElementById('bookTime'),table=document.getElementById('bookRows');
  const url=venue==='binance'?'https://data-api.binance.vision/api/v3/depth?symbol=BTCUSDT&limit=20':
    'https://api.kraken.com/0/public/Depth?pair=XBTUSD&count=20';
  panel.hidden=false;
  let timer,request,visible=false;
  function render({asks,bids}){
    const levels=[...bids].reverse().concat(asks);
    const max=Math.max(...levels.map(l=>l.v));
    ctx.clearRect(0,0,760,190);
    // A ridge per price level. Height encodes square-root size; exact BTC below.
    for(let j=0;j<=12;j++){
      const x=i=>380+(i/(levels.length-1)-.5)*(530+j*20);
      const y=i=>60+10*j-54*Math.sqrt(levels[i].v/max)*(1+j/18);
      ctx.beginPath();ctx.moveTo(x(0),y(0));
      for(let i=1;i<levels.length;i++)ctx.lineTo(x(i),y(i));
      ctx.strokeStyle=j===12?'#43faff':'#009effaa';ctx.lineWidth=1.6;ctx.stroke();
      if(j===12)break;
      for(let i=0;i<levels.length;i++){
        ctx.beginPath();ctx.moveTo(x(i),y(i));ctx.lineTo(x(i)+(i/(levels.length-1)-.5)*20,y(i)+10-3*Math.sqrt(levels[i].v/max));ctx.stroke();
      }
    }
    table.innerHTML='<div><span>Price</span><span>Size BTC</span><span>Total BTC</span></div>';
    for(const [side,color] of [[asks,'down'],[bids,'up']]){
      let total=0;
      const rows=side.slice(0,3).map(({p,v})=>{
        total+=v;
        const row=document.createElement('div');
        for(const n of [p.toFixed(2),v.toFixed(5),total.toFixed(5)]){
          const cell=document.createElement('span');cell.textContent=n;row.append(cell);
        }
        row.firstChild.style.color='var(--'+color+')';
        row.style.setProperty('--size',100*v/max+'%');
        row.style.setProperty('--fill','color-mix(in srgb,var(--'+color+') 24%,transparent)');
        return row;
      });
      table.append(...(side===asks?rows.reverse():rows));
    }
  }
  async function poll(){
    const current=request=new AbortController();
    const timeout=setTimeout(()=>current.abort(),4500);
    let delay=5000;
    try{
      const response=await fetch(url,{signal:current.signal,cache:'no-store',credentials:'omit'});
      if(!response.ok)throw Error();
      const book=parseDepth(await response.json(),venue);
      if(current!==request)return;
      render(book);canvas.hidden=false;
      clock.textContent='Snapshot · '+new Date().toISOString().slice(11,19)+' UTC';
    }catch{
      if(current!==request)return;
      canvas.hidden=true;table.replaceChildren();clock.textContent='Unavailable';delay=30000;
    }finally{
      clearTimeout(timeout);
      if(current===request)timer=setTimeout(poll,delay);
    }
  }
  function refresh(){
    clearTimeout(timer);request?.abort();request=null;
    canvas.hidden=true;table.replaceChildren();clock.textContent='Loading…';
    if(visible&&!document.hidden)poll();
  }
  document.addEventListener('visibilitychange',refresh);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;refresh()}).observe(panel);
}

export function mountQuantum(venue){
  const root=document.getElementById('projection'),image=face();
  image.style.transform='perspective(320px) rotateY(-24deg) rotateZ(14deg)';
  root.append(image);
  const mobile=matchMedia('(max-width:1080px)');
  function place(){
    if(mobile.matches)document.querySelector('.hdr').prepend(root);
    else document.getElementById('projector').append(root);
  }
  place();mobile.addEventListener('change',place);
  if(venue)depth(document.getElementById('book'),venue);
  if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&!navigator.connection?.saveData&&window.WebGL2RenderingContext){
    import('./hologram.js').then(m=>m.project(root,image)).catch(()=>{/* keep the static coin */});
  }
}
