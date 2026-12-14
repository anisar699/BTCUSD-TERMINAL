import {binanceSockets,binanceMessage,getBinanceHistory,pollBinance,pollBinanceBook} from './binance.js';
import {normalizeStream, ohlcSubscription, subscription} from '../src/kraken-stream.js';
import {marketDisplay, requestJsonWithDeadline, wsFreshMs} from '../src/market-display.js';
import {readTradeBatch, accumulateTrades, displayTradeBars, isFreshTrade} from '../src/kraken-trades.js';

// Kraken's public Beta API uses the same production trading engine as its primary API.
const directEndpoints = ['wss://ws.kraken.com/v2', 'wss://beta-ws.kraken.com/v2'];
const wireTimeout = 12_000;

export async function getKrakenHistory(frame, controller) {
  const snapshot = await requestJsonWithDeadline('/api/market?frame=' + encodeURIComponent(frame), controller);
  if (snapshot.pair !== 'BTC/USD' || snapshot.frame !== frame || snapshot.source !== 'Kraken Spot' || !snapshot.bars?.length) {
    throw Error('Unexpected Kraken candle response');
  }
  return snapshot;
}

// A single selected-frame socket owns the book, trades and forming candle.
// The independently fetched REST history is the authority for final candles.
export const createKrakenChartFeed = options => createChartFeed({...options,exchange:"kraken"});

