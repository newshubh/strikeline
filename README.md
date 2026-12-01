<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# STRIKELINE

**Play now (solo, in your browser):** https://newshubh.github.io/strikeline/

The GitHub Pages build is a **static, solo-vs-bot** version. Friends/party, accounts, DMs and multiplayer need the Express + WebSocket server below, so run it locally for full multiplayer:

```bash
npm install
npm run dev   # http://localhost:3000
```

## Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/1ab37849-5d1b-4bc5-922e-67f9c7a46a8a

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## What's in this build

- Five arenas, switchable in Settings: Arena One, Dust Basin (desert), Freighter Deck (ship), Block Seven (city) and Reactor Yard (industrial). All share identical spawn points, cover and destructible barriers so multiplayer stays balanced.
- Clean procedural floor textures (no lined/grid decals).
- More realistic carbine using CC0 PBR textures from Poly Haven — see [CREDITS.md](CREDITS.md).
- Customizable health bar (style + color), customizable chat panel background, and a directional damage indicator.
- Multiplayer chat always shows the sender's username.

`GEMINI_API_KEY` is not required for gameplay; it is an unused leftover from the AI Studio template.
