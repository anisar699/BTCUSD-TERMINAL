const form=document.getElementById('research-form'),status=document.getElementById('research-status'),tbody=document.getElementById('research-results');
const field=(tag,value)=>{const a=document.createElement(tag);a.textContent=value;return a;};
const utc=time=>new Date(time*1000).toISOString().slice(0,16).replace('T',' ')+' UTC';
let worker;
form.onsubmit=e=>{
  e.preventDefault();worker?.terminate();worker=undefined;tbody.replaceChildren();
  const file=form.elements.namedItem('history').files?.[0], costs=['cost1','cost2'].map(k=>form.elements.namedItem(k).valueAsNumber);
  if(!file||file.size>30_000_000){status.textContent='Pick a CSV under 30 MB.';return;}
  if(!(costs[1]>costs[0])){status.textContent='The wider cost assumption must be greater than the first.';return;}
  status.textContent='Computing the private holdout. The file stays in this browser.';
  let active;
  try{
    active=new Worker(new URL('./backtest-worker.js',import.meta.url),{type:'module'});
    worker=active;
    active.postMessage({file,costs});
  }catch{
    active?.terminate();worker=undefined;status.textContent='Backtest worker could not start.';return;
  }
  active.onmessage=({data})=>{
    if(worker!==active)return;
    if(data.error)status.textContent=data.error;
    else{
      const r=data.result;
      status.textContent=`${r.candles.toLocaleString()} candles · ${(r.coverage*100).toFixed(2)}% interval coverage · holdout starts ${utc(r.splitTime)}. ${r.fullHistory?'730-day history threshold met.':'Less than 730 days.'} Setup status remains Unvalidated.`;
      for(const row of r.rows)for(const x of row.rounds){
        const tr=field('tr');
        for(const v of [row.mode,'$'+x.cost.toFixed(2),x.count,x.meanR==null?'—':x.meanR.toFixed(3),x.incomplete,row.meetsNumericalRule?'Numerical rule met':'Not met'])tr.append(field('td',v));
        tbody.append(tr);
      }
    }
    active.terminate();worker=undefined;
  };
  active.onerror=event=>{
    event.preventDefault();
    if(worker!==active)return;
    status.textContent='Backtest worker could not start.';active.terminate();worker=undefined;
  };
};
