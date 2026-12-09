import {handleTradeFallback} from './kraken-relay.js';
import {commercial,marketAllowed,ownerAllowed} from './commercial.js';
import {handleMarket} from './api.js';
import {normalizePathname} from './paths.js';
import {assets} from './assets.generated.js';

const routes=new Map([
  ['/','/commercial.html'],['/terminal','/index.html'],['/demo','/index.html'],['/plans','/plans.html'],
  ['/account','/account.html'],['/login','/account.html'],['/trial','/trial.html'],['/support','/support.html'],['/help','/support.html'],
  ['/admin','/owner.html'],['/pay','/checkout.html'],['/research','/research.html'],['/legal','/legal.html'],['/guide','/guide.html'],
]);
const commerce=new Set(['/api/plans','/api/account','/api/account/trial','/api/account/device','/api/support','/api/owner','/api/owner/access','/api/owner/ticket','/api/owner/export.csv','/api/owner/payment-wallets','/api/payment','/api/payment/order','/api/payment/verify']);
const headerBase={'x-content-type-options':'nosniff','referrer-policy':'same-origin',
  'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss://ws.kraken.com; font-src 'self'; form-action 'self'; base-uri 'none'; object-src 'none'"};
const embedded=(asset,path,method)=>{
  const headers={...headerBase,'content-type':asset.type,'cache-control':path.startsWith('/assets/')?'private, max-age=86400, immutable':'private, no-store'};
  if(method==='HEAD')return new Response(null,{headers});
  const body=asset.base64?Uint8Array.from(atob(asset.body),byte=>byte.charCodeAt(0)):asset.body;
  return new Response(body,{headers});
};
export default {
  async fetch(req,env){
    const url=new URL(req.url),path=normalizePathname(url.pathname);
    if(commerce.has(path))return commercial(req,env);
    if(path==='/api/market/stream'||path==='/api/market/trades')return handleTradeFallback(req,await marketAllowed(req,env));
    if(path==='/api/config'||path==='/api/market'||path==='/api/levels')return handleMarket(req,await marketAllowed(req,env));
    if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:headerBase});
    const file=routes.get(path)||path;
    if(file==='/owner.html'&&!req.headers.get('oai-authenticated-user-id'))return Response.redirect(url.origin+'/signin-with-chatgpt?return_to=%2Fadmin',302);
    if(['/research.html','/owner.html'].includes(file)&&!ownerAllowed(req,env))return new Response('Owner access required.',{status:403,headers:{...headerBase,'cache-control':'private, no-store'}});
    const value=Object.hasOwn(assets,file)?assets[file]:null;
    return value?embedded(value,file,req.method):new Response('Page not found. Return to the BTC Terminal home page.',{status:404,headers:headerBase});
  }
};
