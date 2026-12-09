export const currency='USD';
export const settlement={asset:'USDT',networks:['TRC20 (Tron)','BEP20 (BNB Smart Chain)'],enabled:false};
export const offerings=Object.freeze([
  Object.freeze({id:'monthly',name:'Monthly',amount:10,days:30,period:'Per month'}),
  Object.freeze({id:'quarterly',name:'3 Months',amount:27,days:90,period:'Every 3 months'}),
  Object.freeze({id:'yearly',name:'Yearly',amount:90,days:365,period:'Per year'})
]);

export function renderPricing(){
  const price=new Intl.NumberFormat('en-US',{style:'currency',currency,maximumFractionDigits:0});
  return offerings.map(p=>`<article class="plan${p.id==='quarterly'?' best':''}">
    <h3>${p.name}</h3>
    <div class="price">${price.format(p.amount)}</div>
    <div class="per">${p.period} · USD</div>
    <ul><li>${p.days} days of account access</li></ul>
    <a class="btn" href="/pay">Checkout status</a>
  </article>`).join('\n');
}
