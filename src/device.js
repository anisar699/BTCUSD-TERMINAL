const duration=30*24*60*60*1000;
const cookieName='__Host-btc-device';
const dec=new TextEncoder();
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',dec.encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
const lookup=(db,user)=>db.prepare('SELECT * FROM account_device WHERE user_id = ?').bind(user).first();
const sessionToken=req=>req.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
export async function deviceStatus(req,db,user,now){
  const found=await lookup(db,user),v=sessionToken(req);
  if(!found||found.expires_at<=now)return {active:false,bound:false};
  const active=typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&await hash(v)===found.token_hash;
  return {active,bound:true,expiresAt:found.expires_at};
}
export async function bindDevice(req,db,user,now,replace){
  const status=await deviceStatus(req,db,user,now);
  if(status.active)return {body:status};
  if(status.bound&&replace!==true)return {body:{error:'Another browser is active. Use Switch to this device to continue.'},status:409};
  const value=hex(crypto.getRandomValues(new Uint8Array(32))),expires=now+duration;
  const x=await db.prepare(`INSERT INTO account_device(user_id,token_hash,bound_at,expires_at) VALUES (?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,bound_at=excluded.bound_at,expires_at=excluded.expires_at
    WHERE account_device.expires_at<=excluded.bound_at OR ?=1`).bind(user,await hash(value),now,expires,replace===true?1:0).run();
  if(x.meta?.changes!==1)return {body:{error:'Another browser became active. Switch to continue.'},status:409};
  return {body:{active:true,bound:true,expiresAt:expires},
    cookie:cookieName+'='+value+'; Path=/; Max-Age='+duration/1000+'; Secure; HttpOnly; SameSite=Strict'};
}
