/**
 * ==============================================================================
 * AirSense — Unit Configuration & Enhanced Edit Unit Modal (room-settings.js)
 * ==============================================================================
 * Manages Room Name, AC Unit Label, and AC Hardware Type ("split" | "window").
 * Synchronizes changes across localStorage, Firebase Realtime Database,
 * window.ROOMS_CONFIG, 3D AC visualizations (window.AC3D), and all page views.
 * ==============================================================================
 */

import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, set, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCBHaLqf5MqXBCJPsU1BJwqM6P2mi6AU-w",
  authDomain: "airsense-ba372.firebaseapp.com",
  databaseURL: "https://airsense-ba372-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "airsense-ba372"
};

const LS_KEY = "airsense_room_names";
const LS_TYPE_KEY = "airsense_ac_types";
const SENSOR_IDS = ["sensor1", "sensor2", "sensor3"];

// Reuse existing Firebase app if already initialized
const app = getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
const db  = getDatabase(app);
const auth = getAuth(app);

function normalizeAcType(rawType) {
  if (!rawType) return "split";
  const t = String(rawType).toLowerCase().trim();
  return (t === "window" || t === "window-type" || t === "window type" || t === "window_type") ? "window" : "split";
}

export function formatAcTypeLabel(acType) {
  return normalizeAcType(acType) === "window" ? "Window Type" : "Split Type";
}

// ─── 1. LOAD SAVED SETTINGS (localStorage = instant, Firebase = sync) ────────

export function loadSavedNames() {
  let saved = {};
  try {
    const stored = localStorage.getItem(LS_KEY);
    if (stored) saved = JSON.parse(stored) || {};
  } catch (_) {}

  try {
    const storedTypes = localStorage.getItem(LS_TYPE_KEY);
    if (storedTypes) {
      const typesObj = JSON.parse(storedTypes) || {};
      SENSOR_IDS.forEach(id => {
        if (typesObj[id]) {
          if (!saved[id]) saved[id] = {};
          saved[id].acType = normalizeAcType(typesObj[id]);
        }
      });
    }
  } catch (_) {}

  return Object.keys(saved).length > 0 ? saved : null;
}

export function applyNamesToConfig(names) {
  if (!names || !window.ROOMS_CONFIG) return;
  SENSOR_IDS.forEach(id => {
    if (names[id] && window.ROOMS_CONFIG[id]) {
      window.ROOMS_CONFIG[id].name   = names[id].name   || window.ROOMS_CONFIG[id].name;
      window.ROOMS_CONFIG[id].label  = names[id].label  || window.ROOMS_CONFIG[id].label;
      if (names[id].acType) {
        window.ROOMS_CONFIG[id].acType = normalizeAcType(names[id].acType);
      }
    }
  });
}

function applyNamesToSidebar(names) {
  if (!names) return;
  SENSOR_IDS.forEach(id => {
    if (!names[id]) return;
    const displayName = names[id].name + " - " + names[id].label;
    document.querySelectorAll(
      `.room-side-nav-link[href*="${id}"], .room-side-nav-link[data-room="${id}"]`
    ).forEach(link => {
      const span = link.querySelector(".rsn-label") || link.querySelector("span");
      if (span) span.textContent = displayName;
    });
  });

  const urlSensor = new URLSearchParams(window.location.search).get("sensor_id") || "";
  if (urlSensor && names[urlSensor]) {
    const n = names[urlSensor];
    const elName  = document.getElementById("sidebarRoomName");
    const elSub   = document.getElementById("sidebarRoomSub");
    const elLabel = document.getElementById("roomNavLabel");
    if (elName)  elName.textContent  = n.name;
    if (elSub)   elSub.textContent   = n.label;
    if (elLabel) elLabel.textContent = n.name + " Pages";
  }
}

// ─── 2. SAVE UNIT SETTINGS ───────────────────────────────────────────────────

