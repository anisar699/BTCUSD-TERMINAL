import {paymentPolicy} from './checkout-policy.js';
import {offerings} from './pricing.js';
import {nets,normalizeAddress,txHash,readPayment} from './payment-chain.js';
const hour=3_600_000;
const maxAge=7*24*hour;
const unique=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const accepting=env=>paymentPolicy(env).enabled;
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
const one=(db,q,...args)=>stmt(db,q,...args).first();
const many=async(db,q,...args)=>(await stmt(db,q,...args).all()).results;
const exec=(db,q,...args)=>stmt(db,q,...args).run();
const fail=(message,status)=>({message,status});
const ok=(body,status=200)=>({body,status});
const getOrder=(db,id,user)=>one(db,'SELECT * FROM payment_order WHERE id=? AND user_id=?',id,user);
const amount=micros=>(micros/1e6).toFixed(6);
const show=(x,now)=>x&&({id:x.id,plan:x.plan_id,days:x.days,network:x.network,networkLabel:nets[x.network].label,address:x.address,
  amount:amount(x.amount_micros),createdAt:x.created_at,expiresAt:x.expires_at,status:x.paid_at?'paid':x.expires_at>now?'open':'expired'});

export async function paymentEndpoint({path,method,db,env,viewer,admin,now,input,reader=readPayment}){
  if(path==='/api/owner/payment-wallets'){
    if(!admin)return fail('Owner access required.',403);
    if(method==='GET')return ok({wallets:await many(db,'SELECT network,address,updated_at FROM payment_wallet'),accepting:accepting(env)});
    if(method!=='POST')return fail('Method not allowed.',405);
    const x=await input();
    if(typeof x?.network!=='string'||!Object.hasOwn(nets,x.network)||x.confirmSeparate!==true)return fail('Confirm this receiving address is for BTC Terminal only.',400);
    if(paymentPolicy(env).settlementEnabled)return fail('Disable settlement before changing receiving addresses.',409);
    const address=await normalizeAddress(x.network,x.address);
    if(address&&((x.network==='trc20'&&address.address===nets.trc20.contract)||(x.network==='bep20'&&address.address===nets.bep20.contract)))return fail('Use a receiving wallet address, not the token contract.',400);
    if(!address)return fail(x.network==='bep20'?'Use the full lower-case 0x address for your BNB Smart Chain wallet.':'Enter a valid TRON mainnet address.',400);
    const previous=await one(db,'SELECT address_key FROM payment_wallet WHERE network=?',x.network);
    if(previous?.address_key===address.key)return ok({network:x.network,address:address.address,accepting:false});
    // A prior order keeps its original destination, even if the owner updates the setting while paused.
    await db.batch([stmt(db,`INSERT INTO payment_wallet(network,address,address_key,updated_at)
      VALUES (?,?,?,?) ON CONFLICT(network) DO UPDATE SET address=excluded.address,address_key=excluded.address_key,updated_at=excluded.updated_at`,
      x.network,address.address,address.key,now),
    stmt(db,'INSERT INTO owner_event(id,admin_id,action,object_id,created_at) VALUES (?,?,?,?,?)',
      crypto.randomUUID(),viewer.id,'payment_address_saved',x.network,now)]);
    return ok({network:x.network,address:address.address,accepting:false});
  }
  if(path==='/api/payment'&&method==='GET'){
    const policy=paymentPolicy(env);
    if(policy.mode==='off')return ok({...policy,networks:[],orders:[]});
    const walletList=policy.enabled?await many(db,'SELECT network FROM payment_wallet ORDER BY network'):[];
    const records=await many(db,'SELECT * FROM payment_order WHERE user_id=? ORDER BY created_at DESC LIMIT 20',viewer.id);
    return ok({...policy,enabled:policy.enabled&&walletList.length>0,networks:walletList.map(x=>x.network),
      orders:records.map(x=>{const out=show(x,now);if(!policy.enabled)delete out.address;return out;})});
  }
  if(path==='/api/payment/order'&&method==='POST'){
    if(!accepting(env))return fail('Checkout is not enabled. Do not send funds.',403);
    const x=await input();
    const plan=offerings.find(p=>p.id===x?.plan);
    if(!plan||typeof x?.network!=='string'||!Object.hasOwn(nets,x.network)||x.confirm!==true)return fail('Select a plan and payment network, then confirm.',400);
    if((await one(db,'SELECT revoked FROM account_access WHERE user_id=?',viewer.id))?.revoked)return fail('Contact support before starting another order.',403);
    const current=await one(db,'SELECT * FROM payment_order WHERE user_id=? AND paid_at IS NULL AND expires_at>=? ORDER BY created_at DESC LIMIT 1',viewer.id,now);
    if(current)return ok({order:show(current,now),reused:true});
    const wallet=await one(db,'SELECT * FROM payment_wallet WHERE network=?',x.network);
    if(!wallet)return fail('That payment network is not configured.',409);
    const id=crypto.randomUUID(),low=plan.amount*1e6,high=low+9_999;
    // The statement chooses a lifetime-unique amount for the receiving address and serializes open orders.
    await exec(db,`INSERT INTO payment_order(id,user_id,plan_id,days,network,address,address_key,amount_micros,created_at,expires_at)
      SELECT ?,?,?,?,?,?,?,n,?,? FROM
      (SELECT COALESCE(MAX(amount_micros),?)+1 AS n FROM payment_order WHERE network=? AND address_key=?
        AND amount_micros BETWEEN ? AND ?) WHERE n<=?
      AND NOT EXISTS(SELECT 1 FROM payment_order WHERE user_id=? AND paid_at IS NULL AND expires_at>=?)
      AND NOT EXISTS(SELECT 1 FROM account_access WHERE user_id=? AND revoked=1)`,
      id,viewer.id,plan.id,plan.days,x.network,wallet.address,wallet.address_key,now,now+hour,
      low,x.network,wallet.address_key,low,high,high,viewer.id,now,viewer.id);
    const order=await getOrder(db,id,viewer.id)||await one(db,'SELECT * FROM payment_order WHERE user_id=? AND paid_at IS NULL AND expires_at>=? ORDER BY created_at DESC LIMIT 1',viewer.id,now);
    if(!order)return fail('Could not reserve an amount. Please contact support.',409);
    return ok({order:show(order,now),reused:order.id!==id},order.id===id?201:200);
  }
  if(path==='/api/payment/verify'&&method==='POST'){
    if(!paymentPolicy(env).settlementEnabled)return fail('Checkout and settlement are disabled. Do not send funds.',403);
    const x=await input();
    if(typeof x?.id!=='string'||!unique.test(x.id))return fail('Invalid order ID.',400);
    const order=await getOrder(db,x.id,viewer.id);
    if(!order)return fail('Order not found.',404);
    if(order.paid_at)return ok({status:'paid'});
    // Verification continues for real orders made before a pause; new orders are denied.
    if(now-order.created_at>maxAge)return fail('Verification window ended. Contact support with the order ID.',422);
    const hash=txHash(order.network,x.hash);
    if(!hash)return fail('Enter the transaction hash from your wallet.',400);
    if((await one(db,'SELECT revoked FROM account_access WHERE user_id=?',viewer.id))?.revoked)return fail('Contact support. Automatic credit is not available for this account.',403);
    const lease=await exec(db,`UPDATE payment_order SET verification_attempt_at=? WHERE id=? AND paid_at IS NULL
      AND (verification_attempt_at IS NULL OR verification_attempt_at <= ?)`,now,order.id,now-15_000);
    if(lease.meta?.changes!==1)return fail('Wait 15 seconds before checking again.',429);
    let result;
    try{result=await reader(order,hash,env);}catch{return fail('Blockchain verification is temporarily unavailable. Try again later.',503);}
    if(result.state==='unavailable')return fail('Could not verify finality. Try again later.',503);
    if(result.state==='pending')return ok({status:'pending'},202);
    if(result.state!=='verified')return fail('No finalized transfer matches this order’s token, address, amount and time. Contact support if you already paid.',422);
    const add=await exec(db,`INSERT INTO payment_receipt(network,txid,order_id,chain_paid_at,credited_at)
      SELECT network,?,id,?,? FROM payment_order WHERE id=? AND user_id=? AND paid_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM account_access WHERE user_id=? AND revoked=1)
      ON CONFLICT DO NOTHING`,hash,result.time,now,order.id,viewer.id,viewer.id);
    if(add.meta?.changes===1||(await getOrder(db,order.id,viewer.id))?.paid_at)return ok({status:'paid'});
    return fail('This transaction could not be credited automatically. Contact support.',409);
  }
  return fail('Not found.',404);
}
