const cacheName='btc-worker-public-v2';
const marketFrames=new Set(['1m','5m','15m','30m','1h','4h','1D']);
const publicPages=new Set(['/','/demo','/guide','/help','/learn','/methodology']);
const publicFiles=new Set(['/btc.svg','/commercial.css','/home.js','/pwa.js','/manifest.webmanifest']);

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['/','/demo','/btc.svg','/commercial.css'])));
  self.skipWaiting();
});
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('btc-worker-public-')&&key!==cacheName).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin)return;
  const frame=url.searchParams.get('frame');
  const candles=url.pathname==='/api/market'&&marketFrames.has(frame);
  const market=candles||url.pathname==='/terminal';
  if(!market&&!publicPages.has(url.pathname)&&!publicFiles.has(url.pathname)&&!url.pathname.startsWith('/assets/')&&!url.pathname.startsWith('/icons/'))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const key=candles?'/api/market?frame='+frame:market?'/terminal':req;
    try{
      const res=await fetch(req);
      if(market&&res.headers.get('x-btc-public-market')!=='true'){
        if(res.ok||res.status===401||res.status===403)await cache.delete(key).catch(()=>{});
      }else if(res.ok)try{await cache.put(key,res.clone());}catch{}
      return res;
    }catch{
      const saved=await cache.match(key)||(!market&&await cache.match(url.pathname));
      if(!saved)return Response.error();
      if(!candles)return saved;
      const data=await saved.json();
      if(!Number.isFinite(data.checkedAt)||Date.now()-data.checkedAt>48*60*60*1000)return Response.error();
      return Response.json({...data,offlineSaved:true,bars:data.bars.filter(bar=>bar.final===true)});
    }
  })());
});
