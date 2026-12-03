import {loadMarket} from '../src/api.js';
import {feedState} from '../src/market.js';

const x=await loadMarket(process.argv[2]??'1h');
const state=feedState(x);
console.log(JSON.stringify({pair:x.pair,source:x.source,frame:x.frame,candles:x.bars.length,
  lastCandle:new Date(x.bars.at(-1).time*1000).toISOString(),state}));
if (state!=='Near-live') process.exitCode=1;
