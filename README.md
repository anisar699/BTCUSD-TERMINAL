# BTC/USD Terminal

BTC/USD Spot charting and research with seven timeframes, Binance and Kraken trades and candles, market-structure overlays, Replay, and account tools. This repository contains the published ChatGPT Sites v16 source from revision `d295fe0e9762ee35cf454ddcf01d52b10e8894c4`. [Open the current terminal](https://btcusd-terminal.anisar699.chatgpt.site/terminal)

## Local development

Use Node.js 22 or later.

```sh
npm ci
npm test
npm run build:site
```

`npm run dev` opens the Vite chart and research preview. `npm run build:site` packages the full Sites app, including the Worker at `dist/server/index.js`. The Sites Worker uses ChatGPT Sites for identity and its `DB` binding for account data.

Market defaults to Binance BTC/USDT Spot. Select Kraken BTC/USD in the pair menu or open `/terminal?exchange=kraken`. Use `?exchange=binance` for Binance. Switching reloads the chart and preserves the timeframe. Each market has separate browser storage for levels, alerts and journals.

Binance uses the public Spot trade and book ticker streams directly from the browser, with Binance REST klines and a recent-trades fallback. Availability depends on the visitor's network and region. A polling quote is labelled Snapshot. The Kraken relay, archive and recording format remain BTC/USD only. Demo starts with clearly labelled practice candles and supports local recording import. Setups are Unvalidated. Checkout and settlement are off on the published Site.

## Cloudflare

The `cloudflare-staging` branch builds the standalone Cloudflare Worker with `npm run build:cloudflare:guest`. The [Cloudflare setup guide](docs/CLOUDFLARE_SETUP.md) covers local verification, email sign-in, staging and launch.
