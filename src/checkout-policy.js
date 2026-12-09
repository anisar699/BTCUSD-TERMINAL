export function paymentPolicy(env){
  const confirmed=env.BTC_CHECKOUT_VERIFIED==='true'&&env.BTC_CHECKOUT_HARD_OFF!=='true';
  const launch=confirmed&&env.BTC_COMMERCIAL_DATA_CLEARED==='true'&&env.ENABLE_KRAKEN_PREVIEW==='true';
  if(launch&&env.ENABLE_BTC_CHECKOUT==='true')return {mode:'open',enabled:true,settlementEnabled:true};
  if(confirmed&&env.BTC_ALLOW_EXISTING_SETTLEMENT==='true')return {mode:'settlement',enabled:false,settlementEnabled:true};
  return {mode:'off',enabled:false,settlementEnabled:false};
}