export async function saveUnitSettings(sensorId, { name, label, acType }) {
  const normType = normalizeAcType(acType);
  const current = loadSavedNames() || {};

  // Ensure all sensors have baseline entries
  SENSOR_IDS.forEach(id => {
    const cfg = (window.ROOMS_CONFIG || {})[id] || {};
    if (!current[id]) {
      current[id] = {
        name: cfg.name || id,
        label: cfg.label || "",
        acType: normalizeAcType(cfg.acType || "split")
      };
    }
  });

  current[sensorId] = {
    name: name,
    label: label,
    acType: normType
  };

  // Save to localStorage immediately
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(current));
    const typesMap = {};
    SENSOR_IDS.forEach(id => {
      typesMap[id] = normalizeAcType((current[id] && current[id].acType) || "split");
    });
    localStorage.setItem(LS_TYPE_KEY, JSON.stringify(typesMap));
  } catch (_) {}

  // Update in-memory config
  applyNamesToConfig(current);

  // Update 3D model immediately if present on page
  if (window.AC3D && typeof window.AC3D.setType === "function") {
    window.AC3D.setType(sensorId, normType);
  }

  // Update DOM elements across current page
  applyNamesToSidebar(current);
  applyNamesToPage(sensorId, name, label, normType);

  // Dispatch global custom event for ac-units.js and other listeners
  window.dispatchEvent(new CustomEvent("airsense:unit-updated", {
    detail: { sensorId, name, label, acType: normType }
  }));

  // Sync to Firebase RTDB
  try {
    await Promise.all([
      set(ref(db, "settings/room_names"), current),
      set(ref(db, `settings/ac_type/${sensorId}`), normType)
    ]);
  } catch (err) {
    console.warn("AirSense: Could not sync unit settings to Firebase:", err);
  }
}

// ─── 3. APPLY SETTINGS TO ACTIVE PAGE DOM ────────────────────────────────────

