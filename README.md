# EKON — Economic Kinetics of Nations

An interactive 3D macroeconomic policy card game built with **React**, **TypeScript**, **Three.js / React Three Fiber**, and **Tailwind CSS** (AP Macroeconomics Unit 4 — Money & Banking Systems).

## Features

- **3D Banker's Desk Sandbox**: Chiaroscuro WebGL war-room tabletop with sculpted 3D vital statues (`CT` Currency Trust Candle, `FS` Financial Stability Vault, `RO` Real Output Brick Factory), Impossible Trinity Plaque, and an adversarial Crisis Opponent.
- **Live Macroeconomic Simulation**: Real-time AP Macroeconomics models (Money Market, Loanable Funds & Fisher Effect, Commercial Bank T-Account, Phillips Curve / Inflation Dynamics) linked directly to card plays and hover previews.
- **Performance & Graphics Controls**: Lossless-decimated GLB models, batched scene geometry, 2D mist shader, configurable graphics quality & FPS cap, and automatic full pause when backgrounded.
- **Bilingual Support**: English and Bilingual (Chinese/English) modes.

## Local Development

```bash
npm install
npm run dev
```

## Production Build & Tests

```bash
npm test
npm run build
```

The static production bundle is output to `dist/`.

## Static Deployment (Render / Vercel / Cloudflare Pages)

- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `dist`

## Licenses & Attribution

Third-party asset and library attributions are documented in [`LICENSES.md`](./LICENSES.md), [`public/assets/audio/ATTRIBUTION.md`](./public/assets/audio/ATTRIBUTION.md), and [`public/assets/models/ATTRIBUTION.md`](./public/assets/models/ATTRIBUTION.md).
