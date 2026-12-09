import {protect} from './turnstile.js';

for(const [id,action] of [['trial-form','trial'],['support-form','support']]){
  const form=document.getElementById(id);
  if(!form)continue;
  // The shared account UI reveals the form after it verifies the session.
  const start=()=>void protect(form,action);
  if(form.hidden){
    const observer=new MutationObserver(()=>{
      if(!form.hidden){observer.disconnect();start();}
    });
    observer.observe(form,{attributes:true,attributeFilter:['hidden']});
  }else start();
}
