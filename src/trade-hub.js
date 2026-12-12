import {recentKrakenTrades} from './kraken-relay.js';
import {readTradeBatch} from './kraken-trades.js';

const endpoints = ['https://ws.kraken.com/v2','https://beta-ws.kraken.com/v2'];
const subscribe = JSON.stringify({method:'subscribe',params:{channel:'trade',symbol:['BTC/USD'],snapshot:false}});

// One named Durable Object for the public pair. No accounts, orders or stored ticks.
// An outbound socket prevents hibernation, so stop it after the last reader leaves.
export class TradeHub {
  clients = new Set();
  endpoint = 0;
  retryAt = [0,0];
  failures = 0;
  lastId = -1;
  lastPollId = -1;
  lastTrade = 0;
  status = 'connecting';
  fetch() {
    const [client,server] = Object.values(new WebSocketPair());
    server.accept();
    this.join(server);
    return new Response(null,{status:101,webSocket:client});
  }

  join(ws) {
    this.clients.add(ws);
    const leave = () => this.clients.delete(ws);
    ws.addEventListener('close',leave);
    ws.addEventListener('error',leave);
    // Clients cannot forward commands to Kraken.
    ws.addEventListener('message',()=>{leave();ws.close(1008,'Read only');});
    this.lastReader = Date.now();
    this.send(ws,this.health());
    if (!this.timer) {
      this.timer = setInterval(()=>this.tick(),2000);
      this.tick();
    }
  }

  health() {
    return JSON.stringify({channel:'relay',status:this.status});
  }

  send(ws,text) {
    try {
      if (ws.bufferedAmount > 512000) throw Error('Slow consumer');
      ws.send(text);
    } catch {
      this.clients.delete(ws);
      try { ws.close(1011,'Reconnect'); } catch {}
    }
  }

  tick() {
    const now = Date.now();
    if (!this.clients.size) {
      if (now-this.lastReader >= 20000) {
        clearInterval(this.timer);
        this.timer = null;
        this.pending?.abort();
        const old = this.socket;
        this.socket = null;
        this.status = 'connecting';
        try { old?.close(1000,'Idle'); } catch {}
      }
      return;
    }
    this.lastReader = now;
    if (this.socket && now-this.activity > 14000) this.lost(this.socket,'timeout');
    if (!this.socket && !this.pending && now >= (this.next || 0)) void this.connect(now);
    // When streaming is interrupted, share one real REST read across all readers.
    // Polls have a separate watermark so a matching wire trade can promote its source.
    if (!this.polling && now-this.lastTrade > 5000) void this.poll();
    if (now-(this.lastHealth || 0) >= 8000) {
      this.lastHealth = now;
      const text = this.health();
      for (const ws of this.clients) this.send(ws,text);
    }
  }

  async poll() {
    this.polling = true;
    try {
      const message = await recentKrakenTrades();
      const time = Date.now();
      if (!this.clients.size || time-this.lastTrade <= 5000) return;
      const data = this.normalize(message,time,true);
      if (!data.length) return;
      const payload = JSON.stringify({channel:'trade',type:'poll',transport:'poll',data});
      for (const client of this.clients) this.send(client,payload);
    } catch {
      // A browser can still use the independent same-origin REST endpoint.
    } finally { this.polling = false; }
  }

  backoff(status) {
    this.status = status;
    this.next = Date.now()+Math.min(60000,2000*2**Math.min(this.failures++,5));
    this.endpoint = 1-this.endpoint;
  }

  lost(ws,status) {
    if (this.socket !== ws) return;
    this.socket = null;
    this.backoff(status);
    try { ws.close(1000,'Reconnecting'); } catch {}
  }

  async connect(now) {
    if (this.retryAt[this.endpoint] > now) this.endpoint = 1-this.endpoint;
    if (this.retryAt[this.endpoint] > now) return;
    const index = this.endpoint;
    const controller = this.pending = new AbortController();
    const deadline = setTimeout(()=>controller.abort(),7000);
    try {
      const response = await fetch(endpoints[index],{
        headers:{Upgrade:'websocket'},redirect:'manual',signal:controller.signal
      });
      const ws = response.webSocket;
      if (response.status !== 101 || !ws) {
        if (response.status === 429) {
          const retry = response.headers.get('retry-after') || '';
          const until = /^\d+$/.test(retry) ? Date.now()+Number(retry)*1000 : Date.parse(retry);
          this.retryAt[index] = Math.max(Date.now()+120000,until || Date.now()+600000);
        }
        this.backoff('upstream-'+response.status);
        return;
      }
      ws.accept();
      if (controller.signal.aborted || !this.timer) {ws.close();return;}
      this.socket = ws;
      this.activity = Date.now();
      this.status = 'subscribing';
      ws.addEventListener('close',()=>this.lost(ws,'disconnected'));
      ws.addEventListener('error',()=>this.lost(ws,'error'));
      ws.addEventListener('message',event=>this.receive(ws,event.data));
      ws.send(subscribe);
    } catch {
      if (this.socket) this.lost(this.socket,'error');
      else this.backoff('unavailable');
    } finally {
      clearTimeout(deadline);
      this.pending = null;
    }
  }

  receive(ws,text) {
    if (ws !== this.socket || typeof text !== 'string' || text.length > 256000) return;
    let message;
    try { message = JSON.parse(text); } catch { return; }
    this.activity = Date.now();
    if (message?.method === 'subscribe') {
      if (!message.success) return this.lost(ws,'subscription-failed');
      this.status = 'subscribed';
    }
    const data = this.normalize(message,this.activity,false);
    if (!data.length) return;
    this.lastTrade = this.activity;
    this.status = 'subscribed';
    this.failures = 0;
    const payload = JSON.stringify({channel:'trade',type:'update',data});
    for (const client of this.clients) this.send(client,payload);
  }

  normalize(message,time,poll) {
    const data = [];
    for (const trade of readTradeBatch(message,time)) {
      if (trade.id <= this.lastId || (poll && trade.id <= this.lastPollId)) continue;
      if (poll) this.lastPollId = trade.id;
      else this.lastId = trade.id;
      data.push({symbol:'BTC/USD',trade_id:trade.id,price:trade.price,qty:trade.qty,
        timestamp:new Date(trade.time).toISOString()});
    }
    return data;
  }
}
