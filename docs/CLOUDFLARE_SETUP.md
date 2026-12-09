# Cloudflare setup for BTC/USD Terminal

The GitHub repository holds the current ChatGPT Sites app. Use a dedicated BTC staging Worker and database for the Cloudflare port. The published Site uses ChatGPT Sites identity and currently stays on its existing URL. Checkout and settlement stay off through staging.

## 1. Prepare the BTC resources

1. In Cloudflare, select the account you connected. Go to **Storage & databases → D1 SQL Database → Create database**. Suggested name `btc-terminal-staging-db`. Keep the database empty until the Cloudflare branch's migrations are ready. Copy the database name and ID from its overview. Both are configuration values.
2. First use the staging Worker's `workers.dev` address. If you already own a BTC domain, add it with **Add a domain** in Cloudflare. Follow the DNS instructions for that BTC domain. Keep the custom domain unattached until staging passes. [Custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
3. Once the staging hostname is known, go to **Turnstile → Add widget**. Choose **Managed**, add the BTC hostname and save the public site key. The Worker must validate tokens server-side. Set the secret directly in Cloudflare using **Worker → Settings → Variables and Secrets → Add → Secret**. [Turnstile setup](https://developers.cloudflare.com/turnstile/get-started/)
4. When the BTC domain is active, open its **Email → Email Routing** page. Verify a BTC business inbox and route `support@<your-btc-domain>` to it. Free Worker email sending is limited to verified destination addresses, so verify the owner-notification inbox before testing admin email codes. [Email Routing](https://developers.cloudflare.com/email-service/get-started/route-emails/) · [Email pricing](https://developers.cloudflare.com/email-service/platform/pricing/)

Use the new BTC resources for each binding and route. Keep API tokens, Turnstile secrets, admin credentials, email credentials and wallet keys in their own settings. Share only the staging D1 name and ID, chosen public hostname and public Turnstile site key when available.

## 2. Connect Workers Builds after the Cloudflare branch is ready

The current `wrangler.jsonc` points to the early chart-only Cloudflare Worker. The complete build is `npm run build:site`, which packages a Worker for ChatGPT Sites. The Cloudflare port needs to supply a standalone Worker entry point and build command, trusted account and admin sessions, a BTC D1 binding and migrations, and Turnstile validation. Configure Workers Builds once the branch supplies those pieces and passes local Worker tests.

1. Go to **Workers & Pages → Create → Import a repository**. Authorize access to `anisar699/BTCUSD-TERMINAL` and select it.
2. Select the verified Cloudflare staging branch as this staging Worker's deploy branch. Use the Worker name, build command and deploy command documented by that branch. The name in Wrangler must match the one in the dashboard. Workers Builds deploys when changes are pushed to the connected deployment branch. [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
3. Review **Settings → Bindings** before the first deployment. The Worker must point to the BTC staging D1 database. Set runtime secrets under **Settings → Variables and Secrets**. Apply the migrations to the staging database before exercising any account flows. Set `BTC_CHECKOUT_HARD_OFF` to `true` as a runtime variable and keep market access behind its data-rights gate.
4. Verify the staging URL with desktop and mobile browsers. Check the landing page, chart, Demo, sign-in, trial, one-device switching, admin and support. Confirm data-source labels, checkout and settlement status, and server-side account access. Test real Kraken market delivery and use recorded market data publicly only after the relevant permissions are confirmed.

## 3. Attach the production domain after staging passes

Create the production BTC Worker, D1 database and site configuration separately from staging. Set production secrets in that Worker's dashboard. Connect the approved production branch. In the production Worker open **Settings → Domains & Routes → Add → Custom Domain** and choose the BTC domain. Verify HTTPS, account flows, Kraken transport and checkout status on the new URL before sending users there. Keep the payment gate closed until data rights and payment readiness are confirmed. [Custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
