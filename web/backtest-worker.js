import {parseBacktestCsv,runBacktest} from '../src/backtest.js';
self.onmessage=async({data})=>{
  try{const rows=parseBacktestCsv(await data.file.text());const result=runBacktest(rows,data.costs);self.postMessage({result});}
  catch(e){self.postMessage({error:e.message||'The file could not be analyzed.'});}
};
