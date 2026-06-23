const query = new URLSearchParams(window.location.search);
const view = query.get("view");

const panelRoot = document.getElementById("panel");
const overlayRoot = document.getElementById("overlay");
const workerUrlInput = document.getElementById("workerUrl");
const ttsEnabledInput = document.getElementById("ttsEnabled");
const promptInput = document.getElementById("prompt");
const askButton = document.getElementById("askButton");
const agentButton = document.getElementById("agentButton");
const statusText = document.getElementById("status");
const cursorBuddy = document.getElementById("cursorBuddy");
const bubble = document.getElementById("bubble");
const pointMarker = document.getElementById("pointMarker");
const audioPlayer = document.getElementById("audioPlayer");

if (view === "panel") {
  panelRoot.classList.remove("hidden");
  window.clickbait.getConfig().then((config) => {
    workerUrlInput.value = config.workerBaseUrl || "";
    ttsEnabledInput.checked = Boolean(config.ttsEnabled);
  });
}

if (view === "overlay") {
  overlayRoot.classList.remove("hidden");
}

async function saveConfig() {
  await window.clickbait.setConfig({
    workerBaseUrl: workerUrlInput.value,
    ttsEnabled: ttsEnabledInput.checked
  });
}

async function ask(prompt) {
  await saveConfig();
  askButton.disabled = true;
  agentButton.disabled = true;
  statusText.textContent = "Looking at your screen...";

  try {
    const result = await window.clickbait.ask(prompt);
    statusText.textContent = result.agentMode ? "Agent command recognized." : "Response shown next to the cursor.";
  } catch (error) {
    statusText.textContent = error.message || String(error);
  } finally {
    askButton.disabled = false;
    agentButton.disabled = false;
  }
}

askButton?.addEventListener("click", () => {
  ask(promptInput.value);
});

agentButton?.addEventListener("click", () => {
  const prompt = promptInput.value.trim();
  ask(prompt.toLowerCase().startsWith("heyclicky agent") ? prompt : `heyclicky agent ${prompt}`);
});

workerUrlInput?.addEventListener("change", saveConfig);
ttsEnabledInput?.addEventListener("change", saveConfig);

window.clickbait.onCursorMoved(({ x, y }) => {
  if (!cursorBuddy) return;
  cursorBuddy.style.left = `${x}px`;
  cursorBuddy.style.top = `${y}px`;
});

window.clickbait.onAssistantStatus((status) => {
  if (!bubble) return;
  bubble.textContent = status;
  bubble.classList.remove("hidden");
});

window.clickbait.onAssistantResponse(({ text, point }) => {
  if (bubble) {
    bubble.textContent = text;
    bubble.classList.remove("hidden");
  }

  if (point && pointMarker) {
    pointMarker.style.left = `${point.x}px`;
    pointMarker.style.top = `${point.y}px`;
    pointMarker.title = point.label;
    pointMarker.classList.remove("hidden");
  } else if (pointMarker) {
    pointMarker.classList.add("hidden");
  }
});

window.clickbait.onAudioPlay((audioDataUrl) => {
  if (!audioPlayer) return;
  audioPlayer.src = audioDataUrl;
  audioPlayer.play().catch(() => {});
});
