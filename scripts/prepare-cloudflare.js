import {cp,readFile,rm,writeFile} from 'node:fs/promises';
import {renderPricing} from '../src/pricing.js';

const out=new URL('../dist-cloudflare/',import.meta.url);
const formPages=new Set(['account','trial','support']);
const guest=process.argv.includes('--guest');
const chart=new URL('index.html',out);
await writeFile(chart,(await readFile(chart,'utf8')).replace('<html lang="en">','<html lang="en" data-demo-source="kraken">'));
for(const page of ['account','trial','support','plans','commercial','legal','guide']){
  const file=new URL(page+'.html',out);
  let html=await readFile(file,'utf8');
  html=html.replaceAll('/signin-with-chatgpt?','/login?')
    .replaceAll('Sign in with ChatGPT','Sign in with email')
    .replaceAll('your ChatGPT account','your BTC Terminal account')
    .replace('Your ChatGPT account','Your BTC Terminal account')
    .replace('Sites uses ChatGPT sign-in. The terminal stores a site-scoped account identifier, trial and access dates, and support tickets that you submit.','This staging site uses an emailed sign-in code. The terminal stores your email address, account identifier, trial and access dates, and support tickets that you submit.')
    .replace('The <a href="/terminal">Market chart</a> is public.','The <a href="/demo">Demo chart</a> is public.')
    .replace('<!-- BTC_OFFERINGS -->',renderPricing())
    .replace('Explore the chart and Replay with practice candles.','Explore a frozen window of closed Kraken candles, or import a BTC/USD recording.')
    .replace('Follow Kraken BTC/USD Spot in Market. Use Demo / Replay to practise on synthetic candles or import your own recording.','Market uses Kraken BTC/USD Spot when access is enabled. Import your own recording to use Demo and Replay.')
    .replace('The separate demo uses practice or imported candles.','Demo and Replay use a frozen Kraken snapshot or a recording you import.')
    .replace('The public Market chart uses Kraken BTC/USD Spot. Demo and Replay use synthetic practice candles or recordings you import.','Market uses Kraken BTC/USD Spot when access is enabled. Demo and Replay use a frozen Kraken snapshot or a recording you import.')
    .replace('Practice prices are not market quotes.','Imported recordings do not provide live market quotes.');
  if(page==='commercial'){
    html=html.replace(/    <div class="shot" data-demo-embed>[\s\S]*?\n    <\/div>\n/,'')
      .replace(/<section class="band">\s*<div class="wrap">\s*<h2>See it in action<\/h2>[\s\S]*?<\/section>\n/,'')
      .replace('Open live chart','Open Market chart')
      .replace('Practice in Replay using synthetic candles or import a BTC/USD recording.','Import a BTC/USD recording to step through it in Replay.')
      .replace('The live chart is public during review and checkout is disabled.','The public Market chart uses Kraken BTC/USD Spot. Checkout is disabled.')
      .replace('Open the <a href="/terminal">live chart</a> without signing in.','Open the public <a href="/terminal">Market chart</a> or try a Kraken snapshot in <a href="/demo">Demo</a>.')
      .replace('to explore practice candles, import a recording or step through candles with Replay.','to open a frozen window of closed Kraken candles, import a recording, or step through candles with Replay.')
      .replace('The public chart works on multiple devices. Protected checkout actions use one active browser, which you can switch in your account.','Demo works without sign-in. A new sign-in replaces the previous account session.');
  }
  if(guest){
    html=html.replace('<a class="btn gold" href="/trial">Start 1-day free trial</a>','')
      .replace('<a class="btn" href="/demo">Preview the Terminal</a>','<a class="btn gold" href="/demo">Open Demo / Replay</a>')
      .replace(/<section>\s*<div class="wrap">\s*<div class="trial">[\s\S]*?<\/section>\n/,'')
      .replace(/<a href="\/trial"><b>Start a 1-day trial<\/b>[\s\S]*?<\/a>/,'')
      .replace('Use <a href="/account">Sign in</a> for your trial, access status and support tickets.','Account access will open in a later release.')
      .replace('Demo works without sign-in. A new sign-in replaces the previous account session.','You can use Demo in multiple browsers without an account.')
      .replace('Sign in with email to manage your trial or open a support ticket.','Account and ticket features will open in a later release.')
      .replace('Send a ticket through <a href="/help">Help &amp; Support</a>.','See <a href="/help">Help</a> for recording and Replay instructions.');
    if(formPages.has(page))html=html.replace('<html lang="en">','<html lang="en" data-account-mode="guest">')
      .replace('<a class="btn block" href="/terminal">Open chart</a>','<a class="btn gold block" href="/demo">Open Demo / Replay</a>')
      .replace(/<a href="\/trial">Start free trial<\/a> · /,'');
    if(page==='trial')html=html.replace(/    <ul class="perks">.*?<\/ul>\n/,'')
      .replace(/    <p class="note">By starting the trial[\s\S]*?<\/p>\n/,'')
      .replace('<title>Free 1-day trial · BTC/USD Terminal</title>','<title>Guest preview · BTC/USD Terminal</title>');
  }else if(formPages.has(page)){
    html=html.replace('</body>','<script type="module" src="/cloudflare-forms.js"></script>\n</body>');
  }
  if(page==='account'){
    html=html.replace('<a class="btn block" href="/terminal">Open chart</a>',
      '<a class="btn block" href="/terminal">Open chart</a>\n      <button type="button" id="sign-out" class="btn block" hidden>Sign out</button>');
  }
  await writeFile(file,html);
}
for(const name of ['signin.html','signin.js','turnstile.js','cloudflare-forms.js']){
  await cp(new URL('../cloudflare/'+name,import.meta.url),new URL(name,out));
}

for(const name of ['chart-desktop.jpg','chart-phone.jpg','chart-levels.jpg','chart-liquidity.jpg']){
  await rm(new URL('img/'+name,out),{force:true});
}
