import {closedPrefix} from './chart-data.js';

// Ported from Gold Aurum's web chart at 8d4c93d. The detector uses price-normalized ATR rules.
// Chart patterns and trend lines: shapes found by fixed rules from the confirmed swings of the closed candles. Each
// rule is written for the top form and run again on the mirrored candles (prices negated) for the bottom form: a
// double bottom is a double top upside down, an inverse head and shoulders likewise, a descending triangle is an
// ascending one, a bear flag a bull flag. Sizes are in ATR at the shape's last point (a flag's at the pole's end),
// lengths in candles.
//   PAT_H    a pattern is at least this many ATR tall (a flag's pole: twice this)
//   PAT_EQ   two tops (or bottoms) are equal within this many ATR
//   PAT_AGE  a pattern is shown while its last point is no older than this many candles
//   PAT_BRK  once broken (by then), it is shown for this many candles after the break
//   PAT_FLAG a flag's pause gives back at most this share of its pole
// A break is a close beyond the key line (the neckline, a triangle's edge, a flag's top); the candle of the last
// point counts too, since its close comes after its high. A pattern whose price goes the wrong way past its extreme
// before it breaks is dropped; one that broke and then closes back beyond its other side (a double top's higher top,
// the right shoulder, a triangle's other line where it was at the break, a flag's far edge) has failed. A top (double
// top, head and shoulders) must follow a rise: no candle in twice its width before it went higher. None of this is a
// forecast: it names a shape.
var PAT_H = 2;
var PAT_EQ = 0.5;
var PAT_AGE = 150;
var PAT_BRK = 30;
var PAT_FLAG = 0.4;
export const PAT_NAME = { dtop: 'Double top', dbot: 'Double bottom', hs: 'Head and shoulders', ihs: 'Inverse head and shoulders', asc: 'Ascending triangle', desc: 'Descending triangle', sym: 'Symmetrical triangle', bflag: 'Bull flag', rflag: 'Bear flag' };
function patAtr(atr, i) {
  // Require the ATR that was available at the defining point.
  return Number.isFinite(atr[i]) && atr[i] > 0 ? atr[i] : 0;
}
// the candles seen from one side: s = 1 as they are, s = -1 mirrored (a high is the negated low); top and bot are
// the confirmed swing highs and lows in that view
function patSide(B, sw, s) {
  return {
    H: function (i) { return s > 0 ? B[i].h : -B[i].l; },
    L: function (i) { return s > 0 ? B[i].l : -B[i].h; },
    C: function (i) { return s * B[i].c; },
    top: sw.filter(function (x) { return x.type === (s > 0 ? 'H' : 'L'); }).map(function (x) { return { i: x.i, p: s * x.p }; }),
    bot: sw.filter(function (x) { return x.type === (s > 0 ? 'L' : 'H'); }).map(function (x) { return { i: x.i, p: s * x.p }; })
  };
}
// a top comes after a rise (a bottom after a fall): no candle in the 2 × w candles before its first point i0 went
// above its highest point hi. A shape under an earlier, higher price is a pause inside a fall, not a top.
function patLead(V, i0, w, hi) {
  for (var k = Math.max(0, i0 - 2 * w); k < i0; k++) if (V.H(k) > hi) return false;
  return true;
}
// how far the least-squares line through the n closes from candle i rises over them
function patRise(V, i, n) {
  var sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (var k = 0; k < n; k++) { var y = V.C(i + k); sx += k; sy += y; sxy += k * y; sxx += k * k; }
  return (n * sxy - sx * sy) / (n * sxx - sx * sx) * (n - 1);
}
// two shapes are read from the same swings when two of their defining points fall on the same candles (within one)
function patShare(p, q) {
  var n = 0;
  p.pts.forEach(function (a) { if (q.pts.some(function (b) { return Math.abs(a.i - b.i) <= 1; })) n++; });
  return n >= 2;
}
export function patTri(p) { return p.kind === 'asc' || p.kind === 'desc' || p.kind === 'sym'; }
// B: closed candles, sw: their confirmed swings, atr: the ATR of each candle. By default the shapes shown, the three
// latest; all = true every shape shown (no cap); all = 'raw' every candidate the rules found, before the choice of
// which to show (for tests and tooling: each also carries gone, see patPick). A shape: kind, dir (the way a break is usually read:
// 1 up, -1 down, 0 either), start, end (its last defining candle), state 'forming', 'broken' or 'failed' with brk (the
// candle that closed beyond the key line, else -1), brkDir, fail (the candle that then closed back beyond far, its
// other side, else -1), pts (its defining points, real prices), lines (i0, p0, i1, p1; ext = still running), key (the
// key line's price now, or where it broke), height and target (the height measured from the break).
export function chartPatterns(B, sw, atr, all) {
  var out = [], last = B.length - 1;
  if (last < 30) return out;
  [1, -1].forEach(function (s) {
    var V = patSide(B, sw, s), top = V.top, bot = V.bot, a, b, k, aa;
    function R(i, p) { return { i: i, p: s * p }; }
    // after a break the way d (in this view), the first close back beyond far, the shape's other side: it failed
    function failAt(brk, d, far) {
      if (brk >= 0) for (var j = brk + 1; j <= last; j++) if (d * (V.C(j) - far) < 0) return j;
      return -1;
    }
    // ---- double top (s = 1) and double bottom (s = -1): two equal tops 10 to 100 candles apart with a dip between
    // them, broken below the dip. A swing high between the two is allowed while it stays in the lower half of the
    // pattern (a bounce inside the dip); a third top is not.
    for (a = 1; a < top.length; a++) {
      var h2 = top[a]; if (last - h2.i > PAT_AGE + PAT_BRK) continue;
      aa = patAtr(atr, h2.i); if (!aa) continue;
      for (b = a - 1; b >= 0; b--) {
        var h1 = top[b], gap = h2.i - h1.i;
        if (gap > 100) break;
        if (gap < 10 || Math.abs(h1.p - h2.p) > PAT_EQ * aa) continue;
        var ti = h1.i + 1; for (k = ti; k < h2.i; k++) if (V.L(k) < V.L(ti)) ti = k;
        var neck = V.L(ti), hi = Math.max(h1.p, h2.p), ht = (h1.p + h2.p) / 2 - neck, inner = true;
        if (ht < PAT_H * aa) continue;
        for (k = b + 1; k < a; k++) if (top[k].p > neck + ht / 2) inner = false;
        for (k = h1.i + 1; k < h2.i; k++) if (V.H(k) > hi) inner = false;
        if (!inner || !patLead(V, h1.i, gap, hi)) continue;
        var brk = -1, bad = false;
        for (k = h2.i; k <= last; k++) { if (V.C(k) < neck) { brk = k; break; } if (V.C(k) > hi + 0.5 * aa) { bad = true; break; } }
        if (bad) continue;
        var dfl = failAt(brk, -1, hi);
        out.push({ kind: s > 0 ? 'dtop' : 'dbot', dir: -s, start: h1.i, end: h2.i, brk: brk, brkDir: brk < 0 ? 0 : -s, state: brk < 0 ? 'forming' : dfl < 0 ? 'broken' : 'failed', fail: dfl, far: s * hi,
          pts: [R(h1.i, h1.p), R(ti, neck), R(h2.i, h2.p)], lines: [{ i0: h1.i, p0: s * neck, i1: brk < 0 ? last : brk, p1: s * neck, ext: brk < 0 }],
          key: s * neck, height: ht, target: brk < 0 ? null : s * (neck - ht) });
      }
    }
    // ---- head and shoulders (s = 1) and its inverse (s = -1): three tops, the middle clearly the highest, the
    // shoulders about level; the neckline joins the two troughs and may slope, the troughs within 35% of the head's
    // height of each other. Broken below the neckline within the pattern's own width after the right shoulder;
    // dropped if that time passes, if a close goes above the head, or if a rising neckline reaches the right shoulder
    for (a = 2; a < top.length; a++) {
      var p1 = top[a - 2], p2 = top[a - 1], p3 = top[a], w = p3.i - p1.i; if (last - p3.i > PAT_AGE + PAT_BRK) continue;
      aa = patAtr(atr, p3.i);
      if (!aa || p2.p - Math.max(p1.p, p3.p) < 0.5 * aa || w < 12 || w > 200) continue;
      var t1 = p1.i + 1, t2 = p2.i + 1;
      for (k = t1; k < p2.i; k++) if (V.L(k) < V.L(t1)) t1 = k;
      for (k = t2; k < p3.i; k++) if (V.L(k) < V.L(t2)) t2 = k;
      var sl = (V.L(t2) - V.L(t1)) / (t2 - t1), l1 = V.L(t1);
      var nk = function (i) { return l1 + sl * (i - t1); };
      var hh = p2.p - nk(p2.i);
      if (hh < PAT_H * aa || Math.abs(p1.p - p3.p) > 0.35 * hh || Math.abs(V.L(t2) - l1) > 0.35 * hh || p1.p - nk(p1.i) < 0.25 * hh || p3.p - nk(p3.i) < 0.25 * hh) continue;
      if (!patLead(V, p1.i, w, p2.p)) continue;
      var hb = -1, hbad = false, hgone = -1;
      for (k = p3.i; k <= last; k++) {
        if (V.C(k) > p2.p) { hbad = true; break; }
        if (k > p3.i + w || nk(k) >= p3.p) { hgone = k; break; }
        if (V.C(k) < nk(k)) { hb = k; break; }
      }
      if (hbad) continue;
      var hfl = failAt(hb, -1, p3.p);
      out.push({ gone: hgone < 0 ? 0 : hgone > p3.i + 4 ? 1 : 2, kind: s > 0 ? 'hs' : 'ihs', dir: -s, start: p1.i, end: p3.i, brk: hb, brkDir: hb < 0 ? 0 : -s, state: hb < 0 ? 'forming' : hfl < 0 ? 'broken' : 'failed', fail: hfl, far: s * p3.p,
        pts: [R(p1.i, p1.p), R(t1, V.L(t1)), R(p2.i, p2.p), R(t2, V.L(t2)), R(p3.i, p3.p)],
        lines: [{ i0: t1, p0: s * nk(t1), i1: hb < 0 ? last : hb, p1: s * nk(hb < 0 ? last : hb), ext: hb < 0 }],
        key: s * nk(hb < 0 ? last : hb), height: hh, target: hb < 0 ? null : s * (nk(hb) - hh) });
    }
    // ---- ascending triangle (s = 1) and descending (s = -1): a flat top over rising lows; symmetrical (s = 1
    // only): falling highs over rising lows. Two swing highs and two swing lows in turn (both first points before
    // both second points; any recent pairs) span it, 15 to 150 candles; the two highs move at most 0.5 ATR (flat) or fall at least 0.75 ATR, the
    // two lows rise at least 0.75 ATR. Each line starts at its own first point; the height is measured, and the inside
    // shaded (area), from where both have started. Every close inside stays within a quarter of an ATR of the lines; the first close beyond
    // either by more, while the lines are still 0.5 ATR apart, breaks it. One that narrows past that unbroken is dropped.
    for (a = 1; a < top.length; a++) for (b = 1; b < bot.length; b++) {
      var Ha = top[a - 1], Hb = top[a], La = bot[b - 1], Lb = bot[b];
      var st = Math.min(Ha.i, La.i), m = Math.max(Ha.i, La.i), en = Math.max(Hb.i, Lb.i), span = en - st;
      if (last - en > PAT_AGE + PAT_BRK || span < 15 || span > 150 || m >= Math.min(Hb.i, Lb.i)) continue;
      aa = patAtr(atr, en); if (!aa) continue;
      var uh = Hb.p - Ha.p, ul = Lb.p - La.p, su = uh / (Hb.i - Ha.i), sb = ul / (Lb.i - La.i), tk = null;
      var up = function (i) { return Ha.p + su * (i - Ha.i); }, lo = function (i) { return La.p + sb * (i - La.i); };
      var g0 = up(m) - lo(m), g1 = up(en) - lo(en);
      if (Math.abs(uh) <= 0.5 * aa && ul >= 0.75 * aa) tk = s > 0 ? 'asc' : 'desc';
      else if (s > 0 && uh <= -0.75 * aa && ul >= 0.75 * aa) tk = 'sym';
      if (!tk || g0 < 2.5 * aa || g1 < 0.5 * aa || g1 > 0.65 * g0) continue;
      // apex: where the lines meet; lim: the last candle on which they are still 0.5 ATR apart (a break later than
      // that, right at the tip, is not counted)
      var apex = Math.floor(m + g0 / (sb - su)), lim = Math.floor(m + (g0 - 0.5 * aa) / (sb - su)), tb = -1, tdir = 0, tbad = false, tol = 0.25 * aa;
      for (k = st; k <= Math.min(last, lim); k++) {
        var c = V.C(k), over = k >= Ha.i && c > up(k) + tol, under = k >= La.i && c < lo(k) - tol;
        if (!over && !under) continue;
        if (k <= en) tbad = true; else { tb = k; tdir = over ? 1 : -1; }
        break;
      }
      if (tbad) continue;
      var xe = tb < 0 ? Math.min(apex, last + 20) : tb, tfar = tb < 0 ? null : tdir > 0 ? lo(tb) - tol : up(tb) + tol, tfl = failAt(tb, tdir, tfar);
      out.push({ gone: tb >= 0 || last <= lim ? 0 : lim >= en + 4 ? 1 : 2, kind: tk, dir: tk === 'sym' ? 0 : s, start: st, end: en, brk: tb, brkDir: tb < 0 ? 0 : s * tdir,
        state: tb < 0 ? 'forming' : tfl < 0 ? 'broken' : 'failed', fail: tfl, far: tb < 0 ? null : s * tfar,
        pts: [R(Ha.i, Ha.p), R(Hb.i, Hb.p), R(La.i, La.p), R(Lb.i, Lb.p)],
        lines: [{ i0: Ha.i, p0: s * Ha.p, i1: xe, p1: s * up(xe) }, { i0: La.i, p0: s * La.p, i1: xe, p1: s * lo(xe) }],
        area: [R(m, up(m)), R(xe, up(xe)), R(xe, lo(xe)), R(m, lo(m))],
        key: s * (tb < 0 ? up(last) : tdir > 0 ? up(tb) : lo(tb)), height: g0,
        target: tb < 0 ? null : s * (tdir > 0 ? up(tb) + g0 : lo(tb) - g0) });
    }
    // ---- bull flag (s = 1) and bear flag (s = -1): the pole is a rise of at least twice PAT_H ATR in closes from
    // the lowest low of the 20 candles before its top, nearly straight (efficiency at least 0.7) and not one jump
    // (no candle, a gap included, makes more than half of it). Then a pause of 6 to 30 candles that makes no new
    // extreme, whose lows give back at most PAT_FLAG of the pole, no taller than that, and whose first 6 closes do
    // not drift up; broken by a close above the pause's high. A flag's sizes use the ATR at the pole's end.
    for (a = 0; a < top.length; a++) {
      var h0 = top[a]; if (last - h0.i > PAT_AGE + PAT_BRK + 30) continue;
      aa = patAtr(atr, h0.i); if (!aa) continue;
      var ps = Math.max(0, h0.i - 20); for (k = ps; k < h0.i; k++) if (V.L(k) <= V.L(ps)) ps = k;
      var pole = h0.p - V.L(ps), mv = V.C(h0.i) - V.C(ps), path = 0, jump = 0;
      if (h0.i - ps < 3 || mv < 2 * PAT_H * aa) continue;
      for (k = ps + 1; k <= h0.i; k++) { var dk = Math.abs(V.C(k) - V.C(k - 1)); path += dk; jump = Math.max(jump, dk); }
      if (mv / path < 0.7 || jump > 0.5 * mv) continue;
      var bh = -Infinity, bl = Infinity, fb = -1, fbad = false, eb = h0.i, floor = h0.p - PAT_FLAG * pole;
      for (k = h0.i + 1; k <= last; k++) {
        if (k - h0.i - 1 >= 6 && V.C(k) > bh) { fb = k; break; }
        if (k - h0.i > 30 || V.L(k) < floor) { fbad = true; break; }
        bh = Math.max(bh, V.H(k)); bl = Math.min(bl, V.L(k)); eb = k;
      }
      if (fbad || eb - h0.i < 6 || bh > h0.p + 0.25 * aa || bh - bl > PAT_FLAG * pole || patRise(V, h0.i + 1, 6) > 0.25 * aa) continue;
      var ffl = failAt(fb, 1, bl);
      out.push({ kind: s > 0 ? 'bflag' : 'rflag', dir: s, start: ps, end: eb, brk: fb, brkDir: fb < 0 ? 0 : s, state: fb < 0 ? 'forming' : ffl < 0 ? 'broken' : 'failed', fail: ffl, far: s * bl,
        pts: [R(ps, V.L(ps)), R(h0.i, h0.p)], lines: [{ i0: h0.i + 1, p0: s * bh, i1: fb < 0 ? last : fb, p1: s * bh, ext: fb < 0 }],
        box: { i0: h0.i + 1, i1: eb, top: Math.max(s * bh, s * bl), bot: Math.min(s * bh, s * bl) },
        key: s * bh, height: pole, target: fb < 0 ? null : s * (bh + pole) });
    }
  });
  return all === 'raw' ? out : patPick(out, last, all);
}
// which of the shapes found are shown: one per shared set of swings, then one per overlapping kind, then by age,
// latest first. The age limit comes last, so a shape that has aged out still keeps the place it won: one it replaced
// does not come back later with an old break.
// gone: 1 for a shape that expired unbroken after it could be seen (its swings are confirmed some 4 candles after
// its last point), 2 for one that expired before that: never seen, it is left out at once.
export function patPick(out, last, all) {
  function pos(p) { return p.brk >= 0 ? p.brk : p.end; }
  out = out.filter(function (p) { return p.gone !== 2; });
  // two shapes read from the same swings (the shorter 80% or more inside the other's span and two defining points
  // in common: a head and shoulders holds a triangle on its head, shoulder and troughs) are listed once: the one that
  // broke first (on the same candle, the one seen first), else the longer. A later break of the other reading does
  // not replace it. They are rival readings only while each was complete before the other broke: a shape whose last
  // point came after the other's break (a triangle broke up into a second top) is a later shape and kept too, as are
  // shapes that share one swing at most, however they overlap in time.
  function rival(p, q) {
    return Math.min(p.end, q.end) - Math.max(p.start, q.start) >= 0.8 * Math.max(1, Math.min(p.end - p.start, q.end - q.start)) && patShare(p, q) &&
      (q.brk < 0 || p.end <= q.brk) && (p.brk < 0 || q.end <= p.brk);
  }
  var kept = [];
  out.slice().sort(function (x, y) { return (y.brk >= 0) - (x.brk >= 0) || (x.brk >= 0 ? x.brk - y.brk || x.end - y.end : 0) || (y.end - y.start) - (x.end - x.start) || pos(y) - pos(x); }).forEach(function (p) {
    var w = null;
    if (!p.gone) kept.some(function (q) { return !q.gone && rival(p, q) && (w = q); });
    // a rival reading that lost is left out; by: the one that beat it; seen: it was on show before that one (which
    // ended later)
    if (w) { p.gone = 1; p.by = w; p.seen = w.end > p.end; }
    kept.push(p);
  });
  // of two of one kind that overlap in time, only the later stays (three equal tops make one double top, not two).
  // A shape that expired unbroken (a triangle narrowed to its tip, a head and shoulders out of time) still takes its
  // place here, so an older one it replaced cannot come back, and is then left out. So does one that lost to a rival
  // reading, against an older one still forming (never the one that beat it); against an older broken one only if
  // it was on show first (else that break, already shown, would vanish for a shape never seen).
  kept.sort(function (x, y) { return pos(y) - pos(x) || y.start - x.start; });
  var keep = [];
  kept.forEach(function (p) { if (!keep.some(function (q) { return q.kind === p.kind && p.start <= q.end && q.start <= p.end && q.by !== p && (q.seen !== false || p.brk < 0); })) keep.push(p); });
  keep = keep.filter(function (p) { return !p.gone && (p.brk < 0 ? last - p.end <= PAT_AGE : p.brk - p.end <= PAT_AGE && last - p.brk <= PAT_BRK); });
  keep.forEach(function (p) { delete p.gone; delete p.by; delete p.seen; });
  return all ? keep : keep.slice(0, 3);
}
export const PAT_SHORT = { dtop: 'Double top', dbot: 'Double bottom', hs: 'H&S', ihs: 'Inv H&S', asc: 'Asc triangle', desc: 'Desc triangle', sym: 'Sym triangle', bflag: 'Bull flag', rflag: 'Bear flag' };
export const PAT_TEXT = {
  dtop: 'Double top: after a rise, two tops at about the same level with a dip between them. Many traders read it as buyers failing twice to take price higher. It breaks when a candle closes below the dip’s low (the dashed line); the target is the pattern’s height measured down from the break.',
  dbot: 'Double bottom: after a fall, two bottoms at about the same level with a rally between them. Many traders read it as sellers failing twice to take price lower. It breaks when a candle closes above the rally’s high (the dashed line); the target is the pattern’s height measured up from the break.',
  hs: 'Head and shoulders: after a rise, three tops, the middle one the highest and the two shoulders about level. The dashed neckline joins the two dips and may slope a little. It breaks when a candle closes below the neckline; the target is the head’s height measured down from the break.',
  ihs: 'Inverse head and shoulders: after a fall, three bottoms, the middle one the lowest and the two shoulders about level. The dashed neckline joins the two rallies and may slope a little. It breaks when a candle closes above the neckline; the target is the head’s height measured up from the break.',
  asc: 'Ascending triangle: a flat top over rising lows, closing in. Price presses one level while buyers pay more each time. It is often read as likely to break up but can break either way: it breaks when a candle closes a quarter of an ATR beyond a line. The target is the triangle’s widest height measured from the break.',
  desc: 'Descending triangle: a flat bottom under falling highs, closing in. Price presses one level while sellers accept less each time. It is often read as likely to break down but can break either way: it breaks when a candle closes a quarter of an ATR beyond a line. The target is the triangle’s widest height measured from the break.',
  sym: 'Symmetrical triangle: falling highs over rising lows, closing in, with no side favoured. It breaks when a candle closes a quarter of an ATR beyond a line. The target is the triangle’s widest height measured from the break.',
  bflag: 'Bull flag: a sharp rise (the pole) followed by a short, shallow pause that gives back at most 40% of it. It breaks when a candle closes above the pause’s high (the dashed line); the target is the pole’s height measured up from the break.',
  rflag: 'Bear flag: a sharp fall (the pole) followed by a short, shallow pause that gives back at most 40% of it. It breaks when a candle closes below the pause’s low (the dashed line); the target is the pole’s height measured down from the break.'
};
export function tlAt(t, i) { return t.p0 + t.slope * (i - t.i0); }
// Trend lines on each side, through two swing lows (up) or highs (down) at most five swing points apart that rise
// (fall) at least 0.5 ATR over at least 8 candles, with no swing point between them more than a quarter of an ATR
// under it and no close through it by more than that before its second point. A close through it after its second
// point breaks it. Shown: the intact line with the latest second point (more touches first on a tie, then the
// later first point), and the line that broke most recently if its second point is later than that (the newest
// swings broke while an older line holds). An intact line is shown while its second point is at most 150 candles
// old; one that broke by then, for 30 candles after the break. touches: the swing points within 0.3 ATR of it from
// the first point up to its break. all = true returns every candidate line instead. The line is about its two
// points only: the HH/HL/LH/LL marks compare each swing with the one just before it, so a rising line's second low
// can carry LL (when a higher low came between them) and the panel says so.
export function trendLines(B, sw, atr, all) {
  var out = [], last = B.length - 1;
  if (last < 30) return out;
  [1, -1].forEach(function (s) {
    var pts = sw.filter(function (x) { return x.type === (s > 0 ? 'L' : 'H'); }).map(function (x) { return { i: x.i, p: s * x.p }; }), cand = [];
    for (var a = pts.length - 1; a >= 1 && last - pts[a].i <= PAT_AGE + PAT_BRK; a--) for (var b = a - 1; b >= 0 && b >= a - 5; b--) {
      var q1 = pts[b], q2 = pts[a], aa = patAtr(atr, q2.i);
      if (!aa || q2.i - q1.i < 8 || q2.p - q1.p < 0.5 * aa) continue;
      var sl = (q2.p - q1.p) / (q2.i - q1.i), k, brk = -1, bad = false, tl = 0.25 * aa;
      var at = function (i) { return q1.p + sl * (i - q1.i); };
      for (k = b + 1; k < a; k++) if (pts[k].p < at(pts[k].i) - tl) bad = true;
      for (k = q1.i + 1; k <= last && !bad; k++) {
        if (s * B[k].c >= at(k) - tl) continue;
        if (k <= q2.i) bad = true; else brk = k;
        break;
      }
      // shown while its second point is at most 150 candles old, or for 30 candles after a break that came by then
      if (bad || (brk < 0 ? last - q2.i > PAT_AGE : brk - q2.i > PAT_AGE || last - brk > PAT_BRK)) continue;
      var touches = pts.filter(function (x) { return x.i >= q1.i && (brk < 0 || x.i < brk) && Math.abs(x.p - at(x.i)) <= 0.3 * aa; }).length;
      cand.push({ kind: s > 0 ? 'up' : 'down', i0: q1.i, p0: s * q1.p, i1: q2.i, p1: s * q2.p, slope: s * sl, touches: touches, brk: brk, state: brk < 0 ? 'intact' : 'broken' });
    }
    if (all) { out = out.concat(cand); return; }
    var held = cand.filter(function (t) { return t.brk < 0; }).sort(function (x, y) { return y.i1 - x.i1 || y.touches - x.touches || y.i0 - x.i0; })[0];
    var gone = cand.filter(function (t) { return t.brk >= 0; }).sort(function (x, y) { return y.brk - x.brk || y.i1 - x.i1 || y.touches - x.touches || y.i0 - x.i0; })[0];
    if (held) out.push(held);
    if (gone && (!held || gone.i1 > held.i1)) out.push(gone);
  });
  return out;
}