export function applyNamesToPage(sensorId, name, label, acType) {
  const cfg = (window.ROOMS_CONFIG || {})[sensorId] || {};
  const hardware = cfg.hardware || "ESP32 + PMS5003";
  const resolvedType = normalizeAcType(acType || cfg.acType || "split");
  const typeLabel = formatAcTypeLabel(resolvedType);

  // Generic data-attribute targets
  document.querySelectorAll(`[data-room-name="${sensorId}"]`).forEach(el => { el.textContent = name; });
  document.querySelectorAll(`[data-room-label="${sensorId}"]`).forEach(el => { el.textContent = label; });
  document.querySelectorAll(`[data-room-type="${sensorId}"]`).forEach(el => { el.textContent = typeLabel; });

  // Update Dashboard Room Cards (index.html / dashboard.html)
  const roomCard = document.getElementById(`roomCard_${sensorId}`);
  if (roomCard) {
    const titleEl = roomCard.querySelector(".room-name");
    const subtagEl = roomCard.querySelector(".room-subtag");
    if (titleEl) titleEl.textContent = name;
    if (subtagEl) {
      const sensorNum = sensorId.replace("sensor", "sensor ");
      subtagEl.textContent = `${label} · ${typeLabel} · ${sensorNum}`;
    }
  }

  // Update Dashboard Telemetry Matrix row
  const matrixRow = document.getElementById(`matrixRow_${sensorId}`);
  if (matrixRow) {
    const firstTd = matrixRow.querySelector("td:first-child");
    if (firstTd) {
      firstTd.innerHTML = `<strong>${name}</strong> <span class="text-muted" style="font-size:11.5px; color:#64748b;">(${label} · ${typeLabel})</span>`;
    }
  }

  // Update Alerts page table rows if present
  const tblRoomName = document.getElementById(`tblRoomName_${sensorId}`);
  const tblRoomSub  = document.getElementById(`tblRoomSub_${sensorId}`);
  if (tblRoomName) tblRoomName.textContent = name;
  if (tblRoomSub)  tblRoomSub.textContent  = `(${label})`;

  // Ensure 3D AC model matches configured type
  if (window.AC3D && typeof window.AC3D.setType === "function") {
    window.AC3D.setType(sensorId, resolvedType);
  }

  // Only update single-room page elements if this sensor matches the URL
  const urlSensor = new URLSearchParams(window.location.search).get("sensor_id") || "";
  if (urlSensor && urlSensor !== sensorId) return;
  if (!urlSensor && sensorId !== "sensor1" && document.getElementById("roomMainTitle")) return;

  const pageTitle = document.getElementById("pageTitle");
  if (pageTitle && document.getElementById("roomMainTitle")) {
    pageTitle.textContent = `AirSense | ${name} (${label}) Monitoring`;
  }

  const roomMainTitle = document.getElementById("roomMainTitle");
  if (roomMainTitle) roomMainTitle.textContent = `${name} telemetry`;

  const roomMainSub = document.getElementById("roomMainSub");
  if (roomMainSub) roomMainSub.textContent = `${label} (${typeLabel}) · Node ${sensorId} · ${hardware}`;

  const panelUnitLabel = document.getElementById("panelUnitLabel");
  if (panelUnitLabel) panelUnitLabel.textContent = `${label} (${typeLabel})`;

  const roomAnalyticsTitle = document.getElementById("roomAnalyticsTitle");
  if (roomAnalyticsTitle) roomAnalyticsTitle.textContent = `${name} — Historical Trends & Analytics`;

  const roomAnalyticsDesc = document.getElementById("roomAnalyticsDesc");
  if (roomAnalyticsDesc) {
    roomAnalyticsDesc.innerHTML =
      `Visualizing long-term particulate patterns at the AC air intake for <strong>${name} (${label} · ${typeLabel})</strong> to distinguish temporary sensor spikes from persistent conditions.`;
  }

  const dustChartSensorBadge = document.getElementById("dustChartSensorBadge");
  if (dustChartSensorBadge) dustChartSensorBadge.textContent = `${sensorId} · ${name}`;

  const pmChartSensorBadge = document.getElementById("pmChartSensorBadge");
  if (pmChartSensorBadge) pmChartSensorBadge.textContent = `${sensorId} · ${name}`;

  const tableSensorBadge = document.getElementById("tableSensorBadge");
  if (tableSensorBadge) tableSensorBadge.textContent = `${sensorId} — ${name} (${label})`;

  const roomMonthlyTitle = document.getElementById("roomMonthlyTitle");
  if (roomMonthlyTitle) roomMonthlyTitle.textContent = `${name} — Monthly Dust Trend`;

  const roomMonthlyDesc = document.getElementById("roomMonthlyDesc");
  if (roomMonthlyDesc) {
    roomMonthlyDesc.innerHTML =
      `Automated monthly dust accumulation evaluation for <strong>${name} (${label})</strong>. ` +
      `Compares monthly average dust against the Admin Cleaning Threshold to provide timely maintenance recommendations.`;
  }

  const roomMonthlyThreshRoomName = document.getElementById("roomMonthlyThreshRoomName");
  if (roomMonthlyThreshRoomName) roomMonthlyThreshRoomName.textContent = `${name} (${label})`;

  const roomMonthlyChartTitle = document.getElementById("roomMonthlyChartTitle");
  if (roomMonthlyChartTitle) roomMonthlyChartTitle.textContent = `${name} Monthly Dust Trend (%)`;

  const roomMonthlyTableSub = document.getElementById("roomMonthlyTableSub");
  if (roomMonthlyTableSub) roomMonthlyTableSub.textContent = `Showing monthly summaries for ${name} (${sensorId})`;

  const roomLogsTitle = document.getElementById("roomLogsTitle");
  if (roomLogsTitle) roomLogsTitle.textContent = `${name} — Maintenance Logs`;

  const roomLogsDesc = document.getElementById("roomLogsDesc");
  if (roomLogsDesc) {
    roomLogsDesc.innerHTML =
      `Servicing history, filter mesh washings, and coil sanitization records for <strong>${name} (${label})</strong>.`;
  }

  const roomAlertsTitle = document.getElementById("roomAlertsTitle");
  if (roomAlertsTitle) roomAlertsTitle.textContent = `${name} — Maintenance Alerts`;

  const roomAlertsDesc = document.getElementById("roomAlertsDesc");
  if (roomAlertsDesc) {
    roomAlertsDesc.innerHTML =
      `Automated maintenance recommendations generated when <strong>${name} (${label})</strong> ` +
      `sustains persistent high dust conditions (&ge; 80% for 24 continuous hours).`;
  }
}

