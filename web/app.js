import {saTrack, saStats, spreadState} from '../src/setup-lifecycle.js';
import * as LightweightCharts from 'lightweight-charts';
import {demoBars} from '../src/market.js';
import {parseRecording} from '../src/market-display.js';
import {riskSize} from '../src/structure.js';
import {mergeOverlayLabels,nearestOverlayZones,overlayMeaning,smartLayers,trimFairValueGap} from '../src/chart-overlays.js';
import {closedChartShapes, PAT_NAME, PAT_SHORT, patTri, tlAt} from '../src/chart-patterns.js';
import {asiaRanges, mergeSweeps, zoneInputs, dayStats, swingMarks, barsAt, closedPrefix, completePeriod, contiguous, marketRegime, swings, terminalBars, trueRange, utcDay, utcWeek, wilder} from '../src/chart-data.js';
import {getBinanceHistory} from './binance.js';
import {createChartFeed, getKrakenHistory} from './chart-feed.js';
import {setupChartTools} from './chart-tools.js';
import './style.css';
import './workspace.css';
import './obsidian.css';
import {confirmationPanel} from './confirmation-panel.js';
import {flowLab} from './flow-lab.js';
import {closedFlow} from './flow.js';
import {intelligence} from './intelligence.js';
import {mountOverview} from './overview.js';

