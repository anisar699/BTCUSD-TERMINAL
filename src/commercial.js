import {paymentPolicy} from './checkout-policy.js';
import {bindDevice,deviceStatus} from './device.js';
import {paymentEndpoint} from './checkout.js';
import {currency,offerings,settlement} from './pricing.js';
import {normalizePathname} from './paths.js';

const day=86_400_000;
const ownerIdPattern=/^[a-zA-Z0-9_~-]{1,160}$/;
const uuidPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
const json=(value,status=200,cookie)=>Response.json(value,{status,headers:cookie?{...headers,'set-cookie':cookie}:headers});
const error=(message,status)=>json({error:message},status);
export const hostedIdentity=req=>{
  const id=req.headers.get('oai-authenticated-user-id'), email=req.headers.get('oai-authenticated-user-email');
  return id&&ownerIdPattern.test(id)&&email&&email.length<=254?{id,email:email.toLowerCase()}:null;
};
const isAdmin=(viewer,env)=>viewer?.owner===true||Boolean(viewer&&env.OWNER_EMAIL?.trim()&&viewer.email===env.OWNER_EMAIL.trim().toLowerCase());
export const ownerAllowed=(req,env,viewer=hostedIdentity(req))=>isAdmin(viewer,env);
const run=(db,q,...values)=>db.prepare(q).bind(...values);
const one=(db,q,...v)=>run(db,q,...v).first();
const many=async(db,q,...v)=>(await run(db,q,...v).all()).results;
const getAccess=(db,id)=>one(db,'SELECT * FROM account_access WHERE user_id = ?',id);
const until=x=>Math.max(x?.trial_expires_at||0,x?.manual_until||0);
export function formatAccount(row,now=Date.now()){
  const expires=until(row);
  return {state:row?.revoked?'revoked':expires>now?(row?.manual_until>now?'granted':'trial'):row?.trial_started_at?'expired':'demo',
    expiresAt:expires||null,trialUsed:Boolean(row?.trial_started_at),canStart:!row?.revoked&&!row?.trial_started_at&&!(row?.manual_until>now)};
}
export const publicMarket=env=>env.ENABLE_KRAKEN_PREVIEW==='true'&&
  (env.BTC_FREE_KRAKEN_PREVIEW==='true'||(env.BTC_PUBLIC_KRAKEN_FEED==='true'&&env.BTC_COMMERCIAL_DATA_CLEARED==='true'));
