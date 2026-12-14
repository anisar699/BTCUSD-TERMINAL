import {
  WebGLRenderer, Scene, PerspectiveCamera, CanvasTexture, SRGBColorSpace, Mesh,
  CylinderGeometry, MeshBasicMaterial, Group, LineSegments, BufferGeometry,
  Float32BufferAttribute, LineBasicMaterial
} from 'three';

export function project(root,image,spin){
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!context)return;
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true});
  const scene=new Scene(),camera=new PerspectiveCamera(34,1,.1,10);
  camera.position.z=3.85;
  const map=new CanvasTexture(image);
  map.colorSpace=SRGBColorSpace;
  map.center.set(.5,.5);map.rotation=Math.PI/2;
  const face=new MeshBasicMaterial({map}),edge=new MeshBasicMaterial({color:0xa76422});
  const disk=new Mesh(new CylinderGeometry(1,1,.15,80),[edge,face,face]);
  disk.rotation.x=Math.PI/2;
  // Engrave only the rim. The previous full wireframe also traced the bevel
  // and produced a shimmer as the narrow mobile rendering rotated.
  const grooves=[];
  for(let i=0;i<64;i++){
    const a=2*Math.PI*i/64,x=1.002*Math.cos(a),z=1.002*Math.sin(a);
    grooves.push(x,-.064,z,x,.064,z);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(grooves,3));
  const lines=new LineSegments(geometry,new LineBasicMaterial({color:0xffd592,transparent:true,opacity:.56}));
  lines.rotation.x=Math.PI/2;
  const coin=new Group();coin.add(disk,lines);scene.add(coin);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let raf=0,visible=false,last=null,elapsed=0,size=0;
  const ready=()=>visible&&!document.hidden&&!context.isContextLost();
  function stop(){
    cancelAnimationFrame(raf);
    raf=0;
    last=null;
  }
  function frame(timestamp){
    raf=0;
    if(!ready()){last=null;return;}
    if(last!==null)elapsed+=Math.min(50,timestamp-last)/1000;
    last=timestamp;
    const t=reduced.matches?0:elapsed;
    const phase=t*2*Math.PI/4.8;
    const settle=Math.min(t/.7,1);
    const eased=1-Math.pow(1-settle,3);
    coin.rotation.set(.045+.075*Math.sin(phase),-.49+.36*Math.sin(phase)+spin.advance(timestamp),-.235+.065*Math.sin(phase-.15)*eased);
    coin.position.y=(.052*Math.sin(phase-.4)-.105*(1-eased))*(reduced.matches?0:1);
    const light=Math.pow(Math.max(0,Math.sin(phase+.6)),3);
    face.color.setRGB(1.03+.10*light,.97+.09*light,.89+.10*light);
    renderer.render(scene,camera);
    if(!canvas.isConnected){
      image.replaceWith(canvas);
      root.classList.add('coin-ready');
    }
    if(!reduced.matches||spin.moving())raf=requestAnimationFrame(frame);
  }
  function refresh(){
    stop();
    if(!ready())return;
    const target=Math.min(384,Math.max(144,Math.ceil(root.clientHeight*.88*Math.min(devicePixelRatio||1,2.5))));
    if(target!==size){size=target;renderer.setSize(size,size,false);}
    raf=requestAnimationFrame(frame);
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    stop();
    canvas.replaceWith(image);
    root.classList.remove('coin-ready');
    spin.useRenderer(null);
  });
  function repaint(){if(!raf&&ready())raf=requestAnimationFrame(frame);}
  canvas.addEventListener('webglcontextrestored',()=>{spin.useRenderer(repaint);requestAnimationFrame(refresh);});
  reduced.addEventListener('change',refresh);
  document.addEventListener('visibilitychange',refresh);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;refresh();}).observe(root);
  new ResizeObserver(()=>{if(visible)refresh();}).observe(root);
  spin.useRenderer(repaint);
}
