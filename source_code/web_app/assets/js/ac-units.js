/**
 * ==============================================================================
 * AirSense — AC Units Management Page Controller (ac-units.js)
 * ==============================================================================
 * Renders the responsive AC Units card grid, real-time Firebase connection &
 * particulate telemetry, search/filter controls, scalable pagination, and
 * integrates with the Enhanced Edit Unit Modal & Dynamic 3D AC Engine.
 * ==============================================================================
 */

import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { openEditUnitModal, formatAcTypeLabel } from "./room-settings.js";

const firebaseConfig = {
  apiKey: "AIzaSyCBHaLqf5MqXBCJPsU1BJwqM6P2mi6AU-w",
  authDomain: "airsense-ba372.firebaseapp.com",
  databaseURL: "https://airsense-ba372-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "airsense-ba372",
  storageBucket: "airsense-ba372.firebasestorage.app",
  messagingSenderId: "409387199979",
  appId: "1:409387199979:web:8efa7cbb7c631f6a84bdae"
};

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const SENSOR_OFFLINE_THRESHOLD_SEC = 150;

// Live telemetry state per unit
const unitTelemetry = {};
const latestServiceMs = {};

// Pagination & Filter State
let currentFilter = "all";
let searchQuery = "";
let currentPage = 1;
let itemsPerPage = 6;

function getSensorIds() {
  const cfg = window.ROOMS_CONFIG || {
    sensor1: { id: "sensor1", name: "Room 1", label: "Office AC Unit 1", hardware: "ESP32 + PMS5003", acType: "split" },
    sensor2: { id: "sensor2", name: "Room 2", label: "Office AC Unit 2", hardware: "ESP32 + PMS5003", acType: "split" },
    sensor3: { id: "sensor3", name: "Room 3", label: "Office AC Unit 3", hardware: "ESP32 + PMS5003", acType: "split" }
  };
  return Object.keys(cfg);
}

function normalizeAcType(rawType) {
  if (!rawType) return "split";
  const t = String(rawType).toLowerCase().trim();
  return (t === "window" || t === "window-type" || t === "window type" || t === "window_type") ? "window" : "split";
}

function isSensorDataFresh(rawTs) {
  if (!rawTs && rawTs !== 0) return false;
  const num = Number(rawTs);
  if (isNaN(num) || num <= 0) return false;
  const tsMs = (num > 1500000000 && num < 9999999999) ? num * 1000 : num;
  const ageSec = (Date.now() - tsMs) / 1000;
  return ageSec >= -30 && ageSec <= SENSOR_OFFLINE_THRESHOLD_SEC;
}

function formatLocalTimestamp(rawTs) {
  if (!rawTs && rawTs !== 0) return "No signal received yet";
  const num = Number(rawTs);
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (!isNaN(dateObj.getTime())) {
    return dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) +
      " · " +
      dateObj.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  }
  return String(rawTs);
}

function getUnitInfo(sensorId) {
  const cfg = (window.ROOMS_CONFIG && window.ROOMS_CONFIG[sensorId]) || {};
  const telem = unitTelemetry[sensorId] || {
    hasData: false,
    isOnline: false,
    dustPct: 0,
    pm25: 0,
    pm1: 0,
    pm10: 0,
    status: "STANDBY",
    isAlert: false,
    highHours: 0,
    lastTs: 0
  };
  const acType = normalizeAcType(cfg.acType || "split");
  return {
    id: sensorId,
    roomNo: sensorId.replace("sensor", "") || "1",
    name: cfg.name || sensorId,
    label: cfg.label || "Office AC Unit",
    hardware: cfg.hardware || "ESP32 + PMS5003",
    acType: acType,
    acTypeLabel: formatAcTypeLabel(acType),
    ...telem
  };
}

// ─── 1. RENDER TOP SUMMARY KPIs ──────────────────────────────────────────────

