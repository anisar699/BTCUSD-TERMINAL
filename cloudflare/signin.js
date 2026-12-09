import {loadAuthConfig,protect} from './turnstile.js';

const emailForm=document.getElementById('email-form');
const codeForm=document.getElementById('code-form');
const status=document.getElementById('login-status');
let challenge;
const returnTo=new URLSearchParams(location.search).get('return_to');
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
void loadAuthConfig().then(({guest})=>{
  if(guest){
    emailForm.hidden=true;
    status.textContent='This is a guest preview. Open Demo to import a recording and use Replay.';
  }else void protect(emailForm,'signin');
}).catch(error=>{status.textContent=error.message;});
