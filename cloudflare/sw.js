const cacheName='btc-worker-public-v1';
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
  if(req.method!=='GET'||url.origin!==self.location.origin||
    (!publicPages.has(url.pathname)&&!publicFiles.has(url.pathname)&&!url.pathname.startsWith('/assets/')&&!url.pathname.startsWith('/icons/')))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    try{
      const res=await fetch(req);
      if(res.ok)try{await cache.put(req,res.clone());}catch{}
      return res;
    }catch{
      return await cache.match(req)||await cache.match(url.pathname)||Response.error();
    }
  })());
});
