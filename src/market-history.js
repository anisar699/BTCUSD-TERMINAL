import {loadClosedCandles,publicDataHeaders} from './api.js';
import {frames} from './market.js';

const timeframes=Object.keys(frames);
const tick=5*60_000;
const json=(body,status=200)=>Response.json(body,{status,headers:publicDataHeaders});

export async function archiveMarket(db,scheduledTime,{load=loadClosedCandles}={}){
  const frame=timeframes[Math.floor(scheduledTime/tick)%timeframes.length];
  const previous=await db.prepare('SELECT MAX(time) AS newest FROM btc_closed_bar WHERE frame=?').bind(frame).first();
  const since=previous?.newest>0?Math.max(0,previous.newest-2*frames[frame]*60):undefined;
  const candles=await load(frame,{since});
  const cutoff=Math.floor(scheduledTime/1000);
  const rows=candles.filter(bar=>bar.final===true&&bar.time+frames[frame]*60<=cutoff)
    .map(bar=>[bar.time,bar.open,bar.high,bar.low,bar.close,bar.volume]);
  if(!rows.length)return {frame,written:0};
  const result=await db.prepare(`INSERT INTO btc_closed_bar(frame,time,open,high,low,close,volume)
      SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),
        json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]')
      FROM json_each(?) WHERE 1
      ON CONFLICT(frame,time) DO UPDATE SET open=excluded.open,high=excluded.high,low=excluded.low,
        close=excluded.close,volume=excluded.volume
      WHERE open<>excluded.open OR high<>excluded.high OR low<>excluded.low
        OR close<>excluded.close OR volume<>excluded.volume`)
    .bind(frame,JSON.stringify(rows)).run();
  return {frame,written:result.meta?.changes??0};
}

export async function ownerArchive(req,db,format){
  if(req.method!=='GET')return json({error:'Use GET.'},405);
  if(!db)return json({error:'The BTC archive is temporarily unavailable.'},503);
  const params=new URL(req.url).searchParams;
  const frame=params.get('frame')||'5m';
  if(!Object.hasOwn(frames,frame))return json({error:'Invalid timeframe.'},400);
  try{
    if(format==='status'){
      const statements=timeframes.map(frame=>db.prepare(`SELECT ? AS frame,
        (SELECT time FROM btc_closed_bar WHERE frame=? ORDER BY time ASC LIMIT 1) AS first,
        (SELECT time FROM btc_closed_bar WHERE frame=? ORDER BY time DESC LIMIT 1) AS last`).bind(frame,frame,frame));
      const ranges=await Promise.all(statements.map(statement=>statement.first()));
      return json({source:'Kraken BTC/USD Spot',frames:ranges.filter(range=>range?.last!=null)});
    }
    const {results}=await db.prepare(`SELECT time,open,high,low,close,volume FROM btc_closed_bar
      WHERE frame=? ORDER BY time DESC LIMIT 10000`).bind(frame).all();
    const columns=['time','open','high','low','close','volume'];
    const csv=columns.join(',')+'\n'+results.reverse().map(row=>columns.map(key=>row[key]).join(',')).join('\n');
    return new Response(csv,{headers:{...publicDataHeaders,'content-type':'text/csv; charset=utf-8',
      'content-disposition':'attachment; filename="kraken-btcusd-'+frame+'.csv"'}});
  }catch{
    return json({error:'The BTC archive is temporarily unavailable.'},503);
  }
}