// ─── 4. ENHANCED EDIT UNIT MODAL (WITH AC HARDWARE TYPE SELECTION) ───────────

let activeModalBackdrop = null;

export function openEditUnitModal(sensorId) {
  if (activeModalBackdrop) {
    activeModalBackdrop.remove();
    activeModalBackdrop = null;
  }

  const cfg = (window.ROOMS_CONFIG || {})[sensorId] || {};
  const currentName  = cfg.name  || sensorId;
  const currentLabel = cfg.label || "Office AC Unit";
  const currentType  = normalizeAcType(cfg.acType || "split");
  const hardware     = cfg.hardware || "ESP32 + PMS5003";

  const backdrop = document.createElement("div");
  backdrop.className = "acu-modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "acuModalTitle");

  backdrop.innerHTML = `
    <div class="acu-modal-dialog">
      <div class="acu-modal-header">
        <div class="acu-modal-title-group">
          <div class="acu-modal-icon-badge">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
          </div>
          <div>
            <h2 id="acuModalTitle" class="acu-modal-title">Edit AC Unit Configuration</h2>
            <div class="acu-modal-subtitle">Node ID: <code>${sensorId}</code> &middot; ${hardware}</div>
          </div>
        </div>
        <button type="button" class="acu-modal-close" aria-label="Close modal" title="Close (Esc)">&times;</button>
      </div>

      <form class="acu-modal-body" id="acuEditForm" onsubmit="return false;">
        <!-- Room Name -->
        <div class="acu-form-group">
          <label class="acu-field-label" for="acuInputRoomName">
            <span>Room / Zone Name</span>
            <span class="acu-field-req">Required</span>
          </label>
          <div class="acu-input-wrap">
            <svg class="acu-input-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
            <input type="text" id="acuInputRoomName" class="acu-input" value="${currentName.replace(/"/g, '&quot;')}"
                   placeholder="e.g. Conference Room A" maxlength="40" required autocomplete="off" />
          </div>
        </div>

        <!-- AC Unit Label -->
        <div class="acu-form-group">
          <label class="acu-field-label" for="acuInputUnitLabel">
            <span>AC Unit Label &amp; Identifier</span>
            <span class="acu-field-req">Required</span>
          </label>
          <div class="acu-input-wrap">
            <svg class="acu-input-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="2" y="6" width="20" height="12" rx="2"></rect>
              <line x1="6" y1="14" x2="18" y2="14"></line>
              <line x1="17" y1="10" x2="17.01" y2="10"></line>
            </svg>
            <input type="text" id="acuInputUnitLabel" class="acu-input" value="${currentLabel.replace(/"/g, '&quot;')}"
                   placeholder="e.g. Daikin Inverter 2.0HP" maxlength="50" required autocomplete="off" />
          </div>
        </div>

        <!-- AC Type Hardware Selection -->
        <div class="acu-form-group">
          <label class="acu-field-label">
            <span>AC Hardware Type</span>
            <span class="acu-field-hint">Controls 3D telemetry visualization</span>
          </label>
          <div class="acu-type-selector" role="radiogroup" aria-label="AC Hardware Type">
            <!-- Option 1: Split Type -->
            <label class="acu-type-option ${currentType === 'split' ? 'selected' : ''}" data-type-card="split">
              <input type="radio" name="acuHardwareType" value="split" ${currentType === 'split' ? 'checked' : ''} />
              <div class="acu-type-card-top">
                <div class="acu-type-illustration">
                  <!-- Custom Split-Type AC SVG Icon -->
                  <svg viewBox="0 0 64 36" width="56" height="32" fill="none">
                    <rect x="3" y="6" width="58" height="22" rx="5" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2.2"/>
                    <line x1="9" y1="10" x2="29" y2="10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>
                    <line x1="35" y1="10" x2="55" y2="10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>
                    <rect x="7" y="22" width="50" height="4" rx="1.5" fill="currentColor" fill-opacity="0.35"/>
                    <circle cx="53" cy="16" r="2" fill="#10b981"/>
                    <path d="M16 31 C16 34, 14 35, 12 35 M32 31 C32 34, 32 35, 32 35 M48 31 C48 34, 50 35, 52 35" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>
                  </svg>
                </div>
                <span class="acu-type-check">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                </span>
              </div>
              <div class="acu-type-name">Split Type</div>
              <div class="acu-type-desc">Wall-mounted indoor inverter unit with top dual intake &amp; motorized bottom louver</div>
            </label>

            <!-- Option 2: Window Type -->
            <label class="acu-type-option ${currentType === 'window' ? 'selected' : ''}" data-type-card="window">
              <input type="radio" name="acuHardwareType" value="window" ${currentType === 'window' ? 'checked' : ''} />
              <div class="acu-type-card-top">
                <div class="acu-type-illustration">
                  <!-- Custom Window-Type AC SVG Icon -->
                  <svg viewBox="0 0 64 36" width="56" height="32" fill="none">
                    <rect x="6" y="3" width="52" height="30" rx="3.5" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2.2"/>
                    <rect x="10" y="7" width="31" height="8" rx="1.5" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.4"/>
                    <rect x="10" y="18" width="31" height="11" rx="1.5" stroke="currentColor" stroke-width="1.4"/>
                    <line x1="13" y1="21" x2="38" y2="21" stroke="currentColor" stroke-width="1.3" opacity="0.7"/>
                    <line x1="13" y1="23.5" x2="38" y2="23.5" stroke="currentColor" stroke-width="1.3" opacity="0.7"/>
                    <line x1="13" y1="26" x2="38" y2="26" stroke="currentColor" stroke-width="1.3" opacity="0.7"/>
                    <line x1="44" y1="6" x2="44" y2="30" stroke="currentColor" stroke-width="1.6"/>
                    <rect x="47" y="8" width="7" height="4" rx="1" fill="#10b981" fill-opacity="0.8"/>
                    <circle cx="50.5" cy="17.5" r="2.8" stroke="currentColor" stroke-width="1.5"/>
                    <circle cx="50.5" cy="25" r="2.8" stroke="currentColor" stroke-width="1.5"/>
                  </svg>
                </div>
                <span class="acu-type-check">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                </span>
              </div>
              <div class="acu-type-name">Window Type</div>
              <div class="acu-type-desc">Box-chassis window unit with upper blower discharge, slatted return grille &amp; rotary controls</div>
            </label>
          </div>
        </div>

        <div class="acu-modal-status" id="acuModalStatus" aria-live="polite"></div>

        <div class="acu-modal-footer">
          <button type="button" class="acu-btn-cancel" id="acuBtnCancel">Cancel</button>
          <button type="submit" class="acu-btn-save" id="acuBtnSave">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span>Save Changes</span>
          </button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(backdrop);
  activeModalBackdrop = backdrop;

  const inputName  = backdrop.querySelector("#acuInputRoomName");
  const inputLabel = backdrop.querySelector("#acuInputUnitLabel");
  const typeCards  = backdrop.querySelectorAll(".acu-type-option");
  const formEl     = backdrop.querySelector("#acuEditForm");
  const statusEl   = backdrop.querySelector("#acuModalStatus");
  const saveBtn    = backdrop.querySelector("#acuBtnSave");

  // Interactive radio selection styling
  typeCards.forEach(card => {
    const radio = card.querySelector('input[type="radio"]');
    card.addEventListener("click", () => {
      typeCards.forEach(c => c.classList.remove("selected"));
      card.classList.add("selected");
      if (radio) radio.checked = true;
    });
  });

  setTimeout(() => {
    inputName.focus();
    inputName.select();
  }, 40);

  function closeModal() {
    if (!backdrop.parentNode) return;
    backdrop.classList.add("closing");
    setTimeout(() => {
      backdrop.remove();
      if (activeModalBackdrop === backdrop) activeModalBackdrop = null;
    }, 150);
    document.removeEventListener("keydown", onKeyDown);
  }

  function onKeyDown(e) {
    if (e.key === "Escape") closeModal();
  }
  document.addEventListener("keydown", onKeyDown);

  backdrop.querySelector(".acu-modal-close").addEventListener("click", closeModal);
  backdrop.querySelector("#acuBtnCancel").addEventListener("click", closeModal);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });

  formEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newName  = inputName.value.trim();
    const newLabel = inputLabel.value.trim();
    const checkedRadio = backdrop.querySelector('input[name="acuHardwareType"]:checked');
    const newType  = checkedRadio ? normalizeAcType(checkedRadio.value) : "split";

    if (!newName) {
      inputName.focus();
      return;
    }
    if (!newLabel) {
      inputLabel.focus();
      return;
    }

    saveBtn.disabled = true;
    saveBtn.innerHTML = `<span>Saving…</span>`;
    statusEl.textContent = "";

    await saveUnitSettings(sensorId, {
      name: newName,
      label: newLabel,
      acType: newType
    });

    statusEl.innerHTML = `<span class="acu-status-ok">✓ Configuration saved! 3D telemetry model updated to <strong>${formatAcTypeLabel(newType)}</strong>.</span>`;
    setTimeout(() => closeModal(), 650);
  });
}

// Expose globally so any page or inline onclick handler can open the modal
window.openEditUnitModal = openEditUnitModal;

// ─── 5. BOOT & FIREBASE SYNC ─────────────────────────────────────────────────

async function boot() {
  // Apply cached localStorage settings immediately
  const cached = loadSavedNames();
  if (cached) {
    applyNamesToConfig(cached);
    applyNamesToSidebar(cached);
    SENSOR_IDS.forEach(id => {
      if (cached[id]) {
        applyNamesToPage(id, cached[id].name, cached[id].label, cached[id].acType);
      }
    });
  }

  // Fetch from Firebase in background and sync
  try {
    await signInAnonymously(auth).catch(() => {});
    const [namesSnap, typesSnap] = await Promise.all([
      get(ref(db, "settings/room_names")),
      get(ref(db, "settings/ac_type"))
    ]);

    const merged = loadSavedNames() || {};
    SENSOR_IDS.forEach(id => {
      const cfg = (window.ROOMS_CONFIG || {})[id] || {};
      if (!merged[id]) {
        merged[id] = {
          name: cfg.name || id,
          label: cfg.label || "",
          acType: normalizeAcType(cfg.acType || "split")
        };
      }
    });

    if (namesSnap.exists()) {
      const fbNames = namesSnap.val() || {};
      SENSOR_IDS.forEach(id => {
        if (fbNames[id]) {
          merged[id].name  = fbNames[id].name  || merged[id].name;
          merged[id].label = fbNames[id].label || merged[id].label;
          if (fbNames[id].acType) {
            merged[id].acType = normalizeAcType(fbNames[id].acType);
          }
        }
      });
    }

    if (typesSnap.exists()) {
      const fbTypes = typesSnap.val() || {};
      SENSOR_IDS.forEach(id => {
        if (fbTypes[id]) {
          merged[id].acType = normalizeAcType(fbTypes[id]);
        }
      });
    }

    try {
      localStorage.setItem(LS_KEY, JSON.stringify(merged));
      const typesMap = {};
      SENSOR_IDS.forEach(id => { typesMap[id] = merged[id].acType; });
      localStorage.setItem(LS_TYPE_KEY, JSON.stringify(typesMap));
    } catch (_) {}

    applyNamesToConfig(merged);
    applyNamesToSidebar(merged);
    SENSOR_IDS.forEach(id => {
      if (merged[id]) {
        applyNamesToPage(id, merged[id].name, merged[id].label, merged[id].acType);
        window.dispatchEvent(new CustomEvent("airsense:unit-updated", {
          detail: {
            sensorId: id,
            name: merged[id].name,
            label: merged[id].label,
            acType: merged[id].acType
          }
        }));
      }
    });
  } catch (err) {
    console.warn("AirSense: Could not load unit settings from Firebase:", err);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
