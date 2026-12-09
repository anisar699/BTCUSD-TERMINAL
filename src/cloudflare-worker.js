import {createCloudflareAuth} from './cloudflare-auth.js';
import {createSiteWorker} from './site-router.js';

const pages=new Set([
  '/commercial.html','/index.html','/plans.html','/account.html','/trial.html','/support.html',
  '/owner.html','/checkout.html','/research.html','/legal.html','/guide.html','/signin.html'
]);
const files=new Set(['/btc.svg','/manifest.webmanifest','/commercial.css','/home.css','/guide.css',
  '/commercial-ui.js','/home.js','/signin.js','/turnstile.js','/cloudflare-forms.js']);
const assetPath=/^\/(?:assets|icons|img)\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:js|css|svg|woff2|jpg|png|webp|txt)$/i;

export function createCloudflareWorker(auth=createCloudflareAuth()){
  const site=createSiteWorker({
    auth,
    async asset(path,req,env){
      if(!pages.has(path)&&!files.has(path)&&!assetPath.test(path))return null;
      const res=await env.ASSETS.fetch(new Request(new URL(path,req.url),{method:req.method}));
      return res.status===404?null:res;
    }
  });
  return {
    fetch(req,env){
      return site.fetch(req,{...env,BTC_CHECKOUT_HARD_OFF:'true',BTC_PUBLIC_KRAKEN_FEED:'false'});
    }
  };
}

export default createCloudflareWorker();
