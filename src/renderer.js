const byId = (id) => document.getElementById(id);
const fields = ["clientId", "assetKey", "heading", "description", "buttonLabel", "buttonUrl"];
let selectedImagePath = "";
let presenceUpdateTimer;

function currentSettings() {
  return Object.fromEntries(fields.map((id) => [id, byId(id).value]));
}

function showMessage(text = "", type = "info") {
  const box = byId("message");
  box.textContent = text;
  box.className = text ? `message visible ${type}` : "message";
}

function setStatus({ status, message }) {
  const pill = byId("connection-pill");
  const labels = {
    idle: "Nicht aktiv",
    connecting: "Verbinde …",
    connected: "Aktivität aktiv",
    disconnected: "Getrennt",
    error: "Verbindungsfehler"
  };
  pill.className = `connection-pill ${status}`;
  byId("status-label").textContent = labels[status] || status;
  byId("start-button").disabled = status === "connecting";
  byId("start-button").innerHTML = status === "connected"
    ? "Änderungen übernehmen"
    : '<span class="play-icon">▶</span> Aktivität starten';
  byId("stop-button").disabled = status !== "connected" && status !== "connecting";
  if (message) {
    const kind = status === "error" ? "error" : status === "connected" ? "success" : "info";
    showMessage(message, kind);
  }
}

function setPreviewImage(path) {
  selectedImagePath = path || "";
  const preview = byId("image-preview");
  const card = byId("card-image");
  preview.replaceChildren();
  card.replaceChildren();
  if (selectedImagePath) {
    const normalizedPath = selectedImagePath.replaceAll("\\", "/");
    const fileUrl = /^[a-zA-Z]:\//.test(normalizedPath)
      ? `file:///${normalizedPath}`
      : `file://${normalizedPath}`;
    const src = encodeURI(fileUrl);
    for (const target of [preview, card]) {
      const image = document.createElement("img");
      image.src = src;
      image.alt = "Ausgewähltes Vorschau-Bild";
      target.append(image);
    }
  } else {
    preview.innerHTML = '<span class="image-placeholder">Kein Bild</span>';
    card.textContent = "Bild";
  }
}

function updatePreview() {
  const heading = byId("heading").value.trim();
  const description = byId("description").value.trim();
  byId("preview-heading").textContent = heading || "Deine Überschrift";
  byId("preview-description").textContent = description || "Dein Untertext erscheint hier";
  const label = byId("buttonLabel").value.trim();
  const url = byId("buttonUrl").value.trim();
  const button = byId("preview-button");
  button.hidden = !(label && url);
  button.textContent = label || "Link öffnen";
}

async function init() {
  const settings = await window.activityApp.loadSettings();
  byId("app-version").textContent = await window.activityApp.getVersion();
  for (const id of fields) byId(id).value = settings[id] || "";
  setPreviewImage(settings.previewImage || "");
  updatePreview();
  if (!localStorage.getItem("setupGuideSeen")) {
    byId("setup-dialog").showModal();
  }

  fields.forEach((id) => byId(id).addEventListener("input", () => {
    updatePreview();
    const settings = { ...currentSettings(), previewImage: selectedImagePath };
    window.activityApp.saveSettings(settings);
    if (byId("connection-pill").classList.contains("connected")) {
      clearTimeout(presenceUpdateTimer);
      presenceUpdateTimer = setTimeout(async () => {
        try {
          const updated = await window.activityApp.updatePresence(settings);
          if (!updated) {
            showMessage("Discord ist nicht verbunden. Bitte die Aktivität erneut starten.", "error");
          }
        } catch (error) {
          showMessage(`Aktivität konnte nicht aktualisiert werden: ${error.message}`, "error");
        }
      }, 700);
    }
  }));
}

function closeGuide() {
  byId("setup-dialog").close();
  localStorage.setItem("setupGuideSeen", "true");
}

byId("finish-guide").addEventListener("click", closeGuide);
byId("close-guide").addEventListener("click", closeGuide);
byId("open-portal").addEventListener("click", () => window.activityApp.openDeveloperPortal());

byId("choose-image").addEventListener("click", async () => {
  const imagePath = await window.activityApp.chooseImage();
  if (!imagePath) return;
  setPreviewImage(imagePath);
  window.activityApp.saveSettings({ ...currentSettings(), previewImage: selectedImagePath });
});

byId("start-button").addEventListener("click", async () => {
  const settings = currentSettings();
  if (!settings.clientId.trim() || !settings.heading.trim()) {
    showMessage("Application-ID und Überschrift sind erforderlich.", "error");
    return;
  }
  if ((settings.buttonLabel.trim() && !settings.buttonUrl.trim()) ||
      (!settings.buttonLabel.trim() && settings.buttonUrl.trim())) {
    showMessage("Für den Link-Button bitte sowohl Button-Text als auch Link ausfüllen.", "error");
    return;
  }
  try {
    if (byId("connection-pill").classList.contains("connected")) {
      const updated = await window.activityApp.updatePresence({ ...settings, previewImage: selectedImagePath });
      if (updated) showMessage("Änderungen wurden an Discord gesendet.", "success");
      else showMessage("Discord ist nicht verbunden. Bitte die Aktivität erneut starten.", "error");
    } else {
      await window.activityApp.startPresence({ ...settings, previewImage: selectedImagePath });
    }
  } catch (error) {
    showMessage(error.message, "error");
    setStatus({ status: "error" });
  }
});

byId("stop-button").addEventListener("click", async () => {
  await window.activityApp.stopPresence();
});

window.activityApp.onStatus(setStatus);
window.activityApp.onUpdateStatus(({ state, version, percent, message }) => {
  const banner = byId("update-banner");
  const title = byId("update-title");
  const text = byId("update-message");
  const installButton = byId("install-update");

  if (state === "current" || state === "checking") {
    banner.hidden = true;
    return;
  }

  banner.hidden = false;
  installButton.hidden = state !== "ready";
  if (state === "downloading") {
    title.textContent = `Update ${version || ""}`;
    text.textContent = ` wird automatisch heruntergeladen${percent ? ` (${percent} %)` : " …"}`;
  } else if (state === "ready") {
    title.textContent = `Version ${version} ist bereit`;
    text.textContent = " – jetzt neu starten oder beim Beenden installieren lassen.";
  } else if (state === "manual-linux") {
    title.textContent = "Updates für Linux";
    text.textContent = " Automatische Updates gibt es mit dem AppImage; .deb-Dateien bitte über den Paketmanager aktualisieren.";
  } else {
    title.textContent = "Update-Prüfung nicht möglich";
    text.textContent = message ? ` ${message}` : " Bitte später erneut versuchen.";
  }
});

byId("install-update").addEventListener("click", () => window.activityApp.installUpdate());
init().catch((error) => showMessage(`Einstellungen konnten nicht geladen werden: ${error.message}`, "error"));
