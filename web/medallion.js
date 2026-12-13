import {WebGLRenderer,Scene,PerspectiveCamera,CanvasTexture,SRGBColorSpace,Mesh,CylinderGeometry,MeshBasicMaterial,Group,LineSegments,WireframeGeometry,LineBasicMaterial} from 'three';

export function project(root,image){
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!context)return;
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true});
  renderer.setSize(384,384,false);
  const scene=new Scene(),camera=new PerspectiveCamera(34,1,.1,10);
  camera.position.z=3.75;
  const map=new CanvasTexture(image);
  map.colorSpace=SRGBColorSpace;
  map.center.set(.5,.5);map.rotation=Math.PI/2;
  const face=new MeshBasicMaterial({map}),edge=new MeshBasicMaterial({color:0x8c4b0d});
  const geometry=new CylinderGeometry(1,1,.15,96);
  const disk=new Mesh(geometry,[edge,face,face]);
  disk.rotation.x=Math.PI/2;
  const lines=new LineSegments(new WireframeGeometry(new CylinderGeometry(1.002,1.002,.15,96,3,true)),new LineBasicMaterial({color:0xffce6c}));
  lines.rotation.x=Math.PI/2;
  const coin=new Group();coin.add(disk,lines);scene.add(coin);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let timer,visible=false;
  function frame(){
    clearTimeout(timer);
    if(!visible||document.hidden||context.isContextLost())return;
    const t=reduced.matches?0:performance.now()/1100;
    coin.rotation.set(.05,-.53+.14*Math.sin(t*.72),-.24);
    // Vary reflected light as the die turns on its stand.
    face.color.setRGB(1.08+.12*Math.cos(t),.97+.16*Math.cos(t),.91+.19*Math.cos(t));
    renderer.render(scene,camera);
    if(!canvas.isConnected)image.replaceWith(canvas);
    if(!reduced.matches)timer=setTimeout(frame,66);
  }
  canvas.addEventListener('webglcontextlost',()=>canvas.replaceWith(image));
  canvas.addEventListener('webglcontextrestored',frame);
  reduced.addEventListener('change',frame);
  document.addEventListener('visibilitychange',frame);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;frame()}).observe(root);
}
