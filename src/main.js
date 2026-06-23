const { app, BrowserWindow, Tray, ipcMain, desktopCapturer, nativeImage, screen, globalShortcut } = require("electron");
const path = require("node:path");

const isMac = process.platform === "darwin";

let tray = null;
let panelWindow = null;
let overlayWindow = null;
let cursorFollowTimer = null;

const userConfig = {
  workerBaseUrl: "",
  ttsEnabled: false
};

function createTrayIcon() {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
      <path d="M18 8 L52 34 L35 39 L29 56 Z" fill="#22a7f2"/>
      <path d="M18 8 L52 34 L35 39 L29 56 Z" fill="none" stroke="white" stroke-width="4" stroke-linejoin="round"/>
    </svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
}

function createPanelWindow() {
  panelWindow = new BrowserWindow({
    width: 360,
    height: 520,
    show: false,
    frame: false,
    resizable: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js")
    }
  });

  panelWindow.loadFile(path.join(__dirname, "renderer", "index.html"), { query: { view: "panel" } });
  panelWindow.on("blur", () => {
    if (panelWindow && panelWindow.isVisible()) panelWindow.hide();
  });
}

function createOverlayWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  overlayWindow = new BrowserWindow({
    x: primaryDisplay.bounds.x,
    y: primaryDisplay.bounds.y,
    width: primaryDisplay.bounds.width,
    height: primaryDisplay.bounds.height,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js")
    }
  });

  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, "screen-saver");
  overlayWindow.loadFile(path.join(__dirname, "renderer", "index.html"), { query: { view: "overlay" } });
}

function positionPanelBelowTray() {
  if (!tray || !panelWindow) return;

  const trayBounds = tray.getBounds();
  const panelBounds = panelWindow.getBounds();
  const display = screen.getDisplayNearestPoint({ x: trayBounds.x, y: trayBounds.y });

  let x = Math.round(trayBounds.x + trayBounds.width / 2 - panelBounds.width / 2);
  let y = Math.round(trayBounds.y + trayBounds.height + 6);

  if (isMac) {
    y = Math.round(trayBounds.y + trayBounds.height + 6);
  }

  x = Math.max(display.workArea.x + 8, Math.min(x, display.workArea.x + display.workArea.width - panelBounds.width - 8));
  y = Math.max(display.workArea.y + 8, Math.min(y, display.workArea.y + display.workArea.height - panelBounds.height - 8));

  panelWindow.setPosition(x, y, false);
}

function togglePanel() {
  if (!panelWindow) return;
  if (panelWindow.isVisible()) {
    panelWindow.hide();
    return;
  }
  positionPanelBelowTray();
  panelWindow.show();
}

function startCursorFollow() {
  if (cursorFollowTimer) clearInterval(cursorFollowTimer);
  cursorFollowTimer = setInterval(() => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const cursorPoint = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursorPoint);
    const bounds = display.bounds;
    const currentBounds = overlayWindow.getBounds();

    if (
      currentBounds.x !== bounds.x ||
      currentBounds.y !== bounds.y ||
      currentBounds.width !== bounds.width ||
      currentBounds.height !== bounds.height
    ) {
      overlayWindow.setBounds(bounds, false);
    }

    overlayWindow.webContents.send("cursor:moved", {
      x: cursorPoint.x - bounds.x,
      y: cursorPoint.y - bounds.y
    });
  }, 35);
}

async function capturePrimaryScreenDataUrl() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: {
      width: Math.min(1600, primaryDisplay.size.width),
      height: Math.min(1000, primaryDisplay.size.height)
    }
  });

  const primarySource = sources.find((source) => source.display_id === String(primaryDisplay.id)) || sources[0];
  if (!primarySource) {
    throw new Error("No screen source is available.");
  }

  return primarySource.thumbnail.toDataURL();
}