function updateSummaryKpis() {
  const allUnits = getSensorIds().map(getUnitInfo);
  const total = allUnits.length;
  const liveCount = allUnits.filter(u => u.isOnline).length;
  const splitCount = allUnits.filter(u => u.acType === "split").length;
  const windowCount = allUnits.filter(u => u.acType === "window").length;
  const alertCount = allUnits.filter(u => u.isOnline && u.isAlert).length;

  const statTotal = document.getElementById("acuStatTotal");
  const statLive = document.getElementById("acuStatLive");
  const statTypes = document.getElementById("acuStatTypes");
  const statHealth = document.getElementById("acuStatHealth");
  const headerDot = document.getElementById("acuHeaderDot");
  const headerText = document.getElementById("acuHeaderStatusText");

  if (statTotal) statTotal.textContent = String(total);
  if (statLive) statLive.textContent = String(liveCount);
  if (statTypes) statTypes.innerHTML = `${splitCount} Split &middot; ${windowCount} Window`;

  if (statHealth) {
    if (alertCount > 0) {
      statHealth.textContent = `${alertCount} Alert Active`;
      statHealth.className = "acu-kpi-val text-red";
    } else {
      statHealth.textContent = "All Optimal";
      statHealth.className = "acu-kpi-val text-teal";
    }
  }

  if (headerDot && headerText) {
    if (liveCount > 0) {
      headerDot.style.background = "#10b981";
      headerText.textContent = `${liveCount} OF ${total} UNITS LIVE`;
    } else {
      headerDot.style.background = "#f59e0b";
      headerText.textContent = "STANDBY · 0 LIVE";
    }
  }
}

// ─── 2. BUILD & UPDATE AC UNIT CARDS ─────────────────────────────────────────

