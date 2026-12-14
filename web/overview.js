import {makeCoinInteractive} from './coin-spin.js';
// The flat texture doubles as a low-power fallback for browsers without WebGL.
function face() {
  const image=document.createElement('canvas');
  image.width=image.height=512;
  const c=image.getContext('2d');
  c.translate(256,256);
  const glow=c.createRadialGradient(-70,-110,0,0,0,255);
  glow.addColorStop(0,'#68400e');glow.addColorStop(.68,'#130b02');
  glow.addColorStop(.92,'#a16b1d');glow.addColorStop(1,'#ffed9c');
  c.arc(0,0,254,0,Math.PI*2);c.fillStyle=glow;c.fill();c.clip();
  const metal=c.createLinearGradient(-180,-180,160,180);
  for(const [at,col] of [[0,'#fffadf'],[.18,'#f9ba3f'],[.42,'#b46c13'],[.6,'#fff2ad'],[.78,'#ffca56'],[1,'#9e5d14']])metal.addColorStop(at,col);
  c.save();
  c.strokeStyle='#c889252b';
  for(let i=-256;i<=256;i+=18){
    c.beginPath();c.moveTo(-256,i);c.lineTo(256,i);c.moveTo(i,-256);c.lineTo(i,256);c.stroke();
  }
  // Etched radial traces and terminals around the emblem.
  for(let i=0;i<64;i++){
    c.rotate(Math.PI/32);
    const stop=138+(i*13%49);
    c.strokeStyle='#ebb14d';c.lineWidth=2;
    c.beginPath();c.moveTo(205,0);c.lineTo(stop+12,0);c.lineTo(stop,9);c.stroke();
    c.beginPath();c.arc(stop,9,3,0,Math.PI*2);c.fillStyle='#ffe193';c.fill();
  }
  c.restore();
  for(const r of [250,241,217,207,194]){
    c.strokeStyle=metal;c.lineWidth=r===250?9:3;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
  }
  c.save();
  c.strokeStyle='#1d0e02';c.lineWidth=33;c.beginPath();c.arc(0,0,220,0,Math.PI*2);c.stroke();
  c.fillStyle=metal;c.textAlign='center';c.textBaseline='middle';c.font='bold 24px Georgia,serif';
  for(const [title,step,sign] of [['BITCOIN',.134,1],['BITCOIN  •  DIGITAL CURRENCY',.093,-1]]){
    [...title].forEach((letter,i)=>{
      c.save();c.rotate(sign*(i-(title.length-1)/2)*step);
      c.fillText(letter,0,-sign*219);c.restore();
    });
  }
  c.restore();
  for(let i=0;i<120;i++){
    c.rotate(Math.PI/60);c.fillStyle='#ffd47c';if(Math.abs(Math.sin((i+1)*Math.PI/60))<.22)c.fillRect(208,0,21,4);
  }
  // Raised, bevelled Bitcoin mark with the double stems cut into the die.
  const mark=new Path2D('M-104 -112 H-60 V-155 H-35 V-112 H-10 V-155 H16 V-111 C102 -109 120 -34 71 -6 C137 11 118 109 16 112 V155 H-10 V113 H-35 V155 H-60 V113 H-107 L-100 80 H-78 Q-67 80 -67 66 V-68 Q-67 -80 -82 -80 H-104 Z M-20 -79 V-19 C63 -13 63 -83 -20 -79 Z M-20 10 V78 C79 86 79 4 -20 10 Z');
  c.shadowBlur=24;c.shadowColor='#ffb737';c.lineJoin='round';
  c.lineWidth=12;c.strokeStyle='#160b02';c.stroke(mark);
  c.shadowBlur=0;
  for(let d=10;d>0;d--){c.save();c.translate(-d,d);c.fillStyle='#864401';c.fill(mark,'evenodd');c.restore();}
  c.fillStyle=metal;c.fill(mark,'evenodd');c.strokeStyle='#fff5bd';c.lineWidth=3;c.stroke(mark);
  c.clip(mark,'evenodd');c.strokeStyle='#71430e44';c.lineWidth=1;
  for(let i=-160;i<160;i+=5){
    c.beginPath();c.moveTo(-160,i);c.lineTo(160,i);c.moveTo(i,-160);c.lineTo(i,160);c.stroke();
  }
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

export function bidShare(bids,asks){
  const sum=rows=>rows.reduce((total,r)=>total+r.v,0);
  const bid=sum(bids);
  return 100*bid/(bid+sum(asks));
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
    // Smooth each side independently. Each crest follows a real order size.
    const heights=levels.map(({v})=>Math.sqrt(v/max));
    const points=heights.map((h,i)=>{
      const low=i<bids.length?0:bids.length, high=i<bids.length?bids.length-1:levels.length-1;
      return .56*h+.22*(heights[Math.max(low,i-1)]+heights[Math.min(high,i+1)]);
    });
    const sky=ctx.createLinearGradient(0,0,0,190);
    sky.addColorStop(0,'#ffb73744');sky.addColorStop(1,'#99520000');
    let previous;
    for(let j=0;j<=14;j++){
      const coords=points.map((height,i)=>[
        380+(i/(levels.length-1)-.5)*(560+j*15),
        94+j*6-height*(92-j*1.4)
      ]);
      const path=new Path2D();path.moveTo(...coords[0]);
      for(let i=1;i<coords.length-1;i++){
        const [x,y]=coords[i], [nx,ny]=coords[i+1];
        path.quadraticCurveTo(x,y,(x+nx)/2,(y+ny)/2);
      }
      path.lineTo(...coords.at(-1));
      ctx.lineWidth=j===0?3:1.6;ctx.strokeStyle=j===0?'#ffe7a4':'#d49437ba';ctx.stroke(path);
      if(!j){path.lineTo(760,190);path.lineTo(0,190);ctx.fillStyle=sky;ctx.fill(path);}
      if(previous){
        ctx.beginPath();
        coords.forEach(([x],i)=>{
          const [px]=previous[i];
          const smooth=(row,k)=>.75*row[k][1]+.125*((row[k-1]||row[k])[1]+(row[k+1]||row[k])[1]);
          ctx.moveTo(px,smooth(previous,i));ctx.lineTo(x,smooth(coords,i));
        });
        ctx.strokeStyle='#ca893799';ctx.lineWidth=1;ctx.stroke();
      }
      previous=coords;
    }
    const share=bidShare(bids,asks);
    const balance=document.getElementById('balance');
    balance.hidden=false;
    balance.querySelector("small").textContent=Math.min(asks.length,bids.length)+" levels";
    balance.style.setProperty('--bid',share+'%');
    balance.firstElementChild.textContent='Bids '+share.toFixed(1)+'%';
    balance.lastElementChild.textContent='Asks '+(100-share).toFixed(1)+'%';
    table.innerHTML='<div><span>Price</span><span>Size BTC</span><span>Total BTC</span></div>';
    for(const [side,color] of [[asks,'down'],[bids,'up']]){
      let total=0;
      const rows=side.slice(0,3).map(({p,v})=>{
        total+=v;
        const row=document.createElement('div');
        row.dataset.side=side===asks?'Ask':'Bid';
        for(const n of [p.toFixed(2),v.toFixed(5),total.toFixed(5)]){
          const cell=document.createElement('span');cell.textContent=n;row.append(cell);
        }
        row.firstChild.style.color='var(--'+color+')';
        row.style.setProperty('--size',100*total/side.slice(0,3).reduce((sum,l)=>sum+l.v,0)+'%');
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
      canvas.hidden=true;document.getElementById('balance').hidden=true;table.replaceChildren();clock.textContent='Unavailable';delay=30000;
    }finally{
      clearTimeout(timeout);
      if(current===request)timer=setTimeout(poll,delay);
    }
  }
  function refresh(){
    clearTimeout(timer);request?.abort();request=null;
    canvas.hidden=true;document.getElementById('balance').hidden=true;table.replaceChildren();clock.textContent='Loading…';
    if(visible&&!document.hidden)poll();
  }
  document.addEventListener('visibilitychange',refresh);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;refresh()}).observe(panel);
}

export function mountOverview(venue){
  const root=document.getElementById('projection'),image=face();
  image.style.transform='perspective(320px) rotateY(-30deg) rotateZ(14deg)';
  image.className='coin-fallback';
  root.append(image);
  const mobile=matchMedia('(max-width:1080px)');
  function place(){
    if(mobile.matches)document.querySelector('.hdr').prepend(root);
    else document.getElementById('projector').append(root);
  }
  place();mobile.addEventListener('change',place);
  if(venue)depth(document.getElementById('book'),venue);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const spin=makeCoinInteractive(root,image,reduced);
  let started=false;
  function motion(){
    if(started||reduced.matches||navigator.connection?.saveData||!window.WebGL2RenderingContext)return;
    started=true;
    import('./medallion.js').then(m=>m.project(root,image,spin)).catch(()=>{/* keep the static coin */});
  }
  reduced.addEventListener('change',motion);
  motion();
}
