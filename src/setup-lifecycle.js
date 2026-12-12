// the life of a published setup on closed execution candles. Prices are mid candles plus the spread recorded
// with the setup: a long fills when the ask reaches entry and exits on the bid (stop: bid <= SL, target: bid >=
// TP); a short is the mirror. Rules inside a candle, whose order of prices OHLC cannot tell:
//  - a candle that opens beyond the stop exits at that open (the first price there was), marked as an estimate;
//  - a candle that reaches both the stop and a target counts as the stop (ambiguous);
//  - in the candle where TP1 moves the stop to entry, a close beyond entry is a breakeven exit (the close came
//    after TP1); a wick beyond entry with a close back inside is counted as breakeven too, marked ambiguous;
//  - in that same candle no later target counts once price also came back to entry: OHLC cannot tell whether
//    TP2 came before the return to entry, so the conservative order is TP1, then entry (marked ambiguous when a
//    later target was in the candle's range too);
//  - a gap through a stop that sits at entry pays the gap price, not breakeven: it is told as a stop hit (gap),
//    and the trade's status follows its result (below zero: SL; otherwise BE, the TP1 share paid more);
//  - targets with no share of the position are passed silently; the trade ends when nothing is left.
// cfg (pending candles, maximum hold, breakeven after TP1, partial split) belongs to the setup: st.cfg when it
// has one, so a published setup keeps the rules it was published with.
export function saTrack(st, B, sec, cfg0) {
  var cfg = st.cfg || cfg0, d = st.d, sp = st.sp, entry = st.entry, R0 = (entry - st.sl) * d, i0 = st.i, n = B.length;
  var ev = [{ k: 'CREATED', t: st.t, p: entry }], out = { status: 'PENDING', ev: ev, R: 0, open: 0, fillI: null, exitI: null, amb: false, gap: false };
  var tot = cfg.split.reduce(function (s, x) { return s + x; }, 0) || 100, split = cfg.split.map(function (x) { return x / tot; });
  var tgt = [0, 1, 2].filter(function (q) { return split[q] > 1e-9; });   // targets that close part of the position
  var rem = 1, real = 0, next = 0, stop = st.sl, k, fill = null, EPS = 1e-9;
  if (!st.limit) { fill = i0; ev.push({ k: 'FILLED', t: st.t, p: entry }); out.status = 'ACTIVE'; }
  function exitAt(px, kind, tc, extra) {
    real += rem * (px - entry) * d / R0; rem = 0;
    var e = { k: kind, t: tc, p: px }; if (extra) Object.keys(extra).forEach(function (q) { if (extra[q]) e[q] = extra[q]; });
    ev.push(e);
  }
  for (k = i0 + 1; k < n; k++) {
    if (B[k].t !== B[k - 1].t + sec) {
      // Missing price action may contain a fill or stop. Recompute after backfill.
      return {...out, status:'UNKNOWN', done:true, exitI:k, fillI:null, R:0, open:0};
    }
    var b = B[k], tc = b.t + sec;
    if (fill == null) {
      // a candle that opens beyond the stop (a gap) ends the idea before any entry: the order is cancelled
      // the stop side is priced like a stop (long: bid = mid − half spread; short: ask)
      var xo = b.o - d * sp / 2, xc = b.c - d * sp / 2;
      if ((xo - st.sl) * d <= 0) { ev.push({ k: 'INVALIDATED', t: tc, p: xo }); out.status = 'INVALIDATED'; out.exitI = k; break; }
      if ((d > 0 ? b.l + sp / 2 <= entry : b.h - sp / 2 >= entry)) { fill = k; ev.push({ k: 'FILLED', t: tc, p: entry }); out.status = 'ACTIVE'; }
      else if ((xc - st.sl) * d <= 0) { ev.push({ k: 'INVALIDATED', t: tc, p: xc }); out.status = 'INVALIDATED'; out.exitI = k; break; }
      else if (k - i0 >= cfg.pend) { ev.push({ k: 'EXPIRED', t: tc, p: b.c }); out.status = 'EXPIRED'; out.exitI = k; break; }
      if (fill == null) continue;
    }
    var open = d > 0 ? b.o - sp / 2 : b.o + sp / 2, worst = d > 0 ? b.l - sp / 2 : b.h + sp / 2, best = d > 0 ? b.h - sp / 2 : b.l + sp / 2;
    var close = d > 0 ? b.c - sp / 2 : b.c + sp / 2, be0 = stop === entry && next > 0;
    // a gap through the stop: out at the first executable price, worse than the stop
    if (k > fill && (open - stop) * d <= 0) {
      var atEntry = be0 && Math.abs(open - entry) < 1e-9;
      exitAt(open, atEntry ? 'BE' : 'SL_HIT', tc, { gap: true, be: be0 && !atEntry }); out.gap = true;
      out.status = be0 && real >= -EPS ? 'BE' : 'SL'; out.exitI = k; break;
    }
    var hits = 0;
    // targets count only after the candle that filled the order (its order inside the candle is unknown)
    if (k > fill) while (next + hits < tgt.length && (best - st.tps[tgt[next + hits]]) * d >= 0) hits++;
    if ((worst - stop) * d <= 0) {
      out.amb = hits > 0;
      exitAt(stop, be0 ? 'BE' : 'SL_HIT', tc, { amb: out.amb });
      out.status = be0 ? 'BE' : 'SL'; out.exitI = k; break;
    }
    var moved = false, cut = false;
    for (var h = 0; h < hits; h++) {
      var q = tgt[next];
      real += split[q] * (st.tps[q] - entry) * d / R0; rem -= split[q];
      ev.push({ k: 'TP_HIT', n: q + 1, t: tc, p: st.tps[q] });
      out.status = 'TP' + (q + 1);
      next++;
      if (q === 0 && cfg.be && stop !== entry) {
        stop = entry; moved = true;
        // price also came back to entry in this candle: the later targets in its range may have come after that
        if ((worst - stop) * d <= 0) { cut = h + 1 < hits; break; }
      }
    }
    if (rem <= EPS) { rem = 0; out.exitI = k; break; }
    // the candle that moved the stop to entry: did price come back to entry after TP1?
    if (moved && (worst - stop) * d <= 0) {
      var after = (close - stop) * d <= 0, amb = !after || cut;
      exitAt(stop, 'BE', tc, { amb: amb }); if (amb) out.amb = true;
      out.status = 'BE'; out.exitI = k; break;
    }
    if (k - fill >= cfg.hold) {
      exitAt(close, 'TIMEOUT', tc); out.status = 'TIMEOUT'; out.exitI = k; break;
    }
  }
  out.fillI = fill;
  out.R = real;
  if (rem > 0 && fill != null && out.exitI == null) out.open = rem * ((d > 0 ? B[n - 1].c - sp / 2 : B[n - 1].c + sp / 2) - entry) * d / R0;
  out.done = out.exitI != null;
  return out;
}

