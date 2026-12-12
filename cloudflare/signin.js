import {loadAuthConfig,protect} from './turnstile.js';

const emailForm=document.getElementById('email-form');
const codeForm=document.getElementById('code-form');
const status=document.getElementById('login-status');
let challenge;
const returnTo=new URLSearchParams(location.search).get('return_to');
const isOwner=returnTo==='/admin'||returnTo==='/research';
const ownerForm=document.getElementById('owner-form');
const destination=new Set(['/','/account','/trial','/support','/admin','/research','/terminal']).has(returnTo)?returnTo:'/account';

async function auth(path,body){
  const res=await fetch('/api/auth/'+path,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(12_000)});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Sign-in is temporarily unavailable.');
  return data;
}

emailForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const body=Object.fromEntries(new FormData(emailForm));
  if(!body.turnstileToken)return;
  event.submitter.disabled=true;
  try{
    ({challenge}=await auth('start',body));
    status.textContent='If this email is approved for staging, its code will arrive shortly.';
    emailForm.hidden=true;
    codeForm.hidden=false;
    codeForm.elements.code.focus();
  }catch(error){
    status.textContent=error.message;
  }finally{
    emailForm.dispatchEvent(new Event('btc-reset-turnstile'));
  }
});
codeForm.addEventListener('submit',async event=>{
  event.preventDefault();
  event.submitter.disabled=true;
  try{
    await auth('verify',{challenge,code:codeForm.elements.code.value});
    try{localStorage.setItem('btc.session.changed',String(Date.now()));}catch{}
    location.assign(destination);
  }catch(error){
    status.textContent=error.message;
    event.submitter.disabled=false;
  }
});
document.getElementById('start-over').addEventListener('click',()=>{
  challenge=null;
  codeForm.reset();
  codeForm.hidden=true;
  emailForm.hidden=false;
  emailForm.elements.email.focus();
  status.textContent='';
});
ownerForm.addEventListener('submit',async event=>{
  event.preventDefault();
  event.submitter.disabled=true;
  try{
    await auth('owner',{key:ownerForm.elements.key.value.trim()});
    try{localStorage.setItem('btc.session.changed',String(Date.now()));}catch{}
    location.assign(destination);
  }catch(error){
    status.textContent=error.message;
    event.submitter.disabled=false;
  }
});
const inviteForm=document.getElementById('invite-form');
inviteForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.submitter;
  button.disabled=true;
  try{
    await auth('invite',{key:inviteForm.elements.key.value.trim()});
    try{localStorage.setItem('btc.session.changed',String(Date.now()));}catch{}
    location.assign(destination);
  }catch(error){
    status.textContent=error.message;
    button.disabled=false;
  }
});
const generated=document.getElementById('generated-key');
const copy=document.getElementById('copy-key');
document.getElementById('generate-key').onclick=()=>{
  generated.value=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
  generated.hidden=copy.hidden=document.getElementById('generated-label').hidden=false;
};
copy.onclick=async()=>{
  try{await navigator.clipboard.writeText(generated.value);status.textContent='Key copied. Save it only in the Worker and your password manager.';}
  catch{generated.type='text';generated.select();}
};
void loadAuthConfig().then(({guest,ownerReady,inviteEnabled})=>{
  if(isOwner){
    document.getElementById('login-title').textContent='Owner sign-in';
    ownerForm.hidden=!ownerReady;
    document.getElementById('owner-setup').hidden=ownerReady;
    if(!ownerReady)status.textContent='Set up owner access once to use the admin dashboard.';
  }else if(guest){
    inviteForm.hidden=!inviteEnabled;
    status.textContent='Market and Demo are available without signing in.';
  }else{
    document.getElementById('signin-lead').hidden=false;
    emailForm.hidden=false;
    void protect(emailForm,'signin');
  }
}).catch(error=>{status.textContent=error.message;});
