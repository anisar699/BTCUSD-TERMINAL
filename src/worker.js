import {handleMarket} from './api.js';

export default {
  fetch(request,env) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      return handleMarket(request,env.ENABLE_KRAKEN_PREVIEW==='true');
    }
    return env.ASSETS.fetch(request);
  }
};
