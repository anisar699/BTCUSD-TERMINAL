const TURN = Math.PI * 2;
export const MAX_SPIN = 26;
const DRAG_DECAY = 1.65;
const STOP_SPEED = 0.16;

export function radiansPerPixel(width) {
  return TURN / (Math.max(48,width) * 1.18);
}

export function flickVelocity(dx, ms, width) {
  if (![dx,ms,width].every(Number.isFinite) || ms <= 0) return 0;
  return Math.max(-MAX_SPIN,Math.min(MAX_SPIN,dx * radiansPerPixel(width) * 1000 / Math.max(ms,16)));
}

export function spinStep(angle, velocity, seconds) {
  if (velocity === 0 || seconds <= 0) return {angle,velocity};
  const brake = Math.exp(-DRAG_DECAY * seconds);
  const speed = velocity * brake;
  return {angle:angle + velocity * (1-brake) / DRAG_DECAY, velocity:Math.abs(speed) < STOP_SPEED ? 0 : speed};
}

export function makeCoinInteractive(root,image,reduced) {
  const control=document.createElement('button');
  control.type='button';
  control.className='coin-grip';
  control.setAttribute('aria-label','Spin Bitcoin coin');
  control.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight Enter Space');
  control.title='Swipe or drag to spin';
  root.append(control);
  image.setAttribute('aria-hidden','true');

  let angle=0,velocity=0,lastFrame,settle=null,drag,ignoreClickUntil=0;
  let external=null,fallbackFrame=0,inView=false;

  function paintFallback(){
    const y=angle-.52;
    const flip=Math.cos(y)<0?-1:1;
    image.style.transform='perspective(320px) rotateY('+y+'rad) rotateZ(14deg) scaleX('+flip+')';
  }
  function advance(time) {
    const seconds=lastFrame==null?0:Math.max(0,Math.min(.05,(time-lastFrame)/1000));
    lastFrame=time;
    if(reduced.matches){velocity=0;settle=null;}
    if(velocity){
      const next=spinStep(angle,velocity,seconds);
      angle=next.angle;velocity=next.velocity;
      // Ease to the nearer readable face if friction would leave the coin edge-on.
      if(!velocity && Math.abs(Math.cos(angle-.49))<.55) settle=Math.round((angle-.49)/Math.PI)*Math.PI+.49;
    }else if(settle!=null){
      angle+=(settle-angle)*(1-Math.exp(-8*seconds));
      if(Math.abs(settle-angle)<.008){angle=settle;settle=null;}
    }
    if(!velocity&&settle==null&&!drag)angle%=TURN;
    return angle;
  }
  const moving=()=>!!velocity||settle!=null;
  function drawFallback(time) {
    fallbackFrame=0;
    if(document.hidden||!inView||external)return;
    advance(time);paintFallback();
    if(moving())fallbackFrame=requestAnimationFrame(drawFallback);
  }
  function invalidate(){
    if(external){external();return;}
    if(!fallbackFrame&&inView&&!document.hidden)fallbackFrame=requestAnimationFrame(drawFallback);
  }
  function stop(){
    lastFrame=undefined;velocity=0;settle=null;drag=null;
    root.classList.remove('coin-grabbing');
    cancelAnimationFrame(fallbackFrame);fallbackFrame=0;
  }
  function impulse(direction){
    if(reduced.matches){angle+=direction*Math.PI/2;settle=null;}
    else {velocity=Math.max(-MAX_SPIN,Math.min(MAX_SPIN,velocity*.45 + direction*13));settle=null;}
    lastFrame=undefined;invalidate();
  }
  control.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||drag)return;
    const width=control.getBoundingClientRect().width;
    drag={id:event.pointerId,width,x:event.clientX,y:event.clientY,lastX:event.clientX,swiping:false,samples:[{x:event.clientX,t:event.timeStamp}]};
    velocity=0;settle=null;lastFrame=undefined;
    control.setPointerCapture(event.pointerId);
    invalidate();
  });
  control.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    const dx=event.clientX-drag.x;
    if(!drag.swiping && (Math.abs(dx)<4 || Math.abs(dx)<Math.abs(event.clientY-drag.y)))return;
    drag.swiping=true;
    root.classList.add('coin-grabbing');
    if(event.clientX!==drag.lastX){
      angle+=(event.clientX-drag.lastX)*radiansPerPixel(drag.width);
      drag.lastX=event.clientX;
      drag.samples.push({x:event.clientX,t:event.timeStamp});
      while(drag.samples.length>2 && event.timeStamp-drag.samples[0].t>105)drag.samples.shift();
      invalidate();
    }
  });
  function finish(event,cancelled){
    if(!drag||event.pointerId!==drag.id)return;
    const {width,swiping,samples}=drag;
    drag=null;root.classList.remove('coin-grabbing');
    if(swiping||cancelled)ignoreClickUntil=performance.now()+300;
    const latest=samples.at(-1),first=samples.find(s=>latest.t-s.t<=125);
    if(swiping&&!cancelled&&!reduced.matches&&event.timeStamp-latest.t<95)
      velocity=flickVelocity(latest.x-first.x,latest.t-first.t,width);
    lastFrame=undefined;invalidate();
  }
  control.addEventListener('pointerup',event=>finish(event,false));
  control.addEventListener('pointercancel',event=>finish(event,true));
  control.addEventListener('lostpointercapture',event=>finish(event,true));
  control.addEventListener('click',event=>{
    if(event.detail===0 || performance.now()>ignoreClickUntil)impulse(1);
  });
  control.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Escape'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    if(event.key==='Escape'){stop();invalidate();}
    else if(!event.repeat)impulse(event.key==='ArrowLeft'?-1:1);
  });
  reduced.addEventListener('change',()=>{stop();invalidate();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else invalidate();});
  new IntersectionObserver(([entry])=>{
    inView=entry.isIntersecting;
    if(!inView)stop();
    else invalidate();
  }).observe(root);
  return {
    advance,moving,
    useRenderer(render) {
      external=render;
      cancelAnimationFrame(fallbackFrame);fallbackFrame=0;
      lastFrame=undefined;
      invalidate();
    }
  };
}