function parsePointTag(text) {
  const match = text.match(/\[POINT:(\d+(?:\.\d+)?),(\d+(?:\.\d+)?):([^\]:]+)(?::screen\d+)?\]/i);
  if (!match) return null;
  return {
    x: Number(match[1]),
    y: Number(match[2]),
    label: match[3].trim()
  };
}

function stripPointTags(text) {
  return text.replace(/\[POINT:[^\]]+\]/gi, "").trim();
}

async function callChatProxy({ prompt, screenshotDataUrl }) {
  if (!userConfig.workerBaseUrl) {
    throw new Error("Set your Worker URL first.");
  }

  const imageBase64 = screenshotDataUrl.split(",")[1];
  const response = await fetch(`${userConfig.workerBaseUrl.replace(/\/$/, "")}/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-5",
      max_tokens: 900,
      system: [
        "You are ClickBait, a concise AI buddy that helps with what the user sees on screen.",
        "If pointing at a visible element would help, include one tag in the form [POINT:x,y:short label:screen1].",
        "Use pixel coordinates relative to the supplied screenshot."
      ].join(" "),
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: "image/png",
                data: imageBase64
              }
            },
            {
              type: "text",
              text: prompt
            }
          ]
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }

  const data = await response.json();
  const text = (data.content || [])
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n")
    .trim();

  return text || "I did not get a text response.";
}

async function speakText(text) {
  if (!userConfig.ttsEnabled || !userConfig.workerBaseUrl || !text) return;

  const response = await fetch(`${userConfig.workerBaseUrl.replace(/\/$/, "")}/tts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text,
      model_id: "eleven_flash_v2_5",
      voice_settings: {
        stability: 0.5,
        similarity_boost: 0.75
      }
    })
  });

  if (!response.ok) return;
  const audioBuffer = Buffer.from(await response.arrayBuffer());
  const audioDataUrl = `data:audio/mpeg;base64,${audioBuffer.toString("base64")}`;
  panelWindow?.webContents.send("audio:play", audioDataUrl);
}

ipcMain.handle("config:get", () => userConfig);

ipcMain.handle("config:set", (_event, nextConfig) => {
  userConfig.workerBaseUrl = String(nextConfig.workerBaseUrl || "").trim();
  userConfig.ttsEnabled = Boolean(nextConfig.ttsEnabled);
  return userConfig;
});

ipcMain.handle("assistant:ask", async (_event, prompt) => {
  const trimmedPrompt = String(prompt || "").trim();
  if (!trimmedPrompt) return { text: "Ask me something first." };

  overlayWindow?.showInactive();
  overlayWindow?.webContents.send("assistant:status", "Looking at your screen...");

  if (/^heyclicky agent\b/i.test(trimmedPrompt)) {
    const agentMessage = "Agent mode is recognized. This MVP marks agent tasks separately; background execution can be wired to a job runner next.";
    overlayWindow?.webContents.send("assistant:response", { text: agentMessage, point: null });
    return { text: agentMessage, agentMode: true };
  }

  const screenshotDataUrl = await capturePrimaryScreenDataUrl();
  overlayWindow?.webContents.send("assistant:status", "Thinking...");
  const rawText = await callChatProxy({ prompt: trimmedPrompt, screenshotDataUrl });
  const point = parsePointTag(rawText);
  const text = stripPointTags(rawText);

  overlayWindow?.webContents.send("assistant:response", { text, point });
  speakText(text).catch(() => {});
  return { text, point };
});

app.whenReady().then(() => {
  if (isMac) app.dock.hide();

  createPanelWindow();
  createOverlayWindow();
  startCursorFollow();

  tray = new Tray(createTrayIcon());
  tray.setToolTip("ClickBait");
  tray.on("click", togglePanel);

  globalShortcut.register("Control+Option", () => {
    togglePanel();
  });
});

app.on("window-all-closed", (event) => {
  event.preventDefault();
});

app.on("before-quit", () => {
  if (cursorFollowTimer) clearInterval(cursorFollowTimer);
  globalShortcut.unregisterAll();
});
