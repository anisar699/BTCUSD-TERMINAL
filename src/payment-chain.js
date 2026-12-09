// Fixed mainnet providers. No signing, custody, transfer initiation, or user-supplied RPC URLs.
const hex=/^[a-f0-9]+$/i;
const evm=/^0x[a-f0-9]{40}$/i;
const b58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const topic='ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const tokenBsc='55d398326f99059ff775485246999027b3197955';
const tokenTron='a614f803b6fd780986a42c78ec9c7f77e6ded13c';
export const nets=Object.freeze({
  trc20:{label:'TRC20 (Tron)',contract:'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',decimals:6},
  bep20:{label:'BEP20 (BNB Smart Chain)',contract:'0x'+tokenBsc,decimals:18},
});
const remove0x=x=>String(x??'').toLowerCase().replace(/^0x/,'');
const asHex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const fromHex=h=>Uint8Array.from(h.match(/.{2}/g)||[],x=>parseInt(x,16));
async function digest(bytes){return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));}

export async function normalizeAddress(network,value){
  if(typeof value!=='string')return null;
  const address=value.trim();
  if (network==='bep20'){
    if(!evm.test(address)||/^0x0{40}$/i.test(address))return null;
    // Configure the exact lower-case canonical hex shown in the wallet or explorer.
    // Reject mixed-case rather than silently accepting a possibly mistyped EIP-55 checksum.
    if(address!==address.toLowerCase())return null;
    return {address,key:remove0x(address)};
  }
  if(network!=='trc20'||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address))return null;
  let value58=0n;
  for(const ch of address)value58=value58*58n+BigInt(b58.indexOf(ch));
  const decoded=value58.toString(16);
  if(decoded.length!==50||!decoded.startsWith('41'))return null;
  const body=fromHex(decoded.slice(0,42)),sum=(await digest(await digest(body))).slice(0,4);
  if(asHex(sum)!==decoded.slice(42)||/^410{40}$/.test(decoded.slice(0,42)))return null;
  return {address,key:decoded.slice(2,42)};
}

export function txHash(network,value){
  if(typeof value!=='string'||!Object.hasOwn(nets,network))return null;
  const x=value.trim().toLowerCase();
  if(!/^(?:0x)?[0-9a-f]{64}$/.test(x))return null;
  return remove0x(x);
}

const asUint=x=>typeof x==='string'&&/^0x[0-9a-f]+$/i.test(x)?BigInt(x):null;
const amountMatch=(logs,token,wallet,units)=>{
  const found=(Array.isArray(logs)?logs:[]).filter(l=>{
    const a=remove0x(l?.address), t=l?.topics, data=remove0x(l?.data);
    if(!Array.isArray(t)||t.length!==3||l.removed===true||remove0x(t[0])!==topic||!/^0{24}[0-9a-f]{40}$/.test(remove0x(t[2]))||data.length!==64||!hex.test(data))return false;
    return (a===token||a==='41'+token)&&remove0x(t[2]).slice(-40)===wallet&&BigInt('0x'+data)===units;
  });
  return found.length===1;
};

function matchesTime(time,order){
  // Chain timestamps are second-resolution. Refuse transfers from the creation second.
  return Number.isSafeInteger(time)&&time>=Math.ceil(order.created_at/1000)*1000&&time<=order.expires_at;
}
export function checkTransfer(order,snapshot,expectedHash){
  const micros=BigInt(order.amount_micros);
  if(order.network==='trc20'){
    const r=snapshot.known;
    if(!r?.id||remove0x(r.id)!==expectedHash)return {state:'pending'};
    if(r.receipt?.result!=='SUCCESS')return {state:'mismatch'};
    const time=Number(r.blockTimeStamp);
    if(!matchesTime(time,order)||!amountMatch(r.log,tokenTron,order.address_key,micros))return {state:'mismatch'};
    return {state:'verified',time};
  }
  if(order.network==='bep20'){
    const {receipt:r,block,finalized,chainId}=snapshot;
    if(chainId!=='0x38')return {state:'unavailable'};
    if(!r||asUint(r.blockNumber)===null||asUint(finalized?.number)===null||
        asUint(r.blockNumber)>asUint(finalized.number))return {state:'pending'};
    if(remove0x(r.transactionHash)!==expectedHash||r.status!=='0x1')return {state:'mismatch'};
    if(!block?.hash||block.hash.toLowerCase()!==r.blockHash?.toLowerCase()||r.blockNumber!==block.number)return {state:'pending'};
    const ts=asUint(block.timestamp),time=ts===null?NaN:Number(ts)*1000;
    if(!matchesTime(time,order)||!amountMatch(r.logs,tokenBsc,order.address_key,micros*10n**12n))return {state:'mismatch'};
    return {state:'verified',time};
  }
  return {state:'unavailable'};
}

export async function readPayment(order,hash,env,fetcher=fetch){
  const read=async(url,input,headers)=>{
    const resp=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(input),
      signal:AbortSignal.timeout(6500)});
    if(!resp.ok)throw Error('Network provider unavailable');
    const result=await resp.json();if(result?.error)throw Error('Network provider returned an error');
    return result;
  };
  if(order.network==='trc20'){
    const headers=env.TRONGRID_API_KEY?{'TRON-PRO-API-KEY':env.TRONGRID_API_KEY}:{};
    const known=await read('https://api.trongrid.io/walletsolidity/gettransactioninfobyid',{value:hash},headers);
    return checkTransfer(order,{known},hash);
  }
  const url='https://bsc-dataseed.bnbchain.org';
  const rpc=async(method,params)=> (await read(url,{jsonrpc:'2.0',id:1,method,params})).result;
  const [receipt,finalized,chainId]=await Promise.all([
    rpc('eth_getTransactionReceipt',['0x'+hash]),rpc('eth_getBlockByNumber',['finalized',false]),rpc('eth_chainId',[])
  ]);
  const block=receipt?.blockNumber?await rpc('eth_getBlockByNumber',[receipt.blockNumber,false]):null;
  return checkTransfer(order,{receipt,finalized,chainId,block},hash);
}