function getFilteredUnits() {
  const allUnits = getSensorIds().map(getUnitInfo);
  return allUnits.filter(unit => {
    if (currentFilter === "live" && !unit.isOnline) return false;
    if (currentFilter === "offline" && unit.isOnline) return false;
    if (currentFilter === "split" && unit.acType !== "split") return false;
    if (currentFilter === "window" && unit.acType !== "window") return false;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const hay = `${unit.name} ${unit.label} ${unit.id} ${unit.acTypeLabel} ${unit.hardware}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function getHardwareTypeIcon(acType) {
  if (acType === "window") {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2">
      <rect x="3" y="4" width="18" height="16" rx="2"></rect>
      <line x1="15" y1="4" x2="15" y2="20"></line>
      <line x1="6" y1="9" x2="12" y2="9"></line>
      <line x1="6" y1="14" x2="12" y2="14"></line>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2">
    <rect x="2" y="6" width="20" height="12" rx="2"></rect>
    <line x1="6" y1="14" x2="18" y2="14"></line>
    <line x1="17" y1="10" x2="17.01" y2="10"></line>
  </svg>`;
}

function createCardHTML(unit) {
  const isLive = unit.isOnline;
  const connClass = isLive ? "live" : "offline";
  const connLabel = isLive ? "Live" : "Offline";
  const ac3dMode = !isLive ? (unit.hasData ? "offline" : "waiting") : (unit.dustPct >= 80 ? "high" : "online");
  const pmText = unit.hasData ? unit.pm25.toFixed(1) : "0";

  let dustBadgeClass = "waiting";
  let dustStatusLabel = "STANDBY";
  if (unit.hasData) {
    if (unit.dustPct >= 80) { dustBadgeClass = "high"; dustStatusLabel = "HIGH"; }
    else if (unit.dustPct >= 40) { dustBadgeClass = "moderate"; dustStatusLabel = "MODERATE"; }
    else { dustBadgeClass = "low"; dustStatusLabel = "LOW"; }
  }

  const stageInner = window.AC3D
    ? window.AC3D.vizHTML(unit.id, unit.roomNo, unit.acType)
    : "";

  return `
    <article class="acu-unit-card ${isLive ? 'is-live' : 'is-offline'} ${unit.isAlert ? 'is-alert' : ''}"
             id="acuCard_${unit.id}" data-sensor="${unit.id}" data-ac3d-card="1">
      <!-- 1. Card Header: Room Name, AC Unit Label, Live/Offline Indicator -->
      <div class="acu-card-header">
        <div class="acu-card-title-group">
          <div class="acu-room-title-row">
            <h3 class="acu-room-name" data-room-name="${unit.id}">${unit.name}</h3>
            <span class="acu-node-code">${unit.id}</span>
          </div>
          <span class="acu-unit-label" data-room-label="${unit.id}">${unit.label}</span>
        </div>

        <div class="acu-conn-badge ${connClass}" id="acuConnBadge_${unit.id}" title="Real-time ESP32 Sensor Connection Status">
          <span class="acu-conn-dot"></span>
          <span class="acu-conn-text" id="acuConnText_${unit.id}">${connLabel}</span>
        </div>
      </div>

      <!-- 2. Dynamic 3D AC Hardware Canvas (Split Type or Window Type) -->
      <div class="ac3d-stage acu-card-3d-stage">
        <div class="ac3d-wrap" id="acu3dWrap_${unit.id}">
          ${stageInner}
        </div>
      </div>

      <!-- 3. Hardware Metadata & Live Telemetry Summary -->
      <div class="acu-card-body">
        <div class="acu-specs-row">
          <div class="acu-spec-pill hw-type ${unit.acType}" id="acuTypeBadge_${unit.id}">
            ${getHardwareTypeIcon(unit.acType)}
            <span data-room-type="${unit.id}">${unit.acTypeLabel}</span>
          </div>
          <div class="acu-spec-pill sensor-hw">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2">
              <rect x="4" y="4" width="16" height="16" rx="2"></rect>
              <rect x="9" y="9" width="6" height="6"></rect>
            </svg>
            <span>${unit.hardware}</span>
          </div>
        </div>

        <div class="acu-telemetry-box">
          <div class="acu-telem-top">
            <div class="acu-telem-col">
              <span class="acu-telem-lbl">DUST ACCUMULATION</span>
              <div class="acu-telem-val-row">
                <span class="acu-telem-val" id="acuDustVal_${unit.id}">${unit.hasData ? unit.dustPct.toFixed(1) + '%' : '—%'}</span>
                <span class="dust-badge-pill ${dustBadgeClass}" id="acuDustBadge_${unit.id}">${dustStatusLabel}</span>
              </div>
            </div>
            <div class="acu-telem-col right">
              <span class="acu-telem-lbl">FINE DUST (PM2.5)</span>
              <span class="acu-telem-pm" id="acuPm25Val_${unit.id}">${unit.hasData ? unit.pm25.toFixed(1) + ' µg/m³' : '— µg/m³'}</span>
            </div>
          </div>

          <div class="acu-mini-bar-track">
            <div class="acu-mini-bar-fill" id="acuProgressBar_${unit.id}" style="width: ${unit.hasData ? Math.min(100, Math.max(0, unit.dustPct)) : 0}%;"></div>
          </div>
        </div>

        <div class="acu-sync-meta">
          <span>Last Telemetry Sync:</span>
          <span class="acu-sync-ts" id="acuLastSync_${unit.id}">${unit.hasData ? formatLocalTimestamp(unit.lastTs) : 'Awaiting sensor data...'}</span>
        </div>
      </div>

      <!-- 4. Card Footer: Secondary Telemetry Link & Prominent Edit Button -->
      <div class="acu-card-footer">
        <a href="room.html?sensor_id=${unit.id}" class="acu-btn-telemetry" title="Open full telemetry & historical charts for ${unit.name}">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
          </svg>
          <span>Telemetry</span>
        </a>

        <button type="button" class="acu-btn-edit" data-edit-unit="${unit.id}" title="Edit Room Name, AC Unit Label, and 3D Hardware Type">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 20h9"></path>
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
          </svg>
          <span>Edit Unit</span>
        </button>
      </div>
    </article>
  `;
}

function renderGridAndPagination() {
  const gridEl = document.getElementById("acuUnitsGrid");
  const emptyEl = document.getElementById("acuEmptyState");
  const showingMeta = document.getElementById("acuShowingMeta");
  const pageRangeText = document.getElementById("acuPageRangeText");
  const prevBtn = document.getElementById("acuPrevPageBtn");
  const nextBtn = document.getElementById("acuNextPageBtn");
  const pageNumsWrap = document.getElementById("acuPageNumbers");

  if (!gridEl) return;

  const filtered = getFilteredUnits();
  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / itemsPerPage));

  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const startIdx = (currentPage - 1) * itemsPerPage;
  const endIdx = Math.min(startIdx + itemsPerPage, totalFiltered);
  const pageItems = filtered.slice(startIdx, endIdx);

  if (totalFiltered === 0) {
    gridEl.innerHTML = "";
    gridEl.classList.add("hidden");
    if (emptyEl) emptyEl.classList.remove("hidden");
    if (showingMeta) showingMeta.textContent = "Showing 0 of 0 units";
    if (pageRangeText) pageRangeText.innerHTML = "Showing <strong>0</strong> matching AC units";
  } else {
    gridEl.classList.remove("hidden");
    if (emptyEl) emptyEl.classList.add("hidden");
    gridEl.innerHTML = pageItems.map(createCardHTML).join("");

    // Sync 3D states and bind Edit buttons
    pageItems.forEach(unit => {
      if (window.AC3D) {
        const ac3dMode = !unit.isOnline ? (unit.hasData ? "offline" : "waiting") : (unit.dustPct >= 80 ? "high" : "online");
        window.AC3D.setState(unit.id, ac3dMode);
        window.AC3D.setPm25(unit.id, unit.hasData ? unit.pm25.toFixed(1) : "0");
      }
    });

    gridEl.querySelectorAll("[data-edit-unit]").forEach(btn => {
      btn.addEventListener("click", () => {
        const sid = btn.getAttribute("data-edit-unit");
        if (sid) openEditUnitModal(sid);
      });
    });

    const rangeLabel = `${startIdx + 1}&ndash;${endIdx}`;
    if (showingMeta) showingMeta.innerHTML = `Showing ${rangeLabel} of ${totalFiltered} unit${totalFiltered === 1 ? '' : 's'}`;
    if (pageRangeText) {
      pageRangeText.innerHTML = `Showing <strong>${rangeLabel}</strong> of <strong>${totalFiltered}</strong> registered AC unit${totalFiltered === 1 ? '' : 's'}`;
    }
  }

  // Update Pagination Controls
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

  if (pageNumsWrap) {
    let btnsHtml = "";
    for (let p = 1; p <= totalPages; p++) {
      btnsHtml += `<button type="button" class="acu-page-btn page-num ${p === currentPage ? 'active' : ''}" data-page="${p}" ${p === currentPage ? 'aria-current="page"' : ''}>${p}</button>`;
    }
    pageNumsWrap.innerHTML = btnsHtml;
    pageNumsWrap.querySelectorAll("[data-page]").forEach(btn => {
      btn.addEventListener("click", () => {
        const targetPage = parseInt(btn.getAttribute("data-page"), 10);
        if (targetPage && targetPage !== currentPage) {
          currentPage = targetPage;
          renderGridAndPagination();
        }
      });
    });
  }

  updateSummaryKpis();
}

