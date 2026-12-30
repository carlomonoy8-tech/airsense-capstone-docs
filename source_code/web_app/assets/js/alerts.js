/**
 * ==============================================================================
 * AirSense - Alerts Engine (alerts.js)
 * ==============================================================================
 * Listens to all 4 office rooms in Firebase Realtime Database and generates
 * maintenance recommendation cards ONLY when maintenance_alert == true (persistent high dust).
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyCBHaLqf5MqXBCJPsU1BJwqM6P2mi6AU-w",
  authDomain: "airsense-ba372.firebaseapp.com",
  databaseURL: "https://airsense-ba372-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "airsense-ba372",
  storageBucket: "airsense-ba372.firebasestorage.app",
  messagingSenderId: "409387199979",
  appId: "1:409387199979:web:8efa7cbb7c631f6a84bdae"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const roomsConfig = window.ROOMS_CONFIG || {
  sensor1: { name: "Room 1", label: "Office AC Unit 1" },
  sensor2: { name: "Room 2", label: "Office AC Unit 2" },
  sensor3: { name: "Room 3", label: "Office AC Unit 3" }
};

const alertsState = {};

// Latest maintenance service timestamp (ms) per sensor — populated from /maintenance_logs/
const alertsLatestServiceMs = {};

const alertsParams = new URLSearchParams(window.location.search);
const alertsSensor = alertsParams.get("sensor_id") || alertsParams.get("sensorId") || alertsParams.get("sensor") || "";
const hasAlertsFilter = Boolean(alertsSensor && roomsConfig[alertsSensor]);

function applyAlertsUnitBanner() {
  if (!hasAlertsFilter) return;
  const info = roomsConfig[alertsSensor];
  const banner = document.getElementById("alertsUnitBanner");
  const title = document.getElementById("alertsUnitTitle");
  const desc = document.getElementById("alertsUnitDesc");
  if (banner) banner.classList.remove("hidden");
  if (title) title.textContent = `${info.name} Alert Records`;
  if (desc) desc.innerHTML = `Showing alert records filtered to <strong>${info.name} (${info.label})</strong>. Only this unit's maintenance recommendation and status row are highlighted below.`;
}

// Telemetry arrives every 60 seconds. A node is offline if no update for > 150s (2.5 mins).
const SENSOR_OFFLINE_THRESHOLD_SEC = 150;
const alertsLastDataReceivedAt = {};

function isSensorDataFresh(rawTs, sensorId) {
  if (sensorId && alertsLastDataReceivedAt[sensorId] && (Date.now() - alertsLastDataReceivedAt[sensorId]) <= SENSOR_OFFLINE_THRESHOLD_SEC * 1000) {
    return true;
  }
  if (!rawTs && rawTs !== 0) return false;
  const num = Number(rawTs);
  if (isNaN(num) || num <= 0) return false;
  const tsMs = (num > 1500000000 && num < 9999999999) ? num * 1000 : num;
  const ageSec = (Date.now() - tsMs) / 1000;
  return ageSec >= -30 && ageSec <= SENSOR_OFFLINE_THRESHOLD_SEC;
}

function formatLocalTimestamp(rawTs) {
  if (!rawTs && rawTs !== 0) return "--";
  const num = Number(rawTs);
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (!isNaN(dateObj.getTime())) {
    return dateObj.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) +
      " · " +
      dateObj.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
  }
  return String(rawTs);
}

function updateAlertsKPIs(activeCount, totalCount) {
  const kpiActive = document.getElementById("kpiActiveAlerts");
  const kpiActiveSub = document.getElementById("kpiActiveAlertsSub");
  const kpiMonitored = document.getElementById("kpiMonitoredUnits");
  const kpiNormal = document.getElementById("kpiNormalUnits");

  if (kpiActive) kpiActive.textContent = activeCount;
  if (kpiActiveSub) {
    if (activeCount === 0) {
      kpiActiveSub.textContent = "All units optimal";
      kpiActiveSub.style.color = "#059669";
    } else if (activeCount === 1) {
      kpiActiveSub.textContent = "1 unit requires inspection";
      kpiActiveSub.style.color = "#dc2626";
    } else {
      kpiActiveSub.textContent = `${activeCount} units require inspection`;
      kpiActiveSub.style.color = "#dc2626";
    }
  }
  if (kpiMonitored) kpiMonitored.textContent = totalCount;
  if (kpiNormal) kpiNormal.textContent = Math.max(0, totalCount - activeCount);
}

function renderAlertsFeed() {
  const loadingEl = document.getElementById("alertsLoading");
  const noAlertsBox = document.getElementById("noAlertsBox");
  const gridEl = document.getElementById("alertCardsGrid");
  const badgeCountEl = document.getElementById("alertsCountBadge");

  if (loadingEl) loadingEl.classList.add("hidden");

  const sensorIds = Object.keys(roomsConfig);
  const feedIds = hasAlertsFilter ? [alertsSensor] : sensorIds;
  const activeAlerts = [];

  feedIds.forEach(id => {
    const data = alertsState[id];
    if (!data) return;

    // HARD GUARD: Sensor must have transmitted valid hardware telemetry (timestamp >= 2020)
    const tsNum = Number(data.timestamp) || 0;
    const hasValidTs = (tsNum > 1577836800 && tsNum < 100000000000) || (tsNum >= 1577836800000) || Boolean(alertsLastDataReceivedAt[id]);
    if (!hasValidTs) return;

    // Active if flagged by maintenanceAlert OR highHours >= 24 (stays visible even if sensor pauses/offline until recorded or OK clicked)
    if (data.maintenanceAlert || data.highHours >= 24) {
      activeAlerts.push({
        sensorId: id,
        name: roomsConfig[id]?.name || id,
        label: roomsConfig[id]?.label || "",
        isOnline: Boolean(data.isOnline),
        dustPct: (data.effectiveDust !== undefined && data.effectiveDust >= (data.threshold || 0.2)) ? data.effectiveDust : (data.alertDust !== undefined ? data.alertDust : data.dustPct),
        liveDustPct: data.dustPct,
        threshold: data.threshold !== undefined ? data.threshold : ((id === "sensor1" || id === "sensor2") ? 0.2 : 80.0),
        highHours: data.highHours,
        is24hAlert: Boolean(data.is24hAlert || data.highHours >= 24),
        isMonthlyAlert: Boolean(data.isMonthlyAlert),
        timestamp: data.timestamp
      });
    }
  });

  // Update Top KPIs
  updateAlertsKPIs(activeAlerts.length, sensorIds.length);

  if (badgeCountEl) {
    if (activeAlerts.length > 0) {
      badgeCountEl.className = "alerts-count-pill has-alerts";
      badgeCountEl.textContent = `🔴 ${activeAlerts.length} ACTIVE RECOMMENDATION${activeAlerts.length > 1 ? "S" : ""}`;
    } else {
      badgeCountEl.className = "alerts-count-pill clean";
      badgeCountEl.textContent = "● 0 ACTIVE RECOMMENDATIONS";
    }
  }

  if (activeAlerts.length === 0) {
    if (noAlertsBox) noAlertsBox.classList.remove("hidden");
    if (gridEl) gridEl.innerHTML = "";
    return;
  }

  if (noAlertsBox) noAlertsBox.classList.add("hidden");
  if (!gridEl) return;

  gridEl.innerHTML = activeAlerts.map(a => {
    const isPersistent24h = a.highHours >= 24;
    const isCritical = isPersistent24h;
    const themeClass = isCritical ? "theme-danger" : "theme-amber";
    const pillClass = isCritical ? "pill-danger" : "pill-amber";
    const pillDotClass = isCritical ? "danger" : "amber";
    const pillLabel = isCritical ? "CRITICAL: PERSISTENT HIGH DUST (24h)" : "MAINTENANCE CLEANING RECOMMENDATION";
    const subCaption = isCritical ? `${a.highHours} / 24 hrs persistent` : `Accumulated (Limit: ${a.threshold}%)`;

    let headlineText = "";
    let descText = "";

    if (isCritical) {
      headlineText = "24-Hour Continuous High Dust Condition Detected";
      descText = `The sensor node logged ${a.highHours} consecutive hours with dust levels elevated above the reference threshold. Physical AC filter cleaning and inspection is strongly recommended to protect cooling coils and restore airflow.`;
    } else {
      headlineText = `Maintenance Cleaning Recommended (${a.threshold}% Threshold Exceeded)`;
      descText = `Filter dust accumulation reached ${a.dustPct.toFixed(1)}% (threshold limit: ${a.threshold}%), triggering proactive cleaning recommendations. Filter mesh cleaning is recommended before particulate buildup impairs cooling performance.`;
    }

    return `
      <div class="active-alert-card ${themeClass}">
        <div class="alert-card-top">
          <div class="alert-card-header-left">
            <span class="alert-type-pill ${pillClass}">
              <span class="pulse-ring-dot ${pillDotClass}"></span>
              ${pillLabel}
            </span>
            ${!a.isOnline ? `
            <span class="alert-type-pill" style="background:#f8fafc; color:#64748b; border: 1px solid #cbd5e1; margin-top: 4px;">
              <span class="pulse-ring-dot" style="background:#94a3b8; animation:none;"></span>
              SENSOR OFFLINE
            </span>` : ''}
            <h3 class="alert-room-title">${a.name}</h3>
            <span class="alert-room-sub">
              ${a.label} &middot; <code class="alert-sensor-code">${a.sensorId}</code>
            </span>
          </div>
          <div class="alert-dust-badge-wrap ${themeClass}">
            <span class="dust-num-huge">${a.dustPct.toFixed(1)}%</span>
            <span class="dust-sub-caption">${subCaption}</span>
            <div class="dust-mini-gauge-track">
              <div class="dust-mini-gauge-fill" style="width: ${Math.min(100, Math.max(8, a.dustPct))}%"></div>
            </div>
          </div>
        </div>
        <div class="alert-card-body">
          <div class="alert-callout-box">
            <div class="alert-callout-icon">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                <line x1="12" y1="9" x2="12" y2="13"></line>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
            </div>
            <div class="alert-callout-text-wrap">
              <div class="alert-msg-headline">${headlineText}</div>
              <p class="alert-msg-desc">${descText}</p>
            </div>
          </div>

          <div class="alert-chips-row">
            <div class="alert-chip">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
              <span>Accumulated Load: <strong>${a.dustPct.toFixed(1)}%</strong></span>
            </div>
            <div class="alert-chip">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
              <span>Threshold Limit: <strong>${a.threshold}%</strong></span>
            </div>
            <div class="alert-chip">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              <span>Live Air: <strong>${a.liveDustPct.toFixed(1)}%</strong></span>
            </div>
            <div class="alert-chip">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"></rect><line x1="6" y1="14" x2="18" y2="14"></line></svg>
              <span>Node: <strong>${a.sensorId}</strong></span>
            </div>
            <div class="alert-chip">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
              <span>Detected: <strong>${formatLocalTimestamp(a.timestamp)}</strong></span>
            </div>
          </div>
        </div>
        <div class="alert-card-footer">
          <a href="maintenance.html?sensor_id=${encodeURIComponent(a.sensorId)}" class="btn-alert-action">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
            <span>Record Servicing / Clear Alert</span>
          </a>
          <a href="room.html?sensor_id=${encodeURIComponent(a.sensorId)}" class="btn-alert-secondary">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="6" width="20" height="12" rx="2"></rect>
              <line x1="6" y1="14" x2="18" y2="14"></line>
              <line x1="17" y1="10" x2="17.01" y2="10"></line>
            </svg>
            <span>View Room Telemetry</span>
          </a>
          ${a.isAcked ? `
          <button type="button" class="btn-alert-secondary" style="background:#f0fdf4; color:#166534; border-color:#86efac; cursor:default; font-weight:700;">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span>✓ Acknowledged</span>
          </button>
          ` : `
          <button type="button" class="btn-alert-secondary" data-ack-sensor="${a.sensorId}" data-ack-dust="${a.dustPct.toFixed(1)}" style="background:#ecfdf5; color:#047857; border-color:#6ee7b7; cursor:pointer; font-weight:700;">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span>OK</span>
          </button>
          `}
        </div>
      </div>
    `;
  }).join("");

  gridEl.querySelectorAll("[data-ack-sensor]").forEach(btn => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-ack-sensor");
      const dVal = parseFloat(btn.getAttribute("data-ack-dust")) || 0;
      if (sid && window.AirSenseAlertLatch) {
        window.AirSenseAlertLatch.acknowledge(sid, dVal);
      }
      if (alertsState[sid]) {
        alertsState[sid].isAcked = true;
      }
      if (sid && latestAlertsSensorData[sid]) {
        updateTableRow(sid, latestAlertsSensorData[sid]);
      }
      renderAlertsFeed();
    });
  });
}

function updateTableRow(sensorId, data) {
  const roomNameEl = document.getElementById(`tblRoomName_${sensorId}`);
  const roomSubEl = document.getElementById(`tblRoomSub_${sensorId}`);
  const connBadge = document.getElementById(`connBadge_${sensorId}`);
  const tblDust = document.getElementById(`tblDust_${sensorId}`);
  const tblHours = document.getElementById(`tblHours_${sensorId}`);
  const tblAlert = document.getElementById(`tblAlert_${sensorId}`);

  const cfg = roomsConfig[sensorId] || {};
  if (roomNameEl && cfg.name) roomNameEl.textContent = cfg.name;
  if (roomSubEl && cfg.label) roomSubEl.textContent = `(${cfg.label})`;

  if (!data || typeof data !== "object") {
    alertsState[sensorId] = { isOnline: false, dustPct: 0, maintenanceAlert: false, is24hAlert: false, isMonthlyAlert: false, highHours: 0, timestamp: 0 };
    if (connBadge) {
      connBadge.className = "connection-indicator-pill waiting";
      connBadge.innerHTML = '<span class="conn-dot"></span> Waiting';
    }
    if (tblDust) tblDust.textContent = "--";
    if (tblHours) tblHours.textContent = "0 / 24 hrs";
    if (tblAlert) tblAlert.innerHTML = '<span class="alert-status-pill pill-success"><span class="alert-status-dot dot-green"></span> Normal Operating</span>';
    return;
  }

  const pm25Raw = data.pm2_5 !== undefined ? Number(data.pm2_5) : 0;
  const pm25 = Math.max(0, Math.min(500, isNaN(pm25Raw) ? 0 : pm25Raw));
  const dustPctRaw = data.dust_percentage !== undefined ? Number(data.dust_percentage) : ((pm25 / 500) * 100);
  const dustPct = Math.max(0, Math.min(100, isNaN(dustPctRaw) ? 0 : dustPctRaw));
  const timestamp = data.timestamp || 0;
  const lastCleanedAt = data.last_cleaned_at !== undefined ? Number(data.last_cleaned_at) : 0;

  // Only show maintenance alert when genuinely needed:
  // 1. Not serviced within the last 24 hours, AND
  // 2. Persistent high condition (highHours >= 24 && dust >= 80%) OR elevated monthly condition (dust >= 40%)
  const lastCleanedMs = Math.max(
    lastCleanedAt > 0 ? lastCleanedAt * 1000 : 0,
    alertsLatestServiceMs[sensorId] || 0
  );
  const msSinceClean = lastCleanedMs > 0 ? (Date.now() - lastCleanedMs) : Infinity;
  const isRecentlyCleaned = lastCleanedMs > 0 && msSinceClean < (24 * 60 * 60 * 1000);
  const isFivePctUnit = (sensorId === "sensor1" || sensorId === "sensor2");
  const rawThresh = Number(data.admin_cleaning_threshold);
  const minAlertDust = (!isNaN(rawThresh) && rawThresh > 0) ? rawThresh : (isFivePctUnit ? 0.2 : 80.0);
  const effectiveDust = Number((Number(data.monthly_average_dust) || 0).toFixed(1));
  const maintenanceAlertRaw = Boolean(data.maintenance_alert);
  const isFirebaseAlert = maintenanceAlertRaw || Boolean(data.monthly_cleaning_recommendation);
  const rawHighHours = data.high_condition_hours !== undefined ? Number(data.high_condition_hours) : (dustPct >= 80 ? 1 : 0);
  const is24hAlert = (rawHighHours >= 24 && dustPct >= 80);
  const rawMonthlyAlert = (effectiveDust >= minAlertDust);
  const highHours = rawHighHours;

  const tsNum = Number(timestamp) || 0;
  const hasValidTelemetry = (tsNum > 1577836800 && tsNum < 100000000000) || (tsNum >= 1577836800000) || Boolean(alertsLastDataReceivedAt[sensorId]);
  const rawTriggered = hasValidTelemetry && (isFirebaseAlert || is24hAlert || rawMonthlyAlert);

  let sensorTsMs = 0;
  if (tsNum > 1577836800 && tsNum < 100000000000) {
    sensorTsMs = tsNum * 1000;
  } else if (tsNum >= 1577836800000) {
    sensorTsMs = tsNum;
  } else if (alertsLastDataReceivedAt[sensorId]) {
    sensorTsMs = alertsLastDataReceivedAt[sensorId];
  }

  // Auto-heal: If node has never transmitted valid hardware telemetry, automatically clear legacy Firebase alert flags
  if (!hasValidTelemetry && (data.maintenance_alert || data.monthly_cleaning_recommendation)) {
    set(ref(db, `sensors/${sensorId}/maintenance_alert`), false).catch(() => {});
    set(ref(db, `sensors/${sensorId}/monthly_cleaning_recommendation`), false).catch(() => {});
  }

  const latchRes = (hasValidTelemetry && window.AirSenseAlertLatch)
    ? window.AirSenseAlertLatch.evaluate(sensorId, {
      rawTriggered,
      effectiveDust,
      liveDustPct: dustPct,
      lastCleanedMs,
      sensorTimestampMs: sensorTsMs,
      adminThresh: minAlertDust,
      highHours
    })
    : { isAlert: rawTriggered, alertDust: effectiveDust };

  const maintenanceAlert = Boolean(hasValidTelemetry && latchRes.isAlert);
  const isMonthlyAlert = maintenanceAlert && !is24hAlert;
  const alertDust = (latchRes.alertDust !== undefined && latchRes.isAlert) ? latchRes.alertDust : effectiveDust;

  const isOnline = isSensorDataFresh(timestamp, sensorId);

  alertsState[sensorId] = { isOnline, dustPct, effectiveDust, alertDust, threshold: minAlertDust, maintenanceAlert, is24hAlert, isMonthlyAlert, highHours: hasValidTelemetry ? highHours : 0, timestamp };

  if (connBadge) {
    connBadge.className = `connection-indicator-pill ${isOnline ? "online" : "offline"}`;
    connBadge.innerHTML = `<span class="conn-dot"></span> ${isOnline ? "Sensor Online" : "Sensor Offline"}`;
  }

  if (tblDust) {
    const isCrit = dustPct >= 80;
    const isWarn = dustPct >= 40 && dustPct < 80;
    const color = isCrit ? "#dc2626" : (isWarn ? "#ea580c" : "#059669");
    const barClass = isCrit ? "crit" : (isWarn ? "warn" : "");
    tblDust.innerHTML = `
      <div class="tbl-dust-wrap">
        <span class="tbl-dust-pct" style="color: ${color};">${hasValidTelemetry ? dustPct.toFixed(1) + "%" : "--"}</span>
        <div class="tbl-dust-bar-track">
          <div class="tbl-dust-bar-fill ${barClass}" style="width: ${hasValidTelemetry ? Math.min(100, Math.max(6, dustPct)) : 0}%"></div>
        </div>
        <span style="font-size: 11px; color: #64748b; margin-top: 3px; display: block;">Accum: <strong>${hasValidTelemetry ? effectiveDust.toFixed(1) + "%" : "--"}</strong> / ${minAlertDust}%</span>
      </div>
    `;
  }

  if (tblHours) {
    const isOver = highHours >= 24;
    tblHours.innerHTML = `<span style="font-weight: 700; color: ${isOver ? '#dc2626' : '#0f172a'};">${hasValidTelemetry ? highHours : 0}</span> <span style="color: #64748b; font-size: 11.5px;">/ 24 hrs</span>`;
  }

  if (tblAlert) {
    if (!hasValidTelemetry) {
      tblAlert.innerHTML = '<span class="alert-status-pill pill-waiting" style="background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1;"><span class="alert-status-dot dot-gray" style="background:#94a3b8;"></span> Standby / Uninitialized</span>';
    } else if (highHours >= 24) {
      tblAlert.innerHTML = '<span class="alert-status-pill pill-danger"><span class="alert-status-dot dot-red"></span> Action Required (24h)</span>';
    } else if (maintenanceAlert) {
      tblAlert.innerHTML = '<span class="alert-status-pill pill-amber"><span class="alert-status-dot dot-amber"></span> Cleaning Recommended</span>';
    } else {
      tblAlert.innerHTML = '<span class="alert-status-pill pill-success"><span class="alert-status-dot dot-green"></span> Normal Operating</span>';
    }
  }
}

function setupAlertsListeners() {
  const sensorIds = Object.keys(roomsConfig);
  const latestAlertsSensorData = {};

  // Listen to /maintenance_logs/ so we can suppress stale alert flags for cleaned units
  const maintLogsRef = ref(db, "maintenance_logs");
  onValue(maintLogsRef, (snap) => {
    const data = snap.val();
    sensorIds.forEach(id => { alertsLatestServiceMs[id] = 0; });
    if (data && typeof data === "object") {
      Object.values(data).forEach(log => {
        if (!log || !log.sensor_id) return;
        const sid = log.sensor_id;
        if (!(sid in alertsLatestServiceMs)) return;
        let logTsMs = 0;
        if (log.timestamp) {
          const n = Number(log.timestamp);
          logTsMs = (n > 0 && n < 100000000000) ? n * 1000 : n;
        }
        if (!logTsMs && log.service_date) {
          const endOfDay = new Date(log.service_date + "T23:59:59").getTime();
          if (!isNaN(endOfDay)) logTsMs = Math.min(Date.now(), endOfDay);
        }
        if (logTsMs > (alertsLatestServiceMs[sid] || 0)) alertsLatestServiceMs[sid] = logTsMs;
      });
    }
    sensorIds.forEach(id => {
      if (id in latestAlertsSensorData) {
        updateTableRow(id, latestAlertsSensorData[id]);
      }
    });
    renderAlertsFeed();
  }, (err) => console.warn("alerts: maintenance_logs listener error:", err));

  const alertsInitialLoaded = {};
  const alertsPrevSensorTs = {};

  sensorIds.forEach(id => {
    const sRef = ref(db, `sensors/${id}`);
    onValue(sRef, (snap) => {
      if (snap.exists()) {
        const val = snap.val();
        const incomingTs = val ? val.timestamp : 0;
        if (alertsInitialLoaded[id] && incomingTs && incomingTs !== alertsPrevSensorTs[id]) {
          alertsLastDataReceivedAt[id] = Date.now();
        }
        alertsInitialLoaded[id] = true;
        alertsPrevSensorTs[id] = incomingTs;
        latestAlertsSensorData[id] = val;
        updateTableRow(id, val);
      } else {
        latestAlertsSensorData[id] = null;
        updateTableRow(id, null);
      }
      renderAlertsFeed();
    }, (err) => {
      console.warn(`Error on alerts listener for ${id}:`, err);
      updateTableRow(id, null);
      renderAlertsFeed();
    });
  });

  startAlertsLivenessMonitor();

  window.addEventListener("airsense:alert-acknowledged", () => {
    sensorIds.forEach(id => {
      if (id in latestAlertsSensorData) {
        updateTableRow(id, latestAlertsSensorData[id]);
      }
    });
    renderAlertsFeed();
  });
}

let alertsLivenessTimer = null;
function startAlertsLivenessMonitor() {
  if (alertsLivenessTimer) return;
  alertsLivenessTimer = setInterval(() => {
    let changed = false;
    Object.keys(roomsConfig).forEach(id => {
      const s = alertsState[id];
      if (!s || !s.timestamp) return;
      const fresh = isSensorDataFresh(s.timestamp, id);
      if (s.isOnline !== fresh) {
        s.isOnline = fresh;
        changed = true;
        const connBadge = document.getElementById(`connBadge_${id}`);
        if (connBadge) {
          connBadge.className = `connection-indicator-pill ${fresh ? "online" : "offline"}`;
          connBadge.innerHTML = `<span class="conn-dot"></span> ${fresh ? "Sensor Online" : "Sensor Offline"}`;
        }
      }
    });
    if (changed) {
      renderAlertsFeed();
    }
  }, 5000);
}

function bootAlerts() {
  applyAlertsUnitBanner();
  const sel = document.getElementById("sensorSelect");
  if (sel && hasAlertsFilter) { try { sel.value = alertsSensor; } catch (e) { } }
  onAuthStateChanged(auth, (user) => {
    if (user) setupAlertsListeners();
  });
  signInAnonymously(auth).catch((err) => {
    console.error("Auth error in alerts.js:", err);
    setupAlertsListeners();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootAlerts);
} else {
  bootAlerts();
}
