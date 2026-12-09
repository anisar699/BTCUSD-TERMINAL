# Midnight Grid design QA

## Reference and scope

Option 1 in `/workspace/generated_images/exec-835ffba3-764b-4e03-aa64-8a73acd30b5a.png`, a 1717 × 916 px board. The visual target covers the terminal chart and its responsive levels layout. The application uses the existing candlestick chart and data flow.

## First comparison

Cloud Chromium captured the built Sites Worker at 1440 × 960 and 390 × 844 CSS px, one device pixel per CSS pixel, with representative Market fixture data and the 1H interval. The browser-control connection could not initialize. Scripted Chromium ran in the same cloud workspace. The reference panels were cropped from the board and scaled without stretching for side-by-side comparison.

- Desktop evidence is `/tmp/btc-midnight-qa/desktop-comparison-v1.png`. The navy surfaces, blue controls, header and two-column chart and levels layout align with the reference. The information bar omits duplicate headline and quote values.
- Mobile evidence is `/tmp/btc-midnight-qa/mobile-comparison-v1.png`. The quote, timeframes and chart fit the viewport, but the persistent chart tools and wrapped candle footer make both preview level rows unavailable in the first viewport.

## Findings and checklist

- **P2 · Mobile chart density**. The second toolbar row and three-line chart footer advance the Levels preview to y=770 at 390 × 844. Move the secondary chart actions into an accessible menu on the timeframe row and compact the footer while preserving OHLC and attribution.
- **P3 · Chart numerals**. The first chart render uses ungrouped axis values. Use the same thousands grouping and two decimal places as the reference.

## Second comparison

- The compact toolbar and candle footer moved the two mobile Levels rows back into view. The chart axis now groups thousands.
- **P1 · Replay menu hit target**. In the 390 × 844 check the open chart-controls popover intercepted the next-candle button after switching Replay on. Close the popover when the action completes and move focus to the replay controls.

## Final comparison

- The normalized [desktop](/workspace/scratch/midnight-grid/comparison-desktop.png) and [mobile](/workspace/scratch/midnight-grid/comparison-mobile.png) comparisons use 1440 × 960 and 390 × 930 viewports. Geist and IBM Plex Mono loaded from the Sites bundle. The actual candlestick chart, Bitcoin logo, controls and Levels panel are visible. The implemented chart uses valid one-hour fixtures, and the Levels panel also shows the existing weekly levels.
- At 390 × 844, the Market chart starts at y=285 and both Levels preview rows fit within the viewport. The Market and Demo layout checks passed at 320, 360, 390, 768 and 1440 px without horizontal overflow or browser errors.
- Replay closes the mobile chart-tools menu, focuses Play, and allows stepping through an imported recording. The same browser checks covered timeframes, overlays, Levels, navigation and chart expansion.
- Live Kraken BTC/USD trades updated the headline, chart price line and forming candle in Chromium at 390 and 1440 px. At 360 px, a forced socket failure exercised the actual Kraken recent-trades polling path. These checks used the locally built Sites Worker.

Final result: passed.