// Fast in-place telemetry update for a card if already rendered
function updateCardTelemetryInPlace(sensorId) {
  const card = document.getElementById(`acuCard_${sensorId}`);
  if (!card) {
    // If active filter depends on live/offline status, re-evaluate grid
    if (currentFilter === "live" || currentFilter === "offline") {
      renderGridAndPagination();
    }
    updateSummaryKpis();
    return;
  }

  // If filtering by live/offline, re-render grid when online state changes
  if (currentFilter === "live" || currentFilter === "offline") {
    renderGridAndPagination();
    return;
  }

  const unit = getUnitInfo(sensorId);
  const isLive = unit.isOnline;

  card.className = `acu-unit-card ${isLive ? 'is-live' : 'is-offline'} ${unit.isAlert ? 'is-alert' : ''}`;

  const connBadge = document.getElementById(`acuConnBadge_${sensorId}`);
  const connText = document.getElementById(`acuConnText_${sensorId}`);
  if (connBadge && connText) {
    connBadge.className = `acu-conn-badge ${isLive ? 'live' : 'offline'}`;
    connText.textContent = isLive ? "Live" : "Offline";
  }

  const dustValEl = document.getElementById(`acuDustVal_${sensorId}`);
  const dustBadgeEl = document.getElementById(`acuDustBadge_${sensorId}`);
  const pm25ValEl = document.getElementById(`acuPm25Val_${sensorId}`);
  const progressBarEl = document.getElementById(`acuProgressBar_${sensorId}`);
  const lastSyncEl = document.getElementById(`acuLastSync_${sensorId}`);

  let dustBadgeClass = "waiting";
  let dustStatusLabel = "STANDBY";
  if (unit.hasData) {
    if (unit.dustPct >= 80) { dustBadgeClass = "high"; dustStatusLabel = "HIGH"; }
    else if (unit.dustPct >= 40) { dustBadgeClass = "moderate"; dustStatusLabel = "MODERATE"; }
    else { dustBadgeClass = "low"; dustStatusLabel = "LOW"; }
  }

  if (dustValEl) dustValEl.textContent = unit.hasData ? `${unit.dustPct.toFixed(1)}%` : "—%";
  if (dustBadgeEl) {
    dustBadgeEl.className = `dust-badge-pill ${dustBadgeClass}`;
    dustBadgeEl.textContent = dustStatusLabel;
  }
  if (pm25ValEl) pm25ValEl.textContent = unit.hasData ? `${unit.pm25.toFixed(1)} µg/m³` : "— µg/m³";
  if (progressBarEl) progressBarEl.style.width = `${unit.hasData ? Math.min(100, Math.max(0, unit.dustPct)) : 0}%`;
  if (lastSyncEl) lastSyncEl.textContent = unit.hasData ? formatLocalTimestamp(unit.lastTs) : "Awaiting sensor data...";

  if (window.AC3D) {
    const ac3dMode = !isLive ? (unit.hasData ? "offline" : "waiting") : (unit.dustPct >= 80 ? "high" : "online");
    window.AC3D.setState(sensorId, ac3dMode);
    window.AC3D.setPm25(sensorId, unit.hasData ? unit.pm25.toFixed(1) : "0");
  }

  updateSummaryKpis();
}

