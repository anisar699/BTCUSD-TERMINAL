# Free BTC/USD Terminal on Cloudflare

The `cloudflare-staging` branch builds the BTC Terminal for the existing BTC `workers.dev` URL. Market defaults to Binance BTC/USDT Spot with Kraken BTC/USD Spot available in the pair selector. Demo opens a frozen window of closed Kraken candles, and Replay stays within that window. Users can also import their own recordings. Checkout and settlement are disabled. Public chart access is free. The public release shows the chart, Replay, Guide and legal pages.

## Publishing account features

To restore Help, sign-in, accounts, plans, checkout and the owner tools, add the text variable
`BTC_PUBLISH_ACCOUNT_FEATURES` with value `true` in **Cloudflare → Workers & Pages → btcusd-terminal → Settings → Variables and Secrets**.
Deploy the setting from the dashboard. This creates a Worker version using the existing code and assets.
Remove the variable or set it to `false` to return to the public chart and Replay. Existing accounts and settings stay in D1.
Checkout and settlement have a separate hard-off setting.

## Owner access without email

1. Open **Owner sign-in** at `/admin`. Use **Generate a key on this device → Copy key**. Save the key in a password manager.
2. In Cloudflare open **Workers & Pages → btcusd-terminal → Settings → Variables and Secrets → Add**. Choose **Secret**, name it `BTC_OWNER_KEY`, paste the generated key, and deploy the setting.
3. Return to **Owner sign-in** and enter the same key. This opens the dashboard and private research. A new login ends the previous session. Replacing the key signs out the current browser too.

Use a new random key for BTC. Keep it in the BTC Worker and your password manager. The Worker verifies the key server-side and stores session hashes in the BTC D1 database. Email, Turnstile and a custom domain are unnecessary for this owner sign-in.

## Free tester accounts

In **Admin → Free access keys**, enter a tester label and choose **Create access key**. Copy the key when it appears and share it privately with that tester. They can use it through **Sign in** for their account, trial and support inbox. The key expires after 30 days. A new login replaces that account's previous active session. **Disable** ends the key and its session immediately.

## Archive and research

The BTC Worker collects closed Kraken candles in the staging D1. It rotates through the seven timeframes every five minutes. The owner can download a 5m CSV from **Admin → Kraken candle archive** and load it in **Backtest research**. Fresh archives start short and setup labels stay **Unvalidated**. Scheduled alerts, emailed notifications, and publishing a validation result require separate setup and review.

## Build and deployment

```sh
npm ci
npm test
npm run build:site
npm run build:cloudflare:guest
npx wrangler deploy --dry-run --config wrangler.staging.jsonc
npx wrangler d1 migrations apply DB --local --config wrangler.staging.jsonc
npx wrangler dev --local --config wrangler.staging.jsonc
```

The Cloudflare build writes `dist-cloudflare/` and uses `src/cloudflare-worker.js`. The dashboard deploy trigger targets `cloudflare-staging`, uses `npm run build:cloudflare:guest` and runs `npx wrangler deploy --config wrangler.staging.jsonc`. The D1 database for this Worker is `btc-terminal-staging-db`. Public pages, icons and scripts are deployable as static assets. [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

Email-based customer accounts, an email sender domain, and a custom site domain can be set up independently later. Keep the paid checkout disabled until an explicit launch decision.