export function createChartFeed({exchange, onView, onAccess, onTrade, preferRelay, monitorBackground}) {
  const binance = exchange === 'binance';
  const endpoints = binance ? binanceSockets : directEndpoints;
  const history = binance ? getBinanceHistory : getKrakenHistory;
  let enabled, clockSkew = 0, frame, tag = 0, snapshot, error, configRequest;
  let socket, relay, reconnect, retries = 0, request, poll, paint;
  let sharedStream = false, sharedSocket, relayActivity = 0, nextSocket = 0;
  let endpoint = 0, socketActivity = 0;
  let bookRequest, book, ohlc, tradeState, quote, started = 0, lastRelayAttempt = 0, lastPoll = 0;

  const now = () => Date.now() + clockSkew;
  const ready = () => enabled && frame && (!document.hidden || monitorBackground()) && navigator.onLine !== false;
  const tradeConnected = () => quote?.transport === 'direct' ? socket?.readyState === 1 :
    quote?.transport === 'relay' ? relay?.readyState === 1 : quote?.transport === 'poll' && ready();
  const streamingTrades = (time) => quote?.transport !== 'poll' && tradeConnected() &&
    isFreshTrade(tradeState?.last, time, quote.transport === 'direct' ? 5200 : 4500);

  function update() {
    if (!frame) return;
    const time = now();
    const streamedBar = socket?.readyState === 1 && ohlc?.at >= (snapshot?.ohlcAt ?? 0) ? ohlc : null;
    const composed = displayTradeBars(snapshot?.bars ?? [], streamedBar, tradeConnected() ? tradeState : null, {frame, now:time});
    if (composed.source?.channel === 'trade') composed.source.transport = quote?.transport;
    const view = marketDisplay({snapshot, ticker:quote, candle:composed.source, tickerConnected:tradeConnected(),
      ohlcConnected:composed.source?.channel === 'trade' ? tradeConnected() : socket?.readyState === 1, error, now:time});
    const orderBook = (socket?.readyState === 1 || book?.polled) && book && time - book.at < wsFreshMs ? book :
      snapshot && !snapshot.offlineSaved && navigator.onLine !== false && time - (snapshot.tickerAt ?? snapshot.checkedAt) < wsFreshMs ? snapshot : null;
    onView({frame, snapshot, bars:composed.bars, view, book:orderBook, error});
  }

  function scheduleUpdate() {
    if (document.hidden) return;
    if (paint) return;
    paint = requestAnimationFrame(() => { paint = 0; update(); });
  }

  function closeRelay() {
    if (!relay) return;
    const previous = relay;
    relay = sharedSocket = null;
    if (quote?.transport === 'relay') quote = undefined;
    previous.close();
  }

  function consume(batch, transport) {
    const time = now();
    if (!batch.length) return;
    const next = accumulateTrades(tradeState, batch, frame, time);
    if (!next.accepted.length) {
      const latest = batch.at(-1), rank = {poll:0,relay:1,direct:2};
      const last = tradeState?.last;
      if ((quote && rank[transport] <= rank[quote.transport]) || latest.id !== last?.id ||
          latest.time !== last.time || latest.price !== last.price) return;
      // The same actual trade can arrive via the stream after a poll. Promote its source without firing alerts again.
      quote = {last:latest.price,at:time,executionAt:latest.time,tradeId:latest.id,channel:'trade',transport};
      tradeState = {...tradeState,last:latest};
    } else {
      tradeState = next;
      for (const trade of next.accepted) {
        quote = {last:trade.price, at:trade.at, executionAt:trade.time, tradeId:trade.id, channel:'trade', transport};
        onTrade(quote, trade);
      }
    }
    if (streamingTrades(time)) {
      if (transport === 'direct') { retries = 0; closeRelay(); }
      poll?.abort();
    }
    scheduleUpdate();
  }

  function connect() {
    if ((!binance && preferRelay) || !ready() || socket || reconnect || !globalThis.WebSocket) return;
    let ws;
    try { ws = new WebSocket(endpoints[endpoint]); } catch { retryDirect(); return; }
    socket = ws;
    socketActivity = Date.now();
    ws.onclose = () => lostSocket(ws);
    ws.onerror = () => dropSocket(ws);
    ws.onopen = () => {
      if (socket !== ws) return;
      socketActivity = Date.now();
      if (binance) return; // Combined streams subscribe in the URL.
      try { for (const message of subscription(frame)) ws.send(JSON.stringify(message)); }
      catch { dropSocket(ws); }
    };
    ws.onmessage = (event) => {
      if (socket !== ws || !ready()) return;
      socketActivity = Date.now();
      try {
        const message = JSON.parse(event.data);
        if (binance) {
          const event = binanceMessage(message, now());
          if (event?.book) { book = event.book; scheduleUpdate(); }
          if (event?.batch) consume(event.batch, 'direct');
          return;
        }
        if (message.channel === 'trade') { consume(readTradeBatch(message,now()), 'direct'); return; }
        const data = normalizeStream(message, frame, now());
        if (!data) return;
        if (data.kind === 'ticker') book = data;
        else {
          const latest = data.bar, previous = ohlc?.bar;
          if (!previous || latest.time > previous.time || (latest.time === previous.time &&
            latest.volume >= previous.volume && latest.high >= previous.high && latest.low <= previous.low)) ohlc = data;
        }
        scheduleUpdate();
      } catch {}
    };
  }

  function retryDirect() {
    endpoint = (endpoint + 1) % endpoints.length;
    if (ready()) reconnect = setTimeout(() => { reconnect = null; connect(); }, Math.min(30_000, 5000 * 2 ** Math.min(retries++,3)) + Math.random() * 350);
  }

  function lostSocket(ws) {
    if (socket !== ws) return;
    socket = ohlc = book = null;
    if (quote?.transport === 'direct') quote = undefined;
    scheduleUpdate();
    void fallback();
    retryDirect();
  }

  function dropSocket(ws) {
    if (socket !== ws) return;
    lostSocket(ws);
    try { ws.close(); } catch {}
  }

  function receiveRelay(event) {
    try {
      const message = JSON.parse(event.data);
      if (message.transport === 'poll' && message.type === 'poll') {
        message.type = 'update';
        if (streamingTrades(now())) return;
        if (readTradeBatch(message,now()).length) lastPoll = now();
        consume(readTradeBatch(message,now()),'poll');
      } else consume(readTradeBatch(message,now()),'relay');
    } catch {}
  }

  function failShared(ws) {
    if (relay !== ws) return;
    closeRelay();
    nextSocket = now() + 60000;
    lastRelayAttempt = 0;
    scheduleUpdate();
    // A network may block WebSocket upgrades while allowing HTTPS streaming.
    if (ready()) connectRelay(now());
  }

  function connectRelay(time) {
    if (relay) return;
    if (sharedStream && globalThis.WebSocket && time >= nextSocket) {
      lastRelayAttempt = relayActivity = time;
      try {
        const url = new URL('/api/market/ws',location.href);
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(url.href);
        relay = sharedSocket = ws;
        ws.onmessage = event => {
          if (relay !== ws || !ready()) return;
          relayActivity = now();
          receiveRelay(event);
        };
        ws.onerror = ws.onclose = () => failShared(ws);
        return;
      } catch { nextSocket = time + 60000; }
    }
    if (!globalThis.EventSource) return;
    lastRelayAttempt = time;
    let source;
    try { source = new EventSource('/api/market/stream'); } catch { return; }
    relay = source;
    source.onmessage = (event) => {
      if (relay !== source || !ready()) return;
      receiveRelay(event);
    };
    source.addEventListener('relay-unavailable', event => {
      if (relay !== source) return;
      const delay = Number(event.data);
      lastRelayAttempt = now() + (Number.isFinite(delay) && delay >= 120_000 ? Math.min(delay, 3_600_000) : 120_000) - 15_000;
      closeRelay();
    });
    source.onerror = () => {
      if (relay !== source) return;
      lastRelayAttempt = now();
      closeRelay();
    };
  }

  async function fallback() {
    if (!ready()) return;
    const time = now(), expected = tag;
    started ||= time;
    if (binance && !bookRequest && (!book || time - book.at > 5000) && time - lastPoll >= 2000) {
      const controller = bookRequest = new AbortController();
      pollBinanceBook(controller,now).then(value => {
        if (tag !== expected || !value || !ready() || book?.at >= time) return;
        book = {...value, polled:true};
        scheduleUpdate();
      }).catch(() => {}).finally(() => { if (bookRequest === controller) bookRequest = null; });
    }
    if (streamingTrades(time)) return;
    if (!binance && (preferRelay || time - started >= (sharedStream ? 1800 : 4000)) && time - lastRelayAttempt > 15_000) connectRelay(time);
    if (poll || time - lastPoll < 2000) return;
    lastPoll = time;
    const controller = new AbortController();
    poll = controller;
    try {
      const batch = binance ? await pollBinance(controller,now) :
        readTradeBatch(await requestJsonWithDeadline('/api/market/trades', controller, {timeout:5500}),now());
      if (!controller.signal.aborted && tag === expected && ready() && !streamingTrades(now())) consume(batch, 'poll');
    } catch {} finally { if (poll === controller) poll = null; }
  }

  async function refresh() {
    if (!ready() || request) return;
    const controller = new AbortController(), expected = tag;
    request = controller;
    try {
      const data = await history(frame, controller, now);
      if (tag !== expected || controller.signal.aborted) return;
      if (!data.offlineSaved || !snapshot) snapshot = data;
      error = data.offlineSaved === true;
    } catch {
      // A superseded selection changes the tag. A deadline for this selection is a real failure.
      if (tag === expected) error = true;
    } finally {
      if (request === controller) request = null;
      if (tag === expected) update();
    }
  }

  function cancelFrameRequests() {
    tag++;
    bookRequest?.abort(); bookRequest = null;
    request?.abort(); poll?.abort(); request = poll = null;
  }

  function disconnect() {
    cancelFrameRequests();
    closeRelay();
    const previous = socket;
    socket = ohlc = book = null;
    quote = undefined;
    previous?.close();
    clearTimeout(reconnect);
    reconnect = null;
    if (paint) cancelAnimationFrame(paint);
    paint = retries = started = lastPoll = 0;
  }

  function resume() {
    if (!ready()) return;
    connect();
    void fallback();
    void refresh();
  }

  async function restoreOffline() {
    if (binance || !frame || navigator.onLine !== false || snapshot) return;
    const expected = tag;
    try {
      const saved = await getKrakenHistory(frame, new AbortController());
      if (expected === tag && navigator.onLine === false && saved.offlineSaved === true && !snapshot) {
        snapshot = saved;
        update();
      }
    } catch {}
  }

  function configure() {
    if (configRequest || navigator.onLine === false) return configRequest;
    const started = Date.now();
    configRequest = requestJsonWithDeadline('/api/config?clock=1', new AbortController(), {timeout:9000}).then(config => {
      if (typeof config?.liveEnabled !== 'boolean') throw Error('Unexpected market configuration');
      if (Number.isFinite(config.serverTime)) clockSkew = config.serverTime - (Date.now() + started) / 2;
      sharedStream = !binance && config.sharedStream === true;
      enabled = config.liveEnabled;
      if (!enabled) snapshot = undefined;
      error = !enabled;
      onAccess(enabled);
      resume();
      update();
    }).catch(() => { error = true; update(); })
      .finally(() => { configRequest = null; });
    return configRequest;
  }
  const retry = () => enabled ? refresh() : configure();
  void configure();
  setInterval(() => {
    if (enabled) void refresh();
    else if (enabled === undefined && !document.hidden) void configure();
  }, 12_000);
  setInterval(() => {
    if (!ready()) return;
    // Kraken heartbeats count as wire activity, but only trades can make a quote Live.
    if (sharedSocket && now() - relayActivity > (sharedSocket.readyState === 1 ? 20000 : 6500))
      failShared(sharedSocket);
    if (socket && Date.now() - socketActivity >= wireTimeout) dropSocket(socket);
    update();
    void fallback();
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !monitorBackground()) { disconnect(); update(); }
    else if (enabled === undefined) void configure();
    else resume();
  });
  window.addEventListener('offline', () => { disconnect(); update(); void restoreOffline(); });
  window.addEventListener('online', () => enabled ? resume() : void configure());

  return {now, refresh:retry, select(next, cached) {
    if (frame === next) { void refresh(); return; }
    const previous = frame;
    cancelFrameRequests();
    frame = next;
    snapshot = cached;
    ohlc = null;
    if (tradeState?.last) tradeState = accumulateTrades(undefined,[tradeState.last],frame,now());
    if (!binance && previous && socket?.readyState === 1) {
      try {
        socket.send(JSON.stringify(ohlcSubscription(previous,'unsubscribe')));
        socket.send(JSON.stringify(ohlcSubscription(frame)));
      } catch { socket.close(); }
    }
    error = enabled === false;
    update();
    resume();
    void restoreOffline();
  }};
}