// ─── 3. FIREBASE REAL-TIME LISTENERS ─────────────────────────────────────────

function parseSensorSnapshot(sensorId, data) {
  if (!data || typeof data !== "object") {
    unitTelemetry[sensorId] = {
      hasData: false,
      isOnline: false,
      dustPct: 0,
      pm25: 0,
      pm1: 0,
      pm10: 0,
      status: "STANDBY",
      isAlert: false,
      highHours: 0,
      lastTs: 0
    };
    return;
  }

  const pm1Raw = data.pm1_0 !== undefined ? Number(data.pm1_0) : 0;
  const pm25Raw = data.pm2_5 !== undefined ? Number(data.pm2_5) : 0;
  const pm10Raw = data.pm10 !== undefined ? Number(data.pm10) : 0;
  const pm1 = Math.max(0, Math.min(500, isNaN(pm1Raw) ? 0 : pm1Raw));
  const pm25 = Math.max(0, Math.min(500, isNaN(pm25Raw) ? 0 : pm25Raw));
  const pm10 = Math.max(0, Math.min(500, isNaN(pm10Raw) ? 0 : pm10Raw));
  const dustPctRaw = data.dust_percentage !== undefined ? Number(data.dust_percentage) : ((pm25 / 500) * 100);
  const dustPct = Math.max(0, Math.min(100, isNaN(dustPctRaw) ? 0 : dustPctRaw));
  const timestamp = data.timestamp || 0;
  const isOnline = isSensorDataFresh(timestamp);

  const highHoursRaw = data.high_condition_hours !== undefined ? Number(data.high_condition_hours) : (dustPct >= 80 ? 1 : 0);
  const lastCleanedAt = data.last_cleaned_at !== undefined ? Number(data.last_cleaned_at) : 0;
  const lastCleanedMs = Math.max(
    lastCleanedAt > 0 ? lastCleanedAt * 1000 : 0,
    latestServiceMs[sensorId] || 0
  );
  const isRecentlyCleaned = lastCleanedMs > 0 && (Date.now() - lastCleanedMs) < (24 * 60 * 60 * 1000);
  const isFivePctUnit = (sensorId === "sensor1" || sensorId === "sensor2");
  const adminThresh = (data.admin_cleaning_threshold !== undefined && !isNaN(Number(data.admin_cleaning_threshold))) ? Number(data.admin_cleaning_threshold) : (isFivePctUnit ? 0.2 : 80);
  const effectiveDust = Number((Number(data.monthly_average_dust) || 0).toFixed(1));
  const isFirebaseAlert = Boolean(data.maintenance_alert) || Boolean(data.monthly_cleaning_recommendation);
  const tsNum = Number(timestamp) || 0;
  const hasValidTelemetry = (tsNum > 1577836800 && tsNum < 100000000000) || (tsNum >= 1577836800000);
  const rawAlert = hasValidTelemetry && (
    isFirebaseAlert ||
    (highHoursRaw >= 24 && dustPct >= 80) ||
    (effectiveDust >= adminThresh)
  );

  let sensorTsMs = 0;
  if (tsNum > 1577836800 && tsNum < 100000000000) {
    sensorTsMs = tsNum * 1000;
  } else if (tsNum >= 1577836800000) {
    sensorTsMs = tsNum;
  }

  // Clear uninitialized legacy flags in Firebase
  if (!hasValidTelemetry && (data.maintenance_alert || data.monthly_cleaning_recommendation)) {
    set(ref(db, `sensors/${sensorId}/maintenance_alert`), false).catch(() => {});
    set(ref(db, `sensors/${sensorId}/monthly_cleaning_recommendation`), false).catch(() => {});
  }

  const latchRes = (hasValidTelemetry && window.AirSenseAlertLatch)
    ? window.AirSenseAlertLatch.evaluate(sensorId, {
        rawTriggered: rawAlert,
        effectiveDust,
        liveDustPct: dustPct,
        lastCleanedMs,
        sensorTimestampMs: sensorTsMs,
        adminThresh
      })
    : { isAlert: rawAlert };
  const isAlert = Boolean(hasValidTelemetry && latchRes.isAlert);

  unitTelemetry[sensorId] = {
    hasData: true,
    isOnline,
    dustPct,
    pm25,
    pm1,
    pm10,
    status: dustPct >= 80 ? "HIGH" : (dustPct >= 40 ? "MODERATE" : "LOW"),
    isAlert,
    highHours: hasValidTelemetry ? highHoursRaw : 0,
    lastTs: timestamp
  };
}

