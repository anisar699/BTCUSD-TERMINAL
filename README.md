# BTC/USD Terminal

Phase 1 is an independent chart-first BTC/USD Spot prototype: a responsive candlestick chart, five timeframes, Clean and Standard presets, expandable chart, confirmed swing levels, and in-tab price watches. It does not connect to accounts or place trades. Nothing in this repository changes XAUUSD Terminal.

## Local preview
Requires Node 22+. Run `npm ci` then `npm run dev`. Open the printed localhost URL. Demo starts with **synthetic candles**. Select Kraken to view BTC/USD Spot snapshots about every 15 seconds. The UTC day change uses Kraken's UTC open, not a rolling 24-hour price. A delayed or unavailable feed never silently substitutes demo or USDT candles. Watch notifications are in-tab and evaluate only observed fresh quotes, so a crossing between snapshots can be missed.

`npm test` runs data, API and level tests. `npm run check:live -- 1h` checks the provider from your current environment; optionally use `5m`, `15m`, `4h` or `1D`. `npm run build` creates `dist`.

## Import a demo recording
Use **Levels → Import JSON**. Nothing is uploaded. Choose a file you have rights to use. Shape:
```json
{"pair":"BTC/USD","frame":"5m","bars":[{"time":1767225600,"open":100000,"high":100050,"low":99950,"close":100020,"volume":1}]}
```
Include 5–2,000 closed candles, strictly increasing and aligned to the chosen timeframe, with UTC Unix timestamps in seconds. Missing intervals are preserved, not fabricated. Import is a static chart, not a replay simulator.

## Cloudflare staging
The included Worker config binds the Vite build under `dist`; it is not deployed. Use a separate BTC project and account resources. Kraken is disabled by default on the Worker, including on public deployments. Before enabling `ENABLE_KRAKEN_PREVIEW`, verify that the intended audience and rights cover data display, storage, recordings, and derived levels. No provider dataset is bundled. Review production caching/rate limiting, feed reliability and licensing before any paid launch.

## Analysis limits
Estimated levels are confirmed five-bar swing pivots. They are not a validated SMC signal engine, order-block map, or liquidation data. Full SMC integration, server-side alerts, commercial accounts/payments, backfill and the two-year holdout backtest remain later work. This prototype makes no performance claims.

Candlestick rendering uses [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/). Kraken interfaces: [OHLC](https://docs.kraken.com/api-reference/market-data/get-ohlc-data) and [Ticker](https://docs.kraken.com/api-reference/market-data/get-ticker-information).

## ChatGPT Sites preview
This separate owner-only Site is a static preview derived from BTCUSD-TERMINAL commit 5a8aaebad1a1dd253d64116f2b94689b24f60778. Kraken and price watch are disabled here. The chart, swing levels, and local demo recording import work without a backend. The original GitHub repository and any Cloudflare projects are unchanged.
