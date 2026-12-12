import {cp,readFile,rm,writeFile} from 'node:fs/promises';
import {renderPricing} from '../src/pricing.js';

const out=new URL('../dist-cloudflare/',import.meta.url);
const formPages=new Set(['account','trial','support']);
const guest=process.argv.includes('--guest');
const accessCard='<article class="plan"><h3>Free access</h3><ul><li>Live Kraken BTC/USD Spot and seven timeframes</li><li>Market structure, levels, and Replay</li></ul><a class="btn gold" href="/terminal">Open chart</a></article>';
const chart=new URL('index.html',out);
await writeFile(chart,(await readFile(chart,'utf8')).replace('<html lang="en">','<html lang="en" data-demo-source="kraken">')
  .replace('</head>','<link rel="manifest" href="/manifest.webmanifest"></head>')
  .replace('</body>','<script type="module" src="/pwa.js"></script>\n</body>'));
for(const page of ['account','trial','support','plans','commercial','legal','guide','owner','research']){
  const file=new URL(page+'.html',out);
  let html=await readFile(file,'utf8');
  html=html.replaceAll('/signin-with-chatgpt?','/login?')
    .replaceAll('Sign in with ChatGPT','Sign in with email')
    .replaceAll('your ChatGPT account','your BTC Terminal account')
    .replace('Your ChatGPT account','Your BTC Terminal account')
    .replace('Sites uses ChatGPT sign-in. The terminal stores a site-scoped account identifier, trial and access dates, and support tickets that you submit.','This staging site uses an emailed sign-in code. The terminal stores your email address, account identifier, trial and access dates, and support tickets that you submit.')
    .replace('The <a href="/terminal">Market chart</a> is public.','The <a href="/terminal">Market chart</a> and <a href="/demo">Demo</a> are public.')
    .replace('<!-- BTC_OFFERINGS -->',guest?accessCard:renderPricing())
    .replace('Explore the chart and Replay with practice candles.','Explore a frozen window of closed Kraken candles, or import a BTC/USD recording.')
    .replace('Follow Kraken BTC/USD Spot in Market. Use Demo / Replay to practise on synthetic candles or import your own recording.','Follow Kraken BTC/USD Spot in Market. In Demo / Replay, use a frozen window of closed Kraken candles or import your own recording.')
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
  if(page==='owner'){
    html=html.replace(/      <section class="card" id="payment-settings">[\s\S]*?<\/section>\n/,'')
      .replace('<a class="btn" href="/account">Account</a>','<a class="btn" href="/demo">Replay</a><button class="btn" id="sign-out" type="button" hidden>Sign out</button>')
      .replace('<section class="card"><h2>Support inbox</h2>',
        '<section class="card" id="free-key-panel"><h2>Free access keys</h2><p class="note">Issue a key for one tester. Keys expire after 30 days.</p><form id="free-key-form"><label for="free-key-label">Tester label</label><input id="free-key-label" name="label" required minlength="2" maxlength="64"><button class="btn gold" type="submit">Create access key</button></form><p id="free-key-status" role="status"></p><div id="free-key-created" hidden><label for="free-key-value">Save this key now</label><input id="free-key-value" type="password" readonly><button class="btn" id="free-key-copy" type="button">Copy key</button></div><ul id="free-key-list" class="plain"></ul></section><section class="card"><h2>Support inbox</h2>')
      .replace('<section class="card"><h2>Backup and research</h2>','<section class="card"><h2>Kraken candle archive</h2><p id="archive-status" role="status">Checking the archive…</p><div class="actions"><a class="btn" href="/api/owner/history.csv?frame=5m">Download 5m Kraken CSV</a></div></section><section class="card"><h2>Backup and research</h2>');
  }
  if(page==='research'){
    html=html.replace('<h2>Run a private backtest</h2>','<h2>Run a private backtest</h2><p><a href="/api/owner/history.csv?frame=5m">Download the closed 5-minute Kraken archive</a>. You can also use an existing BTC/USD Spot CSV.</p>');
  }
  if(page==='commercial'){
    html=html.replace('</body>','<script type="module" src="/pwa.js"></script>\n</body>');
  }
  if(guest){
    html=html.replace('<a class="btn gold" href="/trial">Start 1-day free trial</a>','')
      .replace('<a class="btn" href="/demo">Preview the Terminal</a>','<a class="btn gold" href="/demo">Open Demo / Replay</a>')
      .replace(/<section>\s*<div class="wrap">\s*<div class="trial">[\s\S]*?<\/section>\n/,'')
      .replace(/<a href="\/trial"><b>Start a 1-day trial<\/b>[\s\S]*?<\/a>/,'')
      .replace('Use <a href="/account">Sign in</a> for your trial, access status and support tickets.','Market and Demo are public. Sign in with an access key to use account features.')
      .replace('Demo works without sign-in. A new sign-in replaces the previous account session.','You can use Demo in multiple browsers without an account.')
      .replace('Sign in with email to manage your trial or open a support ticket.','Sign in with an access key to use your account or submit a support ticket.')
      .replace('Send a ticket through <a href="/help">Help &amp; Support</a>.','See <a href="/help">Help</a> for recording and Replay instructions.');
    if(formPages.has(page))html=html.replace('<html lang="en">','<html lang="en" data-account-mode="guest">')
      .replace('Sign in with email','Sign in with an access key')
      .replace('<a class="btn block" href="/terminal">Open chart</a>','<a class="btn block" href="/terminal">Open Market chart</a><a class="btn block" href="/demo">Open Demo / Replay</a>')
      .replace(/<a href="\/trial">Start free trial<\/a> · /,'');
    if(page==='plans')html=html.replace('The Kraken BTC/USD chart is public during review. These Pro prices are for reference and checkout is disabled.','The Kraken BTC/USD chart and Replay are free to use.')
      .replace('aria-label="Pro pricing"','aria-label="Free access"')
      .replace(/<a href="\/pay"><b>Checkout status<\/b>[\s\S]*?<\/a>/,'');
    if(page==='commercial')html=html.replace('Pro pricing is shown for reference. The public Market chart uses Kraken BTC/USD Spot. Checkout is disabled.','The public Kraken Market chart and Replay are free to use.');
    if(page==='trial')html=html.replace(/    <ul class="perks">.*?<\/ul>\n/,'')
      .replace(/    <p class="note">By starting the trial[\s\S]*?<\/p>\n/,'')
      .replace('<title>Free 1-day trial · BTC/USD Terminal</title>','<title>Free access · BTC/USD Terminal</title>')
      .replace('<h2 id="account-title">Free 1-day trial</h2>','<h2 id="account-title">Free access</h2>')
      .replace('Start a one-time trial on your BTC Terminal account. No card or payment is needed.','Market and Replay are free. No trial or payment is required. An access key is for account tools and support.');
    if(page==='support')html=html.replace(/<details><summary>How does the trial work.*?<\/details>/,
      '<details><summary>Do I need a trial?</summary><p>No. Market and Replay are free. An access key lets you manage your account and send support tickets.</p></details>');
    if(page==='legal')html=html.replace('No payment is due and the trial does not renew or charge automatically.','No payment is due.')
      .replace('Your BTC Terminal account can start one 24-hour trial. The trial ends automatically.','Market and Replay are free to use. No trial or payment is required.')
      .replace('This staging site uses an emailed sign-in code. The terminal stores your email address, account identifier, trial and access dates, and support tickets that you submit.','Account sign-in uses access keys. The terminal stores account identifiers, access and trial dates, and support tickets you submit.');
  }else if(formPages.has(page)){
    html=html.replace('</body>','<script type="module" src="/cloudflare-forms.js"></script>\n</body>');
  }
  if(page==='account'||page==='trial'){
    const ownerLink='<a class="btn block" href="/admin" id="owner-link" hidden>Owner dashboard</a>';
    html=html.replace(ownerLink,ownerLink+'\n      <button type="button" id="sign-out" class="btn block" hidden>Sign out</button>');
  }
  await writeFile(file,html);
}
for(const name of ['signin.html','signin.js','turnstile.js','cloudflare-forms.js','sw.js','pwa.js']){
  await cp(new URL('../cloudflare/'+name,import.meta.url),new URL(name,out));
}

for(const name of ['chart-desktop.jpg','chart-phone.jpg','chart-levels.jpg','chart-liquidity.jpg']){
  await rm(new URL('img/'+name,out),{force:true});
}