export async function marketAllowed(req,env,now=Date.now(),viewer=hostedIdentity(req)){
  if(publicMarket(env))return true;
  if(!viewer||!env.DB||env.ENABLE_KRAKEN_PREVIEW!=='true'||env.BTC_COMMERCIAL_DATA_CLEARED!=='true')return false;
  try{
    const status=formatAccount(await getAccess(env.DB,viewer.id),now);
    if(!['trial','granted'].includes(status.state)&&!isAdmin(viewer,env))return false;
    return env.BTC_SINGLE_DEVICE!=='true'||isAdmin(viewer,env)||(await deviceStatus(req,env.DB,viewer.id,now)).active;
  }catch{return false;}
}
export async function requestJson(req){
  if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))return null;
  const reader=req.body?.getReader();
  if(!reader)return null;
  const decoder=new TextDecoder();
  let total=0,text='';
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>8192){await reader.cancel();return null;}
      text+=decoder.decode(value,{stream:true});
    }
    const result=JSON.parse(text+decoder.decode());
    return result&&typeof result==='object'&&!Array.isArray(result)?result:null;
  }catch{return null;}
}
const csvCell=v=>{
  const s=String(v??'');
  return '"'+(/^[=+\-@\t\r\n]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
};
// Only the fixed definitions below supply SQL identifiers. Cursors are bound values.
const ownerLists={
  accounts:['account_access','user_id','user_id,created_at,trial_started_at,trial_expires_at,manual_until,revoked',100],
  tickets:['support_ticket','id','id,subject,body,user_id,created_at,status',100],
  events:['owner_event','id','id,action,object_id,created_at',30]
};
async function ownerPage(db,name,params){
  const [table,id,fields,size]=ownerLists[name];
  const filters=[],args=[];
  if(name==='tickets'&&params.get('open')==='1')filters.push("status='open'");
  if(name==='accounts'&&params.get('search')){
    filters.push('instr(lower(user_id),lower(?))>0');
    args.push(params.get('search').slice(0,160));
  }
  if(params.has('before')){
    filters.push(' (created_at,'+id+') < (?,?)');
    args.push(Number(params.get('before')),params.get('after'));
  }
  const sql='SELECT '+fields+' FROM '+table+(filters.length?' WHERE '+filters.join(' AND '):'')+
    ' ORDER BY created_at DESC,'+id+' DESC LIMIT ?';
  const rows=await many(db,sql,...args,size+1);
  const more=rows.length>size;
  if(more)rows.pop();
  const last=rows.at(-1);
  return {rows,next:more?{before:last.created_at,after:last[id]}:null};
}

function accessExport(db,count){
  const fields=ownerLists.accounts[2].split(',');
  const encoder=new TextEncoder();
  let cursor;
  const body=new ReadableStream({
    start(controller){controller.enqueue(encoder.encode(fields.map(csvCell).join(',')));},
    async pull(controller){
      const where=cursor?' WHERE (created_at,user_id)<(?,?)':'';
      const rows=await many(db,'SELECT '+fields.join(',')+' FROM account_access'+where+
        ' ORDER BY created_at DESC,user_id DESC LIMIT 2000',...(cursor?[cursor.created_at,cursor.user_id]:[]));
      if(rows.length){
        cursor=rows.at(-1);
        controller.enqueue(encoder.encode(rows.map(r=>'\r\n'+fields.map(k=>csvCell(r[k])).join(',')).join('')));
      }
      if(rows.length<2000)controller.close();
    }
  });
  return new Response(body,{headers:{...headers,'content-type':'text/csv; charset=utf-8',
    'content-disposition':'attachment; filename="btc-terminal-access.csv"','x-total-rows':String(count)}});
}

const plans={demo:{name:'Demo',status:'available'},trial:{name:'24-hour trial',status:'private_preview'},
  pro:{name:'Pro',status:'checkout_disabled',currency,offerings,settlement},marketData:'disabled',validation:'unvalidated'};
export async function commercial(req,env,now=Date.now(),readPayment,viewer=hostedIdentity(req),verifyForm){
  const url=new URL(req.url),path=normalizePathname(url.pathname),method=req.method;
  if(path==='/api/plans'&&method==='GET'){
    const marketData=publicMarket(env)?'public':'restricted';
    return json(env.BTC_SKIP_BILLING==='true'?{plan:{name:'Free access'},demo:plans.demo,marketData,validation:plans.validation}:{...plans,marketData});
  }
  const payment=paymentPolicy(env);
  if(path==='/api/payment'&&method==='GET'&&payment.mode==='off')return json({...payment,networks:[],orders:[]});
  if(method==='POST'&&((path==='/api/payment/order'&&!payment.enabled)||(path==='/api/payment/verify'&&!payment.settlementEnabled)))return error('Checkout and settlement are disabled. Do not send funds.',403);
  if(!viewer)return error(verifyForm?'Sign in first.':'Sign in with ChatGPT first.',401);
  if(path.startsWith('/api/owner')&&!isAdmin(viewer,env))return error('Owner access required.',403);
  if(method!=='GET'&&method!=='POST')return error('Method not allowed.',405);
  if(method==='POST'&&(req.headers.get('origin')!==url.origin||
    (req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin')))return error('Use the form on this Site.',403);
  const db=env.DB;
  if(!db)return error('Account storage is temporarily unavailable.',503);
  try{
    if(path==='/api/account/device'){
      if(method==='GET')return json(await deviceStatus(req,db,viewer.id,now));
      const x=await requestJson(req);
      if(!x||x.confirm!==true)return error('Confirm this device first.',400);
      const result=await bindDevice(req,db,viewer.id,now,x.replace);
      return json(result.body,result.status??200,result.cookie);
    }
    if(path==='/api/owner/payment-wallets'&&env.BTC_SKIP_BILLING==='true')return error('Payments are not available on the free Worker.',403);
    if(path.startsWith('/api/payment')||path==='/api/owner/payment-wallets'){
      if(method==='POST'&&path.startsWith('/api/payment/')&&env.BTC_SINGLE_DEVICE==='true'&&!(await deviceStatus(req,db,viewer.id,now)).active)
        return error('Activate this browser in Account before using checkout.',409);
      const x=await paymentEndpoint({path,method,db,env,viewer,admin:isAdmin(viewer,env),now,input:()=>requestJson(req),reader:readPayment});
      return x.message?error(x.message,x.status):json(x.body,x.status);
    }
    if(path==='/api/account'&&method==='GET'){
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('btc-journal:'+viewer.id));
      const journalScope=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      return json({signedIn:true,journalScope,owner:isAdmin(viewer,env),...formatAccount(await getAccess(db,viewer.id),now)});
    }
    if(path==='/api/account/trial'&&method==='POST'){
      const input=await requestJson(req);
      if(input?.confirm!==true)return error('Confirm the trial first.',400);
      if(verifyForm&&!await verifyForm(input.turnstileToken,'trial'))return error('Complete the security check again.',400);
      await run(db,`INSERT INTO account_access(user_id,created_at,trial_started_at,trial_expires_at)
        VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET trial_started_at=excluded.trial_started_at,
        trial_expires_at=excluded.trial_expires_at WHERE account_access.revoked=0 AND
        account_access.trial_started_at IS NULL AND (account_access.manual_until IS NULL OR account_access.manual_until<=excluded.trial_started_at)`,
      viewer.id,now,now,now+day).run();
      return json(formatAccount(await getAccess(db,viewer.id),now));
    }
    if(path==='/api/support'&&method==='GET'){
      return json({tickets:await many(db,'SELECT id, subject, created_at, status FROM support_ticket WHERE user_id=? ORDER BY created_at DESC LIMIT 50',viewer.id)});
    }
    if(path==='/api/support'&&method==='POST'){
      const input=await requestJson(req), subject=typeof input?.subject==='string'?input.subject.trim():'',body=typeof input?.body==='string'?input.body.trim():'';
      if(subject.length<3||subject.length>100||body.length<10||body.length>2000)return error('Enter a subject (3–100 chars) and message (10–2,000 chars).',400);
      if(verifyForm&&!await verifyForm(input.turnstileToken,'support'))return error('Complete the security check again.',400);
      const ticket=crypto.randomUUID();
      const result=await run(db,`INSERT INTO support_ticket(id,user_id,subject,body,created_at)
        SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM support_ticket WHERE user_id=? AND created_at>=?)<5`,
        ticket,viewer.id,subject,body,now,viewer.id,now-day).run();
      return result.meta?.changes===0?error('Daily ticket limit reached.',429):json({id:ticket},201);
    }
    if(path==='/api/owner'&&method==='GET'){
      const params=url.searchParams,list=params.get('list');
      if(list){
        if(!Object.hasOwn(ownerLists,list)||params.has('before')&&
           (!Number.isSafeInteger(Number(params.get('before')))||!params.get('after')))return error('Invalid list or cursor.',400);
        return json(await ownerPage(db,list,params));
      }
      const result={marketPublic:publicMarket(env),paymentsEnabled:payment.enabled};
      const next={};
      for(const name of Object.keys(ownerLists)){
        const page=await ownerPage(db,name,params);
        result[name]=page.rows;
        next[name]=page.next;
      }
      if(params.has('dashboard')||Object.values(next).some(Boolean)){
        result.next=next;
        result.totals=await one(db,"SELECT (SELECT COUNT(*) FROM account_access) accounts, (SELECT COUNT(*) FROM support_ticket WHERE status='open') open");
      }
      return json(result);
    }
    if(path==='/api/owner/export.csv'&&method==='GET'){
      const {count}=await one(db,'SELECT COUNT(*) count FROM account_access');
      return accessExport(db,count);
    }
    if(path==='/api/owner/access'&&method==='POST'){
      const input=await requestJson(req),id=input?.id,action=input?.action,days=input?.days;
      if(typeof id!=='string'||!ownerIdPattern.test(id)||!['grant','revoke'].includes(action)||
        (action==='grant'&&(!Number.isInteger(days)||days<1||days>366)))return error('Invalid access request.',400);
      if(!await getAccess(db,id))return error('Account not found. The customer needs to start a trial first.',404);
      const audit=run(db,'INSERT INTO owner_event(id,admin_id,action,object_id,created_at) VALUES (?,?,?,?,?)',crypto.randomUUID(),viewer.id,action,id,now);
      const update=action==='grant'?run(db,'UPDATE account_access SET manual_until=MAX(COALESCE(manual_until,0),COALESCE(trial_expires_at,0),?)+?, revoked=0 WHERE user_id=?',now,days*day,id):
        run(db,'UPDATE account_access SET revoked=1, manual_until=NULL WHERE user_id=?',id);
      await db.batch([update,audit]);
      return json(formatAccount(await getAccess(db,id),now));
    }
    if(path==='/api/owner/ticket'&&method==='POST'){
      const input=await requestJson(req),id=input?.id,status=input?.status;
      if(typeof id!=='string'||!uuidPattern.test(id)||!['open','closed'].includes(status))return error('Invalid ticket request.',400);
      if(!await one(db,'SELECT id FROM support_ticket WHERE id=?',id))return error('Ticket not found.',404);
      await db.batch([run(db,'UPDATE support_ticket SET status=? WHERE id=?',status,id),
        run(db,'INSERT INTO owner_event(id,admin_id,action,object_id,created_at) VALUES (?,?,?,?,?)',crypto.randomUUID(),viewer.id,'ticket_'+status,id,now)]);
      return json({id,status});
    }
    return error('Not found.',404);
  }catch(err){
    console.error('BTC Terminal storage request failed:',err instanceof Error?err.name:'Unknown error');
    return error('Account storage is temporarily unavailable.',503);
  }
}
