const el=x=>document.getElementById(x);
const text=(id,value)=>{el(id).textContent=value;};
const make=(tag,value,className)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;if(className)e.className=className;return e;};
const date=n=>new Date(n).toLocaleString(undefined,{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC';
async function api(path,body){
  const signal=AbortSignal.timeout(10_000);
  let res,data;
  try{
    res=await fetch(path,{cache:'no-store',signal,...(body===undefined?{}:{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify(body)})});
    data=await res.json();
  }catch{
    if(signal.aborted)throw Error(body===undefined?'The request timed out. Reload to try again.':'The request timed out. Reload to check whether the change was saved.');
    if(!res)throw Error('Could not reach the Site. Check your connection.');
  }
  if(!res.ok)throw Object.assign(Error(data?.error||'The request could not be completed.'),{status:res.status});
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('The Site returned an unreadable response. Reload to try again.');
  return data;
}
const guestPreview=document.documentElement.dataset.accountMode==='guest';
async function account(){
  try{
    const x=await api('/api/account');
    const state=({demo:'Demo access',trial:'Trial active',granted:'Access granted',expired:'Trial ended',revoked:'Access revoked'})[x.state]||'Demo access';
    text('account-state',guestPreview?'Free chart access':state);
    text('account-detail',guestPreview?'Market and Replay are free. Your key gives you access to account tools and support. No trial is required.':x.expiresAt&&['trial','granted'].includes(x.state)?'Access expires '+date(x.expiresAt)+'.':
      x.canStart?'Your account is eligible for a free 24-hour trial.':'You can open the public chart or use Demo / Replay.');
    el('trial-form').hidden=guestPreview||!x.canStart;el('owner-link').hidden=!x.owner;el('sign-in').hidden=true;
    if(el('device-panel')&&!guestPreview){el('device-panel').hidden=false;void refreshDevice();}
    if(el('sign-out'))el('sign-out').hidden=false;
  }catch(e){
    text('account-state',e.status===401?(guestPreview?'Guest access':''):'Account unavailable');
    text('account-detail',e.status===401?(guestPreview?'Market and Demo are public. Use your access key for account features.':''):e.message);
    el('sign-in').hidden=e.status!==401;el('trial-form').hidden=true;el('owner-link').hidden=true;
    if(el('device-panel'))el('device-panel').hidden=true;
    if(el('sign-out'))el('sign-out').hidden=true;
  }
}
if(el('trial-form')){
  el('trial-form').onsubmit=async e=>{
    e.preventDefault();const button=e.submitter,form=e.currentTarget,token=form.elements.turnstileToken;
    if(token&&!token.value)return;
    button.disabled=true;
    try{await api('/api/account/trial',{confirm:true,turnstileToken:token?.value});await account();}
    catch(error){text('account-detail',error.message);}finally{
      if(token)form.dispatchEvent(new Event('btc-reset-turnstile'));
      else button.disabled=false;
    }
  };
  void account();
}
async function support(message=''){
  const target=el('my-tickets');
  try{
    const {tickets}=await api('/api/support');
    target.replaceChildren(...(tickets.length?tickets.map(t=>make('li',t.subject+' · '+t.status+' · '+date(t.created_at))):[make('li','No tickets yet.')]));
    el('support-form').hidden=false;el('support-sign-in').hidden=true;el('my-ticket-panel').hidden=false;text('support-status',message);
  }catch(e){
    text('support-status',e.status===401&&guestPreview?'Sign in with your access key to submit a ticket.':e.message);
    if(e.status===401){el('support-form').hidden=true;el('support-sign-in').hidden=false;el('my-ticket-panel').hidden=true;target.replaceChildren();}
  }
}
if(el('support-form')){
  el('support-form').onsubmit=async e=>{
    e.preventDefault();const button=e.submitter,form=e.currentTarget,token=form.elements.turnstileToken;
    if(token&&!token.value)return;
    button.disabled=true;
    try{
      const x=await api('/api/support',Object.fromEntries(new FormData(form)));
      const message='Ticket created: '+x.id;
      e.target.reset();text('support-status',message);await support(message);
    }
    catch(error){text('support-status',error.message);}finally{
      if(token)form.dispatchEvent(new Event('btc-reset-turnstile'));
      else button.disabled=false;
    }
  };
  void support();
}
if(el('help-search')){
  el('help-search').oninput=event=>{
    const words=event.currentTarget.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let matches=0;
    for(const group of el('help-topics').querySelectorAll('div')){
      let groupMatches=0;
      for(const item of group.querySelectorAll('details')){
        const content=item.textContent.toLowerCase();
        item.hidden=!words.every(word=>content.includes(word));
        if(!item.hidden)groupMatches++;
      }
      group.hidden=groupMatches===0;matches+=groupMatches;
    }
    el('help-no-results').hidden=matches>0;
  };
}
function ownerAction(label,path,body,confirmText,danger=false){
  const btn=make('button',label,danger?'btn danger':'btn');btn.type='button';
  btn.onclick=async()=>{
    if(confirmText&&!window.confirm(confirmText))return;
    btn.disabled=true;
    try{await api(path,body());await owner('Saved.');}
    catch(e){text('owner-status',e.message);}finally{btn.disabled=false;}
  };
  return btn;
}
let ownerAccounts=[];
function renderOwnerAccounts(){
  const query=el('owner-search').value.trim().toLowerCase();
  const accounts=ownerAccounts.filter(a=>a.user_id.toLowerCase().includes(query));
  const rows=accounts.map(a=>{
    const row=make('tr'), actions=make('td'), tools=make('div',null,'owner-actions');
    const days=make('input');days.type='number';days.value='30';days.min='1';days.max='366';days.setAttribute('aria-label','Days to grant');
    const ends=Math.max(a.manual_until||0,a.trial_expires_at||0);
    const access=a.revoked?'Revoked':ends?(ends>Date.now()?'Ends ':'Expired ')+date(ends):'Demo';
    tools.append(days,ownerAction('Grant access','/api/owner/access',()=>({id:a.user_id,days:days.valueAsNumber,action:'grant'}),'Grant this account access?'),
      ownerAction('Revoke access','/api/owner/access',()=>({id:a.user_id,action:'revoke'}),'Revoke this account’s access?',true));
    actions.append(tools);row.append(make('td',a.user_id),make('td',access),actions);
    return row;
  });
  if(!rows.length){
    const row=make('tr'),cell=make('td',query?'No accounts match your search.':'No account trials started yet.');
    cell.colSpan=3;row.append(cell);rows.push(row);
  }
  el('owner-accounts').replaceChildren(...rows);
}
let dashboard,ownerRevision=0;
function ownerFilters(){
  return new URLSearchParams({dashboard:'1',search:el('owner-search').value.trim(),open:el('only-open').checked?'1':'0'});
}
function renderDashboard(){
  ownerAccounts=dashboard.accounts;
  renderOwnerAccounts();
  for(const name of ['accounts','tickets','events']){
    el('more-'+name).hidden=!dashboard.next[name];
  }
    el('owner-tickets').replaceChildren(...(dashboard.tickets.length?dashboard.tickets.map(t=>{
      const card=make('article',null,'ticket'), next=t.status==='open'?'closed':'open';
      card.append(make('h3',t.subject),make('p',t.body),make('p',t.status+' · '+date(t.created_at)),
        ownerAction(t.status==='open'?'Close ticket':'Reopen ticket','/api/owner/ticket',()=>({id:t.id,status:next})));
      return card;
    }):[make('p','No support tickets yet.')]));
    el('owner-events').replaceChildren(...(dashboard.events.length?dashboard.events.map(t=>make('li',t.action+' · '+t.object_id+' · '+date(t.created_at))):[make('li','No owner actions yet.')]));
}
async function owner(message){
  const revision=++ownerRevision;
  try{
    const x=await api('/api/owner?'+ownerFilters());
    if(revision!==ownerRevision)return;
    dashboard=x;
    text('owner-status',message||'Owner access confirmed. Kraken market: '+(x.marketPublic?'public':'restricted')+'.');
    el('owner-content').hidden=false;
    text('account-count',x.totals.accounts);
    text('export-count',x.totals.accounts);
    text('ticket-count',x.totals.open);
    text('payments-state',x.paymentsEnabled?'Open':'Off');
    renderDashboard();
    if(el('sign-out'))el('sign-out').hidden=false;
  }catch(e){if(revision===ownerRevision){text('owner-status',e.message);el('owner-content').hidden=true;}}
}
if(el('owner-content')){
  for(const name of ['accounts','tickets','events']){
    const btn=el('more-'+name);
    btn.onclick=async()=>{
      const revision=ownerRevision;
      btn.disabled=true;
      try{
        const query=new URLSearchParams({...Object.fromEntries(ownerFilters()),list:name,...dashboard.next[name]});
        const page=await api('/api/owner?'+query);
        if(revision!==ownerRevision)return;
        dashboard[name].push(...page.rows);
        dashboard.next[name]=page.next;
        renderDashboard();
      }catch(e){text('owner-status',e.message);}
      finally{btn.disabled=false;}
    };
  }
  let searchDelay;
  el('owner-search').oninput=()=>{
    clearTimeout(searchDelay);
    searchDelay=setTimeout(()=>owner(),300);
  };
  el('only-open').onchange=()=>owner();
  void owner();
  if(el('archive-status'))void api('/api/owner/history').then(({frames})=>{
    text('archive-status',frames.length?frames.map(f=>f.frame+' through '+date(f.last*1000)).join(' · '):
      'Waiting for the first scheduled Kraken candle import.');
  }).catch(error=>text('archive-status',error.message));
}

if(el('free-key-form')){
  const route='/api/owner/invites';
  const result=el('free-key-created');
  const value=el('free-key-value');
  async function renderKeys(){
    try{
      const {keys}=await api(route);
      el('free-key-list').replaceChildren(...keys.map(row=>{
        const item=make('li',row.label+' · '+(row.disabled?'Disabled':'Expires '+date(row.expires_at)));
        if(!row.disabled&&row.expires_at>Date.now()){
          const disable=make('button','Disable','btn');
          disable.type='button';
          disable.onclick=async()=>{
            if(!window.confirm('Disable this key and sign this account out?'))return;
            disable.disabled=true;
            try{await api(route,{action:'disable',id:row.user_id});await renderKeys();}
            catch(error){text('free-key-status',error.message);disable.disabled=false;}
          };
          item.append(' ',disable);
        }
        return item;
      }));
    }catch(error){text('free-key-status',error.message);}
  }
  el('free-key-form').onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget, button=event.submitter;
    button.disabled=true;
    result.hidden=true;
    value.value='';
    value.type='password';
    try{
      const access=await api(route,{action:'create',label:form.elements.label.value});
      value.value=access.key;
      result.hidden=false;
      text('free-key-status','Access key created. Copy it privately for this tester. It is shown once.');
      form.reset();
      await renderKeys();
      await owner();
    }catch(error){text('free-key-status',error.message);}
    finally{button.disabled=false;}
  };
  el('free-key-copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(value.value);text('free-key-status','Key copied. Share it privately.');}
    catch{value.type='text';value.select();}
  };
  void renderKeys();
}

if(el('payment-settings')){
  (async()=>{
    try{
      const data=await api('/api/owner/payment-wallets');const fields=document.querySelectorAll('.wallet-form');
      for(const form of fields){
        const net=form.dataset.network;
        const saved=data.wallets.find(w=>w.network===net);
        if(saved)form.elements.namedItem('address').value=saved.address;
        if(data.accepting)for(const child of form.elements)child.disabled=true;
        form.onsubmit=async e=>{
          e.preventDefault();e.submitter.disabled=true;
          try{
            const r=await api('/api/owner/payment-wallets',{network:net,address:form.elements.namedItem('address').value,
              confirmSeparate:form.elements.namedItem('confirmSeparate').checked});
            form.elements.namedItem('address').value=r.address;form.elements.namedItem('confirmSeparate').checked=false;
            text('wallet-status','Address saved. Checkout is still off.');
          }catch(err){text('wallet-status',err.message);}finally{e.submitter.disabled=false;}
        };
      }
      if(data.accepting)text('wallet-status','Pause new orders before editing wallet addresses.');
    }catch(e){text('wallet-status',e.message);}
  })();
}

function option(k,name){const t=make('option',name);t.value=k;return t;}
async function checkout(message){
  const state=await api('/api/payment');
  el('checkout-controls').hidden=true;
  el('payment-orders').hidden=true;
  if(state.mode==='off'||(!state.enabled&&!state.settlementEnabled)){
    text('checkout-status','Checkout and settlement are off for this public review. Do not send funds.');
    el('checkout-orders').replaceChildren();return;
  }
  const plans=await api('/api/plans');
  el('payment-orders').hidden=false;
  el('checkout-controls').hidden=state.mode!=='open'||!state.enabled;
  text('checkout-status',message||(state.enabled?'Only send the exact amount shown for your order, on the listed network. Any network fee is separate.':'New orders are paused. You can verify a transfer for an existing order. Do not send new funds.'));
  el('order-plan').replaceChildren(...plans.pro.offerings.map(p=>option(p.id,p.name+' · $'+p.amount+' USD')));
  el('order-network').replaceChildren(...state.networks.map(net=>option(net,net==='trc20'?'TRC20 (Tron)':'BEP20 (BNB Smart Chain)')));
  const target=el('checkout-orders');
  target.replaceChildren(...(state.orders.length?state.orders.map(x=>{
    const row=make('article',null,'checkout-row');
    const p=plans.pro.offerings.find(z=>z.id===x.plan);
    row.append(make('h3',(p?.name||x.plan)+' · '+x.status),make('p','Order '+x.id+' · '+x.networkLabel));
    if(state.mode==='open'&&state.enabled&&x.status==='open'&&x.address){
      row.append(make('p','Exact payment: '+x.amount+' USDT, including the small amount that identifies this order. Deadline '+date(x.expiresAt)+'.'),
        make('p',x.address,'payment-address'));
    }
    if(state.settlementEnabled&&x.status!=='paid'&&Date.now()-x.createdAt<7*86400000){
      const f=make('form'),label=make('label','Transaction hash'),hash=make('input'),send=make('button','Verify transfer','btn');
      hash.required=true;hash.maxLength=66;hash.autocomplete='off';label.append(hash);f.append(label,send);row.append(f);
      f.onsubmit=async e=>{
        e.preventDefault();send.disabled=true;
        try{
          const r=await api('/api/payment/verify',{id:x.id,hash:hash.value});
          if(r.status==='paid')await checkout('Payment verified. Your access has been credited.');
          else text('checkout-status','Awaiting blockchain finality. Check again in a moment.');
        }catch(error){text('checkout-status',error.message);}finally{send.disabled=false;}
      };
    }
    return row;
  }):[make('p','No orders yet.')]));
}
if(el('create-order')){
  el('create-order').onsubmit=async e=>{
    e.preventDefault();const button=e.submitter;button.disabled=true;
    try{
      const values=Object.fromEntries(new FormData(e.target));const r=await api('/api/payment/order',{...values,confirm:true});
      await checkout(r.reused?'Your existing open order is shown below.':'Order created. Check the exact amount, network and address before sending.');
    }catch(error){text('checkout-status',error.message);}finally{button.disabled=false;}
  };
  checkout().catch(error=>text('checkout-status',error.message));
}

async function refreshDevice(){
  const button=el('device-button');
  try{
    const data=await api('/api/account/device');
    text('device-status',data.active?'This browser is active until '+date(data.expiresAt)+'.':data.bound?'Another browser is active.':'No browser is active yet.');
    button.hidden=data.active;
    button.textContent=data.bound?'Switch to this browser':'Activate this browser';
    button.onclick=async()=>{
      if(data.bound&&!window.confirm('Switch checkout access to this browser? The previous browser will lose checkout access.'))return;
      button.disabled=true;
      try{await api('/api/account/device',{confirm:true,replace:data.bound});await refreshDevice();}
      catch(e){text('device-status',e.message);}finally{button.disabled=false;}
    };
  }catch(error){text('device-status',error.message);}
}

if(el('sign-out'))el('sign-out').onclick=async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try{
    await api('/api/auth/logout',{});
    try{localStorage.setItem('btc.session.changed',String(Date.now()));}catch{}
    location.assign('/login');
  }
  catch(error){text(el('owner-status')?'owner-status':'account-detail',error.message);button.disabled=false;}
};
