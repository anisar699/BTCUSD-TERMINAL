# Cloudflare staging for BTC/USD Terminal

The `cloudflare-staging` branch builds the fuller BTC Terminal for Cloudflare Workers. It reuses the chart, account, admin and support code and uses its own email sign-in and D1 database. `main` is currently the deployment branch for the original chart-only Cloudflare Worker. The public ChatGPT Sites app has its own deployment.

## Local verification

```sh
npm ci
npm test
npm run build:site
npm run build:cloudflare
npx wrangler deploy --dry-run --config wrangler.staging.jsonc
npx wrangler d1 migrations apply DB --local --config wrangler.staging.jsonc
npx wrangler dev --local --config wrangler.staging.jsonc
```

The staging build puts static files in `dist-cloudflare/` and uses `src/cloudflare-worker.js`. The staging Wrangler config points at the existing BTC Worker `btcusd-terminal`, the dedicated database `btc-terminal-staging-db` and the Managed Turnstile widget for the staging hostname. Demo and Replay use recordings imported into the browser. The build has no default recording. Market access and settlement start off. Checkout and settlement are hard-disabled in the Cloudflare staging entry point.

## Prepare email and staging secrets

1. Add a domain dedicated to BTC to the same Cloudflare account. Open **Email Service → Email Sending** and complete the DNS verification for the sender domain. Under **Verified destination addresses**, verify the business inbox used for the owner and any invited test users. Workers Free sends only to verified destinations. The chart and Demo host can use `workers.dev` while the mail sender uses the verified domain. [Email Sending](https://developers.cloudflare.com/email-service/get-started/send-emails/) · [Verified destinations](https://developers.cloudflare.com/email-service/configuration/destination-addresses/)
2. Open the BTC Worker and go to **Settings → Variables and Secrets → Add**. Configure these in the dashboard. Put private values in **Secret** entries.

   | Name | Value |
   | --- | --- |
   | `TURNSTILE_SECRET` | Secret key from the BTC Terminal Staging Turnstile widget |
   | `BTC_AUTH_SECRET` | A new unique random value with at least 32 characters. You can generate it locally with `openssl rand -hex 32`. |
   | `OWNER_EMAIL` | The verified inbox for the owner login and admin access |
   | `BTC_EMAIL_FROM` | A verified sending address on the BTC email domain |
   | `BTC_SIGNIN_EMAILS` | Optional comma-separated verified test addresses. With this unset, only the owner can receive a sign-in code. |

   Sign-in stays unavailable until the required settings exist. The code expires after ten minutes and a new login replaces the previous session. Guest access to Demo uses no account data. The Cloudflare owner role comes from a verified email session. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
3. An owner can configure inbound support mail separately through **Email Service → Email Routing** on the BTC zone. The staging site's support form stores tickets in D1 for review in the admin inbox. [Email Routing](https://developers.cloudflare.com/email-service/get-started/route-emails/)

## Deploy the branch when it is approved for staging

1. In the BTC Worker select **Settings → Builds**. Set the deployment branch to `cloudflare-staging` on `anisar699/BTCUSD-TERMINAL`, root directory `/`, build command `npm run build:cloudflare` and deploy command `npx wrangler deploy --config wrangler.staging.jsonc`. Save this only when ready to replace the current chart-only Worker at the same staging URL. [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
2. Apply migrations to the verified BTC staging D1 only. From the approved checkout, use `npx wrangler d1 migrations apply DB --remote --config wrangler.staging.jsonc` using the BTC account. The four migrations create the access, payment, device and sign-in tables. [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
3. Verify the Worker at its `workers.dev` URL. Use a verified owner inbox for a real sign-in code and a second verified test inbox for trial, one-device switching and support. Check that Demo asks for an imported recording and `/api/payment` reports `mode: off`. Market data access and a public recording need Kraken rights clearance before enablement.

For production, use a separate BTC Worker and D1 database with separate secrets. Attach the BTC hostname after staging passes via **Worker → Settings → Domains & Routes → Add → Custom Domain**. [Custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
