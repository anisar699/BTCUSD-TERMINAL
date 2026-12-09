import {assets} from './assets.generated.js';
import {createSiteWorker} from './site-router.js';

export default createSiteWorker({
  asset(file,req){
    if(!Object.hasOwn(assets,file))return null;
    const value=assets[file];
    const body=req.method==='HEAD'?null:value.base64?Uint8Array.from(atob(value.body),byte=>byte.charCodeAt(0)):value.body;
    return new Response(body,{headers:{'content-type':value.type}});
  }
});
