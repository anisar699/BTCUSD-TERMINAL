// Chart snapshots, the guided tour and owner briefs follow the controls in Gold's chart.
const byId=id=>document.getElementById(id);
const localDate=at=>new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const price=value=>Number.isFinite(value)?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value):'—';

function makePng(canvas){
  const bytes=Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),char=>char.charCodeAt(0));
  return new Blob([bytes],{type:'image/png'});
}

function savePng(blob,name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}

function chartPicture(shot,info,colors,brief){
  const canvas=document.createElement('canvas');
  const width=brief?1080:Math.min(1600,shot.width);
  const head=brief?148:94,foot=brief?300:38;
  const ratio=width/shot.width, height=Math.round(shot.height*ratio);
  canvas.width=width;
  canvas.height=height+head+foot;
  const ctx=canvas.getContext('2d');
  const pad=width<500?14:26;
  ctx.fillStyle=colors.frame;
  ctx.fillRect(0,0,width,canvas.height);
  ctx.drawImage(shot,0,head,width,height);
  const title=info.pair+(brief?' Market brief':' · '+info.frame);
  ctx.fillStyle=colors.fg;
  ctx.font='700 '+(width<500?22:30)+'px Inter, sans-serif';
  ctx.fillText(title,pad,brief?56:32,width-pad*2);
  ctx.fillStyle=colors.gold;
  ctx.font='600 '+(width<500?17:20)+'px monospace';
  ctx.fillText(price(info.price)+ ' '+info.pair.split('/')[1],pad,brief?92:59,width-pad*2);
  ctx.fillStyle=colors.sub;
  ctx.font='12px monospace';
  ctx.fillText((brief?'Closed candle · ':localDate(info.at)+' · ')+info.source,pad,brief?120:79,width-pad*2);
  if(brief){
    ctx.font='22px system-ui';
    const lines=brief.split('\n').filter(line=>line&&!line.startsWith(info.pair)&&line!==info.source);
    lines.forEach((line,i)=>ctx.fillText(line,pad,head+height+40+i*30,width-pad*2));
  }
  ctx.font='12px monospace';
  ctx.fillText(location.host+(brief?' · Chart shows current viewport':''),pad,canvas.height-15,width-pad*2);
  return canvas;
}

function startGuide(){
  const button=byId('guideBtn'), dialog=byId('chartGuide');
  const steps=[
    ['viewBtn','Smart view','Use Smart for layers that follow the selected timeframe. Save your own layers under My view.'],
    ['tfs','Seven timeframes','Choose 1m through 1D. Exchange OHLC confirms a completed candle.'],
    ['chart','Read drawings and overlays','Click or tap a line or label to see what it measures. Use Draw to add a price level.'],
    ['tab-overview','Chart panels','Overview shows regime and indicators. Levels, Liquidity and Setups explain chart signals. In Market, Flow shows observed exchange activity.']
  ];
  let step=-1,focus;
  function clear(){if(step>=0)byId(steps[step][0]).classList.remove('guide-target');}
  function show(index){
    clear();
    step=index;
    const [target,title,copy]=steps[step];
    const element=byId(target);
    element.classList.add('guide-target');
    element.scrollIntoView({block:'nearest'});
    byId('guideTitle').textContent=title;
    byId('guideCopy').textContent=copy;
    byId('guideStep').textContent=(step+1)+' / '+steps.length;
    byId('guideNext').textContent=step===steps.length-1?'Done':'Next';
    dialog.hidden=false;
    byId('guideNext').focus({preventScroll:true});
  }
  function close(){
    clear();step=-1;dialog.hidden=true;focus?.focus();
  }
  button.onclick=()=>{focus=document.activeElement;show(0);};
  byId('guideSkip').onclick=close;
  byId('guideNext').onclick=()=>step<steps.length-1?show(step+1):close();
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.stopPropagation();close();}
  });
}

function offerInstall(){
  const button=byId('chartInstall');
  const hint=byId('installHint');
  if(matchMedia('(display-mode: standalone)').matches)return;
  let prompt;
  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent);
  button.hidden=!ios;
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();prompt=event;button.hidden=false;
  });
  button.onclick=async()=>{
    if(prompt){await prompt.prompt();prompt=null;button.hidden=true;return;}
    hint.hidden=!hint.hidden;
  };
  window.addEventListener('appinstalled',()=>{button.hidden=true;hint.hidden=true;});
}