// results per setup type x mode x session: N finished trades, share reaching TP1, average R (expectancy),
// profit factor and the longest run of losses, oldest first
export function saStats(recs) {
  var g = {};
  recs.filter(function (r) { return r.done && r.status !== 'UNKNOWN' && r.fill != null; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (r) {
    var key = r.type + '|' + r.mode + '|' + r.sess, x = g[key] || (g[key] = { type: r.type, mode: r.mode, sess: r.sess, n: 0, tp1: 0, sum: 0, win: 0, loss: 0, run: 0, maxRun: 0 });
    x.n++; x.sum += r.R; if (r.tp1) x.tp1++;
    if (r.R > 0) x.win += r.R; else if (r.R < 0) x.loss -= r.R;
    if (r.R < 0) { x.run++; x.maxRun = Math.max(x.maxRun, x.run); } else x.run = 0;
  });
  return Object.keys(g).map(function (k) {
    var x = g[k];
    return { type: x.type, mode: x.mode, sess: x.sess, n: x.n, tp1: x.n ? x.tp1 / x.n : 0, avg: x.n ? x.sum / x.n : 0, exp: x.n ? x.sum / x.n : 0,
      pf: x.loss ? x.win / x.loss : x.win ? Infinity : 0, maxRun: x.maxRun, enough: x.n >= 30 };
  }).sort(function (a, b) { return b.n - a.n; });
}

// A missing book must defer publication, even when a trade stream is fresh.
export function spreadState(spread, cap) {
  if (!Number.isFinite(spread) || spread < 0) return 'waiting';
  return spread > cap ? 'above' : 'allowed';
}
