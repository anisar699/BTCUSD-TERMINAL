# Kraken BTC/USD Spot transport

Cloudflare staging uses one SQLite-backed Durable Object named TradeHub for the pair. It stores no market data or user data on disk. A browser tries Kraken directly first. If fresh trades do not arrive it also connects to the same-origin /api/market/ws endpoint. With WebSockets blocked it can receive the same hub over /api/market/stream (SSE). A 20-second grace period after readers depart avoids rapid connection churn. No D1 migrations or account changes are needed.

The hub requests only public v2 trade updates, rotates between primary and beta endpoints on disconnect, honors Retry-After and restarts silent connections. Only valid fresh executions can promote a quote to Live. The terminal keeps Kraken OHLC as the authority for final candles. Shared recent trades from REST use a distinct poll type that older clients ignore. They are always Snapshot. Independent browser polling and history refresh remain available during relay outages.

## Verification

Run npm test and npm run build:cloudflare:guest, then a Wrangler dry run with wrangler.staging.jsonc. On the public terminal use /terminal?feed=relay to exclude direct sockets. Check the WS frames for trade updates versus polls, match prices to the headline, axis and forming candle, and test normal /terminal separately. A socket connection, heartbeat or relay status alone proves no trade delivery.

The Cloudflare deployment received HTTP 526 and 503 on upstream handshakes. If this persists, stage a single upstream subscriber on a separate approved host with reliable Kraken connectivity. Keep the same validation, deduplication and fallback rules. Authenticate the host-to-hub channel, restrict it to that subscriber and verify real trades on several networks before switching. No such host or paid service has been provisioned.
