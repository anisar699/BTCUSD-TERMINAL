import {defineConfig} from 'vite';
import {handleMarket} from './src/api.js';

export default defineConfig({
  build:{rollupOptions:{input:{terminal:'index.html',research:'research.html'}}},
  plugins:[{
    name:'btc-preview-api',
    configureServer(server) {
      server.middlewares.use(async (req,res,next)=>{
        if(!req.url?.startsWith('/api/')) return next();
        const response=await handleMarket(new Request('http://localhost'+req.url,{method:req.method}),
          process.env.ENABLE_KRAKEN_PREVIEW!=='false');
        res.writeHead(response.status,Object.fromEntries(response.headers));
        res.end(await response.text());
      });
    }
  }]
});
