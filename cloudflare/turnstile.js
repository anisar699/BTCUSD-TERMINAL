let config;
let script;

function load(){
  if(!script)script=new Promise((resolve,reject)=>{
    const tag=document.createElement('script');
    tag.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    tag.onload=()=>window.turnstile?resolve(window.turnstile):reject(new Error('Could not load the security check.'));
    tag.onerror=()=>reject(new Error('Could not load the security check.'));
    document.head.append(tag);
  });
  return script;
}

export function loadAuthConfig(){
  config??=fetch('/api/auth/config',{cache:'no-store',signal:AbortSignal.timeout(8_000)}).then(response=>{
    if(!response.ok)throw Error('Could not check sign-in availability.');
    return response.json();
  });
  return config;
}

export async function protect(form,action){
  const button=form.querySelector('button[type="submit"]');
  const token=document.createElement('input');
  token.type='hidden';
  token.name='turnstileToken';
  const widget=document.createElement('div');
  const note=document.createElement('p');
  note.className='note';
  note.setAttribute('role','status');
  form.insertBefore(widget,button);
  form.insertBefore(note,button);
  form.append(token);
  button.disabled=true;
  try{
    const {siteKey,ready}=await loadAuthConfig();
    if(!siteKey||!ready)throw Error('Staging sign-in and security checks are not configured yet.');
    const provider=await load();
    const clear=()=>{token.value='';button.disabled=true;};
    const id=provider.render(widget,{sitekey:siteKey,action,theme:'dark',size:'flexible',
      callback:value=>{token.value=value;button.disabled=false;note.textContent='';},
      'expired-callback':clear,'error-callback':()=>{clear();note.textContent='The security check could not load. Reload to try again.';}});
    form.addEventListener('btc-reset-turnstile',()=>{clear();provider.reset(id);});
  }catch(error){
    note.textContent=error.message;
  }
}
