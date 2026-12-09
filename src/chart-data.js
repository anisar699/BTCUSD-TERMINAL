import {frames} from './market.js';

export const utcDay = seconds => Math.floor(seconds / 86_400);
export const utcWeek = seconds => Math.floor((utcDay(seconds) + 3) / 7);

export function terminalBars(bars) {
  return bars.map(bar => ({t:bar.time, o:bar.open, h:bar.high, l:bar.low, c:bar.close, v:bar.volume, open:bar.final !== true}));
}

export function closedPrefix(bars = []) {
  const firstOpen = bars.findIndex(bar => bar.open !== false);
  return firstOpen === -1 ? bars : bars.slice(0, firstOpen);
}

export function barsAt(bars, frame, cutoff) {
  const step = frames[frame] * 60;
  return bars.filter(bar => bar.final === true && bar.time + step <= cutoff);
}

export function completePeriod(bars, start, end, step) {
  return bars.length === (end - start) / step && bars.every((bar, index) => bar.t === start + index * step && bar.open === false);
}