(function () {
  'use strict';
  /* Chart and setup UI ported from Gold-Aurum- at 6aadaa2. */
  var TF = {
    '1m':  { sec: 60 },
    '5m':  { sec: 300 },
    '15m': { sec: 900 },
    '30m': { sec: 1800 },
    '1H':  { sec: 3600 },
    '4H':  { sec: 14400 },
    '1D':  { sec: 86400 }
  };
  var TFK = Object.keys(TF);
  var LEVS = [{ L: 100, w: 0.28 }, { L: 50, w: 0.3 }, { L: 25, w: 0.26 }, { L: 10, w: 0.16 }];
  var MMR = 0.005;

  var LAYERS = [
    { id: 'sr',     g: 'g-levels', name: 'Support / Resistance', sw: '--sr', on: true, desc: 'Clustered swing zones with touch count' },
    { id: 'conf',   g: 'g-levels', name: 'Multi-timeframe confluence', sw: '--conf', on: true, desc: 'Where 15m, 1H and 4H support or resistance zones overlap' },
    { id: 'piv',    g: 'g-levels', name: 'Pivots · PDH/PDL', sw: '--piv', on: true, desc: 'Traditional pivots (D to 15m, W to 4H, M on 1D), prev day/week H/L' },
    { id: 'fib',    g: 'g-levels', name: 'Fibonacci (150-bar range)', sw: '--muted', on: false, desc: 'Retracement of the high and low of the last 150 bars' },
    { id: 'sess',   g: 'g-levels', name: 'Sessions · Asia range', sw: '--muted', on: true, desc: 'Asia range (00:00–06:00 UTC), London and New York bars' },
    { id: 'vp',     g: 'g-levels', name: 'Volume profile', sw: '--info', on: true, desc: 'BTC volume spread over each bar, visible range' },
    { id: 'heat',   g: 'g-liq', name: 'Hypothetical leverage levels', sw: '--warn', on: false, desc: 'Scenario, not data: where 10–100x positions would liquidate' },
    { id: 'heatx',  g: 'g-liq', name: 'Hypothetical leverage heatmap', sw: '--warn', on: false, desc: 'Every assumed leveraged cohort as a line' },
    { id: 'swp',    g: 'g-liq', name: 'Sweeps (swing rejections)', sw: '--liq', on: true, desc: 'Wick beyond a swing that closed back inside' },
    { id: 'eq',     g: 'g-liq', name: 'Equal highs/lows', sw: '--liq', on: true, desc: 'Equal highs and lows where stops rest' },
    { id: 'lmap',   g: 'g-liq', name: 'Liquidity map (BSL / SSL)', sw: '--bsl', on: true, desc: 'The setup analyzer pools: equal highs/lows, swings, session levels' },
    { id: 'ms',     g: 'g-smc', name: 'BOS / CHoCH', sw: '--struct', dir: true, on: true, desc: 'Break of structure, change of character' },
    { id: 'ob',     g: 'g-smc', name: 'Order blocks', sw: '--ob', dir: true, on: true, desc: 'Last opposite candle before a displacement' },
    { id: 'fvg',    g: 'g-smc', name: 'Fair value gaps', sw: '--fvg', dir: true, on: true, desc: 'Unfilled three-candle imbalances' },
    { id: 'pat',    g: 'g-smc', name: 'Chart patterns', sw: '--violet', on: false, desc: 'Double tops and bottoms, head and shoulders, triangles and flags' },
    { id: 'tl',     g: 'g-smc', name: 'Trend lines', sw: '--struct', dir: true, on: false, desc: 'Rising lines through two swing lows and falling lines through two swing highs' },
    { id: 'ema',    g: 'g-ind', name: 'EMA 20/50/200', sw: '--ema50', on: true, desc: 'Exponential moving averages' },
    { id: 'vwap',   g: 'g-ind', name: 'VWAP', sw: '--vwap', on: true, desc: 'BTC-volume-weighted average, anchored D / W / M (* = partial)' },
    { id: 'bb',     g: 'g-ind', name: 'Bollinger', sw: '--muted', on: false, desc: 'Bollinger Bands 20, 2' },
    { id: 'st',     g: 'g-ind', name: 'Supertrend', sw: '--up', on: false, desc: 'Supertrend 10, 3' },
    { id: 'vol',    g: 'g-ind', name: 'Volume', sw: '--sub', on: true, desc: 'Traded BTC volume histogram' },
    { id: 'rsi',    g: 'g-ind', name: 'RSI', sw: '--gold-soft', on: true, desc: 'Relative Strength Index 14, own pane' },
    { id: 'macd',   g: 'g-ind', name: 'MACD', sw: '--info', on: true, desc: 'MACD 12, 26, 9, own pane' },
    { id: 'setups', g: 'g-smc', name: 'Setups', sw: '--gold', on: true, desc: 'Active setups as long/short position boxes' },
    { id: 'seth',   g: 'g-smc', name: 'Setup history', sw: '--muted', on: false, desc: 'The last five finished setups, faded, with their outcome' }
  ];
  // Start with Clean on all screens. Saved layer selections take priority.
  var CLEAN_LAYERS = ['sr', 'ema', 'vwap', 'vol', 'rsi', 'setups'];
  // a narrow chart (a phone held upright): fewer labels, lighter zones, a note when every layer is turned on
  function narrowScreen() { return !!(window.matchMedia && matchMedia('(max-width: 560px)').matches); }

  /* ================= helpers ================= */
  var $ = function (id) { return document.getElementById(id); };
  // write text only when it changed: quotes arrive several times a second and most fields stay the same
  function put(id, s) { var el = $(id); if (el.textContent !== s) el.textContent = s; return el; }
  var cssv = function (n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); };
  var C = {}, MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace', DISPLAY = 'Inter, sans-serif';
  var COLOR_KEYS = ['bg', 'frame', 'chart', 'raise', 'gold-deep', 'panel', 'panel-2', 'line', 'grid', 'fg', 'sub', 'muted', 'gold', 'gold-soft', 'up', 'down', 'warn', 'info', 'violet', 'ema20', 'ema50', 'ema200', 'vwap', 'bsl', 'ssl', 'ob', 'fvg', 'sr', 'conf', 'liq', 'struct', 'piv', 'bull', 'bear'];
  function readColors() { COLOR_KEYS.forEach(function (k) { C[k] = cssv('--' + k); }); }
  readColors();
  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  // saved preferences; the demo build keeps its own (audit C9: a demo never reads or changes the live chart's)
  const startup = new URLSearchParams(location.search);
  const isDemo = location.pathname.replace(/\/$/, '') === '/demo';
  let preferred;
  try { preferred = localStorage.getItem('btc.exchange'); } catch {}
  const selected = startup.get('exchange') || preferred;
  const exchange = isDemo || selected === 'kraken' ? 'kraken' : 'binance';
  const binance = exchange === 'binance';
  const flowLayers = ['cvd', 'delta', 'whales'];
  const pair = binance ? 'BTC/USDT' : 'BTC/USD';
  if (binance) LAYERS.push(
    {id:'traded',g:'g-levels',name:'Traded profile',sw:'--gold',on:false,desc:'Observed volume, POC and value area · choose range in Flow → Order Book'},
    {id:'forced',g:'g-liq',name:'Liquidation bubbles',sw:'--down',on:false,dir:true,desc:'Reported futures fills at actual futures prices · L long / S short'},
    {id:'cvd',g:'g-ind',name:'CVD',sw:'--gold',on:false,desc:'Cumulative taker delta in BTC · loaded closed bars since last gap'},
    {id:'delta',g:'g-ind',name:'Volume delta',sw:'--up',on:false,dir:true,desc:'Aggressive buys minus sells in BTC · closed candles'},
    {id:'whales',g:'g-liq',name:'Whale bubbles',sw:'--up',on:false,dir:true,desc:'Large observed buys and sells · threshold in Flow → Trades'}
  );
  queueMicrotask(() => mountOverview(isDemo ? null : exchange));
  const assetCode = pair.replace('/', '');
  const venue = binance ? 'Binance' : 'Kraken';
  const money = binance ? 'USDT ' : '$';
  const STORE_KEY = isDemo ? 'btc.aurum.demo.' : binance ? 'btc.aurum.binance.' : 'btc.aurum.market.';
  if (!isDemo) {
    const picker = $('exchange');
    picker.value = exchange;
    picker.hidden = false;
    $('pairName').textContent = pair;
    $('pairName').classList.add('selectable');
    $('srcNote').textContent = venue + ' Spot';
    $('feedNote').textContent = venue + ' ' + pair + ' Spot';
    document.querySelectorAll('.unit').forEach(node => node.textContent = pair.split('/')[1]);
    picker.addEventListener('change', () => {
      const url = new URL(location.href);
      url.searchParams.set('exchange', picker.value);
      url.searchParams.set('tf', restFrames[S.tf]);
      url.searchParams.delete('feed');
      try { localStorage.setItem('btc.exchange', picker.value); } catch {}
      // A new document isolates sockets, cached candles and the analysis journal.
      location.assign(url.href);
    });
    window.addEventListener('pageshow', () => { picker.value = exchange; });
  }
  function store(k, v) { try { localStorage.setItem(STORE_KEY + k, JSON.stringify(v)); } catch (e) {} }
  function load(k, d) { try { var v = localStorage.getItem(STORE_KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  // a stored value that must be a plain object (anything else, null included, gives the default)
  function loadObj(k) { var v = load(k, null); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  // colour theme: "auto" follows the device's light or dark setting, "light" and "dark" are the viewer's choice (kept
  // on this device). The page is drawn in the resolved theme from here on; a demo framed in the dark landing page
  // stays dark on Auto.
  var THEMES = { auto: 'Auto', light: 'Light', dark: 'Dark' }, THEME_NEXT = { auto: 'light', light: 'dark', dark: 'auto' };
  var themePick = load('theme', 'dark'); if (!own2(THEMES, themePick)) themePick = 'auto';
  var themeMq = window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null;
  var framed = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
  function themeNow() { return themePick !== 'auto' ? themePick : !framed && themeMq && themeMq.matches ? 'light' : 'dark'; }
  document.documentElement.setAttribute('data-theme', themeNow()); readColors();
  function own2(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  // a value made safe inside a CSS attribute selector
  function cssq(v) { v = String(v); return window.CSS && CSS.escape ? CSS.escape(v) : v.replace(/["\\\]]/g, '\\$&'); }
  // one number formatter per decimal count: toLocaleString builds a new one on every call, and prices are
  // formatted several hundred times a second while the market moves
  var NF = {};
  function fmt(p, d) {
    if (p == null || !isFinite(p)) return '—';
    d = d == null ? 2 : d;
    return (NF[d] || (NF[d] = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }))).format(p);
  }
  function usd(v) {
    if (v == null || !isFinite(v)) return '—';
    var a = Math.abs(v);
    return money + (a >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : v.toFixed(0));
  }
  // chart times follow the zone picked in the status bar (the viewer's own by default); formatters are
  // built once per choice because Intl formatting is slow when repeated for every axis label
  var FMT = {}, TZ = 'local';
  function tzo(o) { if (TZ !== 'local') o.timeZone = TZ; return o; }
  function makeFormats(tz) {
    TZ = tz;
    var f = function (o) { return new Intl.DateTimeFormat('en-GB', tzo(o)); };
    FMT.hm = f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    FMT.hms = f({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    FMT.y = f({ year: 'numeric' }); FMT.mo = f({ month: 'short' }); FMT.d = f({ day: 'numeric' });
    FMT.dt = f({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    FMT.cross = f({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
  function dayTime(ms) { return FMT.dt.format(new Date(ms)); }
  // the chosen zone's short name at that moment (UTC, GMT+5, EST…), for labels that need it
  function tzShort(ms) { try { var p = new Intl.DateTimeFormat('en-GB', tzo({ timeZoneName: 'short' })).formatToParts(new Date(ms)).find(function (x) { return x.type === 'timeZoneName'; }); return p ? p.value : ''; } catch (e) { return ''; } }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var tradingDay = utcDay, tradingWeek = utcWeek;
  /* ================= state ================= */
  var S = {
    tf: own2(TF, load('tf', '15m')) ? load('tf', '15m') : '15m',
    view: load('viewMode', null) === 'smart' ? 'smart' : null,
    on: {}, src: null, bars: {}, tick: null, rev: {}, stale: {}, tab: 'overview',
    snapAt: null, A: null, dirty: true, needFull: true, tool: null, measure: null, levels: [],
    demo: null   // the demo build: { state: 'loading' | 'ready' | 'error', msg } (it never asks the live feed)
  };
  var saved = loadObj('layers'), firstView = !Object.keys(saved).length;
  LAYERS.forEach(function (l) { S.on[l.id] = typeof saved[l.id] === 'boolean' ? saved[l.id] : firstView ? CLEAN_LAYERS.indexOf(l.id) >= 0 : l.on; });
  var TZS = ['local', 'UTC', 'Asia/Karachi', 'Europe/London', 'America/New_York'];
  makeFormats(TZS.indexOf(load('tz', 'local')) >= 0 ? load('tz', 'local') : 'local');
  // armed alerts survive a reload; anything malformed in storage is dropped
  var AL = (function () {
    var d = loadObj('alerts');
    var lv = Array.isArray(d.levels) ? d.levels.filter(function (x) { return x && typeof x.p === 'number' && isFinite(x.p) && (x.dir === 1 || x.dir === -1); }) : [];
    return { levels: lv.slice(0, 24).map(function (x) { return { p: x.p, dir: x.dir, name: String(x.name || 'Level').slice(0, 60) }; }),
      bos: d.bos === true, sweep: d.sweep === true, sound: d.sound !== false, notify: d.notify === true };
  })();

  /* ================= indicators ================= */
  function ema(src, n) {
    var out = new Array(src.length).fill(null), k = 2 / (n + 1), prev = null, sum = 0, cnt = 0;
    for (var i = 0; i < src.length; i++) {
      var v = src[i];
      if (v == null) continue;
      if (prev == null) { sum += v; cnt++; if (cnt === n) { prev = sum / n; out[i] = prev; } }
      else { prev = v * k + prev * (1 - k); out[i] = prev; }
    }
    return out;
  }
  function sma(src, n) {
    var out = new Array(src.length).fill(null), sum = 0, run = 0;
    for (var i = 0; i < src.length; i++) {
      var v = src[i];
      if (v == null) { sum = 0; run = 0; continue; }
      sum += v; run++;
      if (run > n) { sum -= src[i - n]; run = n; }
      if (run === n) out[i] = sum / n;
    }
    return out;
  }
  function rsi(c, n) {
    var out = new Array(c.length).fill(null), g = 0, l = 0;
    for (var i = 1; i < c.length; i++) {
      var ch = c[i] - c[i - 1], up = ch > 0 ? ch : 0, dn = ch < 0 ? -ch : 0;
      if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } }
      else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
    }
    return out;
  }
  function bollinger(c, n, k) {
    var mid = sma(c, n), up = new Array(c.length).fill(null), lo = new Array(c.length).fill(null);
    for (var i = n - 1; i < c.length; i++) {
      var m = mid[i]; if (m == null) continue;
      var s = 0; for (var j = i - n + 1; j <= i; j++) s += (c[j] - m) * (c[j] - m);
      var sd = Math.sqrt(s / n); up[i] = m + k * sd; lo[i] = m - k * sd;
    }
    return { mid: mid, up: up, lo: lo };
  }
  // BTC-volume-weighted VWAP; a bar without volume adds nothing (until the anchor has volume the value is the typical
  // price). out.partial: the current anchor began before the loaded history, so the value is an estimate.
  function vwapKey(t, sec) {
    var d = tradingDay(t);
    if (sec < 3600) return d;
    if (sec < 86400) return Math.floor((d + 3) / 7);
    var dt = new Date(t * 1000); return dt.getUTCFullYear() * 12 + dt.getUTCMonth();
  }
  function vwap(B, sec) {
    var out = [], pv = 0, vv = 0, key = null;
    for (var i = 0; i < B.length; i++) {
      var b = B[i], k = vwapKey(b.t, sec);
      if (k !== key) { key = k; pv = 0; vv = 0; }
      var tp = (b.h + b.l + b.c) / 3, v = b.v > 0 ? b.v : 0;
      pv += tp * v; vv += v; out.push(vv > 0 ? pv / vv : tp);
    }
    out.partial = B.length > 0 && vwapKey(B[0].t, sec) === vwapKey(B[B.length - 1].t, sec);
    return out;
  }
  function supertrend(B, n, m) {
    var atr = wilder(trueRange(B), n), val = new Array(B.length).fill(null), dir = new Array(B.length).fill(0);
    var fu = null, fl = null, d = 1;
    for (var i = 0; i < B.length; i++) {
      if (atr[i] == null) continue;
      var hl2 = (B[i].h + B[i].l) / 2, ub = hl2 + m * atr[i], lb = hl2 - m * atr[i], pc = i ? B[i - 1].c : B[i].c;
      fu = fu == null || ub < fu || pc > fu ? ub : fu;
      fl = fl == null || lb > fl || pc < fl ? lb : fl;
      if (d === 1 && B[i].c < fl) d = -1; else if (d === -1 && B[i].c > fu) d = 1;
      dir[i] = d; val[i] = d === 1 ? fl : fu;
    }
    return { val: val, dir: dir };
  }
  function stoch(B, n, sk, sd) {
    var raw = B.map(function (b, i) {
      if (i < n - 1) return null;
      var hh = -Infinity, ll = Infinity;
      for (var j = i - n + 1; j <= i; j++) { if (B[j].h > hh) hh = B[j].h; if (B[j].l < ll) ll = B[j].l; }
      return hh === ll ? 50 : (b.c - ll) / (hh - ll) * 100;
    });
    var k = sma(raw, sk); return { k: k, d: sma(k, sd) };
  }
  function adx(B, n) {
    var tr = trueRange(B), pdm = [0], mdm = [0];
    for (var i = 1; i < B.length; i++) {
      var up = B[i].h - B[i - 1].h, dn = B[i - 1].l - B[i].l;
      pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0);
    }
    var str = wilder(tr, n), sp = wilder(pdm, n), sm = wilder(mdm, n), pdi = [], mdi = [], dx = [];
    for (var j = 0; j < B.length; j++) {
      if (str[j] == null || !str[j]) { pdi.push(null); mdi.push(null); dx.push(null); continue; }
      var p = 100 * sp[j] / str[j], m = 100 * sm[j] / str[j];
      pdi.push(p); mdi.push(m); dx.push(p + m ? 100 * Math.abs(p - m) / (p + m) : 0);
    }
    var first = dx.findIndex(function (v) { return v != null; }), a = new Array(B.length).fill(null);
    if (first >= 0) { var w = wilder(dx.slice(first), n); for (var q = 0; q < w.length; q++) a[first + q] = w[q]; }
    return { adx: a, pdi: pdi, mdi: mdi };
  }
  function williams(B, n) {
    return B.map(function (b, i) {
      if (i < n - 1) return null;
      var hh = -Infinity, ll = Infinity;
      for (var j = i - n + 1; j <= i; j++) { if (B[j].h > hh) hh = B[j].h; if (B[j].l < ll) ll = B[j].l; }
      return hh === ll ? -50 : (hh - b.c) / (hh - ll) * -100;
    });
  }
  function cci(B, n) {
    var tp = B.map(function (b) { return (b.h + b.l + b.c) / 3; }), m = sma(tp, n);
    return tp.map(function (v, i) {
      if (m[i] == null) return null;
      var md = 0; for (var j = i - n + 1; j <= i; j++) md += Math.abs(tp[j] - m[i]);
      md /= n; return md ? (v - m[i]) / (0.015 * md) : 0;
    });
  }

  /* ================= price action / liquidity ================= */
  function structure(B, sw, n, sec) {
    var pH = null, pL = null;
    sw.forEach(function (s) {
      if (s.type === 'H') { s.lab = pH ? (s.p > pH.p ? 'HH' : s.p < pH.p ? 'LH' : 'EH') : ''; pH = s; }
      else { s.lab = pL ? (s.p > pL.p ? 'HL' : s.p < pL.p ? 'LL' : 'EL') : ''; pL = s; }
    });
    var breaks = [], lastH = null, lastL = null, trend = 0, si = 0;
    for (var i = 0; i < B.length; i++) {
      if (i && sec && B[i].t - B[i - 1].t !== sec) { lastH = lastL = null; trend = 0; }
      while (si < sw.length && sw[si].i + n <= i) { var s = sw[si++]; if (s.type === 'H') lastH = { i: s.i, p: s.p, br: false }; else lastL = { i: s.i, p: s.p, br: false }; }
      if (lastH && !lastH.br && B[i].c > lastH.p) { breaks.push({ from: lastH.i, to: i, p: lastH.p, dir: 1, kind: trend === -1 ? 'CHoCH' : 'BOS' }); trend = 1; lastH.br = true; }
      if (lastL && !lastL.br && B[i].c < lastL.p) { breaks.push({ from: lastL.i, to: i, p: lastL.p, dir: -1, kind: trend === 1 ? 'CHoCH' : 'BOS' }); trend = -1; lastL.br = true; }
    }
    return { breaks: breaks, trend: trend };
  }
  // S/R: swing points clustered within half an ATR. A zone earns its place by reactions (candles whose wick
  // tagged it while the body stayed outside). A zone that price has closed through against its current role
  // three or more times since its last swing (closes above a resistance, below a support) is not being
  // respected and is dropped. Support built from old highs, or resistance built from old lows, has changed
  // role and is named a flip.
  function srZones(B, sw, atr, price) {
    var tol = atr * 0.5;
    var pts = sw.slice(-90).map(function (s) { return { p: s.p, i: s.i, t: s.type }; }).sort(function (a, b) { return a.p - b.p; });
    var cl = [];
    pts.forEach(function (pt) {
      var c = cl[cl.length - 1];
      if (c && pt.p - c.lo <= tol * 1.6 && pt.p - c.mean <= tol) { c.pts.push(pt); c.hi = pt.p; c.mean = c.pts.reduce(function (s, x) { return s + x.p; }, 0) / c.pts.length; }
      else cl.push({ lo: pt.p, hi: pt.p, mean: pt.p, pts: [pt] });
    });
    var z = cl.map(function (c) {
      var pad = atr * 0.12, idx = c.pts.map(function (p) { return p.i; }), nH = c.pts.filter(function (p) { return p.t === 'H'; }).length;
      var q = { top: c.hi + pad, bot: c.lo - pad, mid: c.mean, n: c.pts.length, nH: nH, nL: c.pts.length - nH,
        from: Math.min.apply(null, idx), last: Math.max.apply(null, idx), fromBelow: 0, fromAbove: 0, upClose: 0, downClose: 0 };
      // a test is a wick into the zone with the body outside it, counted per side; consecutive tagging candles
      // are one test (the count re-arms only after a candle that stays clear of the zone)
      var armB = true, armA = true;
      for (var k = q.from; k < B.length; k++) {
        var b = B[k];
        if (k > q.last) { if (b.c > q.top) q.upClose++; else if (b.c < q.bot) q.downClose++; }
        if (b.h < q.bot || b.l > q.top) { armB = armA = true; continue; }
        var bt = Math.max(b.o, b.c), bb = Math.min(b.o, b.c);
        if (bt < q.bot) { if (armB) q.fromBelow++; armB = false; } else armB = true;
        if (bb > q.top) { if (armA) q.fromAbove++; armA = false; } else armA = true;
      }
      return q;
    });
    var above = z.filter(function (q) { return q.bot > price && q.upClose < 3; }).sort(function (a, b) { return a.bot - b.bot; });
    var below = z.filter(function (q) { return q.top < price && q.downClose < 3; }).sort(function (a, b) { return b.top - a.top; });
    var inside = z.filter(function (q) { return q.bot <= price && q.top >= price; });
    function pick(list) { var out = []; list.forEach(function (q, k) { if (out.length < 3 && (q.hits >= 2 || k === 0)) out.push(q); }); return out; }
    z.forEach(function (q) { q.hits = Math.max(q.n, q.bot > price ? q.fromBelow : q.top < price ? q.fromAbove : q.fromBelow + q.fromAbove); });
    var R = pick(above).map(function (q) { q.kind = 'R'; q.flip = q.nL > q.nH; return q; });
    var Sp = pick(below).map(function (q) { q.kind = 'S'; q.flip = q.nH > q.nL; return q; });
    inside.forEach(function (q) { q.kind = 'SR'; q.flip = false; });
    return R.concat(Sp, inside);
  }
  function zoneName(z) { return z.kind === 'R' ? (z.flip ? 'Flip resistance' : 'Resistance') : z.kind === 'S' ? (z.flip ? 'Flip support' : 'Support') : 'Zone at price'; }
  // multi-timeframe confluence: the part two zones from different timeframes share; a third timeframe that
  // overlaps the same area joins it. Its role comes from where it sits against price. Nearest four kept.
  function overlapZones(lists, price) {
    var out = [];
    for (var a = 0; a < lists.length; a++) for (var b = a + 1; b < lists.length; b++) {
      lists[a].forEach(function (z1) { lists[b].forEach(function (z2) {
        var lo = Math.max(z1.bot, z2.bot), hi = Math.min(z1.top, z2.top);
        if (!(hi > lo) || z1.tf === z2.tf) return;
        var o = out.find(function (x) { return lo <= x.top && hi >= x.bot; });
        if (o) { [z1.tf, z2.tf].forEach(function (t) { if (o.tfs.indexOf(t) < 0) o.tfs.push(t); }); return; }
        out.push({ bot: lo, top: hi, mid: (lo + hi) / 2, tfs: [z1.tf, z2.tf], hits: (z1.hits || 1) + (z2.hits || 1) });
      }); });
    }
    var order = ['1m', '5m', '15m', '30m', '1H', '4H', '1D'];
    out.forEach(function (o) { o.tfs.sort(function (x, y) { return order.indexOf(x) - order.indexOf(y); }); o.kind = o.bot > price ? 'R' : o.top < price ? 'S' : 'SR'; });
    return out.sort(function (x, y) { return Math.abs(x.mid - price) - Math.abs(y.mid - price); }).slice(0, 4);
  }
  function orderBlocks(B, atr, sec) {
    var res = [];
    for (var i = 3; i < B.length; i++) {
      var a = atr[i]; if (!a || !contiguous(B, i, 3, sec)) continue;
      var b = B[i], body = Math.abs(b.c - b.o), j;
      if (b.c > b.o && body > 1.25 * a && b.c > Math.max(B[i - 1].h, B[i - 2].h, B[i - 3].h)) {
        for (j = i - 1; j >= Math.max(0, i - 4); j--) if (B[i].t - B[j].t === (i - j) * sec && B[j].c < B[j].o) { res.push({ dir: 1, i: j, top: B[j].h, bot: B[j].l, made: i }); break; }
      }
      if (b.c < b.o && body > 1.25 * a && b.c < Math.min(B[i - 1].l, B[i - 2].l, B[i - 3].l)) {
        for (j = i - 1; j >= Math.max(0, i - 4); j--) if (B[i].t - B[j].t === (i - j) * sec && B[j].c > B[j].o) { res.push({ dir: -1, i: j, top: B[j].h, bot: B[j].l, made: i }); break; }
      }
    }
    var alive = res.filter(function (ob) {
      for (var k = ob.made + 1; k < B.length; k++) {
        if (ob.dir === 1) { if (B[k].c < ob.bot) return false; if (B[k].l <= ob.top) ob.tested = true; }
        else { if (B[k].c > ob.top) return false; if (B[k].h >= ob.bot) ob.tested = true; }
      }
      return true;
    });
    var seen = {}; alive = alive.filter(function (o) { var k = o.dir + ':' + o.i; if (seen[k]) return false; seen[k] = 1; return true; });
    return alive.filter(function (o) { return o.dir === 1; }).slice(-3).concat(alive.filter(function (o) { return o.dir === -1; }).slice(-3));
  }
  function fvgs(B, atr, sec) {
    var out = [];
    for (var i = 2; i < B.length; i++) {
      var a = atr[i] || atr[i - 1]; if (!a || !contiguous(B, i, 2, sec)) continue;
      if (B[i].l > B[i - 2].h && B[i].l - B[i - 2].h >= 0.15 * a) out.push({ dir: 1, i: i - 1, a: a, top: B[i].l, bot: B[i - 2].h });
      if (B[i].h < B[i - 2].l && B[i - 2].l - B[i].h >= 0.15 * a) out.push({ dir: -1, i: i - 1, a: a, top: B[i - 2].l, bot: B[i].h });
    }

    var open = out.map(function (gap) { return trimFairValueGap(gap, B, gap.i + 2, 0.15 * gap.a); }).filter(Boolean);
    return open.filter(function (g) { return g.dir === 1; }).slice(-4).concat(open.filter(function (g) { return g.dir === -1; }).slice(-4));
  }
  function equalLevels(B, sw, atr) {
    var tol = atr * 0.15, out = [];
    ['H', 'L'].forEach(function (t) {
      var list = sw.filter(function (s) { return s.type === t; }).slice(-14);
      for (var a = 0; a < list.length; a++) for (var b = a + 1; b < list.length && b <= a + 3; b++) {
        var x = list[a], y = list[b];
        if (Math.abs(x.p - y.p) > tol) continue;
        var lvl = t === 'H' ? Math.max(x.p, y.p) : Math.min(x.p, y.p), ok = true, k;
        for (k = x.i + 1; k < y.i && ok; k++) if (t === 'H' ? B[k].h > lvl : B[k].l < lvl) ok = false;
        if (!ok) continue;
        for (k = y.i + 1; k < B.length; k++) if (t === 'H' ? B[k].h > lvl : B[k].l < lvl) { ok = false; break; }
        if (!ok) continue;
        if (out.some(function (o) { return o.t === t && Math.abs(o.p - lvl) <= tol; })) continue;
        out.push({ t: t, p: lvl, from: x.i, to: y.i });
      }
    });
    return out;
  }
  function fib(B) {
    var n = B.length, s = Math.max(0, n - 150), hi = -Infinity, lo = Infinity, hiI = s, loI = s;
    for (var i = s; i < n; i++) { if (B[i].h > hi) { hi = B[i].h; hiI = i; } if (B[i].l < lo) { lo = B[i].l; loI = i; } }
    var up = hiI > loI, rng = hi - lo;
    var lv = [0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.786, 1].map(function (r) { return { r: r, p: up ? hi - rng * r : lo + rng * r }; });
    return { from: Math.min(hiI, loI), up: up, hi: hi, lo: lo, lv: lv };
  }
  function volProfile(B, from, to, bins) {
    from = Math.max(0, Math.floor(from)); to = Math.min(B.length - 1, Math.ceil(to));
    if (to - from < 5) return null;
    var lo = Infinity, hi = -Infinity, i;
    for (i = from; i <= to; i++) { if (B[i].l < lo) lo = B[i].l; if (B[i].h > hi) hi = B[i].h; }
    if (!(hi > lo)) return null;
    var step = (hi - lo) / bins, arr = new Array(bins).fill(0), tot = 0;
    for (i = from; i <= to; i++) {
      var b = B[i], v = b.v > 0 ? b.v : 0, a0 = clamp(Math.floor((b.l - lo) / step), 0, bins - 1), a1 = clamp(Math.floor((b.h - lo) / step), 0, bins - 1);
      if (!v) continue;   // a bar's tick count spread evenly over its range; bars without volume are left out
      var per = v / (a1 - a0 + 1);
      for (var k = a0; k <= a1; k++) arr[k] += per;
      tot += v;
    }
    if (!tot) return null;
    var poc = 0; for (i = 1; i < bins; i++) if (arr[i] > arr[poc]) poc = i;
    var va = arr[poc], L = poc, H = poc;
    while (va < tot * 0.7 && (L > 0 || H < bins - 1)) {
      var dn = L > 0 ? arr[L - 1] : -1, up = H < bins - 1 ? arr[H + 1] : -1;
      if (up >= dn) { H++; va += up; } else { L--; va += dn; }
    }
    return { lo: lo, step: step, arr: arr, max: arr[poc], poc: lo + (poc + 0.5) * step, vah: lo + (H + 1) * step, val: lo + L * step };
  }
  function liqModel(B, price, sw) {
    var n = B.length, start = Math.max(0, n - 400), mv = 0, i, j, pivot = {};
    for (i = start; i < n; i++) mv += B[i].v; mv = mv / Math.max(1, n - start) || 1;
    sw.forEach(function (x) { pivot[x.i] = 1; });
    var segs = [];
    for (i = start; i < n; i++) {
      var b = B[i], e = (b.h + b.l + b.c) / 3, vw = b.v > 0 ? clamp(b.v / mv, 0.05, 6) : 1;
      // positions cluster where volume spikes and at swing points; quiet bars add little
      if (vw < 1.3 && !pivot[i]) continue;
      for (var q = 0; q < LEVS.length; q++) {
        var L = LEVS[q];
        segs.push({ i: i, p: e * (1 - 1 / L.L + MMR), side: 'long', w: vw * L.w, end: null, L: L.L });
        segs.push({ i: i, p: e * (1 + 1 / L.L - MMR), side: 'short', w: vw * L.w, end: null, L: L.L });
      }
    }
    for (var s = 0; s < segs.length; s++) {
      var g = segs[s];
      for (j = g.i + 1; j < n; j++) if (g.side === 'long' ? B[j].l <= g.p : B[j].h >= g.p) { g.end = j; break; }
    }
    var bin = Math.max(0.5, price * 0.0004), map = {}, maxSeg = 0;
    segs.forEach(function (g) {
      if (g.w > maxSeg) maxSeg = g.w;
      if (g.end != null) return;
      var k = g.side + ':' + Math.round(g.p / bin);
      if (!map[k]) map[k] = { p: Math.round(g.p / bin) * bin, w: 0, from: g.i, side: g.side };
      map[k].w += g.w; if (g.i < map[k].from) map[k].from = g.i;
    });
    var prof = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.p - b.p; });
    var maxW = prof.reduce(function (m, x) { return Math.max(m, x.w); }, 0) || 1;
    // pockets: strongest bins, at least 4 bins apart, nearest first within each side
    function pockets(side) {
      var list = prof.filter(function (x) { return x.side === side && (side === 'short' ? x.p > price : x.p < price); }).sort(function (a, b) { return b.w - a.w; });
      var out = [];
      list.forEach(function (x) { if (out.length < 3 && !out.some(function (o) { return Math.abs(o.p - x.p) < bin * 4; })) out.push(x); });
      return out.sort(function (a, b) { return Math.abs(a.p - price) - Math.abs(b.p - price); });
    }
    return { segs: segs, prof: prof, bin: bin, maxW: maxW, maxSeg: maxSeg || 1, above: pockets('short'), below: pockets('long') };
  }
  // a wick that runs a confirmed swing high/low and closes back inside (a swing rejection); the quote feed
  // carries no order data, so this marks where stops could have been, not that they were hit
  function sweeps(B, sw, n, sec) {
    var out = [], lastH = null, lastL = null, si = 0;
    for (var i = 0; i < B.length; i++) {
      if (i && B[i].t - B[i - 1].t !== sec) lastH = lastL = null;
      while (si < sw.length && sw[si].i + n <= i) { var s = sw[si++]; if (s.type === 'H') lastH = { i: s.i, p: s.p, done: false }; else lastL = { i: s.i, p: s.p, done: false }; }
      var b = B[i];
      if (lastH && !lastH.done && b.h > lastH.p) { if (b.c < lastH.p) out.push({ i: i, from: lastH.i, p: lastH.p, ext: b.h, side: 'buy' }); lastH.done = true; }
      if (lastL && !lastL.done && b.l < lastL.p) { if (b.c > lastL.p) out.push({ i: i, from: lastL.i, p: lastL.p, ext: b.l, side: 'sell' }); lastL.done = true; }
    }
    return out.slice(-12);
  }
  function pools(B, sw, price) {
    var n = B.length, hi = new Array(n + 1), lo = new Array(n + 1), i;
    hi[n] = -Infinity; lo[n] = Infinity;
    for (i = n - 1; i >= 0; i--) { hi[i] = Math.max(hi[i + 1], B[i].h); lo[i] = Math.min(lo[i + 1], B[i].l); }
    var up = sw.filter(function (s) { return s.type === 'H' && s.p > price && hi[s.i + 1] < s.p; }).sort(function (a, b) { return a.p - b.p; }).slice(0, 3);
    var dn = sw.filter(function (s) { return s.type === 'L' && s.p < price && lo[s.i + 1] > s.p; }).sort(function (a, b) { return b.p - a.p; }).slice(0, 3);
    return { above: up, below: dn };
  }
  // trading sessions with daylight saving handled by the zone database: Asia = Tokyo cash session
  // 00:00–06:00 UTC (09:00–15:00 JST), which ends before Frankfurt and London open, so the Asia range
  // never takes in the London open; London and New York 08:00–17:00 local. Intraday charts up to 1H.
  function zoneFmt(tz) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch (e) { return null; } }
  var FMT_LON = zoneFmt('Europe/London'), FMT_NY = zoneFmt('America/New_York'), zoneCache = {}, zoneCount = 0;
  function zoneMin(fmt, key, sec) {
    var ck = key + sec; if (zoneCache[ck] != null) return zoneCache[ck];
    var v = -1; try { var t = fmt.format(new Date(sec * 1000)); v = +t.slice(0, 2) * 60 + +t.slice(3, 5); } catch (e) {}
    if (++zoneCount > 30000) { zoneCache = {}; zoneCount = 0; }
    return (zoneCache[ck] = v);
  }
  function sessions(B, sec) {
    if (sec > 3600) return null;
    var asia = [], lon = [], ny = [];
    for (var i = 0; i < B.length; i++) {
      var t = B[i].t, um = Math.floor(t / 60) % 1440;
      var a = um < 360;
      var lm = FMT_LON ? zoneMin(FMT_LON, 'L', t) : -1, nm = FMT_NY ? zoneMin(FMT_NY, 'N', t) : -1;
      asia.push(a); lon.push(lm >= 480 && lm < 1020); ny.push(nm >= 480 && nm < 1020);
    }
    const ranges = asiaRanges(B, sec, S.demo ? [] : S.bars['5m']);
    return { ...ranges, asia, lon, ny };
  }
  // Classic floor pivots. The period follows the chart like TradingView's "Auto" setting: daily pivots up
  // to 15m, weekly up to 4H and monthly on 1D, from complete UTC periods.
  function pivotsFromDaily(D, nowSec, tfSec) {
    if (!D.length) return null;
    const day = tradingDay(nowSec), wk = tradingWeek(nowSec);
    const today = new Date(nowSec * 1000);
    const monthStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1) / 1000;
    const prevMonthStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1) / 1000;
    const weekStart = (7 * wk - 3) * 86400;
    const previousDay = D.find(b => b.t === (day - 1) * 86400);
    const previousWeek = D.filter(b => b.t >= weekStart - 604800 && b.t < weekStart);
    const previousMonth = D.filter(b => b.t >= prevMonthStart && b.t < monthStart);
    const weekComplete = completePeriod(previousWeek, weekStart - 604800, weekStart, 86400);
    const monthComplete = completePeriod(previousMonth, prevMonthStart, monthStart, 86400);
    const mode = tfSec >= 86400 ? 'M' : tfSec > 900 ? 'W' : 'D';
    const out = {mode, dayStart:day * 86400, weekStart, start:mode === 'M' ? monthStart : mode === 'W' ? weekStart : day * 86400};
    if (previousDay) { out.PDH = previousDay.h; out.PDL = previousDay.l; }
    if (weekComplete) {
      out.PWH = Math.max(...previousWeek.map(b => b.h));
      out.PWL = Math.min(...previousWeek.map(b => b.l));
    }
    const src = mode === 'D' ? (previousDay ? [previousDay] : []) :
      mode === 'W' ? (weekComplete ? previousWeek : []) : (monthComplete ? previousMonth : []);
    if (src.length) {
      const H = Math.max(...src.map(b => b.h)), Lo = Math.min(...src.map(b => b.l));
      const P = (H + Lo + src.at(-1).c) / 3, r = H - Lo;
      Object.assign(out,{P,R1:2*P-Lo,S1:2*P-H,R2:P+r,S2:P-r,R3:H+2*(P-Lo),S3:Lo-2*(H-P)});
    }
    return out;
  }

  /* ================= setup analyzer: liquidity map, setups, lifecycle (pure) ================= */
  // Rule-based trade setups for BTC/USD built around liquidity, in two modes. Everything here is a pure
  // function of closed candles (no page state), so the same code runs in the page, in the tests and in the
  // replay runner. A setup is decided on the close of an execution candle from candles up to that close only.
  function saMode(id) {
    return id === 'intraday'
      ? { id: 'intraday', name: 'Intraday', ex: '15m', sec: 900, liq: '1H', lsec: 3600, bias: '4H', bsec: 14400, w: 2, lw: 3,
          pend: 4, hold: 24, minRR: 1.5, pd: true, pw: true, asia: true, or: false }
      : { id: 'scalp', name: 'Scalp', ex: '5m', sec: 300, liq: '15m', lsec: 900, bias: '1H', bsec: 3600, w: 2, lw: 2,
          pend: 3, hold: 12, minRR: 1.2, pd: true, pw: false, asia: true, or: true };
  }
  function saDefaults() {
    // BTC setup types start off until the viewer enables them.
    return { ver: 2, types: { A: false, B: false, C: false, D: false }, minGrade: 'B', entry: 'market', be: true, split: [50, 30, 20],
      maxSpread: 25, spread: 2, risk: 0.5, balance: 1000, contract: 1, lotStep: 0.00001, minLot: 0.00001, offset: 0, round: false,
      alerts: { scalp: false, intraday: false } };
  }
  var SA_TYPES = { A: 'Sweep Reversal', B: 'Break & Retest', C: 'HTF Zone Reclaim', D: 'FVG Retrace' };
  // session pools and their weight: equal highs/lows x3 > previous day/week > Asia and opening ranges > one swing
  var SA_TAGS = { PDH: 4, PDL: 4, PWH: 4, PWL: 4, 'Asia H': 2, 'Asia L': 2, 'London OR H': 2, 'London OR L': 2, 'NY OR H': 2, 'NY OR L': 2, 'Round': 1 };
  function saStr(p, now) {
    var s = p.touches >= 3 ? 5 : p.touches === 2 ? 3 : p.touches ? 1 : 0;
    p.tags.forEach(function (g) { if (!(g.end <= now)) s = Math.max(s, SA_TAGS[g.n] || 1); });
    return s;
  }
  function saStrong(p, now) {
    return p.touches >= 3 || p.tags.some(function (g) { return !(g.end <= now) && /^(PD|PW|Asia)/.test(g.n); });
  }
  function saPoolName(p, now) {
    var parts = p.tags.filter(function (g) { return !(g.end <= now); }).map(function (g) { return g.n; });
    if (p.touches >= 2) parts.unshift((p.kind === 'H' ? 'EQH×' : 'EQL×') + p.touches);
    if (!parts.length) parts.push((p.kind === 'H' ? 'Swing high ' : 'Swing low ') + p.tf);
    return parts.join(' · ');
  }
  // which sessions a moment falls in: Asia 00:00–06:00 UTC; London and New York 08:00–17:00 local,
  // their opening range the first hour (08:00–09:00 local), with daylight saving from the zone database
  function saSess(t) {
    var um = Math.floor(t / 60) % 1440, wd = new Date(t * 1000).getUTCDay();
    var lm = FMT_LON ? zoneMin(FMT_LON, 'L', t) : -1, nm = FMT_NY ? zoneMin(FMT_NY, 'N', t) : -1;
    return { asia: um < 360, lor: lm >= 480 && lm < 540, nor: nm >= 480 && nm < 540,
      lon: lm >= 480 && lm < 1020 && wd >= 1 && wd <= 5, ny: nm >= 480 && nm < 1020 && wd >= 1 && wd <= 5 };
  }
  function saSessName(t) { var s = saSess(t); return s.lon && s.ny ? 'London/NY' : s.ny ? 'New York' : s.lon ? 'London' : s.asia ? 'Asia' : 'Off-hours'; }
  // S/R zones of a timeframe as they stood when its candle j closed, from its last 300 candles (cached: closed
  // candles do not change; the fixed window keeps long replays linear)
  function saZonesAt(Z, j, cache, key) {
    if (j < 40) return [];
    key = key || Z[j].t + ':' + Z[j].c;
    if (cache && cache[key]) return cache[key];
    var Bz = Z.slice(Math.max(0, j - 299), j + 1), at = wilder(trueRange(Bz), 14), a = at[at.length - 1] || (Z[j].h - Z[j].l) || 1;
    var z = srZones(Bz, swings(Bz, 4), a, Z[j].c).map(function (q) { return { top: q.top, bot: q.bot, kind: q.kind, hits: q.hits }; });
    if (cache) {
      // bounded: the count is kept on the cache itself and checked only when an entry is added
      if ((cache.$n = (cache.$n || 0) + 1) > 4000) { Object.keys(cache).forEach(function (q) { delete cache[q]; }); cache.$n = 1; }
      cache[key] = z;
    }
    return z;
  }
  // the decimals of a lot step as written (0.025 -> 3, 0.25 -> 2, 1 -> 0), not from its logarithm (which turns
  // 0.025 into 2 decimals and shows 0.025 lots as 0.03)
  function saLotDec(st) {
    var m = /^(\d+)(?:\.(\d+))?(?:e-(\d+))?$/i.exec(String(+st));
    return m ? Math.min(8, (m[2] ? m[2].length : 0) + (m[3] ? +m[3] : 0)) : 2;
  }
  // lot size from the account risk; lots round down to the lot step, and are kept at the step's own precision so
  // the size shown, its risk and the order agree
  function saSize(entry, sl, set) {
    var dist = Math.abs(entry - sl), riskUsd = set.balance * set.risk / 100;
    var lots = dist > 0 && set.contract > 0 && set.lotStep > 0 ? Math.floor(riskUsd / (dist * set.contract) / set.lotStep + 1e-9) * set.lotStep : 0;
    lots = +lots.toFixed(saLotDec(set.lotStep));
    return { lots: lots, riskUsd: riskUsd, atRisk: lots * set.contract * dist, below: lots < set.minLot };
  }
  // grade: a checklist, not a probability. A >= 75, B 60-74, C below 60
  function saGrade(score) { return score >= 75 ? 'A' : score >= 60 ? 'B' : 'C'; }
  // The analyzer over a series of closed candles. inp: { m: saMode, B: execution candles, L: liquidity-timeframe
  // candles, X: bias-timeframe candles, H1/H4: zone timeframes, D: daily candles (UTC), set: settings,
  // frozen: decisions already made live (id -> record; their levels never change), live: { i, gate, spread },
  // zc: zone cache }. Returns the liquidity pools as they stand after the last candle, every setup published
  // (with its lifecycle) and every candidate rejected (with the reason).
  function saRun(inp) {
    var m = inp.m, B = inp.B, set = inp.set, n = B.length, sec = m.sec, sp = set.spread, frozen = inp.frozen || {}, live = inp.live || {};
    var out = { pools: [], setups: [], rejected: [], atr: null, n: n, mode: m.id };
    if (n < 40) return out;
    var contiguousStart = 0;
    var atr = wilder(trueRange(B), 14), exSw = swings(B, m.w, sec);
    structure(B, exSw, m.w, sec);
    var L = inp.L || [], lSw = L.length > 2 * m.lw + 1 ? swings(L, m.lw, m.lsec) : [];
    var X = inp.X || [], xSw = X.length > 9 ? swings(X, 3, m.bsec) : [], xe = ema(X.map(function (b) { return b.c; }), 50);
    if (xSw.length) structure(X, xSw, 3, m.bsec);
    var Z = [['1H', inp.H1 || []], ['4H', inp.H4 || []]], D = inp.D || [], zc = inp.zc || {};
    var pools = [], watches = [], busy = { 1: -1, '-1': -1 }, cool = { 1: -1, '-1': -1 }, pid = 0, tried = {};
    out.liveI = live.i;
    var lp = 0, xp = 0, xj = -1, lastX = 0, exN = 0, exAdd = 0, zj = [-1, -1], xH = null, xL = null, runs = {}, broken = {}, disp = {}, lastTd = null, lastWk = null;
    var tpCfg = { pend: m.pend, hold: m.hold, be: set.be, split: set.split };
    // pools ------------------------------------------------------------------------------------------------
    function addPool(kind, price, t, tf, span, tol, touch, tag, i) {
      for (var k = 0; k < pools.length; k++) {
        var q = pools[k];
        if (q.kind !== kind || q.state !== 'ACTIVE' || q.beyond || Math.abs(q.price - price) > tol) continue;
        if (touch) {
          var fresh = q.tt.every(function (u) { return Math.abs(u - t) >= span; });
          if (fresh) { q.touches++; q.tt.push(t); }
          if (span > q.span) { q.tf = tf; q.span = span; }
        }
        if (tag) q.tags.push(tag);
        if (kind === 'H' ? price > q.price : price < q.price) q.price = price;
        q.lo = Math.min(q.lo, price - tol / 2); q.hi = Math.max(q.hi, price + tol / 2);
        return q;
      }
      var p = { id: kind + Math.round(price * 100) + '-' + t, kind: kind, price: price, lo: price - tol / 2, hi: price + tol / 2, t: t, tf: tf, span: span,
        touches: touch ? 1 : 0, tt: touch ? [t] : [], tags: tag ? [tag] : [], state: 'ACTIVE', beyond: 0, st: null, avail: i, n: ++pid };
      pools.push(p);
      return p;
    }
    // a session range starts at the window's opening candle (ws = the window's start); one or two missing
    // opening candles still give the range, but a run never starts later than that (no partial ranges). The
    // candle before the first one walked (B[0]) is folded in when it belongs to the same window.
    function sessionRun(key, on, ws, b, i, tol, kindNames, end) {
      var r = runs[key];
      if (on) {
        if (!r) {
          var q = B[i - 1], s0 = q && q.t >= ws ? q : b;   // B[0] is never walked: it can open the run
          if (s0.t - ws >= 2 * sec) return;
          r = runs[key] = { hi: Math.max(b.h, s0.h), lo: Math.min(b.l, s0.l), t: s0.t };
        } else { r.hi = Math.max(r.hi, b.h); r.lo = Math.min(r.lo, b.l); }
        return;
      }
      if (!r) return;
      delete runs[key];
      addPool('H', r.hi, r.t, m.ex, sec, tol, false, { n: kindNames[0], end: end }, i);
      addPool('L', r.lo, r.t, m.ex, sec, tol, false, { n: kindNames[1], end: end }, i);
    }
    // context as it stood when execution candle i closed -----------------------------------------------------
    // zone cache keys carry a fingerprint of every candle up to j, so a corrected 1H/4H candle is never served stale
    var zph = Z.map(function (x) {
      var ph = [], h = 0;
      x[1].forEach(function (b, k) { h = (Math.imul(h, 31) + (b.t | 0) + Math.round(b.h * 100) * 3 + Math.round(b.l * 100) * 5 + Math.round(b.c * 100) * 7 + Math.round(b.o * 100) * 11) | 0; ph[k] = h >>> 0; });
      return ph;
    });
    function zonesNow(k) {
      var z = Z[k][1], j = zj[k], c = zc[Z[k][0]] || (zc[Z[k][0]] = {});
      return j >= 0 ? saZonesAt(z, j, c, z[j].t + ':' + zph[k][j]) : [];
    }
    function biasNow(d) {
      if (xj < 3 || !xH || !xL || xe[xj] == null || xe[xj - 3] == null) return false;
      var slope = xe[xj] - xe[xj - 3];
      return d > 0 ? xH.lab === 'HH' && xL.lab === 'HL' && slope > 0 : xH.lab === 'LH' && xL.lab === 'LL' && slope < 0;
    }
    // exSw[0 .. exN-1] are the execution swings confirmed before candle i
    function lastSwing(type, i, lab) {
      for (var k = exN - 1; k >= 0; k--) { var s = exSw[k]; if (s.type === type && (!lab || s.lab === lab)) return s; }
      return null;
    }
    // targets: TP1 the nearest opposing pool or internal swing that pays at least 1R; TP2 the next pool; TP3 a
    // higher-timeframe pool; anything missing becomes an R multiple
    function targets(d, entry, R, i, tol, now) {
      var opp = pools.filter(function (p) { return p.state === 'ACTIVE' && p.avail <= i && p.kind === (d > 0 ? 'H' : 'L') && (p.price - entry) * d > 0; })
        .sort(function (a, b) { return (a.price - b.price) * d; });
      var cand = opp.map(function (p) { return { p: p.price, nm: (d > 0 ? 'BSL · ' : 'SSL · ') + saPoolName(p, now), pool: p }; });
      // internal swings still intact (no candle has traded through them since)
      for (var q = exN - 1, seen = 0; q >= 0 && seen < 40; q--) {
        var s = exSw[q]; if (s.type !== (d > 0 ? 'H' : 'L')) continue;
        seen++; if ((s.p - entry) * d <= 0) continue;
        var intact = true; for (var u = s.i + 1; u <= i && intact; u++) if ((d > 0 ? B[u].h >= s.p : B[u].l <= s.p)) intact = false;
        if (intact) cand.push({ p: s.p, nm: d > 0 ? 'Swing high' : 'Swing low' });
      }
      cand.sort(function (a, b) { return (a.p - b.p) * d; });
      var t1 = cand.find(function (c) { return (c.p - entry) * d >= R; }), tps = [], nm = [];
      if (t1) {
        tps.push(t1.p); nm.push(t1.nm);
        // the next target must be a real step further (a pool a few cents away is the same liquidity)
        var gap = Math.max(tol, 0.25 * R);
        var t2 = cand.find(function (c) { return c.pool && (c.p - t1.p) * d > gap; });
        if (t2) {
          tps.push(t2.p); nm.push(t2.nm);
          var t3 = cand.find(function (c) { return c.pool && (c.p - t2.p) * d > gap && (c.pool.span > sec || c.pool.tags.length); });
          if (t3) { tps.push(t3.p); nm.push(t3.nm); }
        }
      }
      // R multiples beyond the last target (the first one past it by more than the tolerance)
      while (tps.length < 3) {
        var r = tps.length ? Math.max(1, Math.floor(((tps[tps.length - 1] - entry) * d + Math.max(tol, 0.25 * R)) / R) + 1) : 1;
        tps.push(entry + d * r * R); nm.push('R-target ' + r + 'R');
      }
      return { tps: tps, nm: nm };
    }
    // one candidate -> published setup or rejection --------------------------------------------------------------
    function make(k, d, i, ref) {
      var b = B[i], a = atr[i], buf = Math.max(0.10, 0.05 * a, 2 * sp), tol = Math.max(0.15, 0.10 * a), now = b.t + sec;
      var id = m.id[0] + k + (d > 0 ? 'L' : 'S') + b.t, fr = frozen[id];
      if (tried[id]) return null;   // one decision per type, direction and candle
      // one setup per direction and 3 candles' rest after a stop; a setup already in the journal stands regardless
      if ((!fr || fr.rej) && (busy[d] >= i || cool[d] >= i)) return null;
      tried[id] = 1;
      var lim = ref.limit != null ? ref.limit : set.entry === 'limit' && k === 'A' ? (B[ref.S].h + B[ref.S].l) / 2 + d * sp / 2
        : set.entry === 'limit' && k === 'B' ? (d > 0 ? ref.L.top : ref.L.bot) + d * sp / 2 : null;
      var entry = lim != null ? lim : b.c + d * sp / 2, sl = ref.x - d * buf, R = (entry - sl) * d;
      if (!(R > 0) && !fr) { out.rejected.push({ id: id, mode: m.id, type: k, d: d, tf: m.ex, i: i, t: now, sig: b.t, entry: entry, sl: sl, why: 'Stop on the wrong side' }); return null; }
      var tg = targets(d, entry, Math.max(R, 1e-9), i, tol, now);
      var st = { id: id, mode: m.id, type: k, d: d, tf: m.ex, i: i, t: now, sig: b.t, entry: entry, sl: sl, tps: tg.tps, tpn: tg.nm, limit: lim != null,
        sp: sp, from: ref.S, fromT: ref.S != null ? B[ref.S].t : null, via: ref.via, sess: saSessName(b.t), conflict: busy[-d] >= i, rr: [], exp: k === 'D' };
      if (fr) {
        if (fr.rej) { out.rejected.push(Object.assign({}, st, { why: fr.rej, frozen: true })); return null; }
        ['entry', 'sl', 'tps', 'tpn', 'limit', 'sp', 'score', 'grade', 'checks', 'cfg'].forEach(function (f) { if (fr[f] != null) st[f] = fr[f]; });
        R = (st.entry - st.sl) * d;
      }
      if (!fr && contiguousStart && i - contiguousStart < 39) return null;
      if (!fr && live.i === i && live.defer) return null;   // the newest candle waits for the first live quote
      st.rr = st.tps.map(function (p) { return (p - st.entry) * d / R; });
      if (!fr || fr.checks == null) {
        var sig = B[i], disp = Math.max(Math.abs(sig.c - sig.o), ref.body || 0) >= a, ses = saSess(b.t), lo = Math.min(st.entry, st.sl), hi = Math.max(st.entry, st.sl);
        var zone = [0, 1].some(function (q) { return zonesNow(q).some(function (z) { return z.bot <= hi && z.top >= lo; }); });
        var avg = 0, cnt = 0; for (var q = Math.max(0, i - 99); q <= i; q++) if (atr[q] != null) { avg += atr[q]; cnt++; }
        var reg = cnt ? a / (avg / cnt) : 1;
        st.checks = [
          ['HTF bias (' + m.bias + ' structure + EMA 50)', 20, biasNow(d)],
          ['Strong pool (EQ×3, PDH/PDL, PWH/PWL, Asia)', 15, !!ref.strong],
          ['Displacement (body ≥ 1× ATR)', 15, disp],
          ['R:R to TP1 ≥ 2', 15, st.rr[0] >= 2],
          ['London or New York session', 10, ses.lon || ses.ny],
          ['Entry/SL area on a 1H/4H zone', 10, zone],
          ['Spread ≤ 20% of SL distance', 10, (live.i === i && live.spread != null ? live.spread : st.sp) <= 0.2 * R],
          ['Volatility normal', 5, reg >= 0.75 && reg <= 1.5]
        ];
        st.score = st.checks.reduce(function (s, c) { return s + (c[2] ? c[1] : 0); }, 0);
        st.grade = saGrade(st.score);
      }
      var why = fr ? null
        : !(R > 0) ? 'Stop on the wrong side' : R < 0.3 * a ? 'SL too tight (' + (R / a).toFixed(2) + '× ATR)' : R > 2 * a ? 'SL too wide (' + (R / a).toFixed(2) + '× ATR)'
        : st.rr[0] < m.minRR ? 'Low R:R (' + st.rr[0].toFixed(2) + ' < ' + m.minRR + ')'
        : live.i === i && live.gate ? live.gate
        : live.i === i && spreadState(live.spread,set.maxSpread) === 'above' ? 'Spread ' + money + live.spread.toFixed(2) + ' above limit'
        : 'ABC'.indexOf(st.grade) > 'ABC'.indexOf(set.minGrade) ? 'Grade ' + st.grade + ' (below ' + set.minGrade + ')' : null;
      if (why) { st.why = why; st.liveRej = live.i === i && (why === live.gate || /^Spread/.test(why)); out.rejected.push(st); return null; }
      // the rules a setup is published with stay with it (a later settings change does not re-run its trade)
      if (!st.cfg) st.cfg = { pend: tpCfg.pend, hold: tpCfg.hold, be: tpCfg.be, split: tpCfg.split.slice() };
      var tr = fr && fr.done && Array.isArray(fr.ev) ? saFinal(fr) : saTrack(st, B, sec, tpCfg);
      st.status = tr.status; st.ev = tr.ev; st.R = tr.R; st.openR = tr.open; st.fill = tr.fillI; st.exitI = tr.exitI; st.amb = tr.amb; st.gap = tr.gap; st.done = tr.done;
      st.tp1 = tr.ev.some(function (e) { return e.k === 'TP_HIT'; });
      busy[d] = tr.exitI == null ? Infinity : tr.exitI;
      if (tr.status === 'SL') cool[d] = tr.exitI + 3;
      out.setups.push(st);
      return st;
    }
    // a trade the journal already closed is final: its outcome is kept, only its exit candle is found again
    function saFinal(fr) {
      var ex = null; fr.ev.forEach(function (e) { if (/SL_HIT|BE|TP_HIT|TIMEOUT|EXPIRED|INVALIDATED/.test(e.k)) ex = e.t; });
      var k = ex == null ? n - 1 : bsearch(B, ex - sec);
      return { status: fr.status, ev: fr.ev.slice(), R: fr.R || 0, open: 0, fillI: fr.fill ? 0 : null, exitI: k, amb: !!fr.amb, gap: !!fr.gap, done: true };
    }
    // walk the closed execution candles -------------------------------------------------------------------------
    for (var i = 1; i < n; i++) {
      if (B[i].t !== B[i-1].t + sec) {
        contiguousStart = i;
        watches = []; pools = []; runs = {}; disp = {}; broken = {};
      }
      var b = B[i], pb = B[i - 1], a = atr[i], T0 = b.t, T1 = b.t + sec;
      var buf = Math.max(0.10, 0.05 * (a || 0), 2 * sp), tol = Math.max(0.15, 0.10 * (a || 0));
      while (exN < exSw.length && exSw[exN].i + m.w < i) exN++;
      // context candles closed by now
      while (xp < X.length && X[xp].t + m.bsec <= T1) xp++;
      xj = xp - 1;
      while (lastX < xSw.length && xSw[lastX].i + 3 <= xj) { var xs = xSw[lastX++]; if (xs.type === 'H') xH = xs; else xL = xs; }
      for (var zk = 0; zk < 2; zk++) { var zz = Z[zk][1], zs = zk ? 14400 : 3600; while (zj[zk] + 1 < zz.length && zz[zj[zk] + 1].t + zs <= T1) zj[zk]++; }
      // a new trading day/week: yesterday's session pools end, the previous day/week levels arrive
      var td = tradingDay(T0), wk = tradingWeek(T0);
      if (td !== lastTd) {
        pools = pools.filter(function (p) {
          p.tags = p.tags.filter(function (g) { return !(g.end <= T0); });
          if (p.state !== 'ACTIVE' && p.st != null && tradingDay(p.st) < td) return false;   // swept/taken: shown until the session ends
          if (p.t < T0 - 2000 * sec) return false;   // liquidity older than 2000 candles is retired (keeps long replays fast)
          return p.touches > 0 || p.tags.length;
        });
        if (m.pd && D.length) {
          var kd = bsearch(D, td * 86400 - 1);
          if (D[kd]?.t === (td - 1) * 86400) { addPool('H', D[kd].h, D[kd].t, '1D', 86400, tol, false, { n: 'PDH', end: (td + 1) * 86400 }, i); addPool('L', D[kd].l, D[kd].t, '1D', 86400, tol, false, { n: 'PDL', end: (td + 1) * 86400 }, i); }
        }
        if (m.pw && D.length && wk !== lastWk) {
          var pw = D.filter(function (x) { return tradingWeek(x.t) === wk - 1; });
          if (completePeriod(pw, (7 * (wk - 1) - 3) * 86400, (7 * wk - 3) * 86400, 86400)) {
            var we = (7 * wk + 4) * 86400;
            addPool('H', Math.max.apply(null, pw.map(function (x) { return x.h; })), pw[0].t, '1W', 604800, tol, false, { n: 'PWH', end: we }, i);
            addPool('L', Math.min.apply(null, pw.map(function (x) { return x.l; })), pw[0].t, '1W', 604800, tol, false, { n: 'PWL', end: we }, i);
          }
        }
        if (set.round && a) {
          var step = 100, r0 = Math.floor(b.c / step) * step;
          for (var rr = -2; rr <= 3; rr++) { var lv = r0 + rr * step; addPool(lv > b.c ? 'H' : 'L', lv, T0, m.ex, sec, tol, false, { n: 'Round', end: (td + 1) * 86400 }, i); }
        }
        lastTd = td; lastWk = wk;
      }
      // session ranges that finished at this candle's open
      var ss = saSess(T0), dayEnd = (td + 1) * 86400;
      var um = Math.floor(T0 / 60) % 1440, lm = FMT_LON ? zoneMin(FMT_LON, 'L', T0) : -1, nm = FMT_NY ? zoneMin(FMT_NY, 'N', T0) : -1;
      if (m.asia) sessionRun('asia', ss.asia, T0 - um * 60, b, i, tol, ['Asia H', 'Asia L'], dayEnd);
      if (m.or) { sessionRun('lor', ss.lor, T0 - (lm - 480) * 60, b, i, tol, ['London OR H', 'London OR L'], dayEnd); sessionRun('nor', ss.nor, T0 - (nm - 480) * 60, b, i, tol, ['NY OR H', 'NY OR L'], dayEnd); }
      if (a == null || i < 20) { addConfirmed(i, tol); stepPools(b, buf, T1); continue; }
      // 1) candidates waiting for a confirmation or a retest
      var retests = [];
      watches = watches.filter(function (w) {
        if (w.k === 'A') {
          var S = B[w.s], x = w.d > 0 ? S.l : S.h;
          if ((b.c - (x - w.d * buf)) * w.d < 0) return false;
          var conf = w.d > 0 ? b.c > S.h || (w.lh != null && b.c > w.lh) : b.c < S.l || (w.lh != null && b.c < w.lh);
          if (conf) { disp[i] = { d: w.d, x: x, strong: w.strong, S: w.s }; make('A', w.d, i, { S: w.s, x: x, strong: w.strong, via: w.via, body: 0 }); return false; }
          return i - w.s < 3;
        }
        var Lv = w.L;
        if (w.d > 0 ? b.c < Lv.bot - buf : b.c > Lv.top + buf) return false;
        var re = w.d > 0 ? b.l <= Lv.top + buf / 2 && b.c > Lv.top : b.h >= Lv.bot - buf / 2 && b.c < Lv.bot;
        if (re) { retests.push(w); return false; }
        return i - w.s < 6;
      });
      retests.sort(function (x, y) { return (y.L.strong ? 1 : 0) - (x.L.strong ? 1 : 0) || (x.d > 0 ? y.L.top - x.L.top : x.L.bot - y.L.bot); }).forEach(function (w) {
        var Lv = w.L;
        make('B', w.d, i, { S: w.s, L: Lv, x: w.d > 0 ? Math.min(b.l, Lv.bot) : Math.max(b.h, Lv.top), strong: Lv.strong, via: Lv.name, body: Math.abs(B[w.s].c - B[w.s].o) });
      });
      // experimental D: the candle after a sweep confirmation or a break leaves a fair value gap; a limit at its middle
      var dp = disp[i - 1];
      if (set.types.D && dp && i >= 2) {
        var g0 = B[i - 2], gap = !contiguous(B,i,2,sec) ? null : dp.d > 0 ? (b.l > g0.h ? [g0.h, b.l] : null) : (b.h < g0.l ? [b.h, g0.l] : null);
        if (gap) make('D', dp.d, i, { limit: (gap[0] + gap[1]) / 2 + dp.d * sp / 2, x: dp.x, strong: dp.strong, S: dp.S, via: 'FVG ' + gap[0].toFixed(2) + '–' + gap[1].toFixed(2), body: Math.abs(B[i - 1].c - B[i - 1].o) });
      }
      [1, -1].forEach(function (d) {
        // 2) A: a candle that runs an active pool by the buffer and closes back inside
        if (set.types.A) {
          var best = null;
          pools.forEach(function (p) {
            if (p.state !== 'ACTIVE' || p.avail > i || p.kind !== (d > 0 ? 'L' : 'H')) return;
            var ok = d > 0 ? b.l <= p.price - buf && b.c > p.price && pb.c > p.price : b.h >= p.price + buf && b.c < p.price && pb.c < p.price;
            if (ok && (!best || saStr(p, T0) > saStr(best, T0))) best = p;
          });
          if (best) {
            var lh = lastSwing(d > 0 ? 'H' : 'L', i, d > 0 ? 'LH' : 'HL');
            watches = watches.filter(function (w) { return !(w.k === 'A' && w.d === d); });   // the newest sweep is the one that counts
            watches.push({ k: 'A', d: d, s: i, lh: lh ? lh.p : null, strong: saStrong(best, T0), via: (d > 0 ? 'SSL · ' : 'BSL · ') + saPoolName(best, T0) + ' ' + best.price.toFixed(2) });
          }
        }
        // 3) B: a close through an untouched pool or a 1H/4H zone, with displacement or two closes
        if (set.types.B) {
          var levels = pools.filter(function (p) { return p.state === 'ACTIVE' && p.beyond <= 1 && p.avail <= i && p.kind === (d > 0 ? 'H' : 'L'); })
            .map(function (p) { return { top: p.hi, bot: p.lo, strong: saStrong(p, T0), name: (d > 0 ? 'BSL · ' : 'SSL · ') + saPoolName(p, T0) + ' ' + p.price.toFixed(2), pool: p, key: p.id }; });
          [0, 1].forEach(function (q) { zonesNow(q).forEach(function (z) { if (z.kind === (d > 0 ? 'R' : 'S')) levels.push({ top: z.top, bot: z.bot, strong: z.hits >= 3, name: Z[q][0] + (d > 0 ? ' resistance ' : ' support ') + ((z.top + z.bot) / 2).toFixed(2), key: Z[q][0] + z.top.toFixed(2) }); }); });
          levels.forEach(function (Lv) {
            if (broken[Lv.key]) return;
            var edge = d > 0 ? Lv.top + buf : Lv.bot - buf, beyond = (b.c - edge) * d > 0, prev = (pb.c - edge) * d > 0;
            if (beyond && (prev || (Math.abs(b.c - b.o) >= 0.8 * a && (b.c - b.o) * d > 0))) {
              watches.push({ k: 'B', d: d, s: i, L: Lv }); broken[Lv.key] = 1;
              disp[i] = { d: d, x: d > 0 ? Lv.bot : Lv.top, strong: Lv.strong, S: i };
            }
          });
        }
        // 4) C: a close back above (below) a 1H/4H support (resistance) zone after trading into it
        if (set.types.C) {
          [0, 1].forEach(function (q) {
            zonesNow(q).forEach(function (z) {
              if (z.kind !== (d > 0 ? 'S' : 'R')) return;
              var ok = d > 0 ? pb.c <= z.top && pb.c >= z.bot - buf && Math.min(b.l, pb.l) <= z.top && b.c > z.top + buf && b.c > b.o
                : pb.c >= z.bot && pb.c <= z.top + buf && Math.max(b.h, pb.h) >= z.bot && b.c < z.bot - buf && b.c < b.o;
              if (ok) make('C', d, i, { x: d > 0 ? z.bot : z.top, strong: z.hits >= 3, via: Z[q][0] + (d > 0 ? ' support ' : ' resistance ') + z.bot.toFixed(2) + '–' + z.top.toFixed(2), body: 0 });
            });
          });
        }
      });
      stepPools(b, buf, T1);
      addConfirmed(i, tol);
    }
    // pool states after candle b: swept (traded through by the buffer, closed back), taken (two closes beyond)
    function stepPools(b, buf, T1) {
      pools.forEach(function (p) {
        if (p.state === 'TAKEN') return;
        var thru = p.kind === 'H' ? b.h >= p.price + buf : b.l <= p.price - buf, close = p.kind === 'H' ? b.c > p.price : b.c < p.price;
        if (close) { p.beyond++; if (p.beyond >= 2) { p.state = 'TAKEN'; p.st = T1; } }
        else if (thru && p.state === 'ACTIVE') { p.state = 'SWEPT'; p.st = T1; }
      });
    }
    // swings confirmed by the close of execution candle i (and liquidity-timeframe swings closed by then)
    function addConfirmed(i, tol) {
      while (exAdd < exSw.length && exSw[exAdd].i + m.w <= i) { var es = exSw[exAdd++]; if (es.i + m.w === i) addPool(es.type, es.p, B[es.i].t, m.ex, sec, tol, true, null, i + 1); }
      var T1 = B[i].t + sec;
      while (lp < lSw.length && lSw[lp].i + m.lw < L.length && L[lSw[lp].i + m.lw].t + m.lsec <= T1) {
        var s = lSw[lp++]; addPool(s.type, s.p, L[s.i].t, m.liq, m.lsec, tol, true, null, i + 1);
      }
    }
    out.atr = atr[n - 1];
    var endT = B[n - 1].t + sec;
    out.pools = pools.map(function (p) {
      return { id: p.id, kind: p.kind, side: p.kind === 'H' ? 'BSL' : 'SSL', price: p.price, lo: p.lo, hi: p.hi, t: p.t, tf: p.tf, touches: p.touches,
        name: saPoolName(p, endT), str: saStr(p, endT), strong: saStrong(p, endT), state: p.state, st: p.st };
    });
    return out;
  }

  function indicators(B, sec) {
    var c = B.map(function (b) { return b.c; });
    var e12 = ema(c, 12), e26 = ema(c, 26), m = c.map(function (_, i) { return e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null; });
    var sig = ema(m, 9);
    return {
      ema20: ema(c, 20), ema50: ema(c, 50), ema200: ema(c, 200), bb: bollinger(c, 20, 2), rsi: rsi(c, 14),
      macd: m, sig: sig, hist: m.map(function (v, i) { return v != null && sig[i] != null ? v - sig[i] : null; }),
      atr: wilder(trueRange(B), 14), vwap: vwap(B, sec), vwapA: (sec < 3600 ? 'D' : sec < 86400 ? 'W' : 'M'),
      st: supertrend(B, 10, 3), stoch: stoch(B, 14, 3, 3), adx: adx(B, 14), cci: cci(B, 20), wr: williams(B, 14)
    };
  }
  function rate(B, I) {
    var n = B.length - 1, c = B[n].c, list = [];
    function add(g, name, val, s) { list.push({ g: g, name: name, val: val, s: s }); }
    function ma(name, v) { if (v != null) add('ma', name, v, c > v ? 1 : c < v ? -1 : 0); }
    ma('EMA 20', I.ema20[n]); ma('EMA 50', I.ema50[n]); ma('EMA 200', I.ema200[n]); ma('VWAP (' + I.vwapA + (I.vwap.partial ? ', partial' : '') + ')', I.vwap[n]);
    if (I.ema20[n] != null && I.ema50[n] != null) add('ma', 'EMA 20 vs 50', null, I.ema20[n] > I.ema50[n] ? 1 : I.ema20[n] < I.ema50[n] ? -1 : 0);
    if (I.st.dir[n]) add('ma', 'Supertrend', I.st.val[n], I.st.dir[n]);
    var r = I.rsi[n], rp = I.rsi[n - 1];
    if (r != null) add('osc', 'RSI 14', r, r < 30 && r > rp ? 1 : r > 70 && r < rp ? -1 : 0);
    var k = I.stoch.k[n], d = I.stoch.d[n];
    if (k != null && d != null) add('osc', 'Stoch 14,3,3', k, k < 20 && k > d ? 1 : k > 80 && k < d ? -1 : 0);
    if (I.macd[n] != null && I.sig[n] != null) add('osc', 'MACD 12,26,9', I.hist[n], I.macd[n] > I.sig[n] ? 1 : I.macd[n] < I.sig[n] ? -1 : 0);
    var a = I.adx.adx[n];
    if (a != null) add('osc', 'ADX 14', a, a > 20 ? (I.adx.pdi[n] > I.adx.mdi[n] ? 1 : I.adx.pdi[n] < I.adx.mdi[n] ? -1 : 0) : 0);
    var cc = I.cci[n], cp = I.cci[n - 1];
    if (cc != null) add('osc', 'CCI 20', cc, cc < -100 && cc > cp ? 1 : cc > 100 && cc < cp ? -1 : 0);
    if (n >= 11) { var mo = c - B[n - 10].c, mp = B[n - 1].c - B[n - 11].c; add('osc', 'Momentum 10', mo, mo > mp ? 1 : mo < mp ? -1 : 0); }
    var w = I.wr[n], wp = I.wr[n - 1];
    if (w != null && wp != null) add('osc', 'Williams %R 14', w, w < -80 && w > wp ? 1 : w > -20 && w < wp ? -1 : 0);
    // as TradingView's Technical Ratings: average each group (moving averages, oscillators), then average the two
    var b = 0, s = 0; list.forEach(function (x) { if (x.s > 0) b++; else if (x.s < 0) s++; });
    function grp(g) { var xs = list.filter(function (x) { return x.g === g; }); return xs.length ? xs.reduce(function (t, x) { return t + x.s; }, 0) / xs.length : null; }
    var gm = grp('ma'), go = grp('osc'), parts = [gm, go].filter(function (v) { return v != null; });
    var score = parts.length ? parts.reduce(function (t, v) { return t + v; }, 0) / parts.length : 0;
    var missing = I.ema200[n] == null ? ['EMA 200 (needs 200 bars)'] : [];
    return { list: list, buy: b, sell: s, neutral: list.length - b - s, score: score, ma: gm, osc: go, missing: missing, label: verdict(score) };
  }
  function verdict(x) { return x >= 0.5 ? 'Strong Buy' : x >= 0.1 ? 'Buy' : x <= -0.5 ? 'Strong Sell' : x <= -0.1 ? 'Sell' : 'Neutral'; }

  const shapeCache = new Map();
  function analyze() {
    var B = S.bars[S.tf]; if (!B || B.length < 30) return null;
    var sec = TF[S.tf].sec, I = indicators(B, sec), n = B.length - 1, price = B[n].c;
    var atr = I.atr[n] || (B[n].h - B[n].l) || 1, sn = sec >= 86400 ? 3 : 4;
    // structure is read from closed candles only: while the market is open the forming bar is left out, so a
    // swing, break, sweep, order block or gap cannot appear and vanish inside one candle. Indicators and the
    // rating still include the forming bar, which is shown as "live bar".
    var Bc = saBars(S.tf), forming = Bc.length !== B.length;
    const zone = zoneInputs(Bc,I.atr);
    var sw = swings(Bc, sn, sec), st = structure(Bc, sw, sn, sec);
    var A = {
      B: B, I: I, price: price, atr: atr, forming: forming, sw: sw, ms: st, sr: zone ? srZones(Bc, sw, zone.atr, zone.price) : [], ob: orderBlocks(Bc, I.atr, sec), fvg: fvgs(Bc, I.atr, sec),
      eq: zone ? equalLevels(Bc, sw, zone.atr) : [], fib: fib(B), liq: liqModel(Bc, price, sw), piv: pivotsFromDaily(saBars('1D'), (S.src === 'snapshot' ? S.snapAt : Date.now()) / 1000, sec), rating: rate(B, I)
    };
    const shapeKey = [S.rev[S.tf], Bc.length, Bc.at(-1)?.t].join(':');
    let cached = shapeCache.get(S.tf);
    if (cached?.key !== shapeKey) {
      cached = {key:shapeKey, ...closedChartShapes(B,sw,I.atr,sec)};
      shapeCache.set(S.tf,cached);
    }
    A.pat = cached.patterns;
    A.tl = cached.lines;
    A.patternCount = cached.count;
    A.nc = Bc.length;
    A.regime = marketRegime(Bc,I.atr);
    A.swp = sweeps(Bc, sw, sn, sec);
    A.swl = swingMarks(sw);
    // major structure: the same break and sweep rules on swings three times as wide (12 candles each side, 9 on 1D).
    // structure() follows only the latest swing, so an older major high or low (a day's low, the start of the leg) is
    // forgotten once a newer swing forms; these keep it, and the chart marks a close or a wick through it.
    var snM = sn * 3, swM = swings(Bc, snM, sec);
    A.msM = structure(Bc, swM, snM, sec); A.swp = mergeSweeps(A.swp, sweeps(Bc, swM, snM, sec));

    A.sess = sessions(B, sec);
    A.pools = pools(Bc, sw, price);
    A.vp = visibleProfile(B);
    A.conf = overlapZones(['15m', '1H', '4H'].map(zonesFor).filter(Boolean), price);
    return A;
  }
  // S/R zones of one timeframe from its closed candles, cached until that series changes
  var zoneCache2 = {};
  function zonesFor(k) {
    var B = S.bars[k]; if (!B || B.length < 60) return null;
    var Bc = saBars(k), L = Bc.at(-1); if (!L) return null;
    var key = [Bc.length, L.t, L.o, L.h, L.l, L.c, S.rev[k] || 0].join(':');
    if (zoneCache2[k] && zoneCache2[k].key === key) return zoneCache2[k].z;
    const {atr} = zoneInputs(Bc,wilder(trueRange(Bc),14));
    var z = srZones(Bc, swings(Bc, TF[k].sec >= 86400 ? 3 : 4, TF[k].sec), atr, L.c).map(function (q) { return { top: q.top, bot: q.bot, mid: q.mid, hits: q.hits, tf: k }; });
    zoneCache2[k] = { key: key, z: z };
    return z;
  }
  function visibleProfile(B) {
    var r = chart && chart.timeScale().getVisibleLogicalRange();
    var from = r ? r.from : B.length - 150, to = r ? r.to : B.length - 1;
    return volProfile(B, Math.max(0, from), Math.min(B.length - 1, to), 56);
  }

  /* ================= chart ================= */
  var chart = LightweightCharts.createChart($('chart'), {
    autoSize: true,
    layout: { background: { type: 'solid', color: C.chart }, textColor: C.sub, fontSize: 11, fontFamily: MONO, attributionLogo: false,
      panes: { separatorColor: C.line, separatorHoverColor: rgba(C.gold, 0.25), enableResize: true } },
    grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal,
      vertLine: { color: rgba(C.sub, 0.4), style: 3, labelBackgroundColor: C.raise }, horzLine: { color: rgba(C.sub, 0.4), style: 3, labelBackgroundColor: C.raise } },
    rightPriceScale: { borderColor: C.line, scaleMargins: { top: 0.08, bottom: 0.14 } },
    timeScale: { borderColor: C.line, timeVisible: true, secondsVisible: false, rightOffset: 14, barSpacing: 8,
      tickMarkFormatter: function (t, type) { return axisTime(t, type); } },
    localization: { priceFormatter: function (p) { return p.toFixed(2); }, timeFormatter: function (t) { return crossTime(t); } }
  });
  var candle = chart.addSeries(LightweightCharts.CandlestickSeries, {
    upColor: C.up, downColor: C.down, wickUpColor: C.up, wickDownColor: C.down, borderVisible: false,
    priceLineColor: C.gold, priceFormat: { type: 'price', precision: 2, minMove: 0.01 }
  });
  function line(color, width, pane, style) {
    return chart.addSeries(LightweightCharts.LineSeries, { color: color, lineWidth: width || 1, lineStyle: style || 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane || 0);
  }
  var L = {
    ema20: line(C.ema20, 1), ema50: line(C.ema50, 1), ema200: line(C.ema200, 2), vwap: line(C.vwap, 1, 0, 2),
    bbU: line(rgba(C.sub, 0.55), 1), bbM: line(rgba(C.sub, 0.35), 1, 0, 2), bbL: line(rgba(C.sub, 0.55), 1), st: line(C.up, 2)
  };
  var vol = null, osc = {};

  // series keys stay in UTC; the axis and crosshair format each timestamp in the viewer's zone (so a bar from
  // before a daylight-saving change is labelled with its own offset); daily bars carry their UTC session date
  function tc(b) { return b.t; }
  function axisTime(t, type) {
    var d = new Date(t * 1000);
    if (S.tf === '1D') {
      var o = { timeZone: 'UTC' };
      if (type === 0) return d.toLocaleDateString('en-GB', Object.assign({ year: 'numeric' }, o));
      if (type === 1) return d.toLocaleDateString('en-GB', Object.assign({ month: 'short' }, o));
      return d.toLocaleDateString('en-GB', Object.assign({ day: 'numeric' }, o));
    }
    return (type === 0 ? FMT.y : type === 1 ? FMT.mo : type === 2 ? FMT.d : type === 4 ? FMT.hms : FMT.hm).format(d);
  }
  function crossTime(t) {
    var d = new Date(t * 1000);
    return S.tf === '1D' ? d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' }) : FMT.cross.format(d);
  }
  function lineData(B, arr, colorFn) {
    var out = [];
    for (var i = 0; i < B.length; i++) if (arr[i] != null) { var p = { time: tc(B[i]), value: arr[i] }; if (colorFn) p.color = colorFn(i); out.push(p); }
    return out;
  }
  function stColor(i) { return S.A && S.A.I.st.dir[i] === -1 ? C.down : C.up; }
  function volPoint(b) { return { time: tc(b), value: b.v, color: b.c >= b.o ? rgba(C.up, 0.32) : rgba(C.down, 0.32) }; }

  function bandPrimitive(top, bot, fill) {
    var self = { series: null, req: null };
    self.attached = function (p) { self.series = p.series; self.req = p.requestUpdate; };
    self.detached = function () { self.series = null; };
    self.updateAllViews = function () {};
    self.paneViews = function () {
      return [{ zOrder: function () { return 'bottom'; }, renderer: function () { return { draw: function (t) {
        t.useMediaCoordinateSpace(function (sc) {
          if (!self.series) return;
          var y0 = self.series.priceToCoordinate(top), y1 = self.series.priceToCoordinate(bot); if (y0 == null || y1 == null) return;
          sc.context.fillStyle = fill; sc.context.fillRect(0, Math.min(y0, y1), sc.mediaSize.width, Math.abs(y1 - y0));
        });
      } }; } }];
    };
    return self;
  }
  function buildPanes() {
    Object.keys(osc).forEach(function (k) { chart.removeSeries(osc[k]); }); osc = {};
    if (vol) { chart.removeSeries(vol); vol = null; }
    if (S.on.vol) {
      vol = chart.addSeries(LightweightCharts.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }, 0);
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    }
    var pane = 1;
    if (S.on.rsi) {
      osc.rsi = line(C['gold-soft'], 1, pane);
      osc.rsi.applyOptions({ lastValueVisible: true });
      osc.rsi.attachPrimitive(bandPrimitive(70, 30, rgba(C.gold, 0.05)));
      osc.rsi.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
      [70, 50, 30].forEach(function (v) { osc.rsi.createPriceLine({ price: v, color: v === 50 ? rgba(C.sub, 0.25) : rgba(C.sub, 0.45), lineStyle: 2, lineWidth: 1, axisLabelVisible: false }); });
      pane++;
    }
    if (S.on.macd) {
      osc.hist = chart.addSeries(LightweightCharts.HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
      osc.macd = line(C.info, 1, pane); osc.sig = line(C.vwap, 1, pane);
      osc.macd.applyOptions({ lastValueVisible: true });
      osc.hist.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
      pane++;
    }
    if (S.on.cvd) {
      osc.cvd = line(C.gold, 2, pane++);
      osc.cvd.applyOptions({title:'CVD',lastValueVisible:true});
    }
    if (S.on.delta) osc.delta = chart.addSeries(LightweightCharts.HistogramSeries,
      {title:'Δ BTC',priceLineVisible:false,lastValueVisible:true},pane++);
    var panes = chart.panes();
    for (var i = 1; i < panes.length; i++) panes[i].setStretchFactor(0.22);
    if (panes[0]) panes[0].setStretchFactor(1);
    S.needFull = true;
  }

  function pushSeries(full) {
    var A = S.A, B = S.bars[S.tf];
    if (intel && full) {
      const step = TF[S.tf].sec;
      const points = closedFlow(snapshots.get(S.tf)?.bars ?? [],step);
      intel.closed(points,S.tf,step);
      osc.cvd?.setData(points.map(p=>({time:p.time,value:p.cvd})));
      osc.delta?.setData(points.map(p=>({time:p.time,value:p.delta,color:p.delta>=0?C.up:C.down})));
    }
    if (!B?.length) {
      [candle, ...Object.values(L), vol, ...Object.values(osc)].forEach(s => s?.setData([]));
      put('legend', '');
      return;
    }
    var last = B[B.length - 1];
    if (full) {
      candle.setData(B.map(function (b) { return { time: tc(b), open: b.o, high: b.h, low: b.l, close: b.c }; }));
      if (vol) vol.setData(B.map(volPoint));
    } else {
      candle.update({ time: tc(last), open: last.o, high: last.h, low: last.l, close: last.c });
      if (vol) vol.update(volPoint(last));
    }
    if (!A) { [...Object.values(L), ...Object.values(osc)].forEach(s => s.setData([])); return; }
    var I = A.I, n = B.length - 1;
    var map = [
      [L.ema20, I.ema20, S.on.ema], [L.ema50, I.ema50, S.on.ema], [L.ema200, I.ema200, S.on.ema], [L.vwap, I.vwap, S.on.vwap],
      [L.bbU, I.bb.up, S.on.bb], [L.bbM, I.bb.mid, S.on.bb], [L.bbL, I.bb.lo, S.on.bb], [L.st, I.st.val, S.on.st, stColor]
    ];
    if (osc.rsi) map.push([osc.rsi, I.rsi, true]);
    if (osc.macd) { map.push([osc.macd, I.macd, true]); map.push([osc.sig, I.sig, true]); }
    map.forEach(function (m) {
      var s = m[0]; s.applyOptions({ visible: !!m[2] });
      if (full) s.setData(lineData(B, m[1], m[3]));
      else if (m[1][n] != null) { var p = { time: tc(last), value: m[1][n] }; if (m[3]) p.color = m[3](n); s.update(p); }
    });
    if (osc.hist) {
      var hc = function (v) { return v >= 0 ? rgba(C.up, 0.6) : rgba(C.down, 0.6); };
      if (full) osc.hist.setData(B.map(function (b, i) { return I.hist[i] == null ? null : { time: tc(b), value: I.hist[i], color: hc(I.hist[i]) }; }).filter(Boolean));
      else if (I.hist[n] != null) osc.hist.update({ time: tc(last), value: I.hist[n], color: hc(I.hist[n]) });
    }
  }

  /* ---------- overlay primitive: zones, sessions, liquidity, structure labels, measure ---------- */
  var overlay = {
    req: null,
    attached: function (p) { this.req = p.requestUpdate; },
    detached: function () { this.req = null; },
    updateAllViews: function () {},
    refresh: function () { if (this.req) this.req(); },
    paneViews: function () { return [viewBottom, viewTop]; }
  };
  var viewBottom = { zOrder: function () { return 'bottom'; }, renderer: function () { return { draw: function (t) { t.useMediaCoordinateSpace(function (sc) { safeDraw(drawBottom, sc); }); } }; } };
  var viewTop = { zOrder: function () { return 'top'; }, renderer: function () { return { draw: function (t) { t.useMediaCoordinateSpace(function (sc) { safeDraw(drawTop, sc); }); } }; } };
  candle.attachPrimitive(overlay);
  function safeDraw(fn, sc) { try { if (!S.A && fn === drawTop) overlayHits = {boxes:[],lines:[]}; if (S.A) fn(sc.context, sc.mediaSize.width, sc.mediaSize.height); } catch (e) { if (window.console) console.error(e); } finally { sc.context.globalAlpha = 1; } }

  var ts = chart.timeScale();
  // the x of a candle index; one between two candles (a shape's middle, a time inside a candle) lies between their x:
  // the chart library itself gives 0 for an index that is not whole
  function X(i) {
    var a = Math.floor(i), x = ts.logicalToCoordinate(a); if (x == null) return null;
    if (i === a) return x;
    var x1 = ts.logicalToCoordinate(a + 1); return x1 == null ? null : x + (x1 - x) * (i - a);
  }
  function Y(p) { var y = candle.priceToCoordinate(p); return y == null ? null : y; }
  function visRange() { var r = ts.getVisibleLogicalRange(); return r || { from: 0, to: 1e9 }; }

  function box(ctx, i0, top, bot, W, fill, stroke) {
    var x0 = i0 == null ? 0 : X(i0), y0 = Y(top), y1 = Y(bot);
    if (x0 == null || y0 == null || y1 == null) return null;
    x0 = Math.max(0, x0 - Math.max(1, ts.options().barSpacing) / 2);
    if (x0 > W) return null;
    var y = Math.min(y0, y1), h = Math.abs(y1 - y0);
    ctx.fillStyle = fill; ctx.fillRect(x0, y, W - x0, h);
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(W, y0); ctx.moveTo(x0, y1); ctx.lineTo(W, y1); ctx.stroke(); }
    return { x: x0, y: y, h: h };
  }
  function tag(ctx, text, x, y, color, bg, align) {
    ctx.font = '600 10px ' + MONO;
    var w = ctx.measureText(text).width + 8, h = 14;
    var x0 = align === 'right' ? x - w : x;
    ctx.fillStyle = bg || rgba(C.chart, 0.86); ctx.fillRect(x0, y - h / 2, w, h);
    ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(text, x0 + 4, y + 0.5);
    return w;
  }
  function heat(t) { // 0..1 -> purple -> amber -> pale yellow
    var stops = [[74, 38, 120], [196, 92, 40], [242, 190, 60], [255, 244, 170]], s = clamp(t, 0, 1) * 3, i = Math.min(2, Math.floor(s)), f = s - i, a = stops[i], b = stops[i + 1];
    return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
  }

  // red for a shape read down, green for one read up, violet for a symmetrical triangle (either way); once broken,
  // the way it broke (an ascending triangle that broke down is red)
  function patColor(p) {
    if (p.state === 'failed') return C.sub;   // a break that did not follow through says nothing either way
    var d = p.brk >= 0 ? p.brkDir : p.dir; return d > 0 ? C.up : d < 0 ? C.down : C.violet;
  }
  // above its highest point or below its lowest: tops, head and shoulders, ascending and symmetrical triangles, bull flags above
  function patAbove(p) { return p.kind === 'dtop' || p.kind === 'hs' || p.kind === 'asc' || p.kind === 'sym' || p.kind === 'bflag'; }
  function patLine(p, narrow) {
    var nm = narrow ? PAT_SHORT[p.kind] : PAT_NAME[p.kind];
    return p.state === 'forming' ? nm + ' · forming' : nm + ' · broke ' + (p.brkDir > 0 ? 'up' : 'down') +
      (p.state === 'failed' ? ' · failed' : p.target != null && !narrow ? ' · target ' + fmt(p.target) : '');
  }
  function shownZones() {
    const {sr,conf,ob,fvg,price} = S.A;
    if (S.view !== 'smart' || (S.tf !== '1m' && S.tf !== '5m')) return {sr,conf,ob,fvg};
    return {
      sr:nearestOverlayZones(sr,price), conf:nearestOverlayZones(conf,price),
      ob:nearestOverlayZones(ob,price), fvg:nearestOverlayZones(fvg,price)
    };
  }

  function drawBottom(ctx, W, H) {
    var A = S.A, vr = visRange(), i, bw = Math.max(1, ts.options().barSpacing);
    var ZS = shownZones(), SRZ = ZS.sr, CFZ = ZS.conf, OBZ = ZS.ob, FVZ = ZS.fvg;
    // watermark: instrument and timeframe, barely there
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgba(C.fg, 0.035);
    ctx.font = '700 ' + Math.round(clamp(W / 8, 40, 110)) + 'px ' + DISPLAY; ctx.fillText(assetCode, W / 2, H / 2 - 8);
    ctx.font = '600 ' + Math.round(clamp(W / 32, 13, 24)) + 'px ' + DISPLAY;
    ctx.fillText(S.tf + '  ·  ' + assetCode + ' Terminal', W / 2, H / 2 + clamp(W / 14, 34, 64));
    ctx.restore();
    // on a narrow chart the zones and bands are lighter, so the candles stay readable through them
    var thin = W < 520; if (thin) ctx.globalAlpha = 0.6;
    // detail heatmap (optional): every still-open leveraged cohort as a faint line
    if (S.on.heatx) {
      var segs = A.liq.segs, m = A.liq.maxSeg;
      ctx.lineWidth = 1;
      for (i = 0; i < segs.length; i++) {
        var g = segs[i];
        if (g.end != null || g.i > vr.to) continue;
        var k = clamp(g.w / m, 0, 1); if (k < 0.15) continue;
        var y = Y(g.p), x0 = X(g.i); if (y == null || x0 == null || y < -2 || y > H + 2) continue;
        var col = heat(Math.sqrt(k));
        ctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (0.05 + 0.32 * k).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(Math.max(0, x0), Math.round(y) + 0.5); ctx.lineTo(W, Math.round(y) + 0.5); ctx.stroke();
      }
    }
    // liquidation pockets: the strongest resting clusters as soft bands that brighten towards now
    if (S.on.heat) A.liq.above.concat(A.liq.below).forEach(function (x) {
      var up = x.p > A.price, col = up ? C.up : C.down, k = clamp(x.w / A.liq.maxW, 0.2, 1);
      var y0 = Y(x.p - A.liq.bin / 2), y1 = Y(x.p + A.liq.bin / 2), x0 = X(x.from);
      if (y0 == null || y1 == null || x0 == null) return;
      var xs = clamp(x0, 0, W), y = Math.min(y0, y1), h = Math.max(3, Math.abs(y1 - y0));
      var gr = ctx.createLinearGradient(xs, 0, W, 0); gr.addColorStop(0, rgba(col, 0.02)); gr.addColorStop(1, rgba(col, 0.1 + 0.14 * k));
      ctx.fillStyle = gr; ctx.fillRect(xs, y, W - xs, h);
      ctx.strokeStyle = rgba(col, 0.3 + 0.35 * k); ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(xs, Math.round(y + h / 2) + 0.5); ctx.lineTo(W, Math.round(y + h / 2) + 0.5); ctx.stroke(); ctx.setLineDash([]);
    });
    // Asia range boxes
    if (S.on.sess && A.sess) A.sess.boxes.forEach(function (s) {
      if (s.to < vr.from - 1 || s.from > vr.to + 1) return;
      var x0 = X(s.from), x1 = X(s.to), y0 = Y(s.hi), y1 = Y(s.lo);
      if (x0 == null || x1 == null || y0 == null || y1 == null) return;
      x0 -= bw / 2; x1 += bw / 2;
      ctx.fillStyle = rgba(C.muted, 0.055); ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.strokeStyle = rgba(C.muted, 0.4); ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(x1 - x0), Math.round(y1 - y0)); ctx.setLineDash([]);
    });
    // volume profile on the left edge
    if (S.on.vp && A.vp) {
      var vp = A.vp, maxW = Math.min(110, W * 0.14);
      for (i = 0; i < vp.arr.length; i++) {
        var v0 = Y(vp.lo + i * vp.step), v1 = Y(vp.lo + (i + 1) * vp.step); if (v0 == null || v1 == null) continue;
        var p = vp.lo + (i + 0.5) * vp.step, inVA = p >= vp.val && p <= vp.vah;
        ctx.fillStyle = vp.arr[i] === vp.max ? rgba(C.gold, 0.45) : rgba(C.info, inVA ? 0.16 : 0.07);
        ctx.fillRect(0, Math.min(v0, v1) + 0.5, vp.arr[i] / vp.max * maxW, Math.max(1, Math.abs(v1 - v0) - 1));
      }
    }
    // support / resistance zones, order blocks, gaps, golden pocket
    if (S.on.sr) SRZ.forEach(function (z) {
      box(ctx, z.from, z.top, z.bot, W, rgba(C.sr, 0.035 + Math.min(0.04, z.n * 0.01)), rgba(C.sr, 0.55));
    });
    // confluence spans the whole width: its zones come from other timeframes' candles
    if (S.on.conf) CFZ.forEach(function (o) {
      box(ctx, null, o.top, o.bot, W, rgba(C.conf, 0.03), null);
      var y = Y(o.mid); if (y == null) return;
      ctx.strokeStyle = rgba(C.conf, 0.55); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(W, Math.round(y) + 0.5); ctx.stroke();
    });
    // an order block: green when bullish, red when bearish (chart review 10 Dec 2026), solid edges and a light fill; a
    // tested block (price came back to it) is fainter
    if (S.on.ob) OBZ.forEach(function (o) {
      var oc = o.dir === 1 ? C.bull : C.bear;
      box(ctx, o.i, o.top, o.bot, W, rgba(oc, o.tested ? 0.035 : 0.1), rgba(oc, o.tested ? (bw < 4 ? 0.25 : 0.45) : 0.8));
    });
    // a gap: green or red like an order block, but dashed edges and a lighter fill, so the two kinds stay apart. The
    // part still open is shaded, the part already filled keeps only a faint outline.
    // Where an order block already shades the same prices the gap adds its outline only, so the fills never stack.
    if (S.on.fvg) FVZ.forEach(function (g) {
      var clear = 'rgba(0,0,0,0)', under = S.on.ob && OBZ.some(function (o) { return Math.min(o.top, g.top) - Math.max(o.bot, g.bot) > 0; });
      ctx.setLineDash([4, 3]);
      var gc = g.dir === 1 ? C.bull : C.bear;
      if (g.filled > 0.02) box(ctx, g.i, g.top0, g.bot0, W, clear, rgba(gc, 0.3));
      box(ctx, g.i, g.top, g.bot, W, under ? clear : rgba(gc, 0.045), rgba(gc, 0.8));
      ctx.setLineDash([]);
    });
    if (S.on.fib) {
      var f = A.fib, a = f.lv.find(function (l) { return l.r === 0.618; }), b = f.lv.find(function (l) { return l.r === 0.65; });
      box(ctx, f.from, a.p, b.p, W, rgba(C.muted, 0.14), null);
    }
    // chart patterns: a triangle's inside and a flag's pause, faint behind the candles
    if (S.on.pat) A.pat.forEach(function (p) {
      var col = patColor(p), ok = true;
      if (p.area) {
        ctx.beginPath();
        p.area.forEach(function (q, k) { var x = X(q.i), y = Y(q.p); if (x == null || y == null) { ok = false; return; } if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        if (ok) { ctx.closePath(); ctx.fillStyle = rgba(col, 0.07); ctx.fill(); }
      }
      if (p.box) {
        var x0 = X(p.box.i0), x1 = X(p.box.i1), y0 = Y(p.box.top), y1 = Y(p.box.bot);
        if (x0 != null && x1 != null && y0 != null && y1 != null) { ctx.fillStyle = rgba(col, 0.09); ctx.fillRect(x0 - bw / 2, Math.min(y0, y1), x1 - x0 + bw, Math.max(1, Math.abs(y1 - y0))); }
      }
    });
    if (thin) ctx.globalAlpha = 1;
    saDrawBottom(ctx, W);
  }

  var overlayHits = { boxes: [], lines: [] };
  function drawTop(ctx, W, H) {
    if (S.on.traded || S.on.forced) lab?.draw(ctx,W,H,S.on,t=>ts.timeToCoordinate(t),Y,C);
    if (S.on.whales) intel?.draw(ctx,TF[S.tf].sec,t=>ts.timeToCoordinate(t),Y,C);
    overlayHits = { boxes: [], lines: [] };
    var A = S.A, vr = visRange(), B = A.B, right = [], taken = [], i, bw = Math.max(1, ts.options().barSpacing);
    var ZS = shownZones(), SRZ = ZS.sr, CFZ = ZS.conf, OBZ = ZS.ob, FVZ = ZS.fvg;
    function hline(p, i0, color, dash, width) {
      var y = Y(p); if (y == null || y < 0 || y > H) return null;
      var x0 = i0 == null ? 0 : Math.max(0, X(i0) || 0);
      if (x0 > W) return null;
      ctx.strokeStyle = color; ctx.lineWidth = width || 1; ctx.setLineDash(dash || []);
      ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(W, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
      return y;
    }
    // every text label claims a box; a label that would overlap one already placed is skipped
    function free(x, y, w, h) {
      for (var k = 0; k < taken.length; k++) { var o = taken[k]; if (x < o.x + o.w && x + w > o.x && y < o.y + o.h && y + h > o.y) return false; }
      taken.push({ x: x, y: y, w: w, h: h }); return true;
    }
    // set while a zone's label is placed: a label that lands over candles gets a backdrop so it reads clearly
    var wordBg = null, wordPill = null;   // wordPill: a colour, the label is written on a filled tag of it
    function overCandles(x0, y0, w, h) {
      for (var k = Math.max(0, Math.floor(vr.from)); k <= Math.min(B.length - 1, Math.ceil(vr.to)); k++) {
        var xc = X(k); if (xc == null || xc + bw / 2 < x0 || xc - bw / 2 > x0 + w) continue;
        var yh = Y(B[k].h), yl = Y(B[k].l); if (yh != null && yl != null && yh <= y0 + h && yl >= y0) return true;
      }
      return false;
    }
    // where a label's text would go: its box (x0, y0, w, h), slid inside the pane at the edges
    function wordBox(text, x, y, align, base, font) {
      ctx.font = font || ('600 9.5px ' + MONO);
      var w = ctx.measureText(text).width, h = 11;
      var x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, y0 = base === 'bottom' ? y - h : base === 'top' ? y : y - h / 2;
      return { x0: clamp(x0, 2, W - w - 2), y0: y0, w: w, h: h };
    }
    // how much of the labels already written a label there would cover (its area in px², 0 when free)
    function wordCover(text, x, y, align, base, font) {
      var b = wordBox(text, x, y, align, base, font), a = 0;
      taken.forEach(function (o) {
        var ox = Math.min(b.x0 + b.w + 2, o.x + o.w) - Math.max(b.x0 - 2, o.x), oy = Math.min(b.y0 + b.h + 1, o.y + o.h) - Math.max(b.y0 - 1, o.y);
        if (ox > 0 && oy > 0) a += ox * oy;
      });
      return a;
    }
    // force: write it even where another label is (on a backdrop), for a label that must not be lost
    function word(text, x, y, color, align, base, font, key, force) {
      var b = wordBox(text, x, y, align, base, font), w = b.w, h = b.h, x0 = b.x0, y0 = b.y0;
      // a mark off the visible chart gets no label; one at the edge keeps its label whole, slid inside
      // (never cut to "EEP" or "oCH" by the pane's border)
      if (x < 0 || x > W || y0 + h < 0 || y0 > H || w + 4 > W) return false;
      if (!free(x0 - 4, y0 - 2, w + 8, h + 4)) return false;
      var inVol = S.on.vol && y0 + h >= H * 0.86;   // over the volume bars
      if (wordPill) {
        ctx.fillStyle = wordPill; ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x0 - 3, y0 - 2, w + 6, h + 3, 3); else ctx.rect(x0 - 3, y0 - 2, w + 6, h + 3);
        ctx.fill();
        ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = C.chart; ctx.fillText(text, x0, y0);
        if (key) overlayHits.boxes.push({ x: x0 - 3, y: y0 - 3, w: w + 6, h: h + 6, key: key, text: text });
        return true;
      }
      if (force || inVol || (wordBg && wordBg(x0, y0, w, h))) { ctx.fillStyle = rgba(C.chart, force || inVol ? 0.95 : 0.82); ctx.fillRect(x0 - 3, y0 - 1, w + 6, h + 2); }
      ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
      ctx.lineWidth = 3; ctx.strokeStyle = rgba(C.chart, 0.9); ctx.strokeText(text, x0, y0);
      ctx.fillStyle = color; ctx.fillText(text, x0, y0);
      if (key) overlayHits.boxes.push({ x: x0 - 3, y: y0 - 3, w: w + 6, h: h + 6, key: key, text: text });
      return true;
    }
    // the DOM legend sits over the top-left corner: keep canvas labels out from under it
    if (legendBox) taken.push(legendBox);
    if (btnBox) taken.push(btnBox);
    // Native price tags extend into the canvas from the price scale.
    for (const [price, title] of [[A.price, 'Snapshot'], ...S.levels.map(p=>[p,levelInfo[p]?.label || ''])]) {
      const y = Y(price);
      if (y == null || !title) continue;
      ctx.font = 'bold 13px ' + MONO;
      const width = Math.ceil(ctx.measureText(title).width) + 16;
      taken.push({x:W-width,y:y-13,w:width,h:26});
    }

    // ---- lines, collecting labels for the right-hand column ----
    var profW = 0;
    if (S.on.heat) {
      var lq = A.liq, maxPx = Math.min(90, W * 0.12); profW = maxPx;
      lq.prof.forEach(function (x) {
        var y0 = Y(x.p - lq.bin / 2), y1 = Y(x.p + lq.bin / 2); if (y0 == null || y1 == null) return;
        var y = Math.min(y0, y1); if (y > H || y < -10) return;
        var len = x.w / lq.maxW * maxPx;
        ctx.fillStyle = x.side === 'short' ? rgba(C.up, 0.34) : rgba(C.down, 0.34);
        ctx.fillRect(W - len, y, len, Math.max(1.5, Math.abs(y1 - y0) - 0.5));
      });
      lq.above.forEach(function (x) { var y = Y(x.p); if (y != null) right.push({ y: y, pr: 3, text: 'Hyp. short liq ' + fmt(x.p, 1), color: C.up, key:'heat', price:x.p }); });
      lq.below.forEach(function (x) { var y = Y(x.p); if (y != null) right.push({ y: y, pr: 3, text: 'Hyp. long liq ' + fmt(x.p, 1), color: C.down, key:'heat', price:x.p }); });
    }
    if (S.on.sess && A.sess && A.sess.last) {
      var as = A.sess.last;
      var ad = new Date(B[as.from].t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      var live = as.forming;
      [['Asia H ' + (live ? '(forming)' : ad), as.hi], ['Asia L ' + (live ? '(forming)' : ad), as.lo]].forEach(function (d) {
        var y = hline(d[1], as.from, rgba(C.muted, 0.55), [5, 4]);
        if (y != null) right.push({ y: y, pr: 1, text: d[0] + ' ' + fmt(d[1]), short: d[0].slice(0, 6) + (live ? " (forming) " : " ") + fmt(d[1]), color: C.muted, key:'asia', price:d[1], start:X(as.from) });
      });
    }
    if (S.on.piv && A.piv) {
      var pv = A.piv;
      ['P','R1','R2','R3','S1','S2','S3','PDH','PDL','PWH','PWL'].map(name => [name,name === 'P' ? C.piv : /^(R|PDH|PWH)/.test(name) ? C.bear : C.bull]).forEach(function (d) {
        var v = pv[d[0]]; if (v == null) return;
        var major = d[0] === 'P' || d[0] === 'R1' || d[0] === 'S1' || d[0].length > 2;
        var start = d[0].startsWith('PD') ? pv.dayStart : d[0].startsWith('PW') ? pv.weekStart : pv.start;
        var first = bsearch(B, start);
        if (B[first].t < start) first++;
        if (first >= B.length) return;
        var y = hline(v, first, rgba(d[1], major ? 0.42 : 0.22), d[0].length > 2 ? [2, 3] : [6, 4]);
        var nm = d[0].length > 2 || pv.mode === 'D' ? d[0] : d[0] + '·' + pv.mode;
        if (y != null) right.push({ y: y, pr: d[0].length > 2 ? 1 : major ? 2 : 3, text: nm + ' ' + fmt(v), color: d[1], key:'piv:'+d[0]+':'+pv.mode, price:v, start:X(first) });
      });
    }
    if (S.on.vp && A.vp) {
      [['POC', A.vp.poc, C.gold], ['VAH', A.vp.vah, C.info], ['VAL', A.vp.val, C.info]].forEach(function (d) {
        var y = hline(d[1], null, rgba(d[2], 0.35), [1, 3]);
        if (y != null) right.push({ y: y, pr: 4, text: d[0] + ' ' + fmt(d[1]), color: d[2], key:'vp:'+d[0], price:d[1] });
      });
    }
    if (S.on.sr) SRZ.forEach(function (z) {
      var y = Y(z.mid); if (y == null) return;
      var col = C.sr;
      var hits = z.hits > 1 ? ' ×' + z.hits : '', sn = z.kind === 'SR' ? 'Zone' : (z.flip ? 'Flip ' : '') + z.kind;
      right.push({ y: y, pr: 0, text: zoneName(z) + ' ' + fmt(z.mid) + hits, display: sn + ' ' + fmt(z.mid) + hits, short: sn + ' ' + fmt(z.mid) + hits, color: col, key:'sr:'+(z.flip?'flip':z.kind), price:z.mid, start:X(z.from) });
    });
    if (S.on.conf) CFZ.forEach(function (o) {
      var y = Y(o.mid); if (y != null) right.push({ y: y, pr: 0, text: 'Confluence ' + o.tfs.join('+') + ' ' + fmt(o.mid), display: 'Conf ' + o.tfs.join('+') + ' ' + fmt(o.mid), short: 'Conf ' + o.tfs.join('+') + ' ' + fmt(o.mid), color: C.conf, key:'conf', price:o.mid });
    });
    if (S.on.eq) A.eq.forEach(function (e) {
      var y = Y(e.p), x0 = X(e.from); if (y == null || x0 == null) return;
      ctx.strokeStyle = rgba(C.liq, 0.8); ctx.setLineDash([2, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.max(0, x0), Math.round(y) + 0.5); ctx.lineTo(W, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
      right.push({ y: y, pr: 2, text: (e.t === 'H' ? 'EQH ' : 'EQL ') + fmt(e.p), color: C.liq, key:'eq:'+e.t, price:e.p, start:x0 });
    });

    // trend lines: through the two points, on to the right edge while intact; a broken one stops a few candles after the break
    if (S.on.tl) A.tl.forEach(function (t) {
      var col = C.struct, last = B.length - 1, ie = t.state === 'intact' ? last + 40 : Math.min(last + 40, t.brk + 6);
      var x0 = X(t.i0), y0 = Y(t.p0), x1 = X(ie), y1 = Y(tlAt(t, ie)); if (x0 == null || y0 == null || x1 == null || y1 == null) return;
      ctx.strokeStyle = rgba(col, t.state === 'intact' ? 0.85 : bw < 4 ? 0.25 : 0.5); ctx.lineWidth = 1.25; ctx.setLineDash(t.state === 'intact' ? [] : [3, 3]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      var d = [[t.i0, t.p0], [t.i1, t.p1]]; ctx.fillStyle = col;
      d.forEach(function (q) { var x = X(q[0]), y = Y(q[1]); if (x != null && y != null) { ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 6.2832); ctx.fill(); } });
      // its label is written beside the line itself (below), not in the right-hand column: a sloped line is somewhere
      // else by the time it reaches the chart's edge
    });
    saDrawTop(ctx, W, word, right, 'right');
    right = mergeOverlayLabels(right);
    overlayHits.lines = right.filter(l => l.key && l.y >= 0 && l.y <= H);

    var far = bw < 4;
    if (far) right = right.filter(l => l.pr <= 2);
    // ---- right-hand column: most important first, nudged at most one row, dropped if no room ----
    // a narrow chart (phones) keeps only the key levels, in short form, so the labels leave the candles visible
    if (W < 520) right = right.filter(function (l) { return l.pr <= 1; }).map(function (l) { l.display = l.short || l.text; return l; });
    // a capped column (10 labels, 6 on a narrow chart, 4 on a phone): the most important first, then the nearest to price
    var py = Y(A.price), cap = W < 520 ? 4 : W < 760 || far ? 6 : 10;
    if (py == null) py = H / 2;
    right.sort(function (a, b) { return (a.pr < 3 ? 0 : a.pr) - (b.pr < 3 ? 0 : b.pr) || Math.abs(a.y - py) - Math.abs(b.y - py) || a.pr - b.pr; });
    var placed = [], xR = W - (profW ? Math.min(profW, 56) : 0) - 4;
    ctx.font = '600 10px ' + MONO;
    right.forEach(function (l) {
      if (placed.length >= cap) return;
      var display = l.display || l.text;
      var w = ctx.measureText(display).width + 8, tries = [l.y, l.y - 15, l.y + 15, l.y - 30, l.y + 30];
      // a level up under Reset view and Full view (the chart's top corner) moves to just below them, tied to its price
      if (btnBox && l.y - 7 < btnBox.y + btnBox.h) tries.push(btnBox.y + btnBox.h + 8, btnBox.y + btnBox.h + 23);
      if (w > xR) return;
      for (var q = 0; q < tries.length; q++) {
        var y = tries[q];
        if (y < 8 || y > H - 8) continue;
        if (placed.some(function (o) { return Math.abs(o.y - y) < 15; })) continue;
        if (taken.some(function (o) { return xR - w < o.x + o.w && xR > o.x && y - 7 < o.y + o.h && y + 7 > o.y; })) continue;
        placed.push({ y: y, l: l });
        taken.push({ x: xR - w, y: y - 7, w: w, h: 14 });
        if (l.key) overlayHits.boxes.push({...l,x:xR-w-2,y:y-9,w:w+4,h:18});
        break;
      }
    });

    // ---- on-chart marks, most telling first so they win any overlap: setups, then structure ----
    saDrawTop(ctx, W, word, right, 'marks');
    // a break: green up, red down. CHoCH (the first break against the trend) is a solid line with its name on a filled
    // tag; BOS a dashed line and plain text. A break of a major swing (A.msM: an older high or low the latest swing no
    // longer tracks) is a thicker line marked Major; where it is the same break as the latest swing's it is drawn once.
    // Breaks are drawn before sweeps and try alternate positions: with a sweep or another label in the way it moves
    // along its line or to the other side, and last of all is written on a backdrop (chart review 10 Dec 2026: a BOS
    // one candle after a SWEEP of the same swing showed only SWEEP, so a close through read as a rejection).
    if (S.on.ms) {
      var mjr = A.msM.breaks.slice(-4), mk = {};
      mjr.forEach(function (b) { mk[b.from + ':' + b.to] = 1; });
      A.ms.breaks.slice(-6).filter(function (b) { return !mk[b.from + ':' + b.to]; }).map(function (b) { return { b: b, major: false }; })
        .concat(mjr.map(function (b) { return { b: b, major: true }; })).forEach(function (o) {
          var b = o.b; if (b.to < vr.from - 5) return;
          var y = Y(b.p), x0 = X(b.from), x1 = X(b.to); if (y == null || x0 == null || x1 == null) return;
          var col = b.dir === 1 ? C.bull : C.bear, ch = b.kind === 'CHoCH', yl = Math.round(y) + 0.5;
          ctx.strokeStyle = rgba(col, 0.9); ctx.setLineDash(ch || o.major ? [] : [3, 3]); ctx.lineWidth = o.major ? 2 : ch ? 1.5 : 1;
          ctx.beginPath(); ctx.moveTo(x0, yl); ctx.lineTo(x1, yl); ctx.stroke(); ctx.setLineDash([]);
          var t = (o.major ? 'Major ' : '') + b.kind + (b.dir === 1 ? ' ↑' : ' ↓'), f = '700 9.5px ' + MONO;
          var key = (o.major ? 'msM:' : 'ms:') + b.kind + ':' + b.dir, side = b.dir === 1 ? -1 : 1, gap = ch ? 4 : 2, spots = [];
          [0.5, 0.75, 0.25, 0.9].forEach(function (k) { spots.push([x0 + (x1 - x0) * k, side]); });
          [0.5, 0.75, 0.25].forEach(function (k) { spots.push([x0 + (x1 - x0) * k, -side]); });
          wordPill = ch ? col : null;
          var put = spots.some(function (sp) { return word(t, sp[0], y + sp[1] * gap, col, 'center', sp[1] > 0 ? 'top' : 'bottom', f, key); });
          if (!put) {
            const mid = (Math.max(0,x0)+Math.min(W,x1))/2;
            [side,-side].some(d => word(t, mid, y+d*(gap+15), col, 'center', d>0?'top':'bottom', f, key, true));
          }
          wordPill = null;
        });
    }
    // sweeps of the latest swings and of the major ones (the same sweep once)
    if (S.on.swp) {
      A.swp.forEach(function (s) {
        if (s.i < vr.from - 2 || s.i > vr.to + 2) return;
        var x = X(s.i), x0 = X(s.from), y = Y(s.p), ye = Y(s.ext); if (x == null || x0 == null || y == null || ye == null) return;
        var col = C.liq, up = s.side === 'buy';
        ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 1; ctx.setLineDash([1, 2]);
        ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(x, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = col; ctx.beginPath();
        if (up) { ctx.moveTo(x - 4, ye - 10); ctx.lineTo(x + 4, ye - 10); ctx.lineTo(x, ye - 4); }
        else { ctx.moveTo(x - 4, ye + 10); ctx.lineTo(x + 4, ye + 10); ctx.lineTo(x, ye + 4); }
        ctx.closePath(); ctx.fill();
        word('SWEEP', x, up ? ye - 12 : ye + 12, col, 'center', up ? 'bottom' : 'top', '700 9.5px ' + MONO, 'sweep:' + s.side) ||
          word('SWEEP', x, up ? ye - 24 : ye + 24, col, 'center', up ? 'bottom' : 'top', '700 9.5px ' + MONO, 'sweep:' + s.side);
      });
    }
    // swing marks (swingMarks: against the recent top or bottom). A candle that is a swing high and a swing low (an
    // outside candle) gets both; where its own candle swept the same side, the mark goes beyond SWEEP and its triangle.
    if (S.on.ms) {
      var sweptAt = {}; if (S.on.swp) A.swp.forEach(function (x) { sweptAt[x.i + (x.side === 'buy' ? 'H' : 'L')] = 1; });
      var sw0 = Math.max(0, A.sw.length - 24);
      A.sw.forEach(function (s, si) {
        var lab = A.swl[si];
        if (si < sw0 || !lab || s.i < vr.from || s.i > vr.to) return;
        var x = X(s.i), y = Y(s.p); if (x == null || y == null) return;
        var off = sweptAt[s.i + s.type] ? 26 : 4;
        word(lab, x, y + (s.type === 'H' ? -off : off), rgba(C.struct, 0.85), 'center', s.type === 'H' ? 'bottom' : 'top', '600 9px ' + MONO, 'sw:' + lab);
      });
    }
    // order blocks and gaps say where they are, low to high (and "tested", or how much of a gap is filled): inside the
    // box when it is tall enough for a line of text, else just outside its edge (below a bullish block, above a
    // bearish one; a thin gap on its middle). First choice is the free space right of the last candle, inside the box
    // but over no candle; else as far right as the right-hand labels allow, then the box's start, and for a box too
    // short for its text, starting left of it. Where other labels leave no room it tries the box's top and bottom
    // lines, then the text without its note, the short name with the prices, and last the short name (prices never rounded).
    var xLast = X(B.length - 1);
    function zoneWord(name, short, lo, hi, i, col, key, edge, tail) {
      var yT = Y(hi), yB = Y(lo), x = X(i); if (yT == null || yB == null || x == null || yB < 0 || yT > H) return;
      yT = Math.max(yT, 0); yB = Math.min(yB, H);   // a box running off the pane is labelled on the part in view
      var f = (key.indexOf('fvg') === 0 ? '700' : '600') + ' 9.5px ' + MONO, inside = yB - yT >= 13, mid = inside || !edge;
      // the prices are always written in full: a label too short for them drops the name, then the prices (a tap gives
      // them), never rounds them (chart review 10 Dec 2026: zooming out turned 3,690.56 into 3,691, so the price seemed to move)
      var full = fmt(lo) + '–' + fmt(hi);
      var spots = [[mid ? (yT + yB) / 2 : edge > 0 ? yB + 2 : yT - 2, mid ? 'middle' : edge > 0 ? 'top' : 'bottom']];
      if (inside && yB - yT >= 26) spots.push([yT + 2, 'top'], [yB - 2, 'bottom']);
      var xr = xLast == null ? null : xLast + bw / 2 + 8, x0 = Math.max(3, x + (mid ? 4 : 0));
      // the kind and its arrow are kept longest: a tap gives the prices of a label too short for them
      var texts = (tail ? [name + ' ' + full + tail] : []).concat([name + ' ' + full, short + ' ' + full, short]);
      ctx.font = f;
      for (var a = 0; a < texts.length; a++) {
        // where it goes: right of the last candle if the text fits there, else as far right as other labels allow
        // (over the fewest candles), and last at the box's start
        var tw = ctx.measureText(texts[a]).width, xs = [];
        if (xr != null && xr > x && xr + tw < W - 2) xs.push(xr);
        for (var xx = Math.min(W - tw - 4, xr != null ? xr - 14 : W); xx > x0 && xs.length < 40; xx -= 14) xs.push(xx);
        xs.push(x0);
        // a box too short for its text: the text may start left of it, as long as its end stays in the box
        if (a < 2) for (xx = x0 - 14; xx > Math.max(2, x0 - tw + 30) && xs.length < 60; xx -= 14) xs.push(xx);
        for (var c = 0; c < xs.length; c++) for (var b = 0; b < spots.length; b++) {
          wordBg = overCandles;
          var ok = word(texts[a], xs[c], spots[b][0], col, 'left', spots[b][1], f, key);
          wordBg = null;
          if (ok) {
            overlayHits.boxes[overlayHits.boxes.length - 1].full = name + ' ' + full + (tail || '');   // a tap on a shortened label still gives it all
            return;
          }
        }
      }
      // try a compact label in remaining space
      var sw = ctx.measureText(short).width, cands = [x0], best = null;
      if (xr != null && xr > x && xr + sw < W - 2) cands.unshift(xr);
      for (xx = Math.min(W - sw - 4, xr != null ? xr - 14 : W); xx > x0 && cands.length < 40; xx -= 14) cands.push(xx);
      var sps = spots.slice();   // and a little above or below the usual places, still against the box
      // a gap's name stays on the gap itself: moved above or below it, it read as a different price
      spots.forEach(function (sp) { [-12, 12, -24, 24].forEach(function (d) { if (edge || (sp[0] + d >= yT + 5 && sp[0] + d <= yB - 5)) sps.push([sp[0] + d, sp[1]]); }); });
      cands.forEach(function (cx) { sps.forEach(function (sp) { var cv = wordCover(short, cx, sp[0], 'left', sp[1], f) + (sp === spots[0] || spots.indexOf(sp) >= 0 ? 0 : 1); if (!best || cv < best.cv) best = { cv: cv, x: cx, sp: sp }; }); });
      // a tested zone does not push its name over other labels (chart review 10 Dec 2026: piled labels on 1H)
      if (tail && tail.indexOf('tested') >= 0) return;
      // nor does a gap whose name finds no free place on the gap itself (it would cover another label)
      if (!edge && best && wordCover(short, best.x, best.sp[0], 'left', best.sp[1], f) > 0) return;
      if (best && word(short, best.x, best.sp[0], col, 'left', best.sp[1], f, key, true)) overlayHits.boxes[overlayHits.boxes.length - 1].full = name + ' ' + full + (tail || '');
    }
    var narrowLbl = W < 520;
    function nearFirst(list, mid) { var p = A.price; return list.slice().sort(function (a, b) { return (a.tested ? 1 : 0) - (b.tested ? 1 : 0) || Math.abs(mid(a) - p) - Math.abs(mid(b) - p); }); }
    if (S.on.ob) nearFirst(OBZ, function (o) { return (o.top + o.bot) / 2; }).forEach(function (o) {
      if (far && o.tested) return;
      var ar = o.dir === 1 ? '↑ ' : '↓ ', nm = ar + (narrowLbl ? 'OB' : o.dir === 1 ? 'Bull OB' : 'Bear OB');
      zoneWord(nm, ar + 'OB', o.bot, o.top, o.i, o.dir === 1 ? C.bull : C.bear, 'ob:' + o.dir, o.dir === 1 ? 1 : -1, o.tested ? ' · tested' : '');
    });
    if (S.on.fvg) nearFirst(FVZ, function (g) { return (g.top + g.bot) / 2; }).forEach(function (g) {
      var pct = Math.round((g.filled || 0) * 100), nm = (g.dir === 1 ? '↑ ' : '↓ ') + 'FVG';
      if (far && pct >= 50) return;
      zoneWord(nm, nm, g.bot0 != null ? g.bot0 : g.bot, g.top0 != null ? g.top0 : g.top, g.i, g.dir === 1 ? C.bull : C.bear, 'fvg:' + g.dir, 0, pct >= 5 ? ' · ' + pct + '% filled' : '');
    });
    // chart patterns: the defining points joined by a thin line, the key line dashed, an arrow on the candle that broke it,
    // a dotted target, and the name above or below. A broken trend line is named where it broke.
    if (S.on.pat) A.pat.forEach(function (p) {
      var col = patColor(p), pts = p.pts.map(function (q) { return [X(q.i), Y(q.p)]; });
      if (pts.every(function (q) { return q[0] != null && q[1] != null; })) {
        // a triangle's points are its two highs then its two lows: two separate edges, not one path across the inside
        ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 1.5; ctx.setLineDash([]);
        (patTri(p) ? [pts.slice(0, 2), pts.slice(2)] : [pts]).forEach(function (seg) {
          ctx.beginPath(); seg.forEach(function (q, k) { if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
        });
        ctx.fillStyle = col; pts.forEach(function (q) { ctx.beginPath(); ctx.arc(q[0], q[1], 2.5, 0, 6.2832); ctx.fill(); });
      }
      p.lines.forEach(function (l) {
        var x0 = X(l.i0), y0 = Y(l.p0), x1 = X(l.i1), y1 = Y(l.p1); if (x0 == null || y0 == null || x1 == null || y1 == null) return;
        if (l.ext && x1 > x0) { y1 += (y1 - y0) / (x1 - x0) * (W - x1); x1 = W; }
        ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = 1; ctx.setLineDash([5, 3]);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      });
      if (p.brk >= 0) {
        // the arrow sits on the line that was broken: the engine keeps its price at the break as the key
        var bx = X(p.brk), by = Y(p.key);
        if (bx != null && by != null) {
          ctx.fillStyle = col; ctx.beginPath();
          if (p.brkDir > 0) { ctx.moveTo(bx - 4, by + 10); ctx.lineTo(bx + 4, by + 10); ctx.lineTo(bx, by + 3); } else { ctx.moveTo(bx - 4, by - 10); ctx.lineTo(bx + 4, by - 10); ctx.lineTo(bx, by - 3); }
          ctx.closePath(); ctx.fill(); ctx.strokeStyle = C.panel; ctx.lineWidth = 1; ctx.stroke();
        }
        var ty = p.target == null || p.state === 'failed' ? null : Y(p.target);
        if (bx != null && ty != null && ty > 0 && ty < H) { ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 1; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(bx, Math.round(ty) + 0.5); ctx.lineTo(W, Math.round(ty) + 0.5); ctx.stroke(); ctx.setLineDash([]); }
      }
      var i0 = p.box ? (p.box.i0 + p.box.i1) / 2 : (p.start + p.end) / 2, up = patAbove(p), ext = up ? -Infinity : Infinity;
      p.pts.forEach(function (q) { ext = up ? Math.max(ext, q.p) : Math.min(ext, q.p); });
      if (p.box) ext = up ? p.box.top : p.box.bot;
      var lx = X(i0), ly = Y(ext), f9 = '600 9.5px ' + MONO, full = patLine(p, narrowLbl), short = patLine(p, true);
      // the name goes beside the shape's extreme, then the other side of it, then at its last point; if those are taken,
      // at spots spread over the shape's width a little further above and below it, and inside a tall one; then by its
      // key line (which can run away from the shape); then the same with the short name. A shape never loses its name to
      // a crowd: as a last resort the short name goes, on a backdrop, where it covers the least of the other labels.
      var pk = 'pat:' + p.kind + ':' + p.state, ep = p.pts.reduce(function (a, q) { return q.i > a.i ? q : a; }), ex = X(ep.i), ey = Y(ep.p), kx = X(p.start), ky = Y(p.key);
      var spots = [];
      if (lx != null && ly != null) spots.push([lx, ly + (up ? -7 : 7), 'center', up ? 'bottom' : 'top'], [lx, ly + (up ? 18 : -18), 'center', up ? 'top' : 'bottom']);
      if (ex != null && ey != null) spots.push([ex, ey + (up ? -8 : 8), 'right', up ? 'bottom' : 'top'], [ex, ey + (up ? 20 : -20), 'right', up ? 'top' : 'bottom']);
      var sx = [], sy = [];
      p.pts.forEach(function (q) { var x = X(q.i), y = Y(q.p); if (x != null) sx.push(x); if (y != null) sy.push(y); });
      if (p.box) [p.box.top, p.box.bot].forEach(function (v) { var y = Y(v); if (y != null) sy.push(y); });
      if (sx.length && sy.length) {
        var xa = Math.max(0, Math.min(...sx)), xb = Math.min(W, Math.max(...sx)), yt = Math.min(...sy), yb = Math.max(...sy), fr = [0.5, 0.3, 0.7, 0.1, 0.9];
        if (xa <= xb && yt < H && yb > 0 && (yt < 12 || yb > H - 12)) {
          spots.push([(xa + xb) / 2, (Math.max(0,yt) + Math.min(H,yb)) / 2, 'center', 'middle']);
        }
        [7, 19, 31, 43].forEach(function (dy) {
          [up, !up].forEach(function (above) { fr.forEach(function (f) { spots.push([xa + (xb - xa) * f, above ? yt - dy : yb + dy, 'center', above ? 'bottom' : 'top']); }); });
        });
        if (yb - yt > 40) fr.forEach(function (f) { spots.push([xa + (xb - xa) * f, (yt + yb) / 2, 'center', 'middle']); });
      }
      if (kx != null && ky != null) spots.push([Math.max(4, kx), ky + (up ? 14 : -14), 'left', up ? 'top' : 'bottom']);
      spots = spots.filter(function (q) { return q[0] >= 0 && q[0] <= W && q[1] > 12 && q[1] < H - 12; });
      var named = (short === full ? [full] : [full, short]).some(function (txt) {
        return spots.some(function (q) { return word(txt, q[0], q[1], col, q[2], q[3], f9, pk); });
      });
      if (!named && spots.length) {
        var best = spots[0], least = Infinity;
        spots.forEach(function (q) { var c = wordCover(short, q[0], q[1], q[2], q[3], f9); if (c < least) { least = c; best = q; } });
        word(short, best[0], best[1], col, best[2], best[3], f9, pk, true);
      }
    });
    // trend line labels sit on their line: an intact line's price on the newest candle just right of it, a broken line's
    // name where it broke. Under a rising line and over a falling one, where the line runs away from the text (else the
    // other side, ending at the point), and never slid along by the pane's edge. If that is taken, further along the
    // visible line (every few candles back to its first point), then a shorter text, then a little further off the
    // line (11 or 22 px more), so a label is not lost to a crowd of other labels.
    function tlWord(t, txts, ks, col, key, gap) {
      var f = '600 9.5px ' + MONO, s = t.kind === 'up' ? 1 : -1;
      ctx.font = f;
      var ws = txts.map(function (x) { return ctx.measureText(x).width; });
      return [3, 14, 25].some(function (off) {
        return txts.some(function (txt, m) {
          var w = ws[m];
          return ks.some(function (k, n) {
            var x = X(k), y = Y(tlAt(t, k)), g = n ? 2 : gap, ok = false;
            if (x == null || y == null || y < 10 || y > H - 10 || x < 0 || x > W) return false;
            wordBg = overCandles;
            if (x + g + w + 4 <= W) ok = word(txt, x + g, y + off * s, col, 'left', s > 0 ? 'top' : 'bottom', f, key);
            if (!ok && x - 2 - w >= 4) ok = word(txt, x - 2, y - off * s, col, 'right', s > 0 ? 'bottom' : 'top', f, key);
            wordBg = null;
            return ok;
          });
        });
      });
    }
    // the candles along a line to try, nearest the preferred ones first: every few candles back to lo, at most ~40
    function tlKs(first, from, lo) {
      var ks = first.slice(), lo2 = Math.max(lo, Math.floor(vr.from)), st = Math.max(2, Math.ceil((from - lo2) / 40));
      for (var k = from - st; k > lo2; k -= st) ks.push(k);
      return ks;
    }
    if (S.on.tl) A.tl.forEach(function (t) {
      var lastI = B.length - 1, key = 'tl:' + t.kind + ':' + t.touches, up = t.kind === 'up';
      if (t.state === 'intact') {
        var v = tlAt(t, lastI), short = 'Trend ' + fmt(v), full = (up ? 'Up trend ' : 'Down trend ') + fmt(v) + ' ×' + t.touches;
        tlWord(t, W < 520 ? [short] : [full, short], tlKs([lastI, lastI + 5, lastI + 10, lastI + 20], lastI, t.i0), C.struct, key + ':i', bw / 2 + 6);
        return;
      }
      var x = X(t.brk), y = Y(tlAt(t, t.brk)), bt = (up ? 'Up trend' : 'Down trend') + ' broken', bc = C.struct;
      if (x != null && y != null && word(bt, x, y + (up ? 10 : -10), bc, 'center', up ? 'top' : 'bottom', '600 9.5px ' + MONO, key + ':b')) return;
      var first = [t.brk]; for (var j = t.brk + 2; j <= Math.min(t.brk + 6, lastI); j += 2) first.push(j);
      tlWord(t, [bt, 'Trend broken'], tlKs(first, t.brk, t.i0), bc, key + ':b', 2);
    });
    if (S.on.fib) A.fib.lv.forEach(function (l) {
      var y = hline(l.p, A.fib.from, rgba(C.muted, l.r === 0.618 || l.r === 0.5 ? 0.7 : 0.4), [4, 3]);
      if (y != null) word('Fib ' + l.r + '  ' + fmt(l.p), Math.max(3, X(A.fib.from) || 0), y - 2, C.muted, 'left', 'bottom', '600 9.5px ' + MONO,'fib');
      if (y != null) overlayHits.lines.push({y,key:'fib',text:'Fib '+l.r+' '+fmt(l.p),start:X(A.fib.from)});
    });
    // session bars along the bottom edge: Asia, London, New York
    if (S.on.sess && A.sess) {
      var i0 = Math.max(0, Math.floor(vr.from)), i1 = Math.min(B.length - 1, Math.ceil(vr.to));
      [['asia', C.muted, 'Asia', 11], ['lon', C.info, 'London', 7], ['ny', C.gold, 'New York', 3]].forEach(function (r) {
        var f = A.sess[r[0]];
        for (var k = i0; k <= i1; k++) {
          if (!f[k]) continue;
          var x = X(k); if (x == null) continue;
          ctx.fillStyle = rgba(r[1], 0.55); ctx.fillRect(x - bw / 2, H - r[3] - 3, bw + 0.6, 3);
          if (k === 0 || !f[k - 1]) word(r[2], x - bw / 2 + 1, H - r[3] - 5, r[1], 'left', 'bottom', '600 9px ' + MONO,'session');
        }
      });
    }
    if (S.measure) drawMeasure(ctx, W, H);
    placed.forEach(function (o) {
      var text = o.l.display || o.l.text;
      if (Math.abs(o.y - o.l.y) > 2) {
        ctx.font = '600 10px ' + MONO;
        var x = xR - ctx.measureText(text).width - 8;
        ctx.strokeStyle = o.l.color; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(x, o.y); ctx.lineTo(x - 8, o.l.y); ctx.lineTo(x - 16, o.l.y); ctx.stroke();
      }
      ctx.font = '600 10px ' + MONO;
      const labelWidth = ctx.measureText(text).width + 8;
      const backdrop = (S.on.vol && o.y + 7 >= H * 0.86) || overCandles(xR-labelWidth,o.y-7,labelWidth,14);
      tag(ctx, text, xR, o.y, o.l.color, backdrop ? rgba(C.chart, 0.97) : null, 'right');
    });
  }

  // measurement box: price change, percent, bars and elapsed time between two points
  function dur(s) { var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + m + 'm' : m + 'm'; }
  // a measurement is stored as (time, price) points so it stays on the same candles when history is reloaded
  function iToT(i) { var B = S.bars[S.tf], n = B.length - 1, k = clamp(Math.round(i), 0, n); return B[k].t + (i - k) * TF[S.tf].sec; }
  function tToI(t) { var B = S.bars[S.tf], k = bsearch(B, t); return k + (t - B[k].t) / TF[S.tf].sec; }
  function drawMeasure(ctx, W, H) {
    var m = S.measure; if (m.tf !== S.tf) return;
    var i0 = tToI(m.t0), i1 = tToI(m.t1), x0 = X(i0), x1 = X(i1), y0 = Y(m.p0), y1 = Y(m.p1);
    if (x0 == null || x1 == null || y0 == null || y1 == null) return;
    var d = m.p1 - m.p0, up = d >= 0, col = up ? C.up : C.down;
    var lx = Math.min(x0, x1), ty = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    ctx.fillStyle = rgba(col, 0.13); ctx.fillRect(lx, ty, w, h);
    ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = 1; ctx.strokeRect(Math.round(lx) + 0.5, Math.round(ty) + 0.5, Math.round(w), Math.round(h));
    var mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(mx, y0); ctx.lineTo(mx, y1); ctx.moveTo(x0, my); ctx.lineTo(x1, my); ctx.stroke(); ctx.setLineDash([]);
    var B = S.A.B, a = Math.round(i0), b = Math.round(i1), bars = b - a;
    var secs = a >= 0 && b >= 0 && a < B.length && b < B.length ? B[b].t - B[a].t : bars * TF[S.tf].sec;
    var l1 = (up ? '+' : '−') + fmt(Math.abs(d)) + '  (' + (up ? '+' : '−') + Math.abs(d / m.p0 * 100).toFixed(2) + '%)';
    var l2 = Math.abs(bars) + ' bars · ' + dur(Math.abs(secs));
    ctx.font = '700 11px ' + MONO;
    var bw2 = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width) + 16, bh = 36;
    var bx = clamp(mx - bw2 / 2, 4, W - bw2 - 4), by = clamp(up ? ty - bh - 6 : ty + h + 6, 4, H - bh - 4);
    ctx.fillStyle = col; ctx.fillRect(bx, by, bw2, bh);
    ctx.fillStyle = '#0d0c0a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(l1, bx + bw2 / 2, by + 11); ctx.font = '500 10.5px ' + MONO; ctx.fillText(l2, bx + bw2 / 2, by + 26); ctx.textAlign = 'left';
  }
  var legendBox = null, btnBox = null;
  function measureLegend() {
    var lg = document.querySelector('.legend'), cr = $('chart').getBoundingClientRect(), lr = lg && lg.getBoundingClientRect();
    legendBox = lr && lr.width ? { x: lr.left - cr.left, y: lr.top - cr.top, w: lr.width + 6, h: lr.height + 4 } : null;
    // the corner buttons sit just left of the price scale, whatever its width
    var psw = 0; try { psw = chart.priceScale('right').width(); } catch (x) {}
    if (psw > 0) document.documentElement.style.setProperty('--ps', Math.round(psw) + 'px');
    var bb = $('chartBtns'), br = bb && bb.getBoundingClientRect();
    btnBox = br && br.width ? { x: br.left - cr.left - 4, y: br.top - cr.top - 4, w: br.width + 8, h: br.height + 8 } : null;
  }
  if (window.ResizeObserver) new ResizeObserver(function () { measureLegend(); overlay.refresh(); }).observe(document.querySelector('.legend'));
  window.addEventListener('resize', measureLegend);
  function bsearch(B, t) { var lo = 0, hi = B.length - 1; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (B[m].t <= t) lo = m; else hi = m - 1; } return lo; }
  ts.subscribeVisibleLogicalRangeChange(function () { if (S.A) S.A.vp = visibleProfile(S.A.B); scheduleSide(); });

  /* ================= legend ================= */
  chart.subscribeCrosshairMove(function (p) { legend(p && p.logical != null ? Math.round(p.logical) : null); });
  function legend(i) {
    var A = S.A, B = S.bars[S.tf]; if (!B || !B.length) { put('legend',''); return; }
    if (i == null || i < 0 || i >= B.length) i = B.length - 1;
    var b = B[i], pc = i ? B[i - 1].c : b.o, ch = b.c - pc, el = $('legend');
    var I = A && A.I;
    var cls = ch >= 0 ? 'pos' : 'neg';
    var h = '<b>' + pair + ' · ' + S.tf + '</b> <span class="k">' + crossTime(b.t) + (b.partial ? ' · partial bar' : '') + '</span><br>' +
      '<span class="k">O</span> ' + fmt(b.o) + ' <span class="k">H</span> ' + fmt(b.h) + ' <span class="k">L</span> ' + fmt(b.l) + ' <span class="k">C</span> <span class="' + cls + '">' + fmt(b.c) + ' (' + (ch >= 0 ? '+' : '') + fmt(ch) + ')</span>';
    if (I) {
      var parts = [];
      if (S.on.ema) parts.push('<span style="color:' + C.ema20 + '">EMA20 ' + fmt(I.ema20[i]) + '</span>', '<span style="color:' + C.ema50 + '">EMA50 ' + fmt(I.ema50[i]) + '</span>', '<span style="color:' + C.ema200 + '">EMA200 ' + (I.ema200[i] == null && B.length < 200 ? 'needs 200 bars (' + B.length + ')' : fmt(I.ema200[i])) + '</span>');
      if (S.on.vwap) parts.push('<span style="color:' + C.vwap + '">VWAP·' + I.vwapA + (I.vwap.partial ? '*' : '') + ' ' + fmt(I.vwap[i]) + '</span>');
      parts.push('<span class="k">RSI</span> ' + fmt(I.rsi[i], 1));
      parts.push('<span class="k">MACD</span> ' + fmt(I.hist[i], 2));
      h += '<br><span class="ind">' + parts.join('  ') + '</span>';
    }
    el.innerHTML = h;
  }

  /* ================= side panels ================= */
  var sideTimer = null;
  function scheduleSide() { if (sideTimer) return; sideTimer = setTimeout(function () { sideTimer = null; renderSide(); }, 250); }
  function pill(s) { return s > 0 ? '<span class="pill b">Buy</span>' : s < 0 ? '<span class="pill s">Sell</span>' : '<span class="pill n">Neutral</span>'; }
  function pillLabel(l) { var s = /Buy/.test(l) ? 'b' : /Sell/.test(l) ? 's' : 'n'; return '<span class="pill ' + s + '">' + l + '</span>'; }

  function chartShareDetails(closed = false) {
    const last = closed ? saBars(S.tf).at(-1) : S.bars[S.tf]?.at(-1);
    if (!last) return null;
    const at = (last.t + (last.open ? 0 : TF[S.tf].sec)) * 1000;
    const source = S.demo ? $('srcNote').textContent : venue + ' Spot · ' + $('statusText').textContent;
    if (!closed) return {pair,frame:S.tf, source, at:S.tick?.ts || at, price:S.tick?.mid ?? last.c};
    const regime = S.A?.regime;
    const summary = 'Closed at ' + money + fmt(last.c) + (regime ? ' · ' + regime.kind : '') + '.';
    const zones = zonesFor(S.tf) || [];
    const support = zones.filter(zone => zone.top < last.c).sort((a,b) => b.top - a.top)[0];
    const resistance = zones.filter(zone => zone.bot > last.c).sort((a,b) => a.bot - b.bot)[0];
    const band = (label,zone) => label + ' ' + money + fmt(zone.bot) + '–' + money + fmt(zone.top);
    const levels = [support && band('Support',support), resistance && band('Resistance',resistance)].filter(Boolean).join(' · ');
    const stamp = dayTime(at) + ' ' + tzShort(at);
    const brief = [pair + ' · ' + S.tf + ' market brief', 'Candle closed ' + stamp, source, summary, levels].filter(Boolean).join('\n');
    return {pair,frame:S.tf, source, at, price:last.c, brief, summary, levels, stamp, regime};
  }

  function renderBrief() {
    const data = chartShareDetails(true), regime = data?.regime;
    put('briefAsOf', data ? S.tf + ' · ' + data.stamp : '');
    put('briefSummary', data?.summary || 'Waiting for a closed candle.');
    put('briefLevels', data?.levels || '');
    $('briefLevels').hidden = !data?.levels;
    $('regimeCard').hidden = !regime;
    if (!regime) return;
    put('regimeFrame', S.tf + ' · closed candles');
    put('regimeBrief', regime.kind + (regime.volatility ? ' · ' + regime.volatility + ' volatility' : ''));
    put('regimeDetail', '20-candle efficiency ' + regime.efficiency.toFixed(2) +
      (regime.percentile === null ? '' : ' · ATR percentile ' + regime.percentile));
  }

  function renderQuickSetups() {
    const mode = saMode(SA.mode), out = SA.out[SA.mode];
    const any = Object.values(SA.set.types).some(Boolean);
    put('quickSetupMode',mode.name + ' · ' + mode.ex + ' closed candles');
    if (!any) { put('quickSetups','Setup types off'); return; }
    if (!out || out.n < 40) { put('quickSetups','Waiting for candles'); return; }
    if (out.gate?.gate || out.gate?.defer) { put('quickSetups','Waiting for fresh data'); return; }
    const open = out.setups.filter(row => !row.done && !SA.hide.includes(row.id));
    const active = open.filter(row => row.status === 'ACTIVE').length;
    const pending = open.filter(row => row.status === 'PENDING').length;
    put('quickSetups', [active && active + ' active', pending && pending + ' pending'].filter(Boolean).join(' · ') || 'No active setup');
  }

  function renderQuickRead(A) {
    put('quickFrame',S.tf + ' · ' + (binance ? 'USDT' : 'USD'));
    const level = A && Number.isFinite(A.price) && (isDemo || !S.stale[S.tf]) ? srNear(S.tf,A.price,1) : null;
    put('quickSupport',fmt(level?.S[0]?.mid));
    put('quickResistance',fmt(level?.R[0]?.mid));
    const sweep = A?.swp.at(-1), candle = sweep && A.B[sweep.i];
    const ready = A && (isDemo || !S.stale[S.tf]);
    put('quickSweep',!ready ? 'Waiting for candles' : candle ?
      (sweep.side === 'buy' ? 'Highs swept' : 'Lows swept') + ' · ' + fmt(sweep.p) : 'No sweep in range');
    put('quickSweepTime',ready && candle ? dayTime(candle.t * 1000) : '');

    const trends = TFK.flatMap(tf => {
      const bars = S.bars[tf];
      return bars?.length >= 60 && (isDemo || !S.stale[tf]) ? [tfSummary(tf,bars).tr[0]] : [];
    });
    const up = trends.filter(label => label === 'Up').length;
    const down = trends.filter(label => label === 'Down').length;
    put('quickMtf',trends.length ? up + ' up · ' + down + ' down · ' + (trends.length-up-down) + ' range' : 'Waiting for candles');
    put('quickMtfCoverage', trends.length ? trends.length + '/' + TFK.length + ' timeframes ready' : '');
    renderQuickSetups();
  }

  function renderSide() {
    var A = S.A;
    if (S.tab === 'overview') { renderGoldOverview(); renderBrief(); renderPatterns(); renderQuickRead(A); }
    if (!A) {
      ['gauge','votes','sigs','levelsAbove','levelsBelow','pockets','pools','sweeps'].forEach(id => put(id,''));
      $('ladder').hidden = $('jumpLevelPrice').hidden = true;
      $('levelsWaiting').hidden = false;
      $('srContext').hidden = true;
      put('liqContext','Chart levels');
      if (S.tab === 'liquidity') ['pockets','pools','sweeps'].forEach(id => put(id,'Waiting for chart data…'));
      put('levelsContext','Price ladder');
      put('verdict','—'); put('sumTf',S.tf); put('atrv','—');
      ['cb','cn','cs'].forEach(id => put(id,'0'));
      renderMTF();
      $('srTf').tBodies[0].textContent='';
      ladderHtml = srHtml = '';
      if (S.tab === 'setups') renderSetups();
      return;
    }
    var R = A.rating;
    $('sumTf').textContent = S.tf + ' chart' + (A.forming ? ' · includes live bar' : '');
    $('verdict').textContent = R.label;
    $('verdict').style.color = R.score >= 0.1 ? C.up : R.score <= -0.1 ? C.down : C.fg;
    drawGauge(R.score);
    $('cb').textContent = R.buy; $('cn').textContent = R.neutral; $('cs').textContent = R.sell;
    $('votes').textContent = R.list.length + ' signals · score ' + (R.score >= 0 ? '+' : '') + R.score.toFixed(2) +
      (R.ma != null ? ' (MA ' + (R.ma >= 0 ? '+' : '') + R.ma.toFixed(2) + ', osc ' + (R.osc >= 0 ? '+' : '') + R.osc.toFixed(2) + ')' : '') +
      (R.missing.length ? ' · not available: ' + R.missing.join(', ') : '');
    var h = '';
    if (S.tab === 'overview') [['ma', 'Moving averages'], ['osc', 'Oscillators']].forEach(function (g) {
      h += '<div class="lbl g">' + g[1] + '</div>';
      R.list.filter(function (x) { return x.g === g[0]; }).forEach(function (x) {
        h += '<span class="nm">' + x.name + '</span><span class="val">' + (x.val == null ? '' : fmt(x.val, Math.abs(x.val) > 500 ? 2 : 1)) + '</span>' + pill(x.s);
      });
    });
    if (S.tab === 'overview') $('sigs').innerHTML = h;
    $('atrv').textContent = fmt(A.atr) + ' (' + S.tf + ')';
    if (S.tab === 'overview') renderMTF(); else if (S.tab === 'levels') renderLadder(); else if (S.tab === 'setups') renderSetups(); else if (S.tab === 'liquidity') renderLiq();
    updateHud(); updateCountdown();
  }

  // the shapes and trend lines found on this timeframe, as text: the same objects the chart draws
  function renderPatterns() {
    var A = S.A, L = $('patL'); $('patTf').textContent = S.tf + ' · closed candles';
    if (!A || A.patternCount < 31) { L.innerHTML = '<li><span class="none">Needs 31 consecutive closed candles.</span></li>'; return; }
    var last = A.nc - 1, h = '', px = fmt, n = 0;
    A.pat.forEach(function (p) {
      var up = p.dir > 0, tri = patTri(p), brk = p.brk >= 0, age = last - (brk ? p.brk : p.end), failed = p.state === 'failed';
      var st = !brk ? ['Forming', 'n'] : failed ? ['Failed', 'n'] : p.brkDir > 0 ? ['Broke up', 'b'] : ['Broke down', 's'];
      var ago = function (n) { return n === 0 ? 'on the last closed candle' : n + (n === 1 ? ' candle' : ' candles') + ' ago'; };
      var key = tri ? 'A close beyond either edge breaks it' : 'A close ' + (up ? 'above ' : 'below ') + px(p.key) + ' breaks it';
      var d = p.start != null ? (p.end - p.start + 1) + ' candles. ' : '';
      d += failed ? 'Broke ' + (p.brkDir > 0 ? 'up ' : 'down ') + ago(age) + ', then failed ' + ago(last - p.fail) + ': a close went back ' + (p.brkDir > 0 ? 'below ' : 'above ') +
          px(p.far) + ', the other side of the shape, so its target no longer applies.'
        : brk ? 'Broke ' + ago(age) + (p.target != null ? '; target ' + px(p.target) + ' (height ' + px(p.height) + ').' : '.')
        : key + (tri ? '; the widest height is ' + px(p.height) + '.' : '; its height of ' + px(p.height) + ' would then point to about ' + px(up ? p.key + p.height : p.key - p.height) + '.');
      h += '<li><span class="t">' + esc(PAT_NAME[p.kind]) + '</span><span class="pill ' + st[1] + '">' + st[0] + '</span><span class="d">' + d + '</span></li>';
      n++;
    });
    A.tl.forEach(function (t) {
      // the line's price on the newest candle, as its label on the chart shows it, against the price now
      var up = t.kind === 'up', now = tlAt(t, A.B.length - 1), c = A.price, brk = t.state === 'broken', ago = last - t.brk;
      var st = brk ? [up ? 'Broke down' : 'Broke up', up ? 's' : 'b'] : ['Intact', 'n'];
      // the mark drawn on its second point (swingMarks) compares that swing with the last six of its kind, not with the
      // line's first point, so a rising line's second low can be marked LL: say so where it is
      var k2 = -1; A.sw.forEach(function (x, k) { if (x.i === t.i1 && x.type === (up ? 'L' : 'H')) k2 = k; });
      var lab = k2 >= 0 && A.swl ? A.swl[k2] : null;
      var d = 'Through two swing ' + (up ? 'lows, the later one higher' : 'highs, the later one lower') + ', ' + t.touches + ' touches. ' +
        (lab && lab !== (up ? 'HL' : 'LH') ? 'Its second point is marked ' + lab + ' on the chart: that mark compares it with the last six swing ' + (up ? 'lows' : 'highs') + ', not with the line\'s first point. ' : '') +
        (brk ? 'Broke ' + (ago === 0 ? 'on the last closed candle' : ago + (ago === 1 ? ' candle' : ' candles') + ' ago') + '. ' : '') +
        'The line is at ' + px(now) + ' now; price is ' + px(Math.abs(c - now)) + (c >= now ? ' above' : ' below') + ' it.';
      h += '<li><span class="t">' + (up ? 'Up' : 'Down') + ' trend line</span><span class="pill ' + st[1] + '">' + st[0] + '</span><span class="d">' + d + '</span></li>';
      n++;
    });
    L.innerHTML = n ? h : '<li><span class="none">No pattern or trend line found on this timeframe’s closed candles.</span></li>';
  }

  var mtfCache = {};
  function tfSummary(k, B) {
    var n = B.length - 1, key = (S.rev[k] || 0) + ':' + B.length + ':' + B[n].t + ':' + B[n].c + ':' + B[n].h + ':' + B[n].l + ':' + B[n].v;
    if (mtfCache[k] && mtfCache[k].key === key) return mtfCache[k];
    var I = indicators(B, TF[k].sec), c = B[n].c, R = rate(B, I);
    var e20 = I.ema20[n], e50 = I.ema50[n], e200 = I.ema200[n];
    var tr = e20 > e50 && (e200 == null || c > e200) ? ['Up', 'pos'] : e20 < e50 && (e200 == null || c < e200) ? ['Down', 'neg'] : ['Range', ''];
    return (mtfCache[k] = { key: key, tr: tr, r: I.rsi[n], hs: I.hist[n], label: R.label });
  }
  // five bands that match the verdict thresholds (±0.1, ±0.5 of the score)
  var BANDS = [[-90, -45, 'down', 1], [-45, -9, 'down', 0.55], [-9, 9, 'sub', 0.45], [9, 45, 'up', 0.55], [45, 90, 'up', 1]];
  function polar(a, r) { var t = (a - 90) * Math.PI / 180; return [90 + r * Math.cos(t), 92 + r * Math.sin(t)]; }
  function arc(a0, a1, r) { var p0 = polar(a0, r), p1 = polar(a1, r); return 'M' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) + ' A' + r + ' ' + r + ' 0 0 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2); }
  function drawGauge(score) {
    var a = clamp(score, -1, 1) * 90, svg = '', tip = polar(a, 65);
    BANDS.forEach(function (b) {
      var on = a >= b[0] && a <= b[1];
      svg += '<path d="' + arc(b[0] + 1.5, b[1] - 1.5, 70) + '" fill="none" stroke-width="' + (on ? 11 : 8) + '" stroke="' + C[b[2]] + '" stroke-opacity="' + (on ? 1 : b[3] * 0.86) + '"/>';
    });
    svg += '<text x="20" y="103" text-anchor="middle">SELL</text><text x="160" y="103" text-anchor="middle">BUY</text><text x="90" y="12" text-anchor="middle">NEUTRAL</text>';
    svg += '<line x1="90" y1="92" x2="' + tip[0].toFixed(2) + '" y2="' + tip[1].toFixed(2) + '" stroke="' + C.fg + '" stroke-width="2.5" stroke-linecap="round"/>';
    svg += '<circle cx="90" cy="92" r="5.5" fill="' + C.gold + '" stroke="' + C.panel + '" stroke-width="2"/>';
    $('gauge').innerHTML = svg;
  }

  function renderMTF() {
    var rows = '';
    TFK.forEach(function (k) {
      var B = S.bars[k];
      if (!B || B.length < 60) { rows += '<tr><td class="num">' + k + '</td><td colspan="4" class="empty">' + (S.src === 'snapshot' ? 'no data' : 'loading…') + '</td></tr>'; return; }
      var M = tfSummary(k, B), tr = M.tr, r = M.r, hs = M.hs, R = { label: M.label };
      rows += '<tr' + (k === S.tf ? ' class="cur"' : '') + '><td class="num">' + k + '</td><td class="' + tr[1] + '">' + tr[0] + '</td><td class="r num">' + fmt(r, 1) +
        '</td><td class="r num ' + (hs >= 0 ? 'pos' : 'neg') + '">' + (hs >= 0 ? '▲' : '▼') + '</td><td class="r">' + pillLabel(R.label) + '</td></tr>';
    });
    $('mtf').tBodies[0].innerHTML = rows;
  }

  // a timeframe's zones split by the price now: the nearest n resistances above and supports below
  function srNear(k, p, n) {
    var z = zonesFor(k) || [];
    return { ok: !!zonesFor(k), R: z.filter(function (q) { return q.mid > p; }).sort(function (a, b) { return a.mid - b.mid; }).slice(0, n),
      S: z.filter(function (q) { return q.mid <= p; }).sort(function (a, b) { return b.mid - a.mid; }).slice(0, n) };
  }
  // support and resistance of every timeframe, nearest two each side; a tap arms an alert at the level
  var srHtml = '';
  function renderSrTf() {
    var A = S.A; if (!A) return;
    var p = A.price, atr = A.atr || 1;
    put('srContext',S.tf + ' chart').hidden = false;
    var btn = function (q, kind, k) {
      var nm = (kind === 'R' ? 'Resistance ' : 'Support ') + k + (q.hits > 1 ? ' ×' + q.hits : ''), d = q.mid - p, on = alertAt(q.mid) >= 0;
      return '<button type="button" class="srp ' + kind + '" data-p="' + q.mid + '" data-n="' + esc(nm) + '" aria-pressed="' + on + '" title="' + esc(nm) + ' · ' + fmt(q.bot) + '–' + fmt(q.top) +
        ' · ' + (d >= 0 ? '+' : '') + fmt(d) + ' (' + (Math.abs(d) / atr).toFixed(1) + '× ' + S.tf + ' ATR) · tap for an alert" aria-label="' + (on ? 'Cancel the alert at ' : 'Alert me at ') + fmt(q.mid) + ', ' + esc(nm) + '">' +
        '<span class="srp-top"><span class="srp-price">' + fmt(q.mid) + '</span><i class="srp-bell">' + BELL + '</i></span><span class="srp-meta"><small>' +
        (d >= 0 ? '+' : '−') + fmt(Math.abs(d), 1) + '</small>' + (q.hits > 1 ? '<span class="srp-touches">×' + q.hits + '</span>' : '') + '</span></button>';
    };
    var rows = TFK.map(function (k) {
      var sr = srNear(k, p, 2), current = k === S.tf;
      var header = '<th scope="row" class="num"' + (current ? ' aria-current="true"' : '') + '><span class="sr-tf">' + k + '</span></th>';
      var cell = function (list, kind) {
        return list.length ? list.map(function (q) { return btn(q, kind, k); }).join('') : '<span class="sr-empty">No level in range</span>';
      };
      return '<tr' + (current ? ' class="cur"' : '') + '>' + header +
        (sr.ok ? '<td class="r">' + cell(sr.S, 'S') + '</td><td class="r">' + cell(sr.R, 'R') + '</td>' :
          '<td colspan="2"><span class="sr-empty">' + (S.src === 'snapshot' ? 'Not in this snapshot' : 'Loading levels…') + '</span></td>') + '</tr>';
    }).join('');
    if (rows === srHtml) return;
    var el = $('srTf').tBodies[0], fe = document.activeElement, fp = fe && el.contains(fe) ? fe.dataset.p : null;
    srHtml = rows; el.innerHTML = rows;
    if (fp) { var nb = el.querySelector('.srp[data-p="' + fp + '"]'); if (nb) nb.focus({ preventScroll: true }); }
  }
  function renderLadder() {
    renderSrTf();
    var A = S.A, p = A.price, lv = [];
    function add(price, name, color) { if (price != null && isFinite(price)) lv.push({ p: price, name: name, color: color }); }
    A.sr.forEach(function (z) { add(z.mid, zoneName(z) + ' ' + S.tf + (z.hits > 1 ? ' ×' + z.hits : ''), C.sr); });
    // every other timeframe's nearest support and resistance (the full set is in the table below)
    TFK.forEach(function (k) {
      if (k === S.tf) return;
      var sr = srNear(k, p, 1);
      if (sr.R[0]) add(sr.R[0].mid, 'Resistance ' + k + (sr.R[0].hits > 1 ? ' ×' + sr.R[0].hits : ''), C.sr);
      if (sr.S[0]) add(sr.S[0].mid, 'Support ' + k + (sr.S[0].hits > 1 ? ' ×' + sr.S[0].hits : ''), C.sr);
    });
    A.conf.forEach(function (o) { add(o.mid, 'Confluence ' + o.tfs.join(' + '), C.conf); });
    if (A.piv) ['P', 'R1', 'R2', 'R3', 'S1', 'S2', 'S3', 'PDH', 'PDL', 'PWH', 'PWL'].forEach(function (k) {
      var per = { D: 'Daily', W: 'Weekly', M: 'Monthly' }[A.piv.mode];
      var nm = { P: per + ' pivot', PDH: 'Prev day high', PDL: 'Prev day low', PWH: 'Prev week high', PWL: 'Prev week low' }[k] || (per + ' ' + k);
      add(A.piv[k], nm, k === 'P' ? C.piv : /^(R|PDH|PWH)/.test(k) ? C.bear : C.bull);
    });
    var n = A.B.length - 1;
    add(A.I.ema200[n], 'EMA 200', C.ema200); add(A.I.vwap[n], 'VWAP', C.vwap);
    if (A.vp && S.on.vp) { add(A.vp.poc, 'Volume POC', C.gold); }
    if (S.on.heat) {
      A.liq.above.forEach(function (x) { add(x.p, 'Hyp. short-liq level', C.up); });
      A.liq.below.forEach(function (x) { add(x.p, 'Hyp. long-liq level', C.down); });
    }
    A.eq.forEach(function (e) { add(e.p, e.t === 'H' ? 'Equal highs' : 'Equal lows', C.liq); });
    if (A.pools.above[0]) add(A.pools.above[0].p, 'Untaken high (liquidity)', C.liq);
    if (A.pools.below[0]) add(A.pools.below[0].p, 'Untaken low (liquidity)', C.liq);
    A.ob.forEach(function (o) { add((o.top + o.bot) / 2, o.dir === 1 ? 'Bull order block' : 'Bear order block', o.dir === 1 ? C.bull : C.bear); });
    A.fvg.forEach(function (g) { add((g.top + g.bot) / 2, g.dir === 1 ? 'Fair value gap ↑' : 'Fair value gap ↓', g.dir === 1 ? C.bull : C.bear); });
    if (A.sess && A.sess.last) {
      var asd = A.sess.last.forming ? 'forming' : new Date(A.sess.last.start * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      add(A.sess.last.hi, 'Asia high · ' + asd, C.muted); add(A.sess.last.lo, 'Asia low · ' + asd, C.muted);
    }
    S.levels.forEach(function (q) { add(q, levelInfo[q]?.label || 'My level', C['gold-soft']); });
    var step = p > 1000 ? 50 : 10, r0 = Math.floor(p / step) * step;
    add(r0 + step, 'Round number', C.muted); add(r0, 'Round number', C.muted);
    // one row per price: a single swing low can be a support zone, the untaken low and the Asia low at once;
    // listed together it takes one row (in the order added, strongest first) instead of three
    var one = [];
    lv.forEach(function (x) {
      var m = one.find(function (y) { return Math.abs(y.p - x.p) < 0.01; });
      if (!m) one.push({ p: x.p, name: x.name, color: x.color });
      else if ((' · ' + m.name + ' · ').indexOf(' · ' + x.name + ' · ') < 0) m.name += ' · ' + x.name;
    });
    lv = one;
    var above = lv.filter(function (x) { return x.p > p; }).sort(function (a, b) { return a.p - b.p; }).slice(0, 8).reverse();
    var below = lv.filter(function (x) { return x.p < p; }).sort(function (a, b) { return b.p - a.p; }).slice(0, 8);
    function row(x, index, group) {
      var d = x.p - p, on = alertAt(x.p) >= 0;
      var nearest = group === 'above' ? index === above.length - 1 : index === 0;
      var atr = A.atr > 0 ? (Math.abs(d) / A.atr).toFixed(1) + '× ATR' : '— ATR';
      return '<div class="row' + (nearest ? ' near-level' : '') + '"><i class="k" aria-hidden="true" style="background:' + x.color +
        '"></i><span class="t" title="' + esc(x.name) + '">' + esc(x.name) +
        '</span><span class="level-values"><strong class="p">' + fmt(x.p) +
        '</strong><span class="d" title="' + (d / p * 100).toFixed(2) +
        '% from price"><span class="level-delta">' + (d >= 0 ? '+' : '−') + fmt(Math.abs(d)) +
        '</span><span class="level-atr">' + atr + '</span></span></span>' +
        '<button type="button" class="bell" data-p="' + x.p + '" data-n="' + esc(x.name) +
        '" aria-pressed="' + on + '" aria-label="' + (on ? 'Cancel the alert at ' : 'Alert me at ') + fmt(x.p) +
        ', ' + esc(x.name) + '">' + BELL + '</button></div>';
    }
    var lad = $('ladder'), fe = document.activeElement, fp = fe && lad.contains(fe) && fe.classList.contains('bell') ? fe.dataset.p : null;
    lad.hidden = $('jumpLevelPrice').hidden = false;
    $('levelsWaiting').hidden = true;
    put('levelsContext','Price ladder · ' + S.tf + ' · ' + (binance ? 'USDT' : 'USD'));
    put('levelCurrentPrice',fmt(p));
    put('levelsAboveCount',above.length + (above.length === 1 ? ' level' : ' levels'));
    put('levelsBelowCount',below.length + (below.length === 1 ? ' level' : ' levels'));
    var top = above.map((x,i) => row(x,i,'above')).join('') || '<p class="empty">No levels above in range.</p>';
    var bottom = below.map((x,i) => row(x,i,'below')).join('') || '<p class="empty">No levels below in range.</p>';
    var html = top + bottom;
    if (html === ladderHtml) return;
    ladderHtml = html;
    $('levelsAbove').innerHTML = top; $('levelsBelow').innerHTML = bottom;
    if (fp) { var nb = lad.querySelector('.bell[data-p="' + fp + '"]'); if (nb) nb.focus({ preventScroll: true }); }
  }
  var ladderHtml = '', BELL = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5V5.6a3 3 0 0 1 6 0v2.9l1 1H2zM5 10.6h2"/></svg>';

  function renderLiq() {
    var A = S.A, B = A.B;
    put('liqContext',S.tf + ' · ' + (binance ? 'USDT' : 'USD'));
    function distance(d) { return (d >= 0 ? '+' : '−') + fmt(Math.abs(d)); }
    function poolGroup(items, upper) {
      var rows = items.map(function (s) {
        return '<li><span><strong>' + (upper ? 'Swing high' : 'Swing low') + '</strong><small>' +
          dayTime(B[s.i].t * 1000) + '</small></span><span><strong class="liq-price">' + fmt(s.p) +
          '</strong><small>' + distance(s.p - A.price) + ' from price</small></span></li>';
      }).join('');
      return '<div class="liq-list ' + (upper ? 'liq-high' : 'liq-low') + '"><h3>' + (upper ? 'Above price · untaken highs' : 'Below price · untaken lows') +
        '</h3>' + (rows ? '<ul>' + rows + '</ul>' : '<p class="liq-empty">' + (upper ? 'No untaken highs in range.' : 'No untaken lows in range.') + '</p>') + '</div>';
    }
    $('pools').innerHTML = poolGroup(A.pools.above.slice().reverse(), true) + poolGroup(A.pools.below, false);

    var rec = A.swp.slice().reverse();
    $('sweeps').innerHTML = rec.length ? '<ol class="liq-sweep-list">' + rec.map(function (s) {
      var upper = s.side === 'buy';
      return '<li class="' + (upper ? 'liq-high' : 'liq-low') + '"><span><strong class="sweep-label">' + (upper ? 'Highs swept' : 'Lows swept') +
        '</strong><small>' + dayTime(B[s.i].t * 1000) + '</small></span><span><strong class="liq-price">' + fmt(s.p) +
        '</strong><small>Wick ' + (upper ? '+' : '−') + fmt(Math.abs(s.ext - s.p)) + '</small></span></li>';
    }).join('') + '</ol>' : '<p class="liq-empty">No sweeps in the loaded range.</p>';

    var mx = Math.max.apply(null, A.liq.above.concat(A.liq.below).map(function (x) { return x.w; }).concat([1e-9]));
    function scenarioGroup(items, upper) {
      if (!items.length) return '';
      return '<div class="scenario-group"><h3>' + (upper ? 'Short liquidation scenarios' : 'Long liquidation scenarios') + '</h3>' + items.map(function (x) {
        var weight = (x.w / mx * 100).toFixed(0);
        return '<div class="scenario-row"><span class="scenario-meter" role="img" aria-label="Relative model weight ' + weight +
          '%"><i style="width:' + weight + '%;background:' + (upper ? C.up : C.down) + '"></i></span><strong>' +
          fmt(x.p, 1) + '</strong></div>';
      }).join('') + '</div>';
    }
    $('pockets').innerHTML = scenarioGroup(A.liq.above.slice().sort(function (a, b) { return b.p - a.p; }), true) +
      '<div class="scenario-current"><span>Current price</span><strong>' + fmt(A.price, 1) + '</strong></div>' +
      scenarioGroup(A.liq.below, false) + (!A.liq.above.length && !A.liq.below.length ? '<p class="liq-empty">No modeled levels in range.</p>' : '');
  }
  // the quote bar is redrawn at most once per animation frame, however fast quotes arrive
  var hdrFrame = 0;
  function renderHeader() {
    if (hdrFrame) return;
    hdrFrame = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () { hdrFrame = 0; drawHeader(); });
  }
  function renderGoldOverview() {
    const t = S.tick;
    const price = t?.mid;
    const valid = Number.isFinite(price);
    put('goldSource', isDemo ? S.demo?.label || 'Replay' : venue + ' Spot');
    $('goldStats').hidden = isDemo;
    put('goldFrame', S.tf);
    put('goldHigh',fmt(t?.high));
    put('goldLow',fmt(t?.low));
    const pct = t?.pct;
    const change = put('goldChange',Number.isFinite(pct) ? (pct > 0 ? '+' : '') + pct.toFixed(2)+'%' : '—');
    change.className = pct > 0 ? 'pos' : pct < 0 ? 'neg' : '';
    put('goldPrice',fmt(price));
    const levels = valid && S.A ? srNear(S.tf,price,2) : null;
    for (const side of ['S','R']) {
      for (let i=0;i<2;i++) put('gold'+side+(i+1),fmt(levels?.[side][i]?.mid));
    }
  }
  function drawHeader() {
    if (S.tab === 'overview') renderGoldOverview();
    var t = S.tick, pe = $('price'), prev = drawHeader.v;
    if (!Number.isFinite(t?.mid)) {
      ['price','bid','ask','spr','dh','dl'].forEach(id => put(id,'—'));
      put('chg','');
      $('rmark').hidden = true;
      pe.classList.remove('tick-up','tick-down');
      drawHeader.v = null;
      if (document.title !== pair + ' Terminal') document.title = pair + ' Terminal';
      return;
    }
    var last = t.mid;
    put('price', fmt(last));
    if (prev != null && last !== prev) {
      pe.classList.toggle('tick-up', last > prev); pe.classList.toggle('tick-down', last < prev);
      clearTimeout(drawHeader.ft); drawHeader.ft = setTimeout(function () { pe.classList.remove('tick-up', 'tick-down'); }, 700);
    }
    drawHeader.v = last;
    var title = (S.flash ? '🔔 ' + S.flash + ' · ' : '') + fmt(last) + ' · ' + assetCode + ' Terminal';
    if (document.title !== title) document.title = title;
    var ce = put('chg', !Number.isFinite(t.pct) ? '' : (t.pct >= 0 ? '+' : '') + t.pct.toFixed(2) + '% today'), cc = 'chg num ' + (t.pct >= 0 ? 'pos' : 'neg');
    if (ce.className !== cc) ce.className = cc;
    // a price worked out from recorded candles has no bid, ask or spread to show (audit C5)
    put('bid', t.est ? '—' : fmt(t.bid)); put('ask', t.est ? '—' : fmt(t.ask)); put('spr', t.est ? '—' : fmt(t.spread));
    put('dh', fmt(t.high)); put('dl', fmt(t.low));
    var rng = t.high - t.low, rm = $('rmark'), left = (rng > 0 && isFinite(rng) ? clamp((t.mid - t.low) / rng * 100, 0, 100) : 50).toFixed(1) + '%';
    rm.hidden = !Number.isFinite(rng);
    if (rm.style.left !== left) rm.style.left = left;
  }

  /* ================= alerts ================= */
  // a level alert fires once, on the first live quote at or beyond the level in the direction it was armed
  function levelHits(levels, mid) {
    var out = []; levels.forEach(function (x, i) { if (x.dir === 1 ? mid >= x.p : mid <= x.p) out.push(i); }); return out;
  }
  var alCursor = {}, alLog = [], audioCtx = null, alLines = [];
  function alertAt(p) { for (var i = 0; i < AL.levels.length; i++) if (Math.abs(AL.levels[i].p - p) < 0.005) return i; return -1; }
  function saveAlerts() { store('alerts', AL); }
  function announce(text) { var el = $('srLive'); el.textContent = ''; setTimeout(function () { el.textContent = text; }, 30); }
  function primeAudio() {
    try {
      if (!audioCtx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
  }
  function beep() {
    try {
      primeAudio(); if (!audioCtx || audioCtx.state !== 'running') return;
      var t0 = audioCtx.currentTime;
      [880, 1320].forEach(function (f, k) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain(), s = t0 + k * 0.18;
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.16, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
        o.connect(g); g.connect(audioCtx.destination); o.start(s); o.stop(s + 0.18);
      });
    } catch (e) {}
  }
  function fireAlert(title, body) {
    alLog.unshift({ at: Date.now(), title: title, body: body }); alLog = alLog.slice(0, 6);
    toast('<b>' + esc(title) + '</b> · ' + esc(body), 9000);
    announce(title + '. ' + body);
    if (AL.sound) beep();
    if (document.hidden) {
      S.flash = title; renderHeader();
      if (AL.notify && window.Notification && Notification.permission === 'granted') {
        try { new Notification(assetCode + ' Terminal · ' + title, { body: body, tag: assetCode + '-' + title }); } catch (e) {}
      }
    }
    renderAlerts();
  }
  function armLevel(p, name) {
    if (isDemo) { toast('Level alerts use fresh market trades.'); return; }
    var i = alertAt(p), cur = S.tick ? S.tick.mid : S.A ? S.A.price : null;
    if (i >= 0) { AL.levels.splice(i, 1); announce('Alert at ' + fmt(p) + ' cancelled'); }
    else if (cur == null || !isFinite(cur) || cur === p) return;
    else { AL.levels.push({ p: p, dir: p > cur ? 1 : -1, name: name }); primeAudio(); announce('Alert set at ' + fmt(p) + ', ' + name); }
    AL.levels = AL.levels.slice(-24);
    // the pressed state shows at once; the ladder catches up on its next refresh
    var on = alertAt(p) >= 0;
    Array.prototype.forEach.call(document.querySelectorAll('#ladder .bell, #srTf .srp'), function (b) { if (Math.abs(+b.dataset.p - p) < 0.005) b.setAttribute('aria-pressed', String(on)); });
    saveAlerts(); renderAlerts(); ladderHtml = ''; srHtml = ''; scheduleSide();
  }
  function checkLevelAlerts(mid) {
    var hit = levelHits(AL.levels, mid); if (!hit.length) return;
    var fired = hit.map(function (i) { return AL.levels[i]; });
    AL.levels = AL.levels.filter(function (x, i) { return hit.indexOf(i) < 0; });
    saveAlerts();
    var late = '';
    fired.forEach(function (x) { fireAlert(x.name + ' reached', pair + ' ' + fmt(mid) + (x.dir === 1 ? ' rose to ' : ' fell to ') + fmt(x.p) + late); });
    ladderHtml = ''; scheduleSide();
  }
  // Structure and sweep alerts read only finalized exchange OHLC candles.
  function checkEventAlerts() {
    var A = S.A; if (!A || S.src !== exchange) return;
    var B = A.B, nC = saBars(S.tf).length, newest = -1, i;
    var fin = function (k) { return k >= 0 && k < nC && B[k].open === false; };
    for (i = nC - 1; i >= 0; i--) if (fin(i)) { newest = i; break; }
    if (newest < 0) return;
    var cur = alCursor[S.tf], tNew = B[newest].t;
    alCursor[S.tf] = cur == null ? tNew : Math.max(cur, tNew);
    if (cur == null || !liveNow()) return;
    var fresh = function (k) { return fin(k) && B[k].t > cur && B[k].t <= tNew; };
    if (AL.bos) A.ms.breaks.forEach(function (b) {
      if (fresh(b.to)) fireAlert(S.tf + ' ' + b.kind + (b.dir > 0 ? ' up' : ' down'), 'Close ' + (b.dir > 0 ? 'above ' : 'below ') + fmt(b.p) + ' · ' + crossTime(B[b.to].t));
    });
    if (AL.sweep) A.swp.forEach(function (s) {
      if (fresh(s.i)) fireAlert(S.tf + (s.side === 'buy' ? ' highs swept' : ' lows swept'), 'Wick through ' + fmt(s.p) + ', closed back inside · ' + crossTime(B[s.i].t));
    });
  }
  function renderAlerts() {
    [['alBos', AL.bos], ['alSweep', AL.sweep], ['alSound', AL.sound], ['alNotify', AL.notify]].forEach(function (x) { $(x[0]).setAttribute('aria-pressed', String(x[1])); });
    $('alArmed').innerHTML = AL.levels.map(function (x) {
      return '<span class="chip">' + (x.dir === 1 ? '▲ ' : '▼ ') + fmt(x.p) + '<button type="button" data-p="' + x.p + '" aria-label="Remove the alert at ' + fmt(x.p) + '">×</button></span>';
    }).join('');
    $('alLog').innerHTML = alLog.map(function (x) { return '<div><time>' + FMT.hm.format(new Date(x.at)) + '</time><b>' + esc(x.title) + '</b> · ' + esc(x.body) + '</div>'; }).join('');
    // armed levels are drawn on the chart as dashed lines with an axis label
    alLines.forEach(function (l) { try { candle.removePriceLine(l); } catch (e) {} });
    alLines = AL.levels.map(function (x) { return candle.createPriceLine({ price: x.p, color: C.gold, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'Alert' }); });
  }


  function saValTag() {
    return '<span class="sa-tag" title="No published ' + pair + ' holdout evidence for this setup">Unvalidated</span>';
  }

  /* ================= setup analyzer: on the page ================= */
  // settings, the journal of decisions made while the page was live, alert watermarks and what is on screen
  function saLoadSet() {
    var d = saDefaults(), v = loadObj('sa'), o = {};
    Object.keys(d).forEach(function (k) {
      var x = v[k];
      if (k === 'types' || k === 'alerts') { o[k] = {}; Object.keys(d[k]).forEach(function (t) { o[k][t] = x && typeof x[t] === 'boolean' ? x[t] : d[k][t]; }); }
      else if (k === 'split') o[k] = Array.isArray(x) && x.length === 3 && x.every(function (q) { return typeof q === 'number' && q >= 0; }) && x[0] + x[1] + x[2] === 100 ? x.slice() : d[k].slice();
      else if (typeof d[k] === 'number') o[k] = typeof x === 'number' && isFinite(x) ? x : d[k];
      else if (typeof d[k] === 'boolean') o[k] = typeof x === 'boolean' ? x : d[k];
      else o[k] = typeof x === 'string' ? x : d[k];
    });
    if (['A', 'B', 'C'].indexOf(o.minGrade) < 0) o.minGrade = d.minGrade;
    if (o.entry !== 'market' && o.entry !== 'limit') o.entry = d.entry;
    if (!(o.lotStep > 0)) o.lotStep = d.lotStep;
    if (!(o.contract > 0)) o.contract = d.contract;
    if (v.ver !== 2) { o.types = d.types; o.alerts = d.alerts; }
    o.ver = 2;
    return o;
  }
  // the journal: setups published while live keep their entry, stop and targets forever; events are only added
  // every field read back from storage is checked (types, known names, finite numbers); a record that does not fit
  // is dropped, so damaged or edited storage can neither break the panel nor put markup into it
  // Unscoped legacy journals cannot be attributed safely. Never auto-import them.
  var SA_JKEY = null;
  function switchJournal(scope) {
    const key = scope ? 'saJournal.v2.' + scope : null;
    if (SA_JKEY === key) return;
    if (SA.jTimer) {
      clearTimeout(SA.jTimer);
      flushJournal();
    }
    SA_JKEY = key;
    SA.J = saLoadJournal();
    SA.out = {}; SA.key = {}; SA.html = ''; SA.sel = null; SA.why = {};
    SA.pendingShow = null;
    SA.hl = null; SA.hits = [];
    $('saBody').replaceChildren();
    saTick();
    if (S.tab === 'setups') renderSetups();
    overlay.refresh();
  }
  function saLoadJournal() {
    var v = SA_JKEY ? loadObj(SA_JKEY) : {}, J = { scalp: {}, intraday: {} };
    var ST = ['PENDING', 'ACTIVE', 'TP1', 'TP2', 'TP3', 'SL', 'BE', 'TIMEOUT', 'EXPIRED', 'INVALIDATED'];
    var EV = ['CREATED', 'FILLED', 'TP_HIT', 'SL_HIT', 'BE', 'EXPIRED', 'INVALIDATED', 'TIMEOUT'];
    var num = function (x) { return typeof x === 'number' && isFinite(x); }, str = function (x) { return typeof x === 'string' && x.length <= 240; };
    ['scalp', 'intraday'].forEach(function (id) {
      var src = v[id] && typeof v[id] === 'object' ? v[id] : {};
      Object.keys(src).forEach(function (k) {
        var r = src[k];
        if (!/^[si][ABCD][LS]\d{9,11}$/.test(k) || k[0] !== id[0]) return;   // ids are mode, type, side and candle time
        if (!r || typeof r !== 'object' || !num(r.t) || (r.d !== 1 && r.d !== -1) || !SA_TYPES[r.type] || !TF[r.tf] || !num(r.entry) || !num(r.sl)) return;
        var o = { id: k, mode: id, type: r.type, d: r.d, tf: r.tf, t: r.t, sig: num(r.sig) ? r.sig : r.t, entry: r.entry, sl: r.sl };
        if (r.rej != null) { if (str(r.rej)) { o.rej = r.rej; J[id][k] = o; } return; }
        if (!Array.isArray(r.tps) || r.tps.length !== 3 || !r.tps.every(num) || ['A', 'B', 'C'].indexOf(r.grade) < 0 || !num(r.score) || !Array.isArray(r.ev)) return;
        o.tps = r.tps.slice(); o.grade = r.grade; o.score = r.score; o.limit = r.limit === true; o.sp = num(r.sp) ? r.sp : 0;
        o.tpn = [0, 1, 2].map(function (q) { return Array.isArray(r.tpn) && str(r.tpn[q]) ? r.tpn[q] : ''; });
        o.via = str(r.via) ? r.via : ''; o.sess = str(r.sess) ? r.sess : ''; o.conflict = r.conflict === true; o.fromT = num(r.fromT) ? r.fromT : null; o.live = r.live === true;
        o.checks = Array.isArray(r.checks) ? r.checks.filter(function (c) { return Array.isArray(c) && str(c[0]) && num(c[1]); }).map(function (c) { return [c[0], c[1], c[2] === true]; }) : null;
        o.ev = r.ev.filter(function (e) { return e && EV.indexOf(e.k) >= 0 && num(e.t) && num(e.p) && (e.n == null || e.n === 1 || e.n === 2 || e.n === 3); })
          .map(function (e) { var x = { k: e.k, t: e.t, p: e.p }; if (e.n != null) x.n = e.n; if (e.amb === true) x.amb = true; if (e.gap === true) x.gap = true; if (e.be === true) x.be = true; return x; });
        o.status = ST.indexOf(r.status) >= 0 ? r.status : 'ACTIVE'; o.R = num(r.R) ? r.R : 0; o.done = r.done === true; o.tp1 = r.tp1 === true; o.amb = r.amb === true; o.gap = r.gap === true;
        var c = r.cfg;
        o.cfg = c && num(c.pend) && num(c.hold) && typeof c.be === 'boolean' && Array.isArray(c.split) && c.split.length === 3 && c.split.every(function (x) { return num(x) && x >= 0; }) && c.split[0] + c.split[1] + c.split[2] > 0
          ? { pend: c.pend, hold: c.hold, be: c.be, split: c.split.slice() } : null;
        o.fill = r.fill === true ? true : null;
        o.rr = o.tps.map(function (x) { return (x - o.entry) * o.d / Math.abs(o.entry - o.sl || 1); });
        J[id][k] = o;
      });
    });
    return J;
  }
  var SA = { set: saLoadSet(), mode: load('saMode', 'scalp') === 'intraday' ? 'intraday' : 'scalp', out: {}, key: {}, zc: {}, J: saLoadJournal(),
    wm: loadObj('saWm'), boot: Date.now() / 1000, hide: [], sel: null, hl: null, hits: [], rev: 0, html: '', jTimer: null, why: {} };
  var setupViews = ['active', 'liq', 'hist', 'stats'];
  SA.view = setupViews.includes(load('saView', 'active')) ? load('saView', 'active') : 'active';
  SA.allCand = false;
  SA.hide = (function () { var v = load('saHide', []); return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string'; }).slice(-100) : []; })();
  function saSave() { store('sa', SA.set); SA.rev++; }
  function saSaveJournal() {
    clearTimeout(SA.jTimer);
    SA.jTimer = setTimeout(flushJournal, 1500);
  }
  function flushJournal() {
    SA.jTimer = null;
    if (!SA_JKEY) return;
    ['scalp', 'intraday'].forEach(function (id) {   // keep the newest 300 records per mode
      var J = SA.J[id], ks = Object.keys(J);
      if (ks.length > 300) ks.sort(function (a, b) { return J[b].t - J[a].t; }).slice(300).forEach(function (k) { delete J[k]; });
    });
    store(SA_JKEY, SA.J);
  }
  function saBars(tf) { return closedPrefix(S.bars[tf]); }
  // a cheap fingerprint of a candle series: any accepted correction (a high, a low, an inserted candle) changes it
  function saHash(B) {
    var h = B.length | 0;
    for (var k = 0; k < B.length; k++) {
      var b = B[k];
      h = (Math.imul(h, 31) + (b.t | 0)) | 0; h = (Math.imul(h, 31) + Math.round(b.o * 100)) | 0; h = (Math.imul(h, 31) + Math.round(b.h * 100)) | 0;
      h = (Math.imul(h, 31) + Math.round(b.l * 100)) | 0; h = (Math.imul(h, 31) + Math.round(b.c * 100)) | 0;
    }
    return B.length + ':' + (h >>> 0);
  }

  function saGate(m) {
    if (isDemo) return {gate:null, defer:false, note:'Demo uses only candles revealed so far and the assumed spread from Settings.'};
    if (!marketState?.quote) return {gate:null, defer:true, note:'Waiting for a ' + venue + ' quote'};
    if (!liveNow()) return {gate:'Waiting for fresh ' + venue + ' trade-stream quotes', defer:false};
    if (spreadState(S.tick?.spread,SA.set.maxSpread) === 'waiting')
      return {gate:null, defer:true, note:'Waiting for fresh ' + venue + ' bid and ask'};
    const now = feed.now() / 1000;
    for (const tf of [m.ex,m.liq,m.bias]) {
      const bars = saBars(tf), step = TF[tf].sec;
      if (bars.length < 60 || S.stale[tf] || Math.floor(now/step)*step - (bars.at(-1).t+step) > step) {
        return {gate:tf + ' confirmed candles are not current', defer:false};
      }
    }
    return {gate:null, defer:false};
  }
  function saCompute(id) {
    var m = saMode(id), B = saBars(m.ex), Lb = saBars(m.liq), Xb = saBars(m.bias), H1 = saBars('1H'), H4 = saBars('4H'), D = saBars('1D');
    var g = saGate(m), li = B.length - 1, fresh = li >= 0 && (feed?.now() ?? Date.now()) / 1000 - (B[li].t + m.sec) < 2 * m.sec;
    // the key changes with any correction to any input candle, not only with a new last candle
    var key = [saHash(B), saHash(Lb), saHash(Xb), saHash(H1), saHash(H4), saHash(D), SA.rev, fresh, g.gate, g.defer, spreadState(S.tick?.spread,SA.set.maxSpread), S.src].join('|');
    if (SA.key[id] === key) return SA.out[id];
    var live = fresh && S.src === exchange ? { i: li, gate: g.gate, defer: g.defer, spread: S.tick ? S.tick.spread : SA.set.spread } : {};
    var out = saRun({ m: m, B: B, L: Lb, X: Xb, H1: H1, H4: H4, D: D, set: SA.set, frozen: isDemo ? {} : SA.J[id], live: live, zc: SA.zc });
    out.gate = g; out.fresh = fresh; out.at = Date.now();
    if (SA_JKEY && liveNow()) saJournal(id, out);
    if (!isDemo) saAlerts(id, out);
    SA.key[id] = key; SA.out[id] = out;
    return out;
  }
  function saFreeze(s) {
    var r = {};
    ['id', 'mode', 'type', 'd', 'tf', 't', 'sig', 'entry', 'sl', 'tps', 'tpn', 'rr', 'limit', 'sp', 'score', 'grade', 'checks', 'via', 'sess', 'conflict', 'fromT', 'cfg'].forEach(function (k) { if (s[k] !== undefined) r[k] = s[k]; });
    r.ev = []; return r;
  }
  function saJournal(id, out) {
    var J = SA.J[id], changed = false;
    out.setups.forEach(function (s) {
      var r = J[s.id];
      if (s.status === 'UNKNOWN') return;
      if (!r) { r = J[s.id] = saFreeze(s); if (out.fresh && s.i === out.liveI) r.live = true; changed = true; }
      if (r.done) return;   // a finished trade is final: nothing is added or changed afterwards
      // events are only appended, and only ones after the last recorded event (never an earlier, different path)
      var last = r.ev.reduce(function (m, x) { return Math.max(m, x.t); }, -Infinity);
      s.ev.forEach(function (e) { if ((e.t > last || e.t === last) && !r.ev.some(function (x) { return x.k === e.k && x.n === e.n && x.t === e.t; })) { r.ev.push(e); changed = true; } });
      if (r.status !== s.status || r.R !== s.R || r.done !== s.done) { r.status = s.status; r.R = s.R; r.done = s.done; r.tp1 = s.tp1; r.amb = s.amb; r.gap = s.gap; r.fill = s.fill != null ? true : null; changed = true; }
    });
    // every decision on the live candle is final, rejections too (later replays with a different window keep it)
    out.rejected.forEach(function (s) { if ((s.liveRej || (out.fresh && s.i === out.liveI)) && !J[s.id]) { J[s.id] = { id: s.id, mode: s.mode, type: s.type, d: s.d, tf: s.tf, t: s.t, sig: s.sig, entry: s.entry, sl: s.sl, rej: s.why }; changed = true; } });
    if (changed) saSaveJournal();
  }
  var SA_EV = { CREATED: 'New setup', FILLED: 'Entry filled', TP_HIT: 'TP hit', SL_HIT: 'SL hit', BE: 'Stopped at breakeven', EXPIRED: 'Expired', INVALIDATED: 'Invalidated', TIMEOUT: 'Timeout' };
  function saPx(p) { return fmt(p + SA.set.offset); }
  function saDir(d) { return d > 0 ? 'LONG' : 'SHORT'; }
  function saTitle(s) { return s.tf + ' ' + saDir(s.d) + ' · ' + SA_TYPES[s.type] + ' (' + s.grade + ')'; }
  // a setup event alerts once: never one from before this page opened, never one already announced
  function saAlerts(id, out) {
    var wm = Math.max(SA.wm[id] || 0, SA.boot), top = wm, on = SA.set.alerts[id] && S.src === exchange && liveNow();
    out.setups.forEach(function (s) {
      s.ev.forEach(function (e) {
        if (!(e.t > wm)) return;
        top = Math.max(top, e.t);
        if (!on || (e.k === 'FILLED' && !s.limit)) return;
        var body = e.k === 'CREATED' ? 'Entry ' + saPx(s.entry) + ' · SL ' + saPx(s.sl) + ' · TP1 ' + saPx(s.tps[0]) + ' (' + s.rr[0].toFixed(1) + 'R)'
          : e.k === 'TP_HIT' ? 'TP' + e.n + ' ' + saPx(e.p) + ' · +' + s.rr[e.n - 1].toFixed(1) + 'R'
          : e.k === 'SL_HIT' ? (e.gap ? 'Gap past the ' + (e.be ? 'stop at entry' : 'stop') + ' · out at ' + saPx(e.p) : 'SL ' + saPx(e.p) + ' · −1R' + (e.amb ? ' (same candle as a target)' : ''))
          : SA_EV[e.k] + ' · ' + saPx(e.p);
        fireAlert(saTitle(s) + (e.k === 'CREATED' ? '' : ' · ' + (e.k === 'TP_HIT' ? 'TP' + e.n + ' hit' : SA_EV[e.k])), body);
      });
    });
    if (top > (SA.wm[id] || 0)) { SA.wm[id] = top; store('saWm', SA.wm); }
  }
  function saTick() {
    if (!S.src) return;
    var before = SA.out[SA.mode];
    ['scalp', 'intraday'].forEach(function (id) { if (id === SA.mode || SA.set.alerts[id]) saCompute(id); });
    if (SA.out[SA.mode] !== before) { overlay.refresh(); if (S.tab === 'setups') renderSetups(); else if (S.tab === 'overview') renderQuickSetups(); }
    else if (S.tab === 'setups') saClock();
  }
  setInterval(saTick, 1000);

  /* ---------- setup analyzer: chart layers ---------- */
  function saShownPools(out, price) {
    var act = out.pools.filter(function (p) { return p.state === 'ACTIVE'; });
    var up = act.filter(function (p) { return p.side === 'BSL' && p.price > price; }).sort(function (a, b) { return a.price - b.price; }).slice(0, 4);
    var dn = act.filter(function (p) { return p.side === 'SSL' && p.price < price; }).sort(function (a, b) { return b.price - a.price; }).slice(0, 4);
    var ses = act.filter(function (p) { return /PD|PW|Asia|OR/.test(p.name) && up.indexOf(p) < 0 && dn.indexOf(p) < 0; });
    var gone = out.pools.filter(function (p) { return p.state !== 'ACTIVE'; }).sort(function (a, b) { return b.st - a.st; }).slice(0, 4);
    return up.concat(dn, ses, gone);
  }
  function saShownSetups(out) {
    var act = out.setups.filter(function (s) { return !s.done && SA.hide.indexOf(s.id) < 0; }).slice(-2);
    var fin = S.on.seth ? out.setups.filter(function (s) { return s.done; }).slice(-5) : [];
    if (SA.sel) out.setups.forEach(function (s) { if (s.id === SA.sel && act.indexOf(s) < 0 && fin.indexOf(s) < 0) fin.push(s); });
    return fin.concat(act);
  }
  function saExitT(s) { for (var k = s.ev.length - 1; k >= 0; k--) { var e = s.ev[k]; if (/SL_HIT|BE|TP_HIT|TIMEOUT|EXPIRED|INVALIDATED/.test(e.k)) return e.t; } return null; }
  function saGeom(s, W) {
    var exSec = saMode(s.mode).sec, i0 = tToI(s.sig), x0 = X(i0), xt = saExitT(s), x1 = s.done && xt ? X(tToI(xt - exSec)) : W;
    var bw = Math.max(1, ts.options().barSpacing);
    if (x0 == null) return null;
    x0 -= bw / 2; x1 = x1 == null ? W : Math.min(W, x1 + bw / 2);
    if (x1 < 0 || x0 > W) return null;
    return { x0: Math.max(0, x0), x1: x1, cut: x0 < 0 };
  }
  function saDrawBottom(ctx, W) {
    var out = SA.out[SA.mode]; SA.hits = [];
    if (!out || !S.A) return;
    if (S.on.lmap) saShownPools(out, S.A.price).forEach(function (p) {
      var y0 = Y(p.hi), y1 = Y(p.lo), x0 = X(tToI(p.t)); if (y0 == null || y1 == null) return;
      x0 = x0 == null ? 0 : Math.max(0, x0);
      var col = p.side === 'BSL' ? C.bsl : C.ssl, act = p.state === 'ACTIVE', on = SA.hl === p.id;
      var y = Math.min(y0, y1), h = Math.max(2, Math.abs(y1 - y0));
      if (act) { ctx.fillStyle = rgba(col, on ? 0.24 : 0.09 + Math.min(0.08, p.str * 0.015)); ctx.fillRect(x0, y, W - x0, h); }
      var yp = Y(p.price); if (yp == null) return;
      ctx.strokeStyle = act ? rgba(col, on ? 1 : 0.6) : rgba(C.sub, 0.45); ctx.lineWidth = on ? 2 : 1; ctx.setLineDash(act ? [] : [4, 4]);
      ctx.beginPath(); ctx.moveTo(x0, Math.round(yp) + 0.5); ctx.lineTo(W, Math.round(yp) + 0.5); ctx.stroke(); ctx.setLineDash([]);
    });
    if (!S.on.setups) return;
    saShownSetups(out).forEach(function (s) {
      var g = saGeom(s, W); if (!g) return;
      var yE = Y(s.entry), yS = Y(s.sl), yT = s.tps.map(Y); if (yE == null || yS == null || yT[0] == null) return;
      var a = s.done ? 0.4 : 1, same = s.tf === S.tf, sel = SA.sel === s.id, w = g.x1 - g.x0;
      if (same) {
        ctx.fillStyle = rgba(C.down, 0.17 * a); ctx.fillRect(g.x0, Math.min(yE, yS), w, Math.abs(yS - yE));
        ctx.fillStyle = rgba(C.up, 0.16 * a); ctx.fillRect(g.x0, Math.min(yE, yT[0]), w, Math.abs(yT[0] - yE));
      }
      function ln(y, col, dash, wd) { if (y == null) return; ctx.strokeStyle = col; ctx.lineWidth = wd || 1; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(g.x0, Math.round(y) + 0.5); ctx.lineTo(g.x1, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]); }
      ln(yT[2], rgba(C.up, 0.45 * a), [4, 3]); ln(yT[1], rgba(C.up, 0.55 * a), [4, 3]); ln(yT[0], rgba(C.up, 0.85 * a));
      ln(yS, rgba(C.down, 0.85 * a)); ln(yE, rgba(C.gold, a), [], sel ? 2.5 : 1.5);
      if (sel) { ctx.strokeStyle = rgba(C.gold, 0.9); ctx.lineWidth = 1; var ya = Math.min(yS, yT[0]), yb = Math.max(yS, yT[0]); ctx.strokeRect(Math.round(g.x0) + 0.5, Math.round(ya) + 0.5, Math.round(w), Math.round(yb - ya)); }
      var yy = [yE, yS].concat(yT.filter(function (v) { return v != null; }));
      SA.hits.push({ id: s.id, x0: g.x0, x1: g.x1, y0: Math.min.apply(null, yy) - 4, y1: Math.max.apply(null, yy) + 4 });
    });
  }
  // labels go through the overlay's own placement (word: no overlaps; right: the level column)
  function saDrawTop(ctx, W, word, right, phase) {
    var out = SA.out[SA.mode]; if (!out || !S.A) return;
    if (phase === 'right') { if (S.on.lmap) saShownPools(out, S.A.price).forEach(function (p) {
      var y = Y(p.price); if (y == null) return;
      var act = p.state === 'ACTIVE';
      // a level the chart already labels (Asia high, PDH, a zone) keeps its one label
      if (right.some(function (l) { return Math.abs(l.y - y) < 1.5; })) return;
      right.push({ y: y, pr: act ? 1 : 3, text: p.side + ' · ' + p.name + ' · ' + fmt(p.price) + (act ? '' : p.state === 'SWEPT' ? ' · swept ✓' : ' · taken ✓'),
        short: p.side + ' ' + fmt(p.price) + (act ? '' : ' ✓'), color: act ? (p.side === 'BSL' ? C.bsl : C.ssl) : C.muted });
    }); return; }
    if (!S.on.setups) return;
    var exB = S.bars[saMode(SA.mode).ex] || [];
    saShownSetups(out).forEach(function (s) {
      var g = saGeom(s, W); if (!g) return;
      var yE = Y(s.entry), yS = Y(s.sl), long = s.d > 0, a = s.done ? 0.55 : 1, f = '600 9.5px ' + MONO, lx = g.x0 + 3;
      if (yE == null || yS == null) return;
      var top = Math.min(yS, Y(s.tps[0]) == null ? yE : Y(s.tps[0]));
      word(saDir(s.d) + ' · ' + SA_TYPES[s.type] + ' · ' + s.grade, lx, top - 3, rgba(long ? C.up : C.down, a), 'left', 'bottom', '700 9.5px ' + MONO);
      word('Entry ' + fmt(s.entry), lx, yE, rgba(C.gold, a), 'left', 'middle', f);
      word('SL ' + fmt(s.sl) + ' · −1R', lx, yS, rgba(C.down, a), 'left', 'middle', f);
      s.tps.forEach(function (p, k) { var y = Y(p); if (y != null) word('TP' + (k + 1) + ' ' + fmt(p) + ' · +' + s.rr[k].toFixed(1) + 'R', lx, y, rgba(C.up, a * (k ? 0.8 : 1)), 'left', 'middle', f); });
      if (s.done) word(saBadge(s), Math.max(lx, g.x1 - 4), yE + (long ? 12 : -12), saWin(s) ? C.up : s.status === 'EXPIRED' || s.status === 'INVALIDATED' ? C.sub : C.down, 'right', 'middle', '700 10px ' + MONO);
      // arrows: the sweep or break candle and the signal candle
      [s.fromT, s.sig].forEach(function (t, k) {
        if (t == null || s.tf !== S.tf) return;
        var x = X(tToI(t)), bar = exB[bsearch(exB, t)]; if (x == null || !bar || x < 0 || x > W) return;
        var y = long ? Y(bar.l) : Y(bar.h); if (y == null) return;
        var yy = long ? y + 6 : y - 6;
        ctx.fillStyle = rgba(k ? C.gold : (long ? C.up : C.down), a); ctx.beginPath();
        if (long) { ctx.moveTo(x, yy); ctx.lineTo(x - 4, yy + 7); ctx.lineTo(x + 4, yy + 7); } else { ctx.moveTo(x, yy); ctx.lineTo(x - 4, yy - 7); ctx.lineTo(x + 4, yy - 7); }
        ctx.closePath(); ctx.fill();
      });
    });
  }
  function saWin(s) { return s.R > 0; }
  function saBadge(s) {
    if (s.status === 'UNKNOWN') return 'Unknown · missing candles';
    var tp = 0; s.ev.forEach(function (e) { if (e.k === 'TP_HIT') tp = Math.max(tp, e.n); });
    var r = (s.R >= 0 ? '+' : '−') + Math.abs(s.R).toFixed(1) + 'R';
    if (s.status === 'EXPIRED') return 'Expired'; if (s.status === 'INVALIDATED') return 'Invalidated';
    if (s.status === 'SL') return 'SL ✗ ' + r + (s.amb ? ' (ambiguous)' : '');
    if (tp) return 'TP' + tp + ' ✓ ' + r;
    return (s.status === 'BE' ? 'Breakeven ' : s.status === 'TIMEOUT' ? 'Timeout ' : '') + r;
  }
  chart.subscribeClick(function (param) {
    if (S.tool || !param || !param.point || (param.paneIndex != null && param.paneIndex !== 0)) return;
    var x = param.point.x, y = param.point.y;
    for (var k = SA.hits.length - 1; k >= 0; k--) { var h = SA.hits[k]; if (x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) { saSelect(h.id); return; } }
    var hit = overlayHits.boxes.findLast(b => x >= b.x && x <= b.x+b.w && y >= b.y && y <= b.y+b.h);
    if (!hit) {
      var nearest=7;
      overlayHits.lines.forEach(line => {
        var distance=Math.abs(line.y-y);
        if (x >= (line.start ?? 0) && distance < nearest) { hit=line; nearest=distance; }
      });
      S.levels.forEach(price => {
        var lineY=Y(price),distance=lineY==null?Infinity:Math.abs(lineY-y);
        if (distance < nearest) { hit={key:'manual',text:levelInfo[price]?.label || 'Custom level'}; nearest=distance; }
      });
    }
    var meaning = S.A && overlayMeaning(hit?.key);
    if (meaning) {
      const other = hit.also?.map(item => '<br><b>'+esc(item.text)+'</b> · '+esc(overlayMeaning(item.key) || '')).join('') || '';
      toast('<b>'+esc(hit.full || hit.text)+'</b><br>'+esc(meaning)+other,7500);
    }
  });

  /* ---------- setup analyzer: panel ---------- */
  var SA_ST = { PENDING: 'Pending', ACTIVE: 'Active', TP1: 'TP1 hit', TP2: 'TP2 hit', TP3: 'TP3 ✓', SL: 'SL hit', BE: 'Breakeven', TIMEOUT: 'Timeout', EXPIRED: 'Expired', INVALIDATED: 'Invalidated' };
  function saAll(id) {
    // everything known for a mode: the journal (kept across visits) and this session's replay of the loaded candles.
    // A finished journal record is final (audit D05): a later replay, of corrected candles say, changes neither its
    // outcome nor its events. A setup that was not published on a live candle on this device is a replay
    // (replay: true): labelled so, and counted apart in Stats.
    var out = SA.out[id], J = SA.J[id] || {}, by = {};
    Object.keys(J).forEach(function (k) { var j = J[k]; by[k] = j.live || j.rej ? j : Object.assign({ replay: true }, j); });
    if (out) {
      out.setups.forEach(function (s) { var j = J[s.id]; if (j && j.done && !j.rej) return; by[s.id] = j && j.live ? s : Object.assign({ replay: true }, s); });
      out.rejected.forEach(function (s) { if (!by[s.id]) by[s.id] = Object.assign({ rej: s.why }, s); });
    }
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.t - a.t; });
  }
  function saFind(id) { var hit = null; ['scalp', 'intraday'].forEach(function (m) { if (!hit) hit = saAll(m).find(function (s) { return s.id === id; }) || null; }); return hit; }
  function saMMSS(s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad2(mm) : mm) + ':' + pad2(s % 60); }
  // lots shown to the lot step's precision (0.005 stays 0.005), so the size, its risk and the order agree
  function saLots(x) { return x.toFixed(saLotDec(SA.set.lotStep)); }
  // what each target pays: only the share of the position closed there (the setup's own split), then the total
  function saTranches(s, lots) {
    var sp = (s.cfg || SA.set).split, tot = sp[0] + sp[1] + sp[2] || 100, sum = 0, parts = [];
    s.tps.forEach(function (p, k) {
      if (!(sp[k] > 0)) return;
      var usd = lots * (sp[k] / tot) * SA.set.contract * Math.abs(p - s.entry); sum += usd;
      parts.push('TP' + (k + 1) + ' (' + Math.round(sp[k] / tot * 100) + '%) +' + money + fmt(usd));
    });
    return parts.join(' · ') + ' · all targets +' + money + fmt(sum);
  }
  // why the analyzer published a setup, in plain words: what price did, what would prove it wrong, what each target
  // is, and what the grade means (a checklist, not a chance of winning). Old journal records lack some fields.
  function saWhy(s) {
    var L = s.d > 0, up = L ? 'above' : 'below', via = esc(s.via || ''), m = saMode(s.mode), cfg = s.cfg || { pend: m.pend, hold: m.hold, be: SA.set.be };
    var what = s.type === 'A' ? 'Price ran the ' + (L ? 'sell-side' : 'buy-side') + ' liquidity (' + via.replace(/^(SSL|BSL) · /, '') + '), closed back ' + up + ' it, and a candle then closed ' + up + ' the sweep candle: the ' + (L ? 'sellers' : 'buyers') + ' who broke out are trapped.'
      : s.type === 'B' ? 'Price closed ' + up + ' the level (' + via + ') with force, came back to test it and held: the old ' + (L ? 'resistance' : 'support') + ' now acts as ' + (L ? 'support' : 'resistance') + '.'
      : s.type === 'C' ? 'Price went into the ' + via + ' zone and closed back ' + up + ' it with a ' + (L ? 'bullish' : 'bearish') + ' candle: the higher-timeframe zone held.'
      : 'After a sweep or a break, price left a fair value gap (' + via.replace(/^FVG /, '') + '); a limit order waits in its middle for a pullback.';
    var wrong = [];
    if (s.limit) wrong.push('Cancelled (Invalidated) if price reaches the stop ' + saPx(s.sl) + ' before the entry fills, or Expired if it does not fill within ' + cfg.pend + ' ' + s.tf + ' candles.');
    wrong.push('Wrong if a ' + s.tf + ' candle trades to the stop ' + saPx(s.sl) + (L ? ' (bid)' : ' (ask)') + '.');
    if (cfg.be) wrong.push('After TP1 the stop moves to the entry ' + saPx(s.entry) + ' (breakeven).');
    wrong.push('Still open after ' + cfg.hold + ' candles: closed at the market (Timeout).');
    var tg = s.tps.map(function (p, k) { return '<li><b>TP' + (k + 1) + '</b> ' + saPx(p) + ' · ' + esc(s.tpn && s.tpn[k] ? s.tpn[k] : 'R-target') + '</li>'; }).join('');
    var h = '<p>' + what + '</p><h4>What cancels it</h4><ul>' + wrong.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' +
      '<h4>Targets</h4><ul class="sa-tgt">' + tg + '</ul>';
    if (s.checks) h += '<h4>Checklist · ' + s.score + '/100 = grade ' + esc(s.grade) + '</h4><ul class="sa-chk">' + s.checks.map(function (c) { return '<li class="' + (c[2] ? 'ok' : '') + '"><i>' + (c[2] ? '✓' : '✗') + '</i><span>' + esc(c[0]) + '</span><span>' + (c[2] ? c[1] : 0) + '/' + c[1] + '</span></li>'; }).join('') + '</ul>' +
      '<p class="sa-note">The grade counts how many conditions line up (A 75+, B 60–74, C below 60). It is not the chance of winning.</p>';
    var open = SA.why[s.id] != null ? SA.why[s.id] : !s.done;
    return '<details class="sa-why" data-why="' + esc(s.id) + '"' + (open ? ' open' : '') + '><summary>Why this setup</summary>' + h + '</details>';
  }
  // the setup's life so far, step by step with times and prices, then what comes next while it is open. Entry, stop
  // and targets never move after publishing; a failed idea stays in the list as Invalidated or Expired.
  function saLife(s) {
    var cfg = s.cfg || { be: SA.set.be, split: SA.set.split }, hit = 0, li = [];
    s.ev.forEach(function (e) {
      var lab = e.k === 'CREATED' ? 'Published · levels locked' : e.k === 'TP_HIT' ? 'TP' + e.n + ' hit' + (e.n === 1 && cfg.be ? ' · stop to entry' : '') : SA_EV[e.k] || e.k;
      if (e.k === 'TP_HIT') hit = Math.max(hit, e.n);
      var bad = /SL_HIT|INVALIDATED|EXPIRED/.test(e.k), good = e.k === 'TP_HIT';
      li.push('<li class="' + (bad ? 'bad' : good ? 'good' : 'ok') + '"><b>' + lab + (e.amb ? ' (ambiguous)' : '') + (e.gap ? ' (gap)' : '') + '</b><span>' + dayTime(e.t * 1000) + ' · ' + saPx(e.p) + '</span></li>');
    });
    if (!s.done) {
      if (s.status === 'PENDING') li.push('<li class="next"><b>Waiting for the entry</b><span>' + saPx(s.entry) + '</span></li>');
      var sp = cfg.split || [50, 30, 20];
      s.tps.forEach(function (p, k) { if (k + 1 > hit && sp[k] > 0) li.push('<li class="next"><b>TP' + (k + 1) + '</b><span>' + saPx(p) + '</span></li>'); });
      li.push('<li class="next stop"><b>Stop</b><span>' + saPx(hit && cfg.be ? s.entry : s.sl) + (hit && cfg.be ? ' (entry)' : '') + '</span></li>');
    } else li.push('<li class="end ' + (saWin(s) ? 'good' : s.R < 0 ? 'bad' : '') + '"><b>Closed</b><span>' + esc(saBadge(s)) + '</span></li>');
    return '<ol class="sa-life">' + li.join('') + '</ol>';
  }
  function saCard(s) {
    var m = saMode(s.mode), R = Math.abs(s.entry - s.sl), z = saSize(s.entry, s.sl, SA.set), hit = {}, now = Date.now() / 1000;
    s.ev.forEach(function (e) { if (e.k === 'TP_HIT') hit[e.n] = 1; });
    var h = '<article class="sa-card ' + (s.d > 0 ? 'long' : 'short') + (s.done ? ' done' : '') + (SA.sel === s.id ? ' sel' : '') + '" data-id="' + esc(s.id) + '">';
    h += '<header><span class="dir">' + saDir(s.d) + '</span><span class="ty">' + SA_TYPES[s.type] + '</span><span class="sa-tag g-' + s.grade + '" title="Checklist score ' + s.score + '/100">' + s.grade + ' · ' + s.score + '</span>' +
      '<span class="sa-tag st">' + (SA_ST[s.status] || s.status) + '</span><span class="sa-tag">' + s.tf + '</span>' + (s.conflict ? '<span class="sa-tag warn" title="An opposite setup was active when this one appeared">Conflict</span>' : '') +
      (s.type === 'D' ? '<span class="sa-tag warn">Experimental</span>' : '') + saValTag(s) +
      (s.replay ? '<span class="sa-tag" title="Found by replaying the loaded candles, not published on a live candle on this device. Its result is worked out from closed candles.">Replay</span>' : '') + '</header>';
    h += '<div class="via">' + esc(s.via || '') + (s.amb ? ' · stop and target in one candle: counted as the stop (ambiguous)' : '') + '</div>';
    h += '<div class="sa-lv"><span>Entry' + (s.limit ? ' (limit)' : '') + '</span><span class="e">' + saPx(s.entry) + '</span><span></span>' +
      '<span>Stop</span><span class="sl">' + saPx(s.sl) + '</span><span>−1R · ' + money + fmt(R, 2) + '</span>';
    s.tps.forEach(function (p, k) { h += '<span>TP' + (k + 1) + '</span><span class="tp' + (hit[k + 1] ? ' hit' : '') + '" title="' + esc(s.tpn[k] || '') + '">' + saPx(p) + '</span><span>+' + s.rr[k].toFixed(2) + 'R</span>'; });
    h += '</div>';
    h += z.below ? '<div class="sa-size warn">SL too wide for this risk: the minimum lot (' + SA.set.minLot + ') exceeds your ' + money + fmt(z.riskUsd) + ' risk.</div>'
      : '<div class="sa-size">' + saLots(z.lots) + ' lot · risk ' + money + fmt(z.atRisk) + ' · ' + saTranches(s, z.lots) + '</div>';
    const flowScore=confirmation?.score(s);
    if(flowScore)h+='<div class="via">'+esc(flowScore)+'</div>';
    h += saLife(s) + saWhy(s);
    var tm = 'Signal ' + dayTime(s.t * 1000) + ' (<span data-ago="' + s.t + '"></span>)';
    if (!s.done && s.status === 'PENDING') tm += ' · expires in <span data-until="' + (s.t + m.pend * m.sec) + '"></span>';
    else if (!s.done) { var fe = s.ev.find(function (e) { return e.k === 'FILLED'; }); if (fe) tm += ' · max hold ends in <span data-until="' + (fe.t + m.hold * m.sec) + '"></span>'; }
    else tm += ' · ' + saBadge(s);
    h += '<div class="sa-time">' + tm + '</div><div class="sa-touch" data-touch="' + esc(s.id) + '" hidden></div>';
    h += '<div class="sa-acts"><button type="button" class="ghost" data-act="show">Show on chart</button><button type="button" class="ghost" data-act="copy">Copy levels</button>' +
      (s.done ? '' : '<button type="button" class="ghost" data-act="dismiss">Dismiss</button>') + '</div></article>';
    return h;
  }
  function renderSetups() {
    confirmation?.update();
    var out = SA.out[SA.mode], m = saMode(SA.mode);
    Array.prototype.forEach.call($('saMode').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.m === SA.mode)); });
    Array.prototype.forEach.call($('saViews').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === SA.view)); });
    // the warning shows once: before it is read, the first-use note (joined to the "Setup types are off" card when
    // that shows); after, only the short caption under the panel
    var acked = !!load('saAck', false), anyType = ['A', 'B', 'C', 'D'].some(function (t) { return SA.set.types[t]; });
    var offCard = SA.view === 'active' && !!out && !anyType;
    $('saFirst').hidden = acked || offCard;
    $('saDisc').hidden = !acked;
    // what the analyzer is doing, or exactly why it cannot publish now
    var st = $('saState'), g = out && out.gate, warn = !!(g && g.gate);
    var next = out && out.n ? Math.ceil((Date.now() / 1000) / m.sec) * m.sec : null;
    st.className = 'sa-state' + (warn ? ' warn' : '');
    st.innerHTML = !out ? 'Loading candles…' : !out.n || out.n < 40 ? 'Not enough ' + m.ex + ' candles yet (' + (out.n || 0) + ' of 40)'
      : g.gate ? '<b>No new setups:</b> ' + esc(g.gate) : g.note ? esc(g.note)
      : '<b>' + m.name + '</b> · signals on closed ' + m.ex + ' candles, context ' + m.liq + ' + ' + m.bias + ' · next close in <span class="num" data-until="' + next + '"></span>';
    var h = '';
    if (!out) h = '<div class="empty">Waiting for candles.</div>';
    else if (SA.view === 'active') {
      var act = out.setups.filter(function (s) { return !s.done && SA.hide.indexOf(s.id) < 0; }).reverse();
      if (SA.sel) { var sel = saFind(SA.sel); if (sel && act.indexOf(sel) < 0 && sel.mode === SA.mode && !sel.rej) act.unshift(sel); }
      h = act.map(saCard).join('');
      if (!anyType) h = '<div class="sa-first">' + (acked ? '' : '<b>Before you use setups:</b> they are rule-based observations from past prices, not financial advice and not a guarantee. ' +
        'Prices are from ' + venue + ' ' + pair + '. Execution prices and spread can differ. ') + '<b>Setup types are off.</b> Each type is opt-in. The liquidity map works without them.<br>' +
        '<button type="button" class="ghost" data-act="types-on">Turn on A, B and C (unvalidated)</button></div>' + h;
      else if (!act.length) {
        var lr = out.rejected[out.rejected.length - 1], ls = out.setups[out.setups.length - 1];
        h = '<div class="empty">No active ' + m.name.toLowerCase() + ' setup.' + (ls ? ' Last setup ' + dayTime(ls.t * 1000) + ': ' + SA_TYPES[ls.type] + ', ' + esc(saBadge(ls)) + '.' : '') +
          (lr ? ' Last candidate ' + dayTime(lr.t * 1000) + ': ' + SA_TYPES[lr.type] + ' rejected · ' + esc(lr.why) + '.' : '') + '</div>';
      }
    } else if (SA.view === 'liq') {
      var price = S.tick ? S.tick.mid : S.A ? S.A.price : null, atr = out.atr || 1;
      var row = function (p) {
        var d = p.price - price;
        return '<button type="button" class="sa-row' + (p.state === 'ACTIVE' ? '' : ' off') + (SA.hl === p.id ? ' hl' : '') + '" data-pool="' + esc(p.id) + '"><span>' + esc(p.name) + '</span><span class="p">' + fmt(p.price) +
          '</span><span class="d">' + (d >= 0 ? '+' : '') + fmt(d) + ' · ' + (Math.abs(d) / atr).toFixed(1) + '× ATR</span><span class="m"><span class="str">' + '●●●●●'.slice(0, Math.max(1, p.str)) + '</span> ' +
          (p.state === 'ACTIVE' ? 'active' : p.state === 'SWEPT' ? 'swept ✓' : 'taken ✓') + ' · ' + p.tf + (p.touches > 1 ? ' · ' + p.touches + ' touches' : '') + '</span></button>';
      };
      // active pools nearest to price first (up to 8), then the four most recently swept or taken
      var side = function (sd, up) {
        var act = out.pools.filter(function (p) { return p.side === sd && p.state === 'ACTIVE' && (up ? p.price > price : p.price < price); })
          .sort(function (a, b) { return up ? a.price - b.price : b.price - a.price; }).slice(0, 8);
        var gone = out.pools.filter(function (p) { return p.side === sd && p.state !== 'ACTIVE'; }).sort(function (a, b) { return b.st - a.st; }).slice(0, 4);
        return up ? act.reverse().concat(gone) : act.concat(gone);
      };
      var bsl = side('BSL', true), ssl = side('SSL', false);
      h = '<div class="sa-liq"><h3>Above price · buy-side liquidity (BSL)</h3>' + (bsl.map(row).join('') || '<div class="empty">None in the loaded range.</div>') +
        '<h3>Below price · sell-side liquidity (SSL)</h3>' + (ssl.map(row).join('') || '<div class="empty">None in the loaded range.</div>') +
        '<p class="caption">' + m.name + ' map from ' + m.ex + ' and ' + m.liq + ' swings' + (m.pd ? ', PDH/PDL' : '') + (m.pw ? ', PWH/PWL' : '') + (m.asia ? ', Asia H/L' : '') + (m.or ? ', London and NY opening ranges' : '') +
        '. Swept: traded through and closed back; taken: two closes beyond. Strength: equal highs/lows ×3 &gt; previous day/week &gt; Asia and opening ranges &gt; one swing. Tap a row to mark it on the chart.</p></div>';
    } else if (SA.view === 'hist') {
      // setups, grade-C setups and live rejections by default; every rejected candidate on request
      var all = saAll(SA.mode).filter(function (s) { return SA.allCand || !s.rej || /^Grade|^Spread|^Market|stale|clock|not current/.test(s.rej); }).slice(0, 50), pick = SA.sel ? saFind(SA.sel) : null;
      // the setup picked (from this list or a box on the chart) opens on top
      h = pick && !pick.rej && pick.mode === SA.mode ? saCard(pick) : '';
      h += '<label class="sa-allc"><input type="checkbox" id="saAllCand"' + (SA.allCand ? ' checked' : '') + '> Show every rejected candidate (low R:R, stop too tight or wide)</label>';
      h += all.length ? '<div class="sa-hist">' + all.map(function (s) {
        var cls = s.rej ? '' : s.done ? (saWin(s) ? ' win' : s.R < 0 ? ' loss' : '') : '';
        return '<button type="button" class="sa-row' + (s.rej ? ' off' : '') + (SA.sel === s.id ? ' hl' : '') + '" data-id="' + esc(s.id) + '"><span>' + saDir(s.d) + ' · ' + SA_TYPES[s.type] + (s.grade ? ' · ' + s.grade : '') + '</span><span class="p">' + fmt(s.entry) +
          '</span><span class="d sa-out' + cls + '">' + (s.rej ? 'Rejected' : s.done ? esc(saBadge(s)) : (SA_ST[s.status] || s.status)) + '</span><span class="m">' + dayTime(s.t * 1000) + ' · ' + s.tf +
          (s.rej ? ' · ' + esc(s.rej) : ' · SL ' + fmt(s.sl) + ' · TP1 ' + fmt(s.tps[0]) + (s.replay ? ' · Replay' : ' · Recorded live')) + '</span></button>';
      }).join('') + '</div>' : '<div class="empty">No setups yet in the loaded candles.</div>';
    } else {
      // setups recorded on a live candle and replays of the loaded candles are counted apart (audit D05)
      var recs = saAll('scalp').concat(saAll('intraday')).filter(function (s) { return !s.rej; });
      var tbl = function (stats) {
        return '<div class="tbl-wrap"><table><thead><tr><th>Type · mode · session</th><th class="r">N</th><th class="r">TP1</th><th class="r">Avg R</th><th class="r">PF</th><th class="r">Max L</th></tr></thead><tbody>' +
          stats.map(function (x) {
            return '<tr><td>' + SA_TYPES[x.type] + ' · ' + saMode(x.mode).name + ' · ' + esc(x.sess) + (x.enough ? '' : '<br><span class="sa-out" style="color:var(--warn)">Insufficient sample (N=' + x.n + ')</span>') + '</td><td class="r num">' + x.n +
              '</td><td class="r num">' + Math.round(x.tp1 * 100) + '%</td><td class="r num">' + (x.avg >= 0 ? '+' : '') + x.avg.toFixed(2) + '</td><td class="r num">' + (isFinite(x.pf) ? x.pf.toFixed(2) : '∞') + '</td><td class="r num">' + x.maxRun + '</td></tr>';
          }).join('') + '</tbody></table></div>';
      };
      var stLive = saStats(recs.filter(function (s) { return !s.replay; })), stRep = saStats(recs.filter(function (s) { return s.replay; }));
      h = stLive.length || stRep.length ? '<h3 class="sa-sth">Recorded live on this device</h3>' + (stLive.length ? tbl(stLive) : '<div class="empty">None finished yet: only setups published on a live candle while this page was open count here.</div>') +
        (stRep.length ? '<h3 class="sa-sth">Replay of the loaded candles</h3>' + tbl(stRep) : '') +
        '<p class="caption">Finished setups that were filled. Avg R is the expectancy per trade after the recorded spread, with partial closes ' + SA.set.split.join('/') +
        '%. A replay works its result out from closed candles afterwards (inside one candle the order of prices is not known, so the conservative order is used); it was not seen live. Fewer than 30 trades is not a sample to trust.</p>'
        : '<div class="empty">No finished setups yet. Stats appear once setups have run to an outcome (Insufficient sample until 30).</div>';
    }
    if (h !== SA.html) {
      // keep keyboard focus on the same control after the rebuild (a card's action button, a row, or nothing)
      var fe = document.activeElement, host = fe && $('saBody').contains(fe) ? fe : null, fc = host && host.closest('[data-id]');
      var keep = host ? (host.dataset.act ? (fc ? fc.dataset.id + '|' + host.dataset.act : null) : host.dataset.id || host.dataset.pool || null) : null;
      SA.html = h; $('saBody').innerHTML = h;
      if (keep) { var p = keep.split('|'), q0 = cssq(p[0]), el = p[1] ? $('saBody').querySelector('[data-id="' + q0 + '"] [data-act="' + cssq(p[1]) + '"]') : $('saBody').querySelector('[data-id="' + q0 + '"],[data-pool="' + q0 + '"]'); if (el) el.focus({ preventScroll: true }); }
    }
    saClock();
  }
  // the parts that change every second: countdowns, "x min ago", and a live quote touching a level
  function saClock() {
    var now = Date.now() / 1000;
    // a countdown that has run out waits for the next candle (the market may be in its break or closed)
    Array.prototype.forEach.call(document.querySelectorAll('#pane-setups [data-until]'), function (e) {
      var left = +e.dataset.until - now;
      put2(e, left > 0 ? saMMSS(left) : 'the next candle close');
    });
    Array.prototype.forEach.call(document.querySelectorAll('#pane-setups [data-ago]'), function (e) { put2(e, ago((now - +e.dataset.ago) * 1000)); });
    Array.prototype.forEach.call(document.querySelectorAll('#pane-setups [data-touch]'), function (e) {
      var s = saFind(e.dataset.touch), t = S.tick, txt = '';
      if (s && t && !s.done && s.status !== 'PENDING' && liveNow()) {
        var next = 0; s.ev.forEach(function (x) { if (x.k === 'TP_HIT') next = Math.max(next, x.n); });
        var exit = s.d > 0 ? t.bid : t.ask;
        if (next < 3 && (exit - s.tps[next]) * s.d >= 0) txt = 'Touching TP' + (next + 1) + ' (unconfirmed until the candle closes)';
        else if ((exit - (next ? (SA.set.be ? s.entry : s.sl) : s.sl)) * s.d <= 0) txt = 'Touching the stop (unconfirmed until the candle closes)';
      }
      put2(e, txt); e.hidden = !txt;
    });
  }
  function put2(el, s) { if (el.textContent !== s) el.textContent = s; }
  function saSelect(id) {
    var s = saFind(id); if (!s) return;
    SA.sel = id;
    if (s.mode !== SA.mode) { SA.mode = s.mode; store('saMode', SA.mode); }
    SA.view = !s.done && !s.rej ? 'active' : 'hist'; store('saView', SA.view);
    selectTab('setups'); SA.html = ''; renderSetups(); overlay.refresh();
    var el = $('saBody').querySelector('[data-id="' + cssq(id) + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }
  // show a setup on its own timeframe, scrolled so its signal candle is in view
  function saShow(id) {
    var s = saFind(id); if (!s) return;
    SA.sel = id;
    if (!S.on.setups) setLayers(function (on) { on.setups = true; });
    if (s.done && !S.on.seth) setLayers(function (on) { on.seth = true; });
    // on another timeframe the scroll waits until its candles are on the chart (selectTf applies it)
    if (S.tf !== s.tf) selectTf(s.tf, s.sig); else { SA.pendingShow = s.sig; saApplyShow(); }
    overlay.refresh(); renderSetups();
  }
  function saApplyShow() {
    var t = SA.pendingShow, B = S.bars[S.tf]; if (t == null || !B || !B.length) return;
    SA.pendingShow = null;
    if (t < B[0].t) toast('This setup is older than the ' + esc(S.tf) + ' candles loaded on the chart; showing the oldest ones.', 5000);
    var i = t < B[0].t ? 0 : tToI(t), r = ts.getVisibleLogicalRange(), span = r ? r.to - r.from : 120;
    ts.setVisibleLogicalRange({ from: i - span * 0.6, to: i + span * 0.4 });
  }
  function saCopy(id) {
    var s = saFind(id); if (!s) return;
    var txt = assetCode + ' ' + (s.d > 0 ? 'BUY' : 'SELL') + (s.limit ? ' LIMIT' : '') + ' @ ' + (s.entry + SA.set.offset).toFixed(2) + ' SL ' + (s.sl + SA.set.offset).toFixed(2) +
      s.tps.map(function (p, k) { return ' TP' + (k + 1) + ' ' + (p + SA.set.offset).toFixed(2); }).join('');
    var ok = function () { toast('Copied: ' + esc(txt)); }, no = function () { toast('Copy blocked by the browser. Levels: ' + esc(txt), 8000); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, no); else no(); } catch (e) { no(); }
  }
  function saFillForm() {
    var f = $('saSet'), o = SA.set;
    ['balance', 'risk', 'contract', 'lotStep', 'minLot', 'offset', 'spread', 'maxSpread'].forEach(function (k) { f.elements[k].value = o[k]; });
    f.elements.minGrade.value = o.minGrade; f.elements.entry.value = o.entry; f.elements.split.value = o.split.join(' / '); f.elements.be.checked = o.be;
    ['A', 'B', 'C', 'D'].forEach(function (t) { f.elements['t' + t].checked = o.types[t]; });
    f.elements.alScalp.checked = o.alerts.scalp; f.elements.alIntraday.checked = o.alerts.intraday; f.elements.round.checked = o.round;
  }
  $('saSet').addEventListener('change', function (e) {
    var f = this, o = SA.set, el = e.target, nm = el.name;
    if (['balance', 'risk', 'contract', 'lotStep', 'minLot', 'offset', 'spread', 'maxSpread'].indexOf(nm) >= 0) {
      var v = parseFloat(el.value), lim = { balance: [10, 1e9], risk: [0.01, 10], contract: [1, 1e5], lotStep: [0.00001, 100], minLot: [0.00001, 100], offset: [-100, 100], spread: [0, 1000], maxSpread: [0.01, 1000] }[nm];
      if (isFinite(v)) o[nm] = clamp(v, lim[0], lim[1]);
    } else if (nm === 'split') {
      var p = el.value.split(/[^0-9.]+/).filter(Boolean).map(Number);
      if (p.length === 3 && p.every(function (x) { return x >= 0; }) && Math.abs(p[0] + p[1] + p[2] - 100) < 1e-9) o.split = p; else toast('The three parts must add up to 100.');
    } else if (nm === 'minGrade' || nm === 'entry') o[nm] = el.value;
    else if (nm === 'be' || nm === 'round') o[nm] = el.checked;
    else if (/^t[ABCD]$/.test(nm)) o.types[nm[1]] = el.checked;
    else if (nm === 'alScalp') o.alerts.scalp = el.checked;
    else if (nm === 'alIntraday') o.alerts.intraday = el.checked;
    saSave(); saFillForm(); if (/^al/.test(nm) && el.checked) primeAudio();
    saTick(); SA.html = ''; renderSetups();
  });
  $('saMode').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-m]'); if (!b || b.dataset.m === SA.mode) return;
    SA.mode = b.dataset.m; store('saMode', SA.mode); SA.sel = null; SA.hl = null;
    saTick(); SA.html = ''; renderSetups(); overlay.refresh();
  });
  $('saViews').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-v]'); if (!b) return;
    SA.view = b.dataset.v; store('saView', SA.view); SA.html = ''; renderSetups();
  });
  $('saAck').addEventListener('click', function () { store('saAck', true); renderSetups(); });

  $('saBody').addEventListener('change', function (e) {
    if (e.target.id === 'saAllCand') { SA.allCand = e.target.checked; SA.html = ''; renderSetups(); }
  });
  // the "Why this setup" panel stays open or closed as the reader left it when the list is rebuilt
  $('saBody').addEventListener('toggle', function (e) { var d = e.target; if (d && d.dataset && d.dataset.why) SA.why[d.dataset.why] = d.open; }, true);
  $('saBody').addEventListener('click', function (e) {
    if (e.target.closest('.sa-allc') || e.target.closest('.sa-why')) return;
    var a = e.target.closest('[data-act]'), card = e.target.closest('[data-id]'), pool = e.target.closest('[data-pool]');
    if (a && card && a.dataset.act !== 'types-on') {
      var id = card.dataset.id;
      if (a.dataset.act === 'show') saShow(id);
      else if (a.dataset.act === 'copy') saCopy(id);
      else if (a.dataset.act === 'dismiss') { SA.hide.push(id); store('saHide', SA.hide.slice(-100)); if (SA.sel === id) SA.sel = null; SA.html = ''; renderSetups(); overlay.refresh(); toast('Hidden. The setup is still tracked in History.'); }
      return;
    }
    if (pool) { SA.hl = SA.hl === pool.dataset.pool ? null : pool.dataset.pool; SA.html = ''; renderSetups(); overlay.refresh(); return; }
    if (a && a.dataset.act === 'types-on') { store('saAck', true); SA.set.types.A = SA.set.types.B = SA.set.types.C = true; saSave(); saFillForm(); saTick(); SA.html = ''; renderSetups(); return; }
    if (card && SA.view === 'hist') saSelect(card.dataset.id);
  });
  saFillForm();

  /* ================= status ================= */
  function ago(ms) { var a = Math.max(0, Math.round(ms / 1000)); return a < 60 ? a + 's ago' : a < 3600 ? Math.round(a / 60) + 'm ago' : Math.round(a / 3600) + 'h ago'; }
  function setStatus(s, text) { var el = $('status'); if (el.dataset.s !== s) el.dataset.s = s; put('statusText', text); }

  function liveNow() { return marketState?.state === 'Live'; }
  function tickStatus() {
    if (S.demo) {
      setStatus('snapshot', S.demo.label);
      put('age', S.snapAt ? dayTime(S.snapAt) + ' ' + tzShort(S.snapAt) : '');
      return;
    }
    const state = navigator.onLine === false ? 'Offline' : marketState?.state || 'Connecting';
    const kind = {Live:'live', Snapshot:'snapshot', Stale:'delayed', Offline:'offline', Unavailable:'offline'};
    setStatus(kind[state] || 'connecting', state);
    put('age', S.tick ? ago((feed?.now() ?? Date.now()) - S.tick.ts) : '');
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  // full view hides the quote bar, so the chart carries its own status, rating and costs
  function updateHud() {
    var h = $('hud');
    if (!document.body.classList.contains('full') || !S.A) { h.hidden = true; return; }
    var R = S.A.rating, cls = /Buy/.test(R.label) ? 'b' : /Sell/.test(R.label) ? 's' : 'n';
    h.innerHTML = '<span class="st" data-s="' + esc($('status').dataset.s) + '"><i></i>' + esc($('statusText').textContent) + '</span>' +
      '<span class="pill ' + cls + '">' + R.label + ' · ' + R.buy + '/' + R.neutral + '/' + R.sell + '</span>' +
      '<span class="k">ATR</span> ' + fmt(S.A.atr) + (S.tick ? ' <span class="k">Spread</span> ' + fmt(S.tick.spread) : '');
    h.hidden = false;
  }
  // Every exchange candle starts on its UTC interval boundary.
  function barEnd(b) { return b.t + TF[S.tf].sec; }
  // time left in the forming candle, tucked under the price label on the axis; hidden when unknown
  function updateCountdown() {
    var el = $('cd'), B = S.bars[S.tf];
    if (S.src !== exchange || !S.tick || !B?.at(-1)?.open) { el.hidden = true; return; }
    var last = B[B.length - 1], span = S.tf === '1D' ? 86400 : TF[S.tf].sec, left = Math.floor(barEnd(last) - (feed?.now() ?? Date.now()) / 1000), y = Y(last.c);
    if (left <= 0 || left > span || y == null) { el.hidden = true; return; }
    var hh = Math.floor(left / 3600), mm = Math.floor(left % 3600 / 60);
    el.textContent = (hh ? hh + ':' + pad2(mm) : mm) + ':' + pad2(left % 60);
    el.style.left = (ts.width() + 1) + 'px'; el.style.width = Math.max(40, chart.priceScale('right').width() - 2) + 'px';
    el.style.top = (y + 10) + 'px'; el.hidden = false;
  }
  setInterval(function () { tickStatus(); updateHud(); updateCountdown(); }, 1000);

  /* ================= recompute loop ================= */
  function recompute(full) {
    S.A = analyze();
    checkEventAlerts();
    pushSeries(full || S.needFull);
    S.needFull = false;
    overlay.refresh();
    renderHeader();
    scheduleSide();
    legend(null);
  }
  setInterval(function () { if (S.dirty) { S.dirty = false; recompute(false); } }, 1000);

  const krakenDemo = document.documentElement.dataset.demoSource === 'kraken';
  const demoAnchor = Math.floor(Date.now()/1000);
  const demoWindows = new Map(), demoRequests = new Set(), demoErrors = new Set();
  const restFrames = Object.fromEntries(TFK.map(tf => [tf, tf === '1D' ? tf : tf.toLowerCase()]));
  const snapshots = new Map();
  const contextRequests = new Map();
  let feed, marketAccess = false, marketState, lastSelected, needsFit = true;
  const confirmation = binance ? confirmationPanel({
    now:()=> (feed?.now() ?? Date.now())/1000,snapshots,mode:()=>saMode(SA.mode),
    visible:()=>S.tab==='setups',fire:fireAlert,
    ready:m=>{
      const gate=saGate(m);
      return marketAccess && !gate.gate && !gate.defer && spreadState(S.tick?.spread,SA.set.maxSpread)==='allowed';
    }
  }) : null;
  const lab = binance ? flowLab(()=>feed?.now() ?? Date.now(),()=>TF[S.tf].sec,toast,()=>{
    if(S.on.traded || S.on.forced)overlay.refresh();
  }) : null;
  const intel = binance ? intelligence(()=>feed?.now() ?? Date.now(),toast,()=>overlay.refresh()) : null;
  let quoteLine, lastQuoteKey, contextOffset = 0;
  let recording, importSequence = 0, replay = false, cursor = 0, replayAt = Infinity, player;

  function drawQuoteLine(quote, state) {
    if (!quote || !Number.isFinite(quote.last)) {
      if (quoteLine) candle.removePriceLine(quoteLine);
      quoteLine = lastQuoteKey = null;
      return;
    }
    const key = [quote.last, state, C.gold, C.warn].join(':');
    if (key === lastQuoteKey) return;
    lastQuoteKey = key;
    const options = {price:quote.last, color:quote.fresh ? C.gold : C.warn, lineWidth:1, lineStyle:2,
      axisLabelVisible:true, title:state === 'Stale' ? 'Last quote' : state};
    if (quoteLine) quoteLine.applyOptions(options);
    else quoteLine = candle.createPriceLine(options);
  }

  function showChart() { $('loading').hidden = true; }
  function chartMessage(message, allowRetry) {
    $('loading').hidden = false;
    put('loadingText', message);
    $('retryFeed').hidden = !allowRetry;
  }

  function acceptView({frame, snapshot, bars, view, book, error}) {
    if (frame !== restFrames[S.tf]) return;
    const previous = S.bars[S.tf];
    const previousTail = previous?.at(-1), tail = bars.at(-1);
    const restChanged = lastSelected !== snapshot;
    const candlesChanged = restChanged || ['time','open','high','low','close','volume','final'].some(k => {
      const previousKey = {time:'t',open:'o',high:'h',low:'l',close:'c',volume:'v',final:'open'}[k];
      return k === 'final' ? tail?.final !== (previousTail ? !previousTail.open : undefined) : tail?.[k] !== previousTail?.[previousKey];
    });
    lastSelected = snapshot;
    if (snapshot) snapshots.set(S.tf, snapshot);
    marketState = view;
    const quote = view.quote;
    const clock = feed?.now() ?? Date.now();
    const stats = dayStats(S.tf === '5m' ? terminalBars(bars) : S.bars['5m'], clock, tradeRange);
    const daily = snapshots.get('1D')?.bars.at(-1);
    const dayOpen = binance && daily?.time === utcDay(clock / 1000) * 86400 ? daily.open : snapshot?.dayOpen;
    S.tick = quote ? {
      mid:quote.last, ts:quote.executionAt ?? quote.at, bid:book?.bid, ask:book?.ask,
      spread:book ? book.ask - book.bid : undefined, low:stats.low, high:stats.high,
      pct:dayOpen ? (quote.last / dayOpen - 1) * 100 : NaN
    } : null;
    S.stale[S.tf] = !view.historyFresh;
    if (candlesChanged) {
      if (restChanged || !previousTail || !tail || bars.length !== previous.length || tail.time !== previousTail.t) {
        S.bars[S.tf] = terminalBars(bars);
        S.rev[S.tf] = (S.rev[S.tf] || 0) + 1;
        recompute(true);
      } else {
        const [last] = terminalBars([tail]);
        previous[previous.length - 1] = last;
        candle.update({time:last.t, open:last.o, high:last.h, low:last.l, close:last.c});
        legend(null);
        S.dirty = true;
      }
    }
    if (tail) {
      showChart();
      if (snapshot?.offlineSaved && navigator.onLine === false) $('marketAccess').hidden = true;
      if (needsFit) { fitRecent(); needsFit = false; }
      saApplyShow();
    } else if (!marketAccess && $('marketAccess').dataset.checked === 'yes') {
      chartMessage('Market access is unavailable for this session.', true);
    } else if (navigator.onLine === false) {
      chartMessage('You are offline. No saved ' + venue + ' candles are available for this timeframe.', true);
    } else if (error) {
      chartMessage('Could not load ' + venue + ' ' + pair + ' candles. Retry or select another exchange above.', true);
    }
    drawHeader();
    drawQuoteLine(quote, view.state);
    tickStatus();
    const transport = {direct:'trade stream', relay:'trade relay', poll:'trade poll'}[quote?.transport] || 'REST snapshot';
    put('srcNote', snapshot?.offlineSaved && !quote?.fresh ? 'Kraken Spot · saved snapshot' : quote ? venue + ' Spot · ' + transport : venue + ' Spot');
    put('feedNote', snapshot?.offlineSaved ? 'Saved Kraken candle history · ' + dayTime(snapshot.checkedAt) + ' ' + tzShort(snapshot.checkedAt) :
      view.historyFresh ? venue + ' ' + pair + ' Spot · BTC volume · Confirmed candles use ' + venue + ' OHLC' :
      snapshot ? venue + ' candle history is delayed · Latest available candles' : 'Waiting for ' + venue + ' ' + pair + ' candles');
  }

  let tradeRange;
  function recordExecution(quote,trade) {
    intel?.trade(trade,quote.transport);
    lab?.trade(trade,quote.transport);
    const day = utcDay(quote.executionAt / 1000);
    if (day !== utcDay(feed.now() / 1000)) return;
    if (tradeRange?.day !== day) tradeRange = {day,high:quote.last,low:quote.last};
    tradeRange.high = Math.max(tradeRange.high,quote.last);
    tradeRange.low = Math.min(tradeRange.low,quote.last);
    checkLevelAlerts(quote.last);
  }
  async function reloadContext(tf) {
    if (isDemo || !marketAccess || document.hidden || tf === S.tf || contextRequests.has(tf)) return;
    const controller = new AbortController();
    contextRequests.set(tf, controller);
    try {
      const snapshot = await (binance ? getBinanceHistory : getKrakenHistory)(restFrames[tf], controller, feed.now);
      if (controller.signal.aborted || tf === S.tf) return;
      S.stale[tf] = snapshot.offlineSaved === true;
      if (snapshot.offlineSaved && snapshots.has(tf)) return;
      snapshots.set(tf, snapshot);
      S.bars[tf] = terminalBars(snapshot.bars);
      S.rev[tf] = (S.rev[tf] || 0) + 1;
      S.dirty = true;
      scheduleSide();
    } catch {
      if (tf !== S.tf && (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError')) S.stale[tf] = true;
    } finally { if (contextRequests.get(tf) === controller) contextRequests.delete(tf); }
  }

  async function initialContext() {
    const queue = TFK.filter(tf => tf !== S.tf);
    const take = async () => {
      while (queue.length) await reloadContext(queue.shift());
    };
    await Promise.all([take(), take()]);
  }

  function selectTf(tf, show) {
    if (!own2(TF, tf)) return;
    store('tf', tf);
    S.tf = tf;
    smartFollow();
    S.measure = null;
    SA.pendingShow = show ?? null;
    kbCursor = null;
    delete alCursor[tf];
    lastSelected = undefined;
    needsFit = true;
    selectTfButtons();
    const url = new URL(location.href);
    url.searchParams.set('tf', restFrames[tf]);
    history.replaceState(history.state, '', url);
    if (isDemo) { stopReplay(); showDemo(); void getDemoWindow(tf); return; }
    S.tick = null;
    recompute(true);
    chartMessage('Loading ' + tf + ' ' + venue + ' candles…');
    const cached = snapshots.get(tf);
    if (cached) { showChart(); fitRecent(); needsFit = false; }
    feed.select(restFrames[tf], cached);
  }

  function selectTfButtons() {
    $('tfs').querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tf === S.tf)));
  }

  function fitRecent() {
    const bars = S.bars[S.tf];
    if (!bars?.length) return;
    const count = Math.round(clamp($('chart').clientWidth / 8.5, 40, 150));
    chart.panes().forEach(function (p, i) { try { chart.priceScale('right', i).applyOptions({ autoScale: true }); } catch (x) {} });
    if (vol) { try { vol.priceScale().applyOptions({ autoScale: true }); } catch (x) {} }
    ts.setVisibleLogicalRange({from:bars.length-count, to:bars.length+12});
  }

  // the Reset view button and R: also the RSI and MACD panes back to their first size
  function resetView() {
    var panes = chart.panes();
    for (var i = 0; i < panes.length; i++) panes[i].setStretchFactor(i ? 0.22 : 1);
    fitRecent();
  }

  function demoSeries(tf) {
    if (recording) return recording.frame === restFrames[tf] ? recording.bars : [];
    return krakenDemo ? (demoWindows.get(tf) || []) : demoBars(restFrames[tf]);
  }

  async function getDemoWindow(tf) {
    if (!krakenDemo || recording || demoWindows.has(tf) || demoRequests.has(tf)) return;
    demoRequests.add(tf);
    demoErrors.delete(tf);
    if (tf === S.tf) showDemo();
    try {
      const snapshot = await getKrakenHistory(restFrames[tf], new AbortController());
      const bars = barsAt(snapshot.bars, restFrames[tf], demoAnchor);
      if (!bars.length) throw Error('No closed Kraken candles');
      demoWindows.set(tf, bars);
    } catch {
      demoErrors.add(tf);
    } finally {
      demoRequests.delete(tf);
      if (!recording) showDemo();
    }
  }

  async function loadDemoContext() {
    const queue = [S.tf, ...TFK.filter(tf => tf !== S.tf)];
    async function next() {
      while (queue.length && !recording) await getDemoWindow(queue.shift());
    }
    await Promise.all([next(), next()]);
  }

  function showDemo() {
    const all = demoSeries(S.tf), step = TF[S.tf].sec;
    for (const tf of TFK) {
      S.bars[tf] = terminalBars(barsAt(demoSeries(tf), restFrames[tf], replay ? replayAt : Infinity));
      S.rev[tf] = (S.rev[tf] || 0) + 1;
    }
    const bars = S.bars[S.tf];
    cursor = bars.length;
    const last = bars.at(-1);
    S.snapAt = last ? (last.t + step) * 1000 : null;
    S.tick = last ? {mid:last.c, ts:S.snapAt, pct:NaN} : null;
    S.demo = {label:replay ? 'Replay' : recording ? 'Recording' : 'Demo'};
    const source = recording ? 'Imported BTC/USD recording' : krakenDemo ? 'Kraken Spot snapshot · closed candles' : 'Synthetic BTC/USD practice data';
    put('srcNote', source + ' · Not live');
    put('feedNote', source + (replay ? ' · Replay reveals candles up to the current step' : ' · Not live'));
    $('retryContext').hidden = !krakenDemo || !!recording || !demoErrors.size;
    if (krakenDemo && !recording && demoWindows.size < TFK.length)
      put('feedNote', source + (demoErrors.size ? ' · Incomplete context. Retry missing frames.' : ' · Loading timeframe context…'));
    $('replayControls').hidden = !replay;
    $('replaySlider').max = all.length;
    $('replaySlider').value = cursor;
    $('replayPrevious').disabled = cursor <= 0;
    $('replayNext').disabled = cursor >= all.length;
    $('replayPlay').disabled = !player && cursor >= all.length;
    $('replaySlider').disabled = !all.length;
    put('replayPosition', cursor + ' / ' + all.length + (last ? ' · ' + crossTime(last.t) : ''));
    $('replayToggle').setAttribute('aria-pressed', String(replay));
    $('replayToggle').disabled = !replay && !all.length;
    candle.applyOptions({lastValueVisible:true, priceLineVisible:true});
    recompute(true);
    saTick();
    tickStatus();
    if (bars.length) { showChart(); if (needsFit) { fitRecent(); needsFit = false; } }
    else if (krakenDemo && !recording && !all.length) {
      if (demoErrors.has(S.tf)) chartMessage('Kraken demo candles are temporarily unavailable. Try again or import a recording.', true);
      else chartMessage('Loading a frozen window of closed Kraken candles…');
    }
    else chartMessage(all.length ? 'Use Replay to reveal candles.' : 'This recording has no ' + S.tf + ' candles.');
    if (all.length) saApplyShow();
  }

  function stopReplay() {
    clearInterval(player);
    player = null;
    put('replayPlay', 'Play');
  }

  function reveal(n) {
    const all = demoSeries(S.tf);
    const count = clamp(n, 0, all.length);
    const crossings = count === cursor + 1 ? S.levels.filter(p => {
      const bar = all[count - 1];
      return levelInfo[p]?.watch && bar && bar.low <= p && bar.high >= p;
    }) : [];
    replayAt = count ? all[count-1].time + TF[S.tf].sec : -Infinity;
    showDemo();
    if (crossings.length) toast('Replay reached ' + crossings.map(fmtPriceLabel).join(', '));
    if (count >= all.length) stopReplay();
  }

  function startReplay() {
    if (cursor >= demoSeries(S.tf).length || player) return;
    player = setInterval(() => reveal(cursor + 1), Number($('replaySpeed').value));
    put('replayPlay', 'Pause');
  }

  function migrateDrawingLevels() {
    if (isDemo || binance || load('levels', null) !== null) return;
    let earlier;
    try { earlier = JSON.parse(localStorage.getItem('btc.sites.marks.v1')); } catch {}
    if (!Array.isArray(earlier)) return;
    S.levels = [...new Set(earlier.map(item => item?.price).filter(price => typeof price === 'number' && price > 0 && Number.isFinite(price)))].slice(0,100);
    earlier.filter(item => S.levels.includes(item?.price)).forEach(item => {
      levelInfo[item.price] = {label:String(item.label || '').slice(0,24),watch:item.watch === true};
    });
    storeLevels();
  }

  function initBtcChart() {
    const urlFrame = TFK.find(tf => restFrames[tf] === startup.get('tf'));
    if (urlFrame) S.tf = urlFrame;
    smartFollow();
    selectTfButtons();
    document.querySelector(isDemo ? '#demoLink' : '#marketLink').setAttribute('aria-current','page');
    $('levelWatch').hidden = !isDemo;
    migrateDrawingLevels();
    drawLevels();
    if (isDemo) {
      S.src = 'snapshot';
      $('demoTools').hidden = false;
      $('retryContext').onclick = $('retryFeed').onclick = () => void loadDemoContext();
      showDemo();
      void loadDemoContext();
      $('replayToggle').onclick = () => {
        stopReplay();
        replay = !replay;
        needsFit = true;
        if (replay) reveal(1);
        else showDemo();
      };
      $('replayPrevious').onclick = () => { stopReplay(); reveal(cursor-1); };
      $('replayNext').onclick = () => { stopReplay(); reveal(cursor+1); };
      $('replaySlider').oninput = (event) => { stopReplay(); reveal(Number(event.target.value)); };
      $('replayPlay').onclick = () => player ? stopReplay() : startReplay();
      $('replaySpeed').onchange = () => { if (player) { stopReplay(); startReplay(); } };
      document.addEventListener('visibilitychange', () => { if (document.hidden) stopReplay(); });
      $('btcRecording').onchange = async (event) => {
        const file = event.target.files?.[0], sequence = ++importSequence;
        if (!file) return;
        try {
          if (file.size > 2_000_000) throw Error('Recording exceeds the 2 MB limit.');
          const text = await file.text();
          if (sequence !== importSequence) return;
          let data;
          try { data = JSON.parse(text); } catch { throw Error('Recording is not valid JSON.'); }
          recording = parseRecording(data);
          $('clearRecording').hidden = false;
          put('recordingState', 'Closed-candle recording loaded on this device.');
          stopReplay();
          replay = false;
          selectTf(TFK.find(tf => restFrames[tf] === recording.frame));
        } catch (error) {
          if (sequence === importSequence) put('recordingState', error.message);
        } finally { if (sequence === importSequence) event.target.value = ''; }
      };
      $('clearRecording').onclick = () => {
        importSequence++;
        $('btcRecording').value = '';
        $('clearRecording').hidden = true;
        put('recordingState', '');
        stopReplay();
        recording = undefined;
        replay = false;
        needsFit = true;
        showDemo();
        void loadDemoContext();
      };
    } else {
      S.src = exchange;
      candle.applyOptions({lastValueVisible:false, priceLineVisible:false});
      feed = createChartFeed({exchange,
        preferRelay:startup.get('feed') === 'relay',
        onView:acceptView,
        onTrade:recordExecution,
        monitorBackground:() => AL.notify && globalThis.Notification?.permission === 'granted',
        onAccess:enabled => {
          marketAccess = enabled;
          intel?.enable(enabled);
          lab?.enable(enabled);
          if (binance) $('flowAccess').hidden = enabled;
          confirmation?.enable(enabled);
          $('marketAccess').dataset.checked = 'yes';
          $('marketAccess').hidden = enabled;
          if (enabled) void initialContext();
        }
      });
      feed.select(restFrames[S.tf]);
      $('retryFeed').onclick = () => feed.refresh();
      setInterval(() => {
        const others = TFK.filter(tf => tf !== S.tf);
        void reloadContext(others[contextOffset++ % others.length]);
      }, 8000);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) contextRequests.forEach(controller => controller.abort());
        else void initialContext();
      });
    }
  }

  /* ================= controls ================= */
  TFK.forEach(function (k) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = k; b.dataset.tf = k;
    b.setAttribute('aria-pressed', String(k === S.tf));
    b.addEventListener('click', function () { if (S.tf !== k) selectTf(k); });
    $('tfs').appendChild(b);
  });
  var GROUPS = [['g-levels', 'Levels'], ['g-liq', 'Liquidity'], ['g-smc', 'Structure'], ['g-ind', 'Indicators']];
  var ALL_IDS = LAYERS.map(function (l) { return l.id; });
  // views: each is a set of layers. A view changes what the chart shows, never what it says; none is a trade signal.
  var VIEWS = [
    ['smart', 'Smart', null, 'Layers adapt to the selected timeframe and screen width'],
    ['focus', 'Focus', ['sr', 'conf', 'setups'], 'Price, key levels and active setups'],
    ['clean', 'Clean', CLEAN_LAYERS, 'Support and resistance, EMAs, VWAP, volume, RSI'],
    ['scalp', 'Scalper', ['vwap', 'sess', 'piv', 'swp', 'vol', 'rsi', 'setups'], '1m to 15m: VWAP, sessions, pivots, sweeps, RSI'],
    ['swing', 'Swing', ['ema', 'st', 'sr', 'conf', 'macd', 'setups'], '1H to 1D: EMAs, Supertrend, multi-timeframe zones, MACD'],
    ['liq', 'Liquidity', ['lmap', 'eq', 'swp', 'sess', 'sr', 'setups'], 'Where stops rest: pools, equal highs and lows, sweeps'],
    ['smc', 'Smart money', ['sr', 'sess', 'swp', 'eq', 'ms', 'ob', 'fvg', 'vol', 'rsi', 'lmap', 'setups'], 'Structure, order blocks, fair value gaps, sweeps'],
    ['standard', 'Standard', LAYERS.filter(function (l) { return l.on; }).map(function (l) { return l.id; }), 'Most layers on'],
    ['all', 'All', ALL_IDS, 'Every layer: crowded on a phone']
  ];
  if (binance) VIEWS.splice(1,0,['orderflow','Order flow',['cvd','delta','whales','vwap'],'Closed CVD and delta, VWAP and observed large trades']);
  if (binance) VIEWS.splice(2,0,['lab','Flow lab',['traded','forced','delta'],'Open heatmap, footprint, profile and futures comparisons']);
  // "My view": the viewer's own set of layers, saved on this device
  function cleanIds(v) { return Array.isArray(v) ? v.filter(function (id, i) { return ALL_IDS.indexOf(id) >= 0 && v.indexOf(id) === i; }) : null; }
  var myView = cleanIds(load('myView', null));
  function onIds() { return ALL_IDS.filter(function (id) { return S.on[id]; }); }
  function isShowing(ids) { return LAYERS.every(function (l) { return !!S.on[l.id] === (ids.indexOf(l.id) >= 0); }); }
  function viewIds(id) { if (id === 'smart') return smartLayers(S.tf,narrowScreen(),S.on.seth); if (id === 'my') return myView; var v = VIEWS.find(function (x) { return x[0] === id; }); return v ? v[2] : null; }
  var CHEV = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 3.5l3 3 3-3"/></svg>';
  // one pop-up serves every menu: a layer group (wide screens), all layers by group (phone), views, drawing tools (phone)
  var openKey = null, menuBtns = {};
  function menuButton(key, b, first) {
    menuBtns[key] = b;
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      if (first && first()) { closeMenu(); return; }
      if (openKey === key) closeMenu(); else openMenu(key);
    });
  }
  GROUPS.forEach(function (g) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'menu-btn';
    b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
    b.innerHTML = g[1] + ' <span class="count"></span>' + CHEV;
    $('menus').appendChild(b); menuButton(g[0], b);
  });
  menuButton('view', $('viewBtn'));
  menuButton('layers', $('layersBtn'));
  // while a drawing tool is on, the Draw button reads "Done" and ends it
  menuButton('draw', $('drawBtn'), function () { if (!S.tool) return false; setTool(null); $('toast').hidden = true; return true; });
  function groupHead(g, sub) { return '<div class="ph' + (sub ? ' sub' : '') + '"><span class="lbl">' + g[1] + '</span><button type="button" data-all="' + g[0] + '">Toggle all</button></div>'; }
  function layerRows(gid) {
    return LAYERS.filter(function (l) { return l.g === gid; }).map(function (l) {
      return '<button class="opt" type="button" data-id="' + l.id + '" aria-pressed="' + S.on[l.id] + '"><span class="sw' + (l.dir ? ' dir' : '') + '" style="--sw: var(' + l.sw + ')"></span>' +
        '<span class="t">' + l.name + '<small>' + l.desc + '</small></span><span class="switch" aria-hidden="true"></span></button>';
    }).join('');
  }
  function viewRow(id, name, desc, cur, off) {
    return '<button class="opt vopt" type="button" data-view="' + id + '"' + (cur ? ' aria-current="true"' : '') + (off ? ' disabled' : '') + '>' +
      '<span class="ck" aria-hidden="true">✓</span><span class="t">' + name + '<small>' + desc + '</small></span></button>';
  }
  function drawRow(id, name, desc, on) {
    var src = { level: 'tLevel', measure: 'tMeasure', clear: 'tClear' }[id];
    return '<button class="opt dopt" type="button" data-draw="' + id + '"' + (on == null ? '' : ' aria-pressed="' + on + '"') + '>' + $(src).querySelector('svg').outerHTML +
      '<span class="t">' + name + '<small>' + desc + '</small></span></button>';
  }
  function menuHtml(key) {
    var g = GROUPS.find(function (x) { return x[0] === key; });
    if (g) return groupHead(g) + layerRows(g[0]);
    if (key === 'layers') return GROUPS.map(function (x, i) { return groupHead(x, i > 0) + layerRows(x[0]); }).join('');
    if (key === 'view') {
      return '<div class="ph"><span class="lbl">Views</span></div>' +
        VIEWS.map(function (v) { return viewRow(v[0], v[1], v[3], v[0] === 'smart' ? S.view === 'smart' : S.view !== 'smart' && isShowing(v[2])); }).join('') + '<div class="psep"></div>' +
        viewRow('my', 'My view', myView ? 'Your saved layers, ' + myView.length + ' on' : 'Not saved yet', S.view !== 'smart' && !!myView && isShowing(myView), !myView) +
        '<button class="opt vopt act" type="button" data-save="1"><span class="ck" aria-hidden="true">+</span><span class="t">Save current as my view<small>' +
        (myView ? 'Replaces your saved view on this device' : 'Keeps the layers that are on now, on this device') + '</small></span></button>' +
        (S.view === 'smart' ? '' : '<button class="opt vopt act" data-view="smart" type="button"><span class="t">Back to recommended layers</span></button>') +
        '<p class="pnote">Views only change what the chart shows.</p>';
    }
    var tap = canHover ? 'Click' : 'Tap';
    return '<div class="ph"><span class="lbl">Draw</span></div>' +
      drawRow('level', 'Level', tap + ' the chart to place a line at a price', S.tool === 'level') +
      drawRow('measure', 'Measure', 'Drag on the chart: points, percent and time', S.tool === 'measure') +
      drawRow('clear', 'Clear', 'Remove your levels and measurement');
  }
  var MENU_LABEL = { layers: 'Layers', view: 'Views', draw: 'Drawing tools' };
  function openMenu(key) {
    closeMenu();
    var btn = menuBtns[key], pop = $('pop'), g = GROUPS.find(function (x) { return x[0] === key; });
    pop.innerHTML = menuHtml(key);
    pop.setAttribute('aria-label', g ? g[1] + ' layers' : MENU_LABEL[key]);
    pop.hidden = false;
    // below the button (above it only when there is clearly more room there), scrolling inside when long
    var r = btn.getBoundingClientRect(), vh = window.innerHeight, below = vh - r.bottom - 18, above = r.top - 18;
    pop.style.maxHeight = ''; var need = pop.scrollHeight;
    var up = need > below && above > below * 1.5, room = Math.max(120, up ? above : below);
    pop.style.maxHeight = Math.min(need, room) + 'px';
    pop.style.left = clamp(r.left, 12, window.innerWidth - pop.offsetWidth - 12) + 'px';
    pop.style.top = (up ? r.top - 6 - Math.min(need, room) : r.bottom + 6) + 'px';
    pop.scrollTop = 0;
    btn.setAttribute('aria-expanded', 'true'); openKey = key;
    var first = pop.querySelector('.vopt[aria-current="true"]') || pop.querySelector('.opt:not(:disabled)');
    if (first) first.focus({ preventScroll: true });
  }
  function closeMenu() {
    if (!openKey) return;
    var btn = menuBtns[openKey], pop = $('pop'), had = pop.contains(document.activeElement);
    pop.hidden = true; openKey = null;
    if (btn) { btn.setAttribute('aria-expanded', 'false'); if (had) btn.focus({ preventScroll: true }); }
  }
  $('pop').addEventListener('click', function (e) {
    e.stopPropagation();
    var t = e.target, v = t.closest('[data-view]'), sv = t.closest('[data-save]'), d = t.closest('[data-draw]'), all = t.closest('[data-all]'), o = t.closest('.opt[data-id]');
    if (v || sv || d) {
      closeMenu();
      if (v) applyView(v.dataset.view);
      else if (sv) saveMyView();
      else if (d.dataset.draw === 'clear') clearDrawings();
      else setTool(S.tool === d.dataset.draw ? null : d.dataset.draw);
      return;
    }
    if (o) setLayers(function (on) { on[o.dataset.id] = !on[o.dataset.id]; });
    else if (all) {
      var ids = LAYERS.filter(function (l) { return l.g === all.dataset.all; }).map(function (l) { return l.id; });
      var anyOff = ids.some(function (id) { return !S.on[id]; });
      setLayers(function (on) { ids.forEach(function (id) { on[id] = anyOff; }); });
    }
    Array.prototype.forEach.call($('pop').querySelectorAll('.opt[data-id]'), function (b) { b.setAttribute('aria-pressed', String(S.on[b.dataset.id])); });
  });
  // arrow keys move through a menu's items
  $('pop').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    var items = Array.prototype.filter.call($('pop').querySelectorAll('button'), function (b) { return !b.disabled; });
    if (!items.length) return;
    e.preventDefault();
    var i = items.indexOf(document.activeElement), n = items.length;
    items[i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n].focus();
  });
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openKey) { var b = menuBtns[openKey]; closeMenu(); b.focus(); return; }
    if (e.key === 'Escape' && (S.tool || S.measure)) { S.measure = null; setTool(null); overlay.refresh(); $('toast').hidden = true; return; }
    if (e.key === 'Escape' && isFull()) { setFull(false); return; }
    var t = e.target && e.target.tagName;
    if (e.ctrlKey || e.metaKey || e.altKey || t === 'INPUT' || t === 'TEXTAREA') return;
    var k = e.key.toLowerCase();
    if (k === 'f') { e.preventDefault(); setFull(!isFull()); }
    else if (k === 'r') resetView();
    else if (k === 'h') setTool(S.tool === 'level' ? null : 'level');
    else if (k === 'm') setTool(S.tool === 'measure' ? null : 'measure');
    else if (/^[1-7]$/.test(e.key)) { var tf = TFK[+e.key - 1]; if (tf && tf !== S.tf) selectTf(tf); }
  });

  /* ---------- full view: chart only, browser fullscreen when the frame allows it ---------- */
  var idleTimer = null, toastTimer = null, inFs = false, toolsHover = false, toolsEl = document.querySelector('.tools');
  // a real mouse over the tools keeps them open; touch leaves a sticky :hover behind, so it does not count
  // phones send a synthetic "mouse" enter after a tap, so hover only counts where the device really hovers
  var canHover = window.matchMedia ? matchMedia('(hover: hover)').matches : true;
  toolsEl.addEventListener('pointerenter', function (e) { if (canHover && e.pointerType === 'mouse') toolsHover = true; });
  toolsEl.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') toolsHover = false; });
  function isFull() { return document.body.classList.contains('full'); }
  // full view's tools panel wraps to one or more rows; its height places the corner buttons below it
  function measureTools() { document.documentElement.style.setProperty('--toolsH', Math.round(toolsEl.getBoundingClientRect().height) + 'px'); }
  if (window.ResizeObserver) new ResizeObserver(function () { if (isFull()) measureTools(); }).observe(toolsEl);
  // once the buttons have moved, labels make room for them where they now are
  var btnTimer = null;
  function buttonsMoved() { clearTimeout(btnTimer); btnTimer = setTimeout(function () { measureLegend(); overlay.refresh(); }, 230); }
  function setIdle(on) {
    if (document.body.classList.contains('idle') === on) return;
    document.body.classList.toggle('idle', on);
    if (isFull()) buttonsMoved();
  }

  function toast(html, ms) {
    var t = $('toast'); t.innerHTML = html; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, ms || 3500);
  }
  function wake() {
    setIdle(false);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (!isFull()) return;
      // keep the tools while they are in use: mouse over them, a menu open, or keyboard focus inside
      if (openKey || toolsHover || btnsHover || toolsEl.querySelector(':focus-visible')) { wake(); return; }
      setIdle(true);
    }, 2500);
  }
  var COVERED = ['.mast', '.hdr', '.notices', '.side', '.statusbar'], focusBack = null;
  function setInert(on) { COVERED.forEach(function (sel) { var el = document.querySelector(sel); if (!el) return; el.inert = on; if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert'); }); }
  function setFull(on) {
    if (on === isFull()) return;
    closeMenu();
    // what full view covers leaves the tab order; focus moves to the visible tools and comes back on exit
    if (on) { focusBack = document.activeElement; setInert(true); }
    document.body.classList.toggle('full', on);
    if (on) measureTools();
    // focus rests on the chart itself, so the tools can still slide away; Tab reaches the tools or the Tools handle
    if (on) { if (!focusBack || focusBack === document.body || COVERED.some(function (sel) { var el = document.querySelector(sel); return el && el.contains(focusBack); })) document.querySelector('.chart-wrap').focus({ preventScroll: true }); }
    else { setInert(false); if (focusBack && document.contains(focusBack) && focusBack.focus) focusBack.focus({ preventScroll: true }); focusBack = null; }
    setTimeout(function () { updateHud(); updateCountdown(); measureLegend(); overlay.refresh(); }, 60);
    $('full').setAttribute('aria-pressed', String(on));
    $('fullLabel').textContent = on ? 'Exit full view' : 'Full view';
    if (on) {
      wake();
      toast(matchMedia('(hover: none)').matches ? 'Full view · tap <b>Tools</b> at the top for timeframes, layers and exit'
        : 'Full view · <kbd>Esc</kbd> exit · <kbd>1</kbd>–<kbd>7</kbd> timeframe · <kbd>H</kbd> level · <kbd>M</kbd> or <kbd>Shift</kbd>-drag measure · <kbd>R</kbd> reset · pointer to the top for tools', 6000);
      var el = document.documentElement;
      try { var r = el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' }); if (r && r.catch) r.catch(function () {}); } catch (x) {}
    } else {
      clearTimeout(idleTimer); document.body.classList.remove('idle'); $('toast').hidden = true;
      if (document.fullscreenElement && document.exitFullscreen) { try { var q = document.exitFullscreen(); if (q && q.catch) q.catch(function () {}); } catch (x) {} }
    }
  }
  document.addEventListener('fullscreenchange', function () {
    if (document.fullscreenElement) inFs = true;
    else if (inFs) { inFs = false; setFull(false); }   // the browser's own Esc ends full view too
  });
  // a finger or pointer on the corner buttons must not bring the tools out: that moves the buttons down, away
  // from under it, and the tap then misses them (Reset view did nothing in full view on a phone)
  var btnsEl = $('chartBtns'), btnsHover = false;
  function onBtns(e) { return !!(e.target && e.target.closest && e.target.closest('#chartBtns')); }
  btnsEl.addEventListener('pointerenter', function (e) { if (canHover && e.pointerType === 'mouse') btnsHover = true; });
  btnsEl.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') btnsHover = false; });
  // with the tools out, a tap on a button keeps them out for now, so the buttons stay where the finger is
  btnsEl.addEventListener('pointerdown', function () { if (isFull() && !document.body.classList.contains('idle')) wake(); });
  document.addEventListener('mousemove', function (e) {
    if (isFull() && !onBtns(e) && (e.clientY < 72 || toolsHover)) wake();
  });
  $('full').addEventListener('click', function () { setFull(!isFull()); });

  /* ---------- drawing tools: your own horizontal levels and a measure box ---------- */
  S.levels = (function () { var v = load('levels', []); return Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'number' && x > 0 && Number.isFinite(x)))].slice(-100) : []; })();
  var levelInfo = loadObj('levelInfo');
  var levelLines = [];
  function fmtPriceLabel(price) {
    const label = levelInfo[price]?.label;
    return (label ? esc(label) + ' · ' : '') + fmt(price);
  }
  function storeLevels() {
    store('levels', S.levels);
    levelInfo = Object.fromEntries(S.levels.map(price => [price,levelInfo[price] ?? {}]));
    store('levelInfo', levelInfo);
  }
  function updateLevels() { storeLevels(); drawLevels(); overlay.refresh(); scheduleSide(); }
  function drawLevels() {
    levelLines.forEach(function (l) { try { candle.removePriceLine(l); } catch (e) {} });
    levelLines = S.levels.map(function (q) { return candle.createPriceLine({ price: q, color: C['gold-soft'], lineWidth: 1, lineStyle: 0, axisLabelVisible: true, title: levelInfo[q]?.label || 'My level' }); });
    $('customLevels').innerHTML = S.levels.map(q => '<li><span>' + fmtPriceLabel(q) + (levelInfo[q]?.watch && isDemo ? ' · Replay watch' : '') + '</span>' +
      (isDemo ? '' : ' <button type="button" class="ghost" data-alert="' + q + '">Alert</button>') +
      ' <button type="button" class="ghost" data-delete="' + q + '" aria-label="Remove level at ' + fmt(q) + '">Remove</button></li>').join('');
  }
  $('customLevel').onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    const price = Math.round(form.elements.price.valueAsNumber * 100) / 100;
    if (!(price > 0 && Number.isFinite(price))) return;
    if (!S.levels.includes(price)) S.levels = [...S.levels,price].slice(-100);
    levelInfo[price] = {label:form.elements.label.value.trim().slice(0,24), watch:form.elements.watch.checked};
    form.reset(); updateLevels();
  };
  $('customLevels').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.alert) { const p = +button.dataset.alert; armLevel(p, levelInfo[p]?.label || 'My level'); }
    else { S.levels = S.levels.filter(p => p !== +button.dataset.delete); updateLevels(); }
  };
  $('positionSize').onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget.elements;
    const result = riskSize({entry:form.entry.valueAsNumber, stop:form.stop.valueAsNumber,
      equity:form.balance.valueAsNumber, riskPct:form.riskPercent.valueAsNumber});
    put('positionResult', result ? result.size.toFixed(8) + ' BTC · ' + money + fmt(result.risk) + ' risk · ' + money + fmt(result.perBtc) + ' risk per BTC' : 'Use valid values with different entry and stop prices.');
  };
  function setTool(t) {
    S.tool = t;
    document.querySelector('.chart-wrap').classList.toggle('measuring', t === 'measure');
    $('tLevel').setAttribute('aria-pressed', String(t === 'level'));
    $('tMeasure').setAttribute('aria-pressed', String(t === 'measure'));
    var db = $('drawBtn'); db.classList.toggle('on', !!t); $('drawName').textContent = t ? 'Done' : 'Draw';
    db.setAttribute('aria-haspopup', t ? 'false' : 'dialog'); db.title = t ? 'End ' + (t === 'level' ? 'placing levels' : 'measuring') : '';
    // a phone shows the Draw menu instead of the drawing buttons: its hints name taps and the Done button
    var phoneDraw = getComputedStyle(db).display !== 'none';
    if (t === 'level') toast(phoneDraw ? 'Tap the chart to place a level · tap a level again to remove it · <b>Done</b> when finished'
      : 'Click the chart to place a level · click a level again to remove it · <kbd>Esc</kbd> when done', 5000);
    else if (t === 'measure') toast(phoneDraw ? 'Drag on the chart to measure · <b>Done</b> to stop'
      : 'Drag on the chart to measure · hold <kbd>Shift</kbd> to measure any time · <kbd>Esc</kbd> clears', 5000);
  }
  function clearDrawings() { S.levels = []; S.measure = null; updateLevels(); setTool(null); }
  chart.subscribeClick(function (param) {
    if (S.tool !== 'level' || !param || !param.point) return;
    if (param.paneIndex != null && param.paneIndex !== 0) return;
    var q = Math.round(candle.coordinateToPrice(param.point.y) * 100) / 100; if (!(q > 0)) return;
    var hit = S.levels.findIndex(function (v) { var y = Y(v); return y != null && Math.abs(y - param.point.y) < 6; });
    if (hit >= 0) S.levels.splice(hit, 1); else if (!S.levels.includes(q)) S.levels = [...S.levels,q].slice(-100);
    updateLevels();
  });
  var cEl = $('chart'), mDrag = null;
  // points are read in the price pane only; a drag that wanders into RSI/MACD is held at the pane's edge
  function pointAt(e, clampY) {
    var r = cEl.getBoundingClientRect(), ph = chart.panes()[0].getHeight(), y = e.clientY - r.top;
    if (!clampY && (y < 0 || y > ph)) return null;
    y = clamp(y, 0, ph);
    var l = ts.coordinateToLogical(e.clientX - r.left), q = candle.coordinateToPrice(y);
    return l == null || q == null || !S.bars[S.tf] ? null : { t: iToT(l), p: q };
  }
  cEl.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || !(S.tool === 'measure' || e.shiftKey)) return;
    var pt = pointAt(e, false); if (!pt) return;
    e.preventDefault(); e.stopPropagation();
    chart.applyOptions({ handleScroll: false, handleScale: false });   // the drag measures instead of panning
    mDrag = e.pointerId; try { cEl.setPointerCapture(e.pointerId); } catch (x) {}
    S.measure = { tf: S.tf, t0: pt.t, p0: pt.p, t1: pt.t, p1: pt.p }; overlay.refresh();
  }, true);
  cEl.addEventListener('pointermove', function (e) {
    if (mDrag !== e.pointerId) return;
    var pt = pointAt(e, true); if (!pt) return;
    S.measure.t1 = pt.t; S.measure.p1 = pt.p; overlay.refresh();
  }, true);
  function endMeasure(e) {
    if (mDrag == null || (e && e.pointerId !== mDrag)) return;
    mDrag = null; chart.applyOptions({ handleScroll: true, handleScale: true });
    if (S.tool === 'measure') setTool(null);
  }
  cEl.addEventListener('pointerup', endMeasure, true);
  cEl.addEventListener('pointercancel', endMeasure, true);
  cEl.addEventListener('lostpointercapture', endMeasure, true);
  $('tLevel').addEventListener('click', function () { setTool(S.tool === 'level' ? null : 'level'); });
  $('tMeasure').addEventListener('click', function () { setTool(S.tool === 'measure' ? null : 'measure'); });
  $('tClear').addEventListener('click', clearDrawings);
  drawLevels();
  $('handle').addEventListener('click', wake);
  toolsEl.addEventListener('focusin', function () { if (isFull()) wake(); });
  document.addEventListener('touchstart', function (e) { if (isFull() && !onBtns(e) && e.touches[0] && e.touches[0].clientY < 72) wake(); }, { passive: true });
  window.addEventListener('resize', closeMenu);
  document.querySelector('.tools').addEventListener('scroll', closeMenu);
  var allHint = false;
  function applyView(id) {
    var ids = viewIds(id); if (!ids) return;
    setLayers(function (on) { LAYERS.forEach(function (l) { on[l.id] = ids.indexOf(l.id) >= 0; }); }, id === 'smart' ? 'smart' : null);
    if (id === 'lab' && binance) {
      $('depthFilm').closest('details').open = true;
      selectFlowView('book');
      selectTab('flow', $('viewBtn'));
    }
    if (id === 'all' && narrowScreen()) { toast('Every layer is on. On a phone that crowds the chart: <b>Focus</b> or <b>Clean</b> in <b>View</b> shows less.', 6000); allHint = true; }
    else if (allHint) { $('toast').hidden = true; allHint = false; }   // the note about All goes once another view is chosen
  }
  function saveMyView() {
    myView = onIds(); store('myView', myView); syncControls();
    toast('Saved as <b>My view</b> on this device: pick it any time from <b>View</b>.', 4500);
  }
  function smartFollow() {
    if (S.view !== 'smart') return;
    var ids = viewIds('smart');
    if (!isShowing(ids)) setLayers(function(on) { LAYERS.forEach(l => { on[l.id] = ids.includes(l.id); }); }, 'smart');
  }
  if (window.matchMedia)matchMedia('(max-width: 560px)').addEventListener('change',smartFollow);
  function setLayers(fn, mode = null) {
    S.view = mode;
    store('viewMode', mode);
    var panes = [S.on.vol, S.on.rsi, S.on.macd, S.on.cvd, S.on.delta].join();
    fn(S.on);
    var o = {}; LAYERS.forEach(function (x) { o[x.id] = S.on[x.id]; }); store('layers', o);
    var range = ts.getVisibleLogicalRange();
    if (panes !== [S.on.vol, S.on.rsi, S.on.macd, S.on.cvd, S.on.delta].join()) buildPanes();
    recompute(true);
    if (range) ts.setVisibleLogicalRange(range);
    syncControls();
  }
  function syncControls() {
    GROUPS.forEach(function (g) {
      var list = LAYERS.filter(function (l) { return l.g === g[0]; }), n = list.filter(function (l) { return S.on[l.id]; }).length;
      var c = menuBtns[g[0]].querySelector('.count'); c.textContent = n + '/' + list.length; c.classList.toggle('on', n > 0);
    });
    if (binance) syncFlowOverlayButton();
    var n = onIds().length, lc = $('layersBtn').querySelector('.count');
    lc.textContent = n + '/' + LAYERS.length; lc.classList.toggle('on', n > 0);
    // the View button names the view on screen: a built-in one first, then My view; any other mix is "Custom"
    var cur = S.view === 'smart' ? VIEWS[0] : VIEWS.find(function (v) { return v[2] && isShowing(v[2]); });
    var name = cur ? cur[1] : myView && isShowing(myView) ? 'My view' : 'Custom';
    $('viewName').textContent = name;
    $('viewBtn').title = 'View: ' + name + (cur ? ' · ' + cur[3] : '');
    $('viewBtn').setAttribute('aria-label', 'View: ' + name);
  }
  syncControls();

  // ---- colour theme: the button in the quote bar steps Auto → Light → Dark; the chart, its drawings and the panel
  // take the new colours at once, without a reload, and keep the viewer's place on the chart
  var THEME_ICON = {
    auto: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="7" cy="7" r="5.2"/><path d="M7 1.8v10.4A5.2 5.2 0 0 0 7 1.8z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="2.6"/><path d="M7 1v1.4M7 11.6V13M1 7h1.4M11.6 7H13M2.8 2.8l1 1M10.2 10.2l1 1M2.8 11.2l1-1M10.2 3.8l1-1"/></svg>',
    dark: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M11.8 8.6A5 5 0 1 1 5.4 2.2a4 4 0 0 0 6.4 6.4z"/></svg>'
  };
  function themeButton() {
    var b = $('theme'), nx = THEME_NEXT[themePick];
    var lab = 'Colour theme: ' + THEMES[themePick] + (themePick === 'auto' ? ' (follows your device)' : '') + '. Tap for ' + THEMES[nx] + '.';
    b.innerHTML = THEME_ICON[themePick]; b.title = lab; b.setAttribute('aria-label', lab); b.dataset.theme = themePick;
  }
  function applyTheme() {
    var t = themeNow();
    if (document.documentElement.getAttribute('data-theme') === t) return;
    document.documentElement.setAttribute('data-theme', t); readColors();
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', C.frame);
    chart.applyOptions({
      layout: { background: { type: 'solid', color: C.chart }, textColor: C.sub, panes: { separatorColor: C.line, separatorHoverColor: rgba(C.gold, 0.25) } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { vertLine: { color: rgba(C.sub, 0.4), labelBackgroundColor: C.raise }, horzLine: { color: rgba(C.sub, 0.4), labelBackgroundColor: C.raise } },
      rightPriceScale: { borderColor: C.line }, timeScale: { borderColor: C.line }
    });
    candle.applyOptions({ upColor: C.up, downColor: C.down, wickUpColor: C.up, wickDownColor: C.down, priceLineColor: C.gold });
    [['ema20', C.ema20], ['ema50', C.ema50], ['ema200', C.ema200], ['vwap', C.vwap], ['bbU', rgba(C.sub, 0.55)], ['bbM', rgba(C.sub, 0.35)], ['bbL', rgba(C.sub, 0.55)], ['st', C.up]]
      .forEach(function (x) { L[x[0]].applyOptions({ color: x[1] }); });
    var range = ts.getVisibleLogicalRange();
    buildPanes(); recompute(true);            // the volume and oscillator panes are made again in the new colours
    if (range) ts.setVisibleLogicalRange(range);
    drawLevels(); renderAlerts(); renderSide(); SA.html = ''; renderSetups(); overlay.refresh();
  }
  themeButton(); if (meta0()) meta0().setAttribute('content', C.frame);
  function meta0() { return document.querySelector('meta[name="theme-color"]'); }
  $('theme').addEventListener('click', function () {
    themePick = THEME_NEXT[themePick]; store('theme', themePick); themeButton(); applyTheme();
    toast('Theme: <b>' + THEMES[themePick] + '</b>' + (themePick === 'auto' ? ' · follows your device (now ' + themeNow() + ')' : ''));
  });
  if (themeMq) { var onScheme = function () { if (themePick === 'auto') applyTheme(); }; if (themeMq.addEventListener) themeMq.addEventListener('change', onScheme); else if (themeMq.addListener) themeMq.addListener(onScheme); }

  function syncFlowOverlayButton() {
    const on = flowLayers.every(id => S.on[id]);
    const button = put('flowChartToggle', 'Show on chart');
    button.setAttribute('aria-pressed', String(on));
  }

  const flowMobile = matchMedia('(max-width: 760px)');
  const flowViews = binance ? ['trades', 'book', 'futures'] : ['book'];
  let flowReturnTab = 'overview', flowOrigin, activeFlowView;
  function selectFlowView(view) {
    if (!flowViews.includes(view) || activeFlowView === view) return;
    activeFlowView = view;
    for (const id of flowViews) {
      const button = $('flow-tab-' + id), on = id === view;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      $('flow-' + id).hidden = !on;
    }
    document.querySelector('.flow-scroll').scrollTop = 0;
    if (!flowMobile.matches) document.querySelector('.panes').scrollTop = 0;
  }
  $('flowVenue').textContent = venue + ' Spot · ' + pair;
  $('flowShortcut').hidden = isDemo;
  if (binance) {
    put('flowShortcutTitle','Buy / sell pressure');
    put('flowShortcutValue','Binance Spot · Observed in 60s · waiting for trades');
    $('quickFlowMetrics').hidden = false;
    $('flowChartToggle').onclick = () => {
      const enable = !flowLayers.every(id => S.on[id]);
      setLayers(on => flowLayers.forEach(id => {on[id] = enable;}));
    };
  } else {
    for (const id of ['trades','futures']) {
      $('flow-tab-' + id).hidden = true;
      $('flow-' + id).hidden = true;
    }
  }
  flowViews.forEach((id, i) => {
    const button = $('flow-tab-' + id);
    button.onclick = () => selectFlowView(id);
    button.onkeydown = event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? flowViews.length - 1 :
        (i + (event.key === 'ArrowRight' ? 1 : flowViews.length - 1)) % flowViews.length;
      const view = flowViews[next];
      selectFlowView(view); $('flow-tab-' + view).focus();
    };
  });
  selectFlowView(flowViews[0]);

  var TABS = isDemo ? ['overview', 'levels', 'liquidity', 'setups'] : ['overview', 'levels', 'flow', 'liquidity', 'setups'];
  $('tab-flow').hidden = isDemo;
  function selectTab(name, origin) {
    const before = S.tab;
    if (name === 'flow' && before !== 'flow') {
      flowReturnTab = TABS.includes(before) ? before : 'overview';
      flowOrigin = origin;
    }
    TABS.forEach(function (t) {
      var on = t === name, b = $('tab-' + t);
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $('pane-' + t).hidden = !on;
    });
    if (before !== name) document.querySelector('.panes').scrollTop = 0;
    // A mobile sheet is transient; reloading must leave the chart unobstructed.
    if (name !== 'flow') store('tab', name);
    S.tab = name; scheduleSide();
    if (name === 'flow' && before !== 'flow' && flowMobile.matches && origin) {
      if (cEl.getBoundingClientRect().top < 0) cEl.scrollIntoView({block:'start'});
      $('closeFlow').focus({preventScroll:true});
    }
  }
  function closeFlow() {
    const focus = flowOrigin;
    selectTab(flowReturnTab);
    (focus?.isConnected ? focus : $('tab-' + flowReturnTab)).focus();
  }
  $('openFlow').onclick = () => {
    selectFlowView(flowViews[0]);
    selectTab('flow', $('openFlow'));
    if (!flowMobile.matches) $('tab-flow').focus();
  };
  document.querySelectorAll('[data-quick-tab]').forEach(button => {
    button.addEventListener('click', () => {
      const name = button.dataset.quickTab;
      selectTab(name,button);
      $('tab-' + name).focus();
    });
  });
  $('quickOpenMtf').onclick = () => {
    const panel = $('mtfPanel');
    panel.focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
  };
  $('closeFlow').onclick = closeFlow;
  $('pane-flow').addEventListener('keydown', event => {
    if (event.key === 'Escape' && flowMobile.matches) { event.stopPropagation(); closeFlow(); }
  });
  TABS.forEach(function (t, k) {
    $('tab-' + t).addEventListener('click', function () { selectTab(t, this); });
    $('tab-' + t).addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      var n = TABS[(k + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]; selectTab(n); $('tab-' + n).focus();
    });
  });
  selectTab(TABS.indexOf(load('tab', 'overview')) >= 0 ? load('tab', 'overview') : 'overview');

  // ---- time zone for chart times (daily candles always carry their UTC session date) ----
  (function () {
    var o = -new Date().getTimezoneOffset(), a = Math.abs(o);
    $('tzLocal').textContent = 'Local (UTC' + (o >= 0 ? '+' : '−') + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0') + ')';
    $('tz').value = TZ;
    $('tz').addEventListener('change', function () {
      makeFormats(TZS.indexOf(this.value) >= 0 ? this.value : 'local'); store('tz', TZ);
      // fresh formatter functions make the library relabel the time axis
      chart.applyOptions({ timeScale: { tickMarkFormatter: function (t, type) { return axisTime(t, type); } }, localization: { timeFormatter: function (t) { return crossTime(t); } } });
      legend(null); renderAlerts(); tickStatus(); scheduleSide(); overlay.refresh();
    });
  })();

  // ---- alerts ----
  $('jumpLevelPrice').addEventListener('click', function () {
    var target = $('levelPriceAnchor');
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center'});
  });
  $('ladder').addEventListener('click', function (e) { var b = e.target.closest('.bell'); if (b) armLevel(+b.dataset.p, b.dataset.n); });
  $('srTf').addEventListener('click', function (e) { var b = e.target.closest('.srp'); if (b) armLevel(+b.dataset.p, b.dataset.n); });
  $('alArmed').addEventListener('click', function (e) { var b = e.target.closest('button[data-p]'); if (b) armLevel(+b.dataset.p, ''); });
  $('alBos').addEventListener('click', function () { AL.bos = !AL.bos; primeAudio(); saveAlerts(); renderAlerts(); });
  $('alSweep').addEventListener('click', function () { AL.sweep = !AL.sweep; primeAudio(); saveAlerts(); renderAlerts(); });
  $('alSound').addEventListener('click', function () { AL.sound = !AL.sound; if (AL.sound) { primeAudio(); beep(); } saveAlerts(); renderAlerts(); });
  $('alNotify').addEventListener('click', function () {
    if (AL.notify) { AL.notify = false; saveAlerts(); renderAlerts(); return; }
    if (!window.Notification) { toast('This browser cannot show notifications.'); return; }
    var done = function (p) {
      AL.notify = p === 'granted'; saveAlerts(); renderAlerts();
      if (!AL.notify) toast('Notifications are blocked for this page. Allow them in the browser’s site settings.', 6000);
    };
    if (Notification.permission === 'granted') done('granted');
    else try { var r = Notification.requestPermission(done); if (r && r.then) r.then(done); } catch (x) { done('denied'); }
  });
  // browsers only let sound start after a gesture: the first tap or key on the page unlocks it
  var unlockAudio = function () { if (AL.sound && (AL.levels.length || AL.bos || AL.sweep)) primeAudio(); };
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  document.addEventListener('keydown', unlockAudio, { once: true });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.flash) { S.flash = null; renderHeader(); } });
  renderAlerts();

  // ---- keyboard on the focused chart: pan, zoom, step through candles (read out), Escape clears ----
  var kbCursor = null, wrapEl = document.querySelector('.chart-wrap');
  wrapEl.addEventListener('keydown', function (e) {
    if (e.target !== wrapEl || e.ctrlKey || e.metaKey || e.altKey) return;
    var B = S.bars[S.tf], r = ts.getVisibleLogicalRange(), k = e.key;
    if (!B || !B.length || !r) return;
    var span = r.to - r.from;
    if ((k === 'ArrowLeft' || k === 'ArrowRight') && e.shiftKey) {
      var i = kbCursor == null ? clamp(Math.floor(r.to) - 1, 0, B.length - 1) : clamp(kbCursor + (k === 'ArrowLeft' ? -1 : 1), 0, B.length - 1);
      if (i < r.from + 1 || i > r.to - 1) ts.setVisibleLogicalRange({ from: i - span / 2, to: i + span / 2 });
      kbCursor = i;
      var b = B[i], pc = i ? B[i - 1].c : b.o;
      chart.setCrosshairPosition(b.c, b.t, candle);
      legend(i);
      announce(crossTime(b.t) + '. Open ' + fmt(b.o) + ', high ' + fmt(b.h) + ', low ' + fmt(b.l) + ', close ' + fmt(b.c) + ', ' + (b.c >= pc ? 'up ' : 'down ') + fmt(Math.abs(b.c - pc)) + '.');
    } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      var off = Math.max(1, Math.round(span / 8)) * (k === 'ArrowLeft' ? -1 : 1);
      ts.setVisibleLogicalRange({ from: r.from + off, to: r.to + off });
    } else if (k === '+' || k === '=' || k === '-' || k === '_') {
      var ns = clamp(span * (k === '-' || k === '_' ? 1.25 : 0.8), 15, B.length + 40);
      ts.setVisibleLogicalRange({ from: r.to - ns, to: r.to });
    } else if (k === 'Escape' && kbCursor != null) {
      kbCursor = null; chart.clearCrosshairPosition(); legend(null); announce('Candle selection cleared');
      e.stopPropagation();
    } else return;
    e.preventDefault();
  });
  drawGauge(0);
  $('fit').addEventListener('click', resetView);


  buildPanes();
  initBtcChart();
  setupChartTools({chart, switchJournal, read:chartShareDetails, colors:C, notice:toast, framed, cloudflare:krakenDemo, demo:isDemo});
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { chart.applyOptions({ layout: { fontFamily: MONO } }); overlay.refresh(); });
})();
