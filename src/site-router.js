import {handleTradeFallback,relayKrakenTrades} from './kraken-relay.js';
import {commercial,hostedIdentity,marketAllowed,ownerAllowed,publicMarket} from './commercial.js';
import {handleMarket} from './api.js';
import {normalizePathname} from './paths.js';
import {ownerArchive} from './market-history.js';

const routes=new Map([
  ['/','/commercial.html'],['/terminal','/index.html'],['/demo','/index.html'],['/plans','/plans.html'],
  ['/account','/account.html'],['/login','/account.html'],['/trial','/trial.html'],['/support','/support.html'],['/help','/support.html'],
  ['/admin','/owner.html'],['/pay','/checkout.html'],['/research','/research.html'],['/legal','/legal.html'],['/guide','/guide.html'],['/learn','/guide.html'],['/methodology','/guide.html'],
]);
const commerce=new Set(['/api/plans','/api/account','/api/account/trial','/api/account/device','/api/support','/api/owner','/api/owner/access','/api/owner/ticket','/api/owner/export.csv','/api/owner/payment-wallets','/api/payment','/api/payment/order','/api/payment/verify']);
const headerBase={'x-content-type-options':'nosniff','referrer-policy':'same-origin',
  'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss://ws.kraken.com wss://beta-ws.kraken.com; font-src 'self'; form-action 'self'; base-uri 'none'; object-src 'none'"};
const challengeOrigin='https://challenges.cloudflare.com';
const indexable=['/','/terminal','/demo','/learn','/methodology','/help','/legal'];
const lockedFiles=new Set(['/owner.html','/research.html']);
const accountPages=new Set(['/plans.html','/account.html','/trial.html','/support.html',
  '/owner.html','/checkout.html','/research.html','/signin.html']);
const signupRedirect=(path,standalone)=> (standalone?'/login':'/signin-with-chatgpt')+'?return_to='+encodeURIComponent(path);

export function createSiteWorker({asset,auth}){
  const headers=auth?{...headerBase,'content-security-policy':headerBase['content-security-policy']
    .replace("script-src 'self'", "script-src 'self' "+challengeOrigin)
    .replace("connect-src 'self'", "connect-src 'self' "+challengeOrigin)
    +'; frame-src '+challengeOrigin}:headerBase;
  return {
    async fetch(req,env){
      const url=new URL(req.url),path=normalizePathname(url.pathname);
      const file=auth&&path==='/login'?'/signin.html':routes.get(path)||path;
      const marketOnly=auth&&env.BTC_GUEST_PREVIEW==='true'&&env.BTC_PUBLISH_ACCOUNT_FEATURES!=='true';
      if(marketOnly&&(accountPages.has(file)||commerce.has(path)||path==='/signin-with-chatgpt'||
        path.startsWith('/api/auth/')||path.startsWith('/api/owner/'))){
        return new Response(req.method==='HEAD'?null:'Page not found.',{status:404,
          headers:{...headers,'cache-control':'no-store','x-robots-tag':'noindex'}});
      }
      const publicRoutes=marketOnly?indexable.filter(route=>route!=='/help'):indexable;
      const viewer=()=>auth?auth.viewer(req,env):hostedIdentity(req);
      if(auth&&req.method==='GET'&&path==='/robots.txt')return new Response(
        'User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /login\nDisallow: /api/\nSitemap: '+url.origin+'/sitemap.xml\n',
        {headers:{'content-type':'text/plain; charset=utf-8'}});
      if(auth&&req.method==='GET'&&path==='/sitemap.xml')return new Response(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
        publicRoutes.map(route=>'<url><loc>'+url.origin+route+'</loc></url>').join('')+'</urlset>',
        {headers:{'content-type':'application/xml; charset=utf-8'}});
      if(auth&&req.method==='GET'&&path==='/llms.txt')return new Response(
        '# BTC/USD Terminal\n\nFree Binance BTC/USDT and Kraken BTC/USD Spot charts with Replay. Setup research remains Unvalidated.\n\n'+
        publicRoutes.map(route=>'- '+url.origin+route).join('\n')+'\n',
        {headers:{'content-type':'text/plain; charset=utf-8'}});
      if(auth&&path.startsWith('/api/auth/'))return auth.handle(req,env,path);
      if(auth&&['/api/owner/history','/api/owner/history.csv','/api/owner/invites'].includes(path)){
        const user=await viewer();
        if(!user||!ownerAllowed(req,env,user))return Response.json({error:'Owner access required.'},
          {status:user?403:401,headers:{'cache-control':'no-store'}});
        if(path==='/api/owner/invites')return auth.ownerInvites(req,env,user.id);
        return ownerArchive(req,env.DB,path.endsWith('.csv')?'csv':'status');
      }
      if(commerce.has(path)){
        const user=auth&&req.method==='GET'&&['/api/plans','/api/payment'].includes(path)?null:await viewer();
        return commercial(req,env,Date.now(),undefined,user,auth?(token,action)=>user?.owner||user?.invite||auth.verify(req,env,token,action):undefined);
      }
      if(['/api/config','/api/market','/api/levels','/api/market/ws','/api/market/stream','/api/market/trades'].includes(path)){
        const canUsePrivate=env.ENABLE_KRAKEN_PREVIEW==='true'&&env.BTC_COMMERCIAL_DATA_CLEARED==='true'&&!publicMarket(env);
        const allowed=await marketAllowed(req,env,Date.now(),canUsePrivate?await viewer():null);
        if(path==='/api/config'&&env.BTC_STREAM&&allowed&&req.method==='GET'&&url.searchParams.get('clock')==='1')
          return Response.json({liveEnabled:true,serverTime:Date.now(),sharedStream:true},{headers:{'cache-control':'no-store'}});
        if(path==='/api/market/ws'||(env.BTC_STREAM&&path==='/api/market/stream')){
          if(!allowed)return new Response('Market unavailable',{status:403});
          if(req.method!=='GET')return new Response(null,{status:405});
          if(!env.BTC_STREAM)return new Response(null,{status:503});
          const origin=req.headers.get('origin');
          if(origin&&origin!==url.origin)return new Response(null,{status:403});
          if(path==='/api/market/ws'&&req.headers.get('upgrade')?.toLowerCase()!=='websocket')
            return new Response('WebSocket required',{status:426});
          const hub=env.BTC_STREAM.getByName('kraken-btc-usd-v1');
          const open=()=>hub.fetch('https://stream.internal/',{headers:{Upgrade:'websocket'}});
          if(path==='/api/market/ws')return open();
          return relayKrakenTrades(req,{fetcher:open,shared:true});
        }
        if(path==='/api/market/stream'||path==='/api/market/trades')return handleTradeFallback(req,allowed);
        const response=await handleMarket(req,allowed);
        if(auth&&path==='/api/market'&&response.ok&&publicMarket(env))response.headers.set('x-btc-public-market','true');
        return response;
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405,headers});
      if(auth&&path==='/signin-with-chatgpt')return Response.redirect(url.origin+signupRedirect(url.searchParams.get('return_to')||'/account',true),302);
      if(lockedFiles.has(file)){
        const user=await viewer();
        if((auth&&!user)||(file==='/owner.html'&&!auth&&!req.headers.get('oai-authenticated-user-id')))
          return Response.redirect(url.origin+signupRedirect(file==='/owner.html'?'/admin':'/research',Boolean(auth)),302);
        if(!ownerAllowed(req,env,user))return new Response('Owner access required.',{status:403,headers:{...headers,'cache-control':'private, no-store'}});
      }
      const response=await asset(file,req,env);
      if(!response)return new Response('Page not found. Return to the BTC Terminal home page.',{status:404,headers});
      const responseHeaders=new Headers(response.headers);
      for(const [key,value] of Object.entries(headers))responseHeaders.set(key,value);
      if(auth&&path==='/terminal'&&publicMarket(env))responseHeaders.set('x-btc-public-market','true');
      if(file==='/index.html'&&path!=='/demo'){
        const relay=auth&&env.BTC_STREAM&&path==='/terminal'&&url.protocol==='https:'?' wss://'+url.host:'';
        const marketOrigins=' https://api.kraken.com/0/public/Depth https://data-api.binance.vision https://fapi.binance.com wss://fstream.binance.com wss://data-stream.binance.vision wss://stream.binance.com';
        responseHeaders.set('content-security-policy',headers['content-security-policy'].replace("connect-src 'self'", "connect-src 'self'"+relay+marketOrigins));
      }
      responseHeaders.set('cache-control',file.startsWith('/assets/')?'private, max-age=86400, immutable':'private, no-store');
      let body=req.method==='HEAD'?null:response.body;
      if(marketOnly&&body&&responseHeaders.get('content-type')?.startsWith('text/html')){
        body=new HTMLRewriter().on('[data-account-feature]',{element(element){element.remove();}})
          .transform(response).body;
        responseHeaders.delete('content-length');
      }
      return new Response(body,{status:response.status,headers:responseHeaders});
    }
  };
}
