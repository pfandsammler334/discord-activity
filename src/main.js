const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const RPC = require("discord-rpc");
const { autoUpdater } = require("electron-updater");

let mainWindow;
let rpcClient;
let reconnectTimer;
let updateCheckTimer;
let stopping = false;
let presenceReady = false;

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

function sendUpdateStatus(state, data = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("updates:status", { state, ...data });
  }
}

async function sendStartupFeedback() {
  let message = `App gestartet (Version ${app.getVersion()}). Deine Discord-Aktivität beginnt nach Klick auf „Aktivität starten“.`;
  const markerPath = path.join(app.getPath("userData"), "pending-update.json");
  try {
    const marker = JSON.parse(await fs.readFile(markerPath, "utf8"));
    if (marker.version === app.getVersion()) {
      await fs.unlink(markerPath);
      message = `Update ${app.getVersion()} erfolgreich installiert.`;
    } else if (marker.version) {
      message = `Update ${marker.version} ist heruntergeladen und wird beim Beenden installiert.`;
    }
  } catch {
    // No pending update marker on a normal start.
  }
  sendStatus("idle", message);
}

function configureAutoUpdates() {
  if (!app.isPackaged) return;

  // electron-updater can replace an AppImage, but cannot update a Debian package.
  if (process.platform === "linux" && !process.env.APPIMAGE) {
    sendUpdateStatus("manual-linux");
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.on("checking-for-update", () => sendUpdateStatus("checking"));
  autoUpdater.on("update-available", (info) =>
    sendUpdateStatus("downloading", { version: info.version, percent: 0 })
  );
  autoUpdater.on("download-progress", (progress) =>
    sendUpdateStatus("downloading", {
      percent: Math.round(progress.percent),
      transferred: progress.transferred,
      total: progress.total
    })
  );
  autoUpdater.on("update-downloaded", async (info) => {
    try {
      await fs.mkdir(app.getPath("userData"), { recursive: true });
      await fs.writeFile(
        path.join(app.getPath("userData"), "pending-update.json"),
        JSON.stringify({ version: info.version }),
        "utf8"
      );
    } catch (error) {
      sendUpdateStatus("error", { message: `Update geladen, Bestätigung konnte nicht gespeichert werden: ${error.message}` });
    }
    sendUpdateStatus("ready", { version: info.version });
  });
  autoUpdater.on("update-not-available", () => sendUpdateStatus("current"));
  autoUpdater.on("error", (error) =>
    sendUpdateStatus("error", { message: error.message })
  );

  const checkForUpdates = () =>
    autoUpdater.checkForUpdates().catch((error) =>
      sendUpdateStatus("error", { message: error.message })
    );
  checkForUpdates();
  updateCheckTimer = setInterval(checkForUpdates, 6 * 60 * 60 * 1000);
  updateCheckTimer.unref();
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
  presenceReady = false;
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
  const activity = { details: (settings.heading || "").trim().slice(0, 128), instance: false };

  const description = (settings.description || "").trim();
  if (description) activity.state = description.slice(0, 128);

  const assetKey = (settings.assetKey || "").trim();
  if (assetKey) {
    activity.assets = {
      large_image: assetKey.slice(0, 256),
      large_text: (settings.heading || "").trim().slice(0, 128)
    };
  }

  const label = (settings.buttonLabel || "").trim();
  const url = (settings.buttonUrl || "").trim();
  if (label && url) {
    // Keep the link reachable on clients that hide the custom button UI.
    activity.details_url = url;
    activity.buttons = [{ label: label.slice(0, 32), url }];
  }

  return { pid: process.pid, activity };
}

function validateActivitySettings(settings, requireClientId = false) {
  const clientId = (settings.clientId || "").trim();
  if (requireClientId && !/^\d{17,20}$/.test(clientId)) {
    throw new Error("Bitte gib eine gültige Application-ID (17–20 Ziffern) ein.");
  }
  if (!(settings.heading || "").trim()) {
    throw new Error("Bitte trage eine Überschrift ein.");
  }
  const buttonLabel = (settings.buttonLabel || "").trim();
  const buttonUrl = (settings.buttonUrl || "").trim();
  if (Boolean(buttonLabel) !== Boolean(buttonUrl)) {
    throw new Error("Für den Link bitte sowohl Button-Text als auch URL ausfüllen.");
  }
  if (buttonUrl) {
    let parsedUrl;
    try {
      parsedUrl = new URL(buttonUrl);
    } catch {
      throw new Error("Bitte gib einen vollständigen Link ein, zum Beispiel https://beispiel.de.");
    }
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      throw new Error("Der Button-Link muss mit http:// oder https:// beginnen.");
    }
    if (buttonUrl.length > 512) throw new Error("Der Link darf höchstens 512 Zeichen lang sein.");
  }
  if (buttonLabel.length > 32) {
    throw new Error("Der Button-Text darf höchstens 32 Zeichen lang sein.");
  }
  return clientId;
}

async function startPresence(settings) {
  const clientId = validateActivitySettings(settings, true);
  await disconnectPresence();
  stopping = false;
  sendStatus("connecting", "Verbinde mit Discord …");

  const client = new RPC.Client({ transport: "ipc" });
  rpcClient = client;

  client.on("ready", async () => {
    if (rpcClient !== client || stopping) return;
    try {
      presenceReady = true;
      await client.request("SET_ACTIVITY", buildActivity(settings));
      sendStatus("connected", "Aktivität gesendet. Details und Link findest du in der aufgeklappten Profil-Aktivität.");
    } catch (error) {
      presenceReady = false;
      sendStatus("error", `Aktivität konnte nicht gesetzt werden: ${error.message}`);
    }
  });

  client.on("disconnected", () => {
    if (rpcClient !== client || stopping) return;
    rpcClient = undefined;
    presenceReady = false;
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
ipcMain.handle("presence:update", async (_event, settings) => {
  validateActivitySettings(settings);
  await saveSettings(settings);
  if (!rpcClient || !presenceReady) return false;
  await rpcClient.request("SET_ACTIVITY", buildActivity(settings));
  sendStatus("connected", "Änderungen wurden an Discord gesendet.");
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
ipcMain.handle("updates:install", () => autoUpdater.quitAndInstall());
ipcMain.handle("app:version", () => app.getVersion());

app.whenReady().then(() => {
  createWindow();
  mainWindow.webContents.once("did-finish-load", () => {
    sendStartupFeedback();
    configureAutoUpdates();
  });
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  stopping = true;
  stopReconnect();
  if (updateCheckTimer) clearInterval(updateCheckTimer);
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
