# BTC/USD Terminal

BTC/USD Spot charting and research with seven timeframes, Kraken trades and candles, market-structure overlays, Replay, and account tools. This repository contains the published ChatGPT Sites v16 source from revision `d295fe0e9762ee35cf454ddcf01d52b10e8894c4`. [Open the current terminal](https://btcusd-terminal.anisar699.chatgpt.site/terminal)

## Local development

Use Node.js 22 or later.

```sh
npm ci
npm test
npm run build:site
```

`npm run dev` opens the Vite chart and research preview. `npm run build:site` packages the full Sites app, including the Worker at `dist/server/index.js`. The Sites Worker uses ChatGPT Sites for identity and its `DB` binding for account data.

Market uses Kraken BTC/USD Spot. Demo starts with clearly labelled practice candles and supports local recording import. Setups are Unvalidated. Checkout and settlement are off on the published Site.

## Cloudflare

The `cloudflare-staging` branch builds the standalone Cloudflare Worker with `npm run build:cloudflare:guest`. The [Cloudflare setup guide](docs/CLOUDFLARE_SETUP.md) covers local verification, email sign-in, staging and launch.
