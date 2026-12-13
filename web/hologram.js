import {WebGLRenderer,Scene,PerspectiveCamera,CanvasTexture,SRGBColorSpace,Mesh,CylinderGeometry,MeshBasicMaterial,Group,LineSegments,WireframeGeometry,LineBasicMaterial} from 'three';

export function project(root,image){
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!context)return;
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true});
  renderer.setSize(288,288,false);
  const scene=new Scene(),camera=new PerspectiveCamera(34,1,.1,10);
  camera.position.z=3.75;
  const map=new CanvasTexture(image);
  map.colorSpace=SRGBColorSpace;
  map.center.set(.5,.5);map.rotation=Math.PI/2;
  const face=new MeshBasicMaterial({map}),edge=new MeshBasicMaterial({color:0x0066ad});
  const geometry=new CylinderGeometry(1,1,.15,96);
  const disk=new Mesh(geometry,[edge,face,face]);
  disk.rotation.x=Math.PI/2;
  const lines=new LineSegments(new WireframeGeometry(new CylinderGeometry(1.002,1.002,.15,96,3,true)),new LineBasicMaterial({color:0x35eaff}));
  lines.rotation.x=Math.PI/2;
  const coin=new Group();coin.add(disk,lines);scene.add(coin);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let timer,visible=false;
  function frame(){
    clearTimeout(timer);
    if(!visible||document.hidden||context.isContextLost())return;
    const t=reduced.matches?0:performance.now()/1100;
    coin.rotation.set(.05,-.42+.28*Math.sin(t),-.24);
    coin.position.y=.04*Math.sin(t*2);
    renderer.render(scene,camera);
    if(!canvas.isConnected)root.replaceChildren(canvas);
    if(!reduced.matches)timer=setTimeout(frame,66);
  }
  canvas.addEventListener('webglcontextlost',()=>root.replaceChildren(image));
  canvas.addEventListener('webglcontextrestored',frame);
  reduced.addEventListener('change',frame);
  document.addEventListener('visibilitychange',frame);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;frame()}).observe(root);
}