function startFirebaseListeners() {
  const sensorIds = getSensorIds();
  const rawSensorCache = {};

  onValue(ref(db, "maintenance_logs"), (snap) => {
    const logs = snap.val();
    sensorIds.forEach(id => { latestServiceMs[id] = 0; });
    if (logs && typeof logs === "object") {
      Object.values(logs).forEach(log => {
        if (!log || !log.sensor_id) return;
        const sid = log.sensor_id;
        let tsMs = 0;
        if (log.timestamp) {
          const n = Number(log.timestamp);
          tsMs = (n > 0 && n < 100000000000) ? n * 1000 : n;
        }
        if (tsMs > (latestServiceMs[sid] || 0)) latestServiceMs[sid] = tsMs;
      });
    }
    sensorIds.forEach(id => {
      if (id in rawSensorCache) {
        parseSensorSnapshot(id, rawSensorCache[id]);
        updateCardTelemetryInPlace(id);
      }
    });
  }, () => {});

  sensorIds.forEach(sensorId => {
    onValue(ref(db, `sensors/${sensorId}`), (snapshot) => {
      const val = snapshot.exists() ? snapshot.val() : null;
      rawSensorCache[sensorId] = val;
      if (val) {
        try {
          localStorage.setItem(`airsense_cache_live_${sensorId}`, JSON.stringify(val));
        } catch (_) {}
      }
      parseSensorSnapshot(sensorId, val);
      updateCardTelemetryInPlace(sensorId);
    }, () => {
      parseSensorSnapshot(sensorId, null);
      updateCardTelemetryInPlace(sensorId);
    });
  });

  window.addEventListener("airsense:alert-acknowledged", () => {
    sensorIds.forEach(id => {
      if (id in rawSensorCache) {
        parseSensorSnapshot(id, rawSensorCache[id]);
        updateCardTelemetryInPlace(id);
      }
    });
  });

  // Periodic liveness check every 5s
  setInterval(() => {
    sensorIds.forEach(sensorId => {
      const t = unitTelemetry[sensorId];
      if (!t || !t.hasData) return;
      const fresh = isSensorDataFresh(t.lastTs);
      if (t.isOnline !== fresh) {
        t.isOnline = fresh;
        updateCardTelemetryInPlace(sensorId);
      }
    });
  }, 5000);
}

