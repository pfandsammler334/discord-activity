const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const RPC = require("discord-rpc");

let mainWindow;
let rpcClient;
let activeClientId;
let reconnectTimer;
let stopping = false;

const settingsPath = () => path.join(app.getPath("userData"), "settings.json");

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 760,
    minWidth: 720,
    minHeight: 640,
    backgroundColor: "#111318",
    title: "Discord Activity",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, "index.html"));
}

function sendStatus(status, message = "") {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("presence:status", { status, message });
  }
}

async function loadSettings() {
  try {
    return JSON.parse(await fs.readFile(settingsPath(), "utf8"));
  } catch {
    return {};
  }
}

async function saveSettings(settings) {
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  await fs.writeFile(settingsPath(), JSON.stringify(settings, null, 2), "utf8");
  return true;
}

function stopReconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
}

async function disconnectPresence() {
  stopping = true;
  stopReconnect();
  const client = rpcClient;
  rpcClient = undefined;
  activeClientId = undefined;
  if (client) {
    try {
      await client.destroy();
    } catch {
      // Discord may already have closed the IPC connection.
    }
  }
  stopping = false;
}

function buildActivity(settings) {
  const activity = {
    details: settings.heading.trim().slice(0, 128),
    state: settings.description.trim().slice(0, 128),
    instance: false
  };

  if (settings.assetKey.trim()) {
    activity.assets = {
      large_image: settings.assetKey.trim().slice(0, 256),
      large_text: (settings.imageTooltip || settings.heading).trim().slice(0, 128)
    };
  }

  const label = (settings.buttonLabel || "").trim();
  const url = (settings.buttonUrl || "").trim();
  if (label && url) {
    activity.buttons = [{ label: label.slice(0, 32), url }];
  }

  return activity;
}

async function startPresence(settings) {
  const clientId = (settings.clientId || "").trim();
  if (!/^\d{17,20}$/.test(clientId)) {
    throw new Error("Bitte gib eine gültige Application-ID (17–20 Ziffern) ein.");
  }
  if (!settings.heading.trim()) {
    throw new Error("Bitte trage eine Überschrift ein.");
  }
  if (settings.buttonUrl && !/^https?:\/\//i.test(settings.buttonUrl.trim())) {
    throw new Error("Der Button-Link muss mit http:// oder https:// beginnen.");
  }

  await disconnectPresence();
  stopping = false;
  activeClientId = clientId;
  sendStatus("connecting", "Verbinde mit Discord …");

  const client = new RPC.Client({ transport: "ipc" });
  rpcClient = client;

  client.on("ready", async () => {
    if (rpcClient !== client || stopping) return;
    try {
      await client.setActivity(buildActivity(settings));
      sendStatus("connected", "Deine Aktivität wird in Discord angezeigt.");
    } catch (error) {
      sendStatus("error", `Aktivität konnte nicht gesetzt werden: ${error.message}`);
    }
  });

  client.on("disconnected", () => {
    if (rpcClient !== client || stopping) return;
    rpcClient = undefined;
    sendStatus("disconnected", "Discord wurde getrennt. Bitte starte die Aktivität erneut.");
  });

  try {
    await client.login({ clientId });
  } catch (error) {
    if (rpcClient === client) rpcClient = undefined;
    try {
      await client.destroy();
    } catch {
      // Ignore cleanup errors after a failed login.
    }
    sendStatus("error", "Discord konnte nicht gefunden werden. Öffne die Discord-Desktop-App und versuche es erneut.");
    throw new Error("Discord konnte nicht verbunden werden. Stelle sicher, dass die Discord-Desktop-App geöffnet ist.");
  }
}

ipcMain.handle("settings:load", loadSettings);
ipcMain.handle("settings:save", (_event, settings) => saveSettings(settings));
ipcMain.handle("presence:start", async (_event, settings) => {
  await saveSettings(settings);
  await startPresence(settings);
  return true;
});
ipcMain.handle("presence:stop", async () => {
  await disconnectPresence();
  sendStatus("idle", "Aktivität beendet.");
  return true;
});
ipcMain.handle("image:choose", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Bild für die Vorschau auswählen",
    properties: ["openFile"],
    filters: [{ name: "Bilder", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return result.filePaths[0];
});
ipcMain.handle("help:openDeveloperPortal", () =>
  shell.openExternal("https://discord.com/developers/applications")
);

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  stopping = true;
  stopReconnect();
  if (rpcClient) {
    try {
      rpcClient.destroy();
    } catch {
      // The app is quitting.
    }
    rpcClient = undefined;
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
