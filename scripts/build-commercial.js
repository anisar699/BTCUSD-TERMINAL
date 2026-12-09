import {readFile,readdir,mkdir,writeFile,rm,rename} from 'node:fs/promises';
import {resolve,extname,join} from 'node:path';
import {build} from 'esbuild';
import {renderPricing} from '../src/pricing.js';
const source=resolve('dist');
const assets={};
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8','.woff2':'font/woff2','.jpg':'image/jpeg','.png':'image/png'};
async function scan(dir,base=''){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    if(entry.name==='.openai'||entry.name==='server')continue;
    const file=join(dir,entry.name),key=base+'/'+entry.name;
    if(entry.isDirectory())await scan(file,key);
    else {
      const extension=extname(file),type=types[extension];
      if(!type)continue;
      const base64=extension==='.woff2'||extension==='.jpg'||extension==='.png';
      assets[key]={type,body:await readFile(file,base64?'base64':'utf8'),base64};
    }
  }
}
await scan(source);
const cards=renderPricing();
for (const path of ['/commercial.html','/plans.html']) {
  if(assets[path])assets[path].body=assets[path].body.replace('<!-- BTC_OFFERINGS -->',cards);
}
if(!assets['/index.html']||!assets['/commercial.html'])throw Error('Missing built pages');
const out=resolve('.dist-commercial-tmp');
await rm(out,{recursive:true,force:true});
await mkdir(join(out,'server'),{recursive:true});await mkdir(join(out,'.openai'));
try{
  await build({entryPoints:['src/sites-worker.js'],outfile:join(out,'server/index.js'),bundle:true,format:'esm',platform:'neutral',
    plugins:[{name:'embed-site-assets',setup(b){
      b.onResolve({filter:/assets\.generated\.js$/},args=>({path:args.path,namespace:'site-assets'}));
      b.onLoad({filter:/.*/,namespace:'site-assets'},()=>({contents:'export const assets = '+JSON.stringify(assets),loader:'js'}));
    }}]});
  await writeFile(join(out,'.openai/hosting.json'),await readFile('.openai/hosting.json'));
  await rm(source,{recursive:true,force:true});await rename(out,source);
}catch(e){await rm(out,{recursive:true,force:true});throw e;}