// ─── 4. UI EVENT BINDINGS ────────────────────────────────────────────────────

function bindControls() {
  const searchInput = document.getElementById("acuSearchInput");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      searchQuery = searchInput.value.trim();
      currentPage = 1;
      renderGridAndPagination();
    });
  }

  document.querySelectorAll(".acu-filter-pill").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".acu-filter-pill").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentFilter = btn.getAttribute("data-filter") || "all";
      currentPage = 1;
      renderGridAndPagination();
    });
  });

  const resetBtn = document.getElementById("acuResetFilterBtn");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      currentFilter = "all";
      searchQuery = "";
      currentPage = 1;
      if (searchInput) searchInput.value = "";
      document.querySelectorAll(".acu-filter-pill").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-filter") === "all");
      });
      renderGridAndPagination();
    });
  }

  const perPageSelect = document.getElementById("acuPerPageSelect");
  if (perPageSelect) {
    perPageSelect.addEventListener("change", () => {
      itemsPerPage = parseInt(perPageSelect.value, 10) || 6;
      currentPage = 1;
      renderGridAndPagination();
    });
  }

  const prevBtn = document.getElementById("acuPrevPageBtn");
  const nextBtn = document.getElementById("acuNextPageBtn");
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      if (currentPage > 1) {
        currentPage--;
        renderGridAndPagination();
      }
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      const totalPages = Math.max(1, Math.ceil(getFilteredUnits().length / itemsPerPage));
      if (currentPage < totalPages) {
        currentPage++;
        renderGridAndPagination();
      }
    });
  }

  // Listen for updates from the Edit Unit Modal
  window.addEventListener("airsense:unit-updated", (e) => {
    const detail = (e && e.detail) || {};
    const sid = detail.sensorId;
    if (sid) {
      // Update hardware type badge & labels in-place or re-render if filtered by type
      const typeBadge = document.getElementById(`acuTypeBadge_${sid}`);
      if (typeBadge && detail.acType) {
        typeBadge.className = `acu-spec-pill hw-type ${detail.acType}`;
        typeBadge.innerHTML = `${getHardwareTypeIcon(detail.acType)}<span data-room-type="${sid}">${formatAcTypeLabel(detail.acType)}</span>`;
      }
    }
    if (currentFilter === "split" || currentFilter === "window" || searchQuery) {
      renderGridAndPagination();
    } else {
      updateSummaryKpis();
    }
  });
}

// ─── 5. BOOT ─────────────────────────────────────────────────────────────────

function boot() {
  getSensorIds().forEach(id => parseSensorSnapshot(id, null));
  bindControls();
  renderGridAndPagination();

  signInAnonymously(auth).catch(() => {});
  startFirebaseListeners();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}