// Run on the latest contiguous sequence of completed candles. A missing BTC candle breaks
// continuity even though the chart compresses that interval on its logical scale.
export function closedChartShapes(bars, swings, atr, interval) {
  const closed = closedPrefix(bars);
  let offset = Math.max(0, closed.length - 1);
  while (offset > 0 && closed[offset].t - closed[offset - 1].t === interval) offset--;
  const samples = closed.slice(offset);
  const points = swings.filter(swing => swing.i >= offset && swing.i < closed.length)
    .map(swing => ({...swing,i:swing.i-offset}));
  const values = atr.slice(offset,closed.length);
  const patterns = chartPatterns(samples,points,values);
  const lines = trendLines(samples,points,values);
  const move = i => i < 0 ? i : i + offset;
  return {
    count:samples.length,
    patterns:patterns.map(pattern => ({
      ...pattern,start:move(pattern.start),end:move(pattern.end),
      brk:move(pattern.brk),fail:move(pattern.fail),
      pts:pattern.pts.map(point => ({...point,i:move(point.i)})),
      lines:pattern.lines.map(line => ({...line,i0:move(line.i0),i1:move(line.i1)})),
      area:pattern.area?.map(point => ({...point,i:move(point.i)})),
      box:pattern.box && {...pattern.box,i0:move(pattern.box.i0),i1:move(pattern.box.i1)}
    })),
    lines:lines.map(line => ({...line,i0:move(line.i0),i1:move(line.i1),brk:move(line.brk)}))
  };
}