let accountRequest = 0;
async function chartAccount(cloudflare,switchJournal){
  const request = ++accountRequest;
  try{
    const res=await fetch('/api/account',{signal:AbortSignal.timeout(5000),cache:'no-store'});
    if(request!==accountRequest)return;
    if(res.status===401){
      byId('chartAccount').hidden=true;
      byId('chartOwnerResearch').hidden=true;
      switchJournal('guest');
      return;
    }
    if(!res.ok){switchJournal(null);return;}
    const account=await res.json();
    if(request!==accountRequest)return;
    switchJournal(account.journalScope || null);
    if(!account.signedIn)return;
    byId('chartAccountState').textContent=account.owner?'Owner session':
      (account.expiresAt&&['trial','granted'].includes(account.state)?'Access until '+localDate(account.expiresAt):'Session active');
    byId('chartAccount').hidden=false;
    byId('chartOwner').hidden=!account.owner;
    byId('chartResearch').hidden=!account.owner;
    byId('chartOwnerResearch').hidden=!account.owner;
    byId('chartDaily').hidden=!account.owner;
    byId('chartSignout').hidden=!cloudflare;
    byId('chartSignout').onclick=async()=>{
      const button=byId('chartSignout');button.disabled=true;
      try{
        const response=await fetch('/api/auth/logout',{method:'POST',headers:{'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error();
        switchJournal(null);
        try{localStorage.setItem('btc.session.changed',String(Date.now()));}catch{}
        location.reload();
      }catch{
        byId('chartAccountState').textContent='Could not sign out. Try again.';
      }finally{button.disabled=false;}
    };
  }catch{if(request===accountRequest)switchJournal(null);}
}

export function setupChartTools({chart,switchJournal,read,colors,notice,framed,cloudflare,demo}){
  if(framed){
    byId('shareBtn').hidden=true;
    byId('guideBtn').hidden=true;
    return;
  }
  startGuide();
  if(cloudflare)offerInstall();
  if(!demo&&!byId('chartAccount'))switchJournal('guest');
  if(!demo&&byId('chartAccount')){
    const refresh=()=>chartAccount(cloudflare,switchJournal);
    void refresh();
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){accountRequest++;switchJournal(null);}
      else void refresh();
    });
    window.addEventListener('storage',event=>{
      if(event.key!=='btc.session.changed')return;
      accountRequest++;
      switchJournal(null);
      if(!document.hidden)void refresh();
    });
    window.addEventListener('pageshow',e=>{if(e.persisted)void refresh();});
  }
  function save(info,brief){
    try{
      const shot=chart.takeScreenshot(true,false);
      const blob=makePng(chartPicture(shot,info,colors,brief));
      const filename=info.pair.replace('/','').toLowerCase()+'-'+(brief?'brief-':'')+info.frame+'-'+new Date(info.at).toISOString().slice(0,10)+'.png';
      const file=new File([blob],filename,{type:'image/png'});
      if(navigator.canShare?.({files:[file]})&&!matchMedia('(hover: hover)').matches){
        navigator.share({files:[file],title:info.pair+' · '+info.frame}).catch(error=>{
          if(error.name!=='AbortError')savePng(blob,filename);
        });
      }else savePng(blob,filename);
    }catch{notice('The chart image could not be saved on this device.');}
  }
  byId('shareBtn').onclick=()=>{
    const info=read();
    if(info)save(info,null);
    else notice('Wait for the chart to load before sharing.');
  };
  const dialog=byId('dailyBrief');
  if(!dialog)return;
  let daily;
  byId('chartDaily').onclick=()=>{
    daily=read(true);
    if(!daily){notice('Wait for a closed candle before opening the brief.');return;}
    byId('dailyBriefText').value=daily.brief;
    dialog.showModal();
  };
  byId('closeDailyBrief').onclick=()=>dialog.close();
  byId('saveDailyBrief').onclick=()=>{if(daily)save(daily,daily.brief);};
  byId('copyDailyBrief').onclick=async()=>{
    try{await navigator.clipboard.writeText(byId('dailyBriefText').value);notice('Market brief copied.');}
    catch{byId('dailyBriefText').select();}
  };
}
