# ClickBait

ClickBait is a cross-platform desktop MVP inspired by Clicky: a small AI buddy that lives by your cursor, can look at your screen, and answer questions about what you are working on.

## What it does

- Runs as a tray/menu-bar app.
- Opens a compact floating control panel.
- Shows a transparent always-on-top cursor buddy overlay.
- Captures the primary screen when you ask a question.
- Sends the screenshot and prompt to an Anthropic-compatible Cloudflare Worker proxy.
- Displays the answer next to the cursor.
- Recognizes `heyclicky agent ...` as a separate agent-mode command path.
- Includes an optional ElevenLabs TTS proxy route.

## Setup

Install app dependencies:

```bash
npm install
```

Run locally:

```bash
npm run dev
```

Set up the Worker:

```bash
cd worker
npm install
npm run secret:anthropic
npm run secret:elevenlabs
npm run deploy
```

Then paste the deployed Worker URL into the ClickBait panel.

## Packaging

macOS DMG:

```bash
npm run dist:mac
```

Windows installer:

```bash
npm run dist:win
```

DMG is a macOS installer format. Windows builds use an NSIS `.exe` installer in this project.
