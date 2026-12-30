/**
 * ==============================================================================
 * AirSense - 4-Room Office Real-Time Monitoring Engine (dashboard.js)
 * ==============================================================================
 * Concurrently monitors Room 1 (sensor1), Room 2 (sensor2), and Room 3 (sensor3)
 *
 * Implements:
 * - Dust Condition % (PM2.5 / 500 * 100)
 * - Status: LOW (0-39.9%), MODERATE (40-79.9%), HIGH (80-100%)
 * - Persistent High Condition Hours (high_condition_hours / 24 hrs)
 * - Maintenance Alert: Strictly follows Firebase maintenance_alert (no instant spikes)
 * - Clear Alert Hierarchy: Normal, Monitor, High Condition, Maintenance Recommended
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, set, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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

// Rooms Configuration
const roomsConfig = window.ROOMS_CONFIG || {
  sensor1: { name: "Room 1", label: "Office AC Unit 1" },
  sensor2: { name: "Room 2", label: "Office AC Unit 2" },
  sensor3: { name: "Room 3", label: "Office AC Unit 3" }
};

// Internal State per room
const roomsState = {
  sensor1: { isConnected: false, isOnline: false, dustPct: 0, pm25: 0, pm1: 0, pm10: 0, status: "WAITING", isAlert: false, highHours: 0, lastTs: 0, lastCleanedAt: 0 },
  sensor2: { isConnected: false, isOnline: false, dustPct: 0, pm25: 0, pm1: 0, pm10: 0, status: "WAITING", isAlert: false, highHours: 0, lastTs: 0, lastCleanedAt: 0 },
  sensor3: { isConnected: false, isOnline: false, dustPct: 0, pm25: 0, pm1: 0, pm10: 0, status: "WAITING", isAlert: false, highHours: 0, lastTs: 0, lastCleanedAt: 0 },
};

// Telemetry arrives every 60 seconds. A node is offline if no update for > 150s (2.5 mins).
const SENSOR_OFFLINE_THRESHOLD_SEC = 150;

// Latest maintenance service timestamp (ms) per sensor — populated from /maintenance_logs/
// Used to suppress stale alert flags after a cleaning has been recorded
const latestServiceMs = { sensor1: 0, sensor2: 0, sensor3: 0 };
const latestSensorData = {};
const lastDataReceivedAt = {};
const initialSnapshotLoaded = {};
const prevSensorTimestamp = {};

function isSensorDataFresh(rawTs, sensorId) {
  if (sensorId && lastDataReceivedAt[sensorId] && (Date.now() - lastDataReceivedAt[sensorId]) <= SENSOR_OFFLINE_THRESHOLD_SEC * 1000) {
    return true;
  }
  if (!rawTs && rawTs !== 0) return false;
  const num = Number(rawTs);
  if (isNaN(num) || num <= 0) return false;
  const tsMs = (num > 1500000000 && num < 9999999999) ? num * 1000 : num;
  const ageSec = (Date.now() - tsMs) / 1000;
  return ageSec >= -30 && ageSec <= SENSOR_OFFLINE_THRESHOLD_SEC;
}

// -----------------------------------------------------------------------------
// Format Local Timestamp Helper (Philippine Standard Time)
// Example: "October 2, 2024 · 4:45 PM"
// -----------------------------------------------------------------------------
function formatLocalTimestamp(rawTs, sensorId) {
  let num = Number(rawTs) || 0;
  if (num < 1500000000) {
    num = (sensorId && lastDataReceivedAt[sensorId]) ? lastDataReceivedAt[sensorId] : 0;
  }
  if (!num) return "Waiting for sensor data...";
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (!isNaN(dateObj.getTime())) {
    return dateObj.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) +
      " · " +
      dateObj.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  }
  return "Waiting for sensor data...";
}

// -----------------------------------------------------------------------------
// Status Classification Helper (Exact Capstone Wording)
// -----------------------------------------------------------------------------
function getStatusInfo(dustPct, explicitStatus, maintenanceAlert, highHours) {
  const pct = Number(dustPct) || 0;
  let status = explicitStatus ? String(explicitStatus).toUpperCase() : "";
  if (!status || status === "UNDEFINED") {
    if (pct >= 80) status = "HIGH";
    else if (pct >= 40) status = "MODERATE";
    else status = "LOW";
  }

  let actionText = "Normal monitoring";
  let badgeClass = "low";
  let recommendationText = "Normal monitoring. No maintenance inspection is currently recommended.";
  let alertBadgeClass = "ok";
  let alertBadgeText = "99% NO MAINTENANCE ALERT";

  if (status === "HIGH" || pct >= 80) {
    status = "HIGH";
    badgeClass = "high";
    actionText = "High dust condition detected";
  } else if (status === "MODERATE" || pct >= 40) {
    status = "MODERATE";
    badgeClass = "moderate";
    actionText = "Continue monitoring";
  } else {
    status = "LOW";
    badgeClass = "low";
    actionText = "Normal monitoring";
  }

  if (maintenanceAlert || highHours >= 24) {
    alertBadgeClass = "warn";
    alertBadgeText = "MAINTENANCE RECOMMENDED";
    recommendationText = "Persistent high dust condition detected. Inspect the AC filter and evaluate whether cleaning is necessary.";
  } else if (status === "HIGH" || pct >= 80) {
    alertBadgeClass = "ok";
    alertBadgeText = "99% NO MAINTENANCE ALERT";
    recommendationText = "High dust condition detected. Continue monitoring persistent conditions.";
  } else if (status === "MODERATE" || pct >= 40) {
    alertBadgeClass = "ok";
    alertBadgeText = "99% NO MAINTENANCE ALERT";
    recommendationText = "Elevated dust condition. Continue monitoring.";
  } else {
    alertBadgeClass = "ok";
    alertBadgeText = "99% NO MAINTENANCE ALERT";
    recommendationText = "Normal monitoring. No maintenance inspection is currently recommended.";
  }

  // Hours subtext
  let hoursSubtext = "No persistent high condition detected.";
  if (highHours >= 24 || maintenanceAlert) {
    hoursSubtext = "Persistent high condition reached. Maintenance inspection recommended.";
  } else if (highHours > 0) {
    hoursSubtext = "High condition is being monitored.";
  }

  return { status, actionText, badgeClass, pct, recommendationText, alertBadgeClass, alertBadgeText, hoursSubtext };
}

// -----------------------------------------------------------------------------
// Update Office-Wide Summary Metrics
// -----------------------------------------------------------------------------
function updateOfficeSummary() {
  const sensorIds = Object.keys(roomsConfig);
  const total = sensorIds.length;

  let onlineCount = 0;
  let waitingCount = 0;
  let alertList = [];

  sensorIds.forEach(id => {
    const s = roomsState[id];
    if (s.isOnline) {
      onlineCount++;
    } else {
      waitingCount++;
    }

    // Alert strictly based on Firebase maintenance_alert === true or threshold reached
    if (s.isAlert) {
      alertList.push({
        id,
        name: roomsConfig[id]?.name || id,
        dust: (s.effectiveDust !== undefined && s.effectiveDust >= (s.adminThresh || 0.2)) ? s.effectiveDust.toFixed(1) : ((s.alertDust !== undefined ? s.alertDust : s.dustPct).toFixed(1)),
        hours: s.highHours,
        showBanner: s.showBanner !== false,
        isAcked: Boolean(s.isAcked)
      });
    }
  });

  // Top Summary Numbers
  const statTotal = document.getElementById("statTotalRooms");
  const statOnline = document.getElementById("statOnlineRooms");
  const statWaiting = document.getElementById("statWaitingRooms");
  const statAttention = document.getElementById("statAttentionRooms");

  if (statTotal) statTotal.textContent = total;
  if (statOnline) statOnline.textContent = onlineCount;
  if (statWaiting) statWaiting.textContent = waitingCount === total ? "—" : (waitingCount > 0 ? waitingCount : "—");
  if (statAttention) statAttention.textContent = alertList.length > 0 ? alertList.length : "—";

  // Global Header Live Pill
  const headerStatusDot = document.getElementById("headerStatusDot");
  const headerStatusText = document.getElementById("headerStatusText");
  if (headerStatusDot && headerStatusText) {
    if (onlineCount > 0) {
      headerStatusDot.style.background = "#10b981";
      headerStatusText.textContent = `${onlineCount} SENSOR${onlineCount > 1 ? "S" : ""} LIVE`;
    } else {
      headerStatusDot.style.background = "#10b981";
      headerStatusText.textContent = "WAITING";
    }
  }

  // Office Alert Banner (Only appears when maintenance_alert == true and banner not dismissed)
  const banner = document.getElementById("officeAlertBanner");
  const bannerMsg = document.getElementById("officeAlertMsg");
  const navAlertBadge = document.getElementById("navAlertBadge");

  if (navAlertBadge) {
    if (alertList.length > 0) {
      navAlertBadge.textContent = alertList.length;
      navAlertBadge.classList.remove("hidden");
    } else {
      navAlertBadge.classList.add("hidden");
    }
  }

  const bannerList = alertList.filter(a => a.showBanner);
  if (banner && bannerMsg) {
    if (bannerList.length === 1) {
      banner.classList.remove("hidden");
      banner.style.display = "flex";
      bannerMsg.textContent = `Maintenance cleaning recommended in ${bannerList[0].name} (dust reached ${bannerList[0].dust}%). Inspect the AC filter and evaluate whether cleaning is necessary.`;
    } else if (bannerList.length > 1) {
      banner.classList.remove("hidden");
      banner.style.display = "flex";
      const listStr = bannerList.map(a => `${a.name} (${a.dust}%)`).join(", ");
      bannerMsg.textContent = `Maintenance cleaning recommended in: ${listStr}. AC filter inspection recommended.`;
    } else {
      banner.classList.add("hidden");
      banner.style.display = "none";
    }
  }

  // ── Room Nav Alert Dots (SWITCH ROOM / AC UNIT) ─────────────────────────────
  // Show a blinking red dot on the right side of each room nav link when alert
  sensorIds.forEach(sensorId => {
    const s = roomsState[sensorId];
    // Match by href containing sensor_id= or data-room attribute
    const link = document.querySelector(
      `.room-side-nav-link[href*="sensor_id=${sensorId}"], .room-side-nav-link[data-room="${sensorId}"]`
    );
    if (!link) return;

    let dot = link.querySelector(".nav-alert-dot");
    if (!dot) {
      dot = document.createElement("span");
      dot.className = "nav-alert-dot hidden";
      link.appendChild(dot);
    }

    if (s.isAlert) {
      dot.classList.remove("hidden");
    } else {
      dot.classList.add("hidden");
    }
  });
}

// -----------------------------------------------------------------------------
// Update Room Card UI
// -----------------------------------------------------------------------------
function updateRoomCard(sensorId, data) {
  const card = document.getElementById(`roomCard_${sensorId}`);
  const onlineBody = document.getElementById(`onlineBody_${sensorId}`);
  const waitingBody = document.getElementById(`waitingBody_${sensorId}`);
  const badge = document.getElementById(`badge_${sensorId}`);
  const badgeText = document.getElementById(`badgeText_${sensorId}`);

  // Matrix table elements
  const matStatus = document.getElementById(`matStatus_${sensorId}`);
  const matPm25 = document.getElementById(`matPm25_${sensorId}`);
  const matDust = document.getElementById(`matDust_${sensorId}`);
  const matHours = document.getElementById(`matHours_${sensorId}`);
  const matMaint = document.getElementById(`matMaint_${sensorId}`);

  if (!card) return;

  if (!data || typeof data !== "object") {
    // Unconnected / Waiting State
    roomsState[sensorId] = { isConnected: false, isOnline: false, dustPct: 0, pm25: 0, pm1: 0, pm10: 0, status: "WAITING", isAlert: false, highHours: 0, lastTs: 0 };

    card.className = "room-card card-waiting";
    if (onlineBody) onlineBody.classList.remove("hidden");
    if (waitingBody) waitingBody.classList.add("hidden");

    if (badge && badgeText) {
      badge.className = "conn-pill waiting";
      badgeText.textContent = "Waiting for Sensor";
    }
    if (window.AC3D) {
      window.AC3D.setState(sensorId, "waiting");
      window.AC3D.setPm25(sensorId, "0");
    }

    // Populate Standby Metrics into full card structure
    const dustValEl = document.getElementById(`dustVal_${sensorId}`);
    const dustBadgeEl = document.getElementById(`dustBadge_${sensorId}`);
    const actionMsgEl = document.getElementById(`actionMsg_${sensorId}`);
    const progressBarEl = document.getElementById(`progressBar_${sensorId}`);
    const hoursTextEl = document.getElementById(`hoursText_${sensorId}`);
    const hoursStatusMsgEl = document.getElementById(`hoursStatusMsg_${sensorId}`);
    const pm25El = document.getElementById(`pm25Val_${sensorId}`);
    const pmDiffEl = document.getElementById(`pmDiffVal_${sensorId}`);
    const pm10El = document.getElementById(`pm10Val_${sensorId}`);
    const mStatusBadgeEl = document.getElementById(`mStatusBadge_${sensorId}`);
    const mStatusMsgEl = document.getElementById(`mStatusMsg_${sensorId}`);
    const lastUpdatedEl = document.getElementById(`lastUpdated_${sensorId}`);

    if (dustValEl) dustValEl.textContent = "—%";
    if (dustBadgeEl) {
      dustBadgeEl.className = "dust-badge-pill waiting";
      dustBadgeEl.textContent = "WAITING";
    }
    if (actionMsgEl) actionMsgEl.textContent = "Awaiting sensor telemetry";
    if (progressBarEl) {
      progressBarEl.style.width = "0%";
    }
    if (hoursTextEl) hoursTextEl.textContent = "0 / 24 hours";
    if (hoursStatusMsgEl) hoursStatusMsgEl.textContent = "No persistent high condition detected.";
    if (pm25El) pm25El.textContent = "—";
    if (pmDiffEl) pmDiffEl.textContent = "—";
    if (pm10El) pm10El.textContent = "—";
    if (mStatusBadgeEl) {
      mStatusBadgeEl.className = "maint-pill-ok";
      mStatusBadgeEl.textContent = "99% NO MAINTENANCE ALERT";
    }
    if (mStatusMsgEl) {
      mStatusMsgEl.textContent = "Standby mode. Configured node / reading standby on 1 sensor(s).";
    }
    if (lastUpdatedEl) lastUpdatedEl.textContent = "Waiting for sensor data...";

    if (matStatus) {
      matStatus.className = "conn-pill waiting";
      matStatus.innerHTML = '<span class="conn-dot"></span> Waiting';
    }
    if (matPm25) matPm25.textContent = "—";
    if (matDust) matDust.textContent = "—";
    if (matHours) matHours.textContent = "0 / 24 hrs";
    if (matMaint) matMaint.innerHTML = '<span class="matrix-alert-pill ok"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> YES NO</span>';

    updateOfficeSummary();
    return;
  }

  // Parse Telemetry — clamp PM values to valid PMS5003 range (0–500 µg/m³)
  const pm1Raw = data.pm1_0 !== undefined ? Number(data.pm1_0) : 0;
  const pm25Raw = data.pm2_5 !== undefined ? Number(data.pm2_5) : 0;
  const pm10Raw = data.pm10 !== undefined ? Number(data.pm10) : 0;
  const pm1 = Math.max(0, Math.min(500, isNaN(pm1Raw) ? 0 : pm1Raw));
  const pm25 = Math.max(0, Math.min(500, isNaN(pm25Raw) ? 0 : pm25Raw));
  const pm10 = Math.max(0, Math.min(500, isNaN(pm10Raw) ? 0 : pm10Raw));
  const dustPctRaw = data.dust_percentage !== undefined ? Number(data.dust_percentage) : ((pm25 / 500) * 100);
  const dustPct = Math.max(0, Math.min(100, isNaN(dustPctRaw) ? 0 : dustPctRaw));
  const rawStatus = data.status || "";
  const maintenanceAlertRaw = Boolean(data.maintenance_alert);
  const highHoursRaw = data.high_condition_hours !== undefined ? Number(data.high_condition_hours) : (dustPct >= 80 ? 1 : 0);
  const lastCleanedAt = data.last_cleaned_at !== undefined ? Number(data.last_cleaned_at) : 0;
  const timestamp = data.timestamp || 0;

  // Only show maintenance alert when genuinely needed:
  // 1. Not serviced within the last 24 hours, AND
  // 2. Persistent high condition (highHours >= 24 && dust >= 80%) OR elevated monthly condition (dust >= 40%)
  const lastCleanedMs = Math.max(
    lastCleanedAt > 0 ? lastCleanedAt * 1000 : 0,
    latestServiceMs[sensorId] || 0
  );
  const msSinceClean = lastCleanedMs > 0 ? (Date.now() - lastCleanedMs) : Infinity;
  const isRecentlyCleaned = lastCleanedMs > 0 && msSinceClean < (24 * 60 * 60 * 1000);
  const isDemoUnit = (sensorId === "sensor1" || sensorId === "sensor2");
  const rawThresh = Number(data.admin_cleaning_threshold);
  const adminThresh = (!isNaN(rawThresh) && rawThresh > 0) ? rawThresh : (isDemoUnit ? 0.2 : 80.0);
  const effectiveDust = Number((Number(data.monthly_average_dust) || 0).toFixed(1));
  const isFirebaseAlert = maintenanceAlertRaw || Boolean(data.monthly_cleaning_recommendation);
  const isTruePersistentAlert = (highHoursRaw >= 24 && dustPct >= 80);
  const isTrueMonthlyAlert = (effectiveDust >= adminThresh);
  const tsNum = Number(timestamp) || 0;
  const hasValidTelemetry = (tsNum > 1577836800 && tsNum < 100000000000) || (tsNum >= 1577836800000) || Boolean(lastDataReceivedAt[sensorId]);
  const rawMaintAlert = hasValidTelemetry && (isFirebaseAlert || isTruePersistentAlert || isTrueMonthlyAlert);
  let sensorTsMs = 0;
  if (tsNum > 1577836800 && tsNum < 100000000000) {
    sensorTsMs = tsNum * 1000;
  } else if (tsNum >= 1577836800000) {
    sensorTsMs = tsNum;
  } else if (lastDataReceivedAt[sensorId]) {
    sensorTsMs = lastDataReceivedAt[sensorId];
  }

  // Clear uninitialized legacy flags in Firebase
  if (!hasValidTelemetry && (data.maintenance_alert || data.monthly_cleaning_recommendation)) {
    set(ref(db, `sensors/${sensorId}/maintenance_alert`), false).catch(() => {});
    set(ref(db, `sensors/${sensorId}/monthly_cleaning_recommendation`), false).catch(() => {});
  }

  const latchRes = (hasValidTelemetry && window.AirSenseAlertLatch)
    ? window.AirSenseAlertLatch.evaluate(sensorId, {
        rawTriggered: rawMaintAlert,
        effectiveDust,
        liveDustPct: dustPct,
        lastCleanedMs,
        sensorTimestampMs: sensorTsMs,
        adminThresh,
        highHours: highHoursRaw
      })
    : { isAlert: rawMaintAlert, alertDust: effectiveDust };
  const maintenanceAlert = Boolean(hasValidTelemetry && latchRes.isAlert);
  const highHours = hasValidTelemetry ? highHoursRaw : 0;

  // Stale detection: strictly online only if timestamp is within last 150 seconds or live update received
  const isOnline = isSensorDataFresh(timestamp, sensorId);

  const info = getStatusInfo(dustPct, rawStatus, maintenanceAlert, highHours);

  // Save to State
  roomsState[sensorId] = {
    isConnected: true,
    isOnline,
    dustPct,
    pm25,
    pm1,
    pm10,
    status: info.status,
    effectiveDust,
    adminThresh,
    alertDust: (latchRes && latchRes.alertDust !== undefined) ? latchRes.alertDust : effectiveDust,
    isAlert: Boolean(hasValidTelemetry && (maintenanceAlert || highHours >= 24)),
    showBanner: Boolean(hasValidTelemetry && (latchRes ? (latchRes.showBanner !== false) : maintenanceAlert)),
    isAcked: Boolean(latchRes && latchRes.isAcked),
    highHours,
    lastTs: timestamp,
    lastCleanedAt
  };

  // Card classes
  const isCardAlert = Boolean(hasValidTelemetry && (maintenanceAlert || highHours >= 24));
  card.className = `room-card ${isCardAlert ? "card-alert-high" : (isOnline ? "card-online" : "card-offline")}`;
  if (onlineBody) onlineBody.classList.remove("hidden");
  if (waitingBody) waitingBody.classList.add("hidden");

  // Connection badge
  if (badge && badgeText) {
    badge.className = `conn-pill ${isOnline ? "online" : "offline"}`;
    badgeText.textContent = isOnline ? "Sensor Online" : "Sensor Offline";
  }

  // 3D AC visualization follows live room state
  if (window.AC3D) {
    const acMode = !isOnline ? "offline" : (dustPct >= 80 ? "high" : "online");
    window.AC3D.setState(sensorId, acMode);
    window.AC3D.setPm25(sensorId, pm25.toFixed(1));
  }

  // Dust Condition Values
  const dustValEl = document.getElementById(`dustVal_${sensorId}`);
  const dustBadgeEl = document.getElementById(`dustBadge_${sensorId}`);
  const actionMsgEl = document.getElementById(`actionMsg_${sensorId}`);
  const progressBarEl = document.getElementById(`progressBar_${sensorId}`);

  if (dustValEl) dustValEl.textContent = `${dustPct.toFixed(1)}%`;
  if (dustBadgeEl) {
    dustBadgeEl.className = `dust-badge-pill ${info.badgeClass}`;
    dustBadgeEl.textContent = info.status;
  }
  if (actionMsgEl) actionMsgEl.textContent = info.actionText;

  if (progressBarEl) {
    progressBarEl.style.width = `${Math.min(100, Math.max(0, dustPct))}%`;
  }

  // High Condition Hours
  const hoursTextEl = document.getElementById(`hoursText_${sensorId}`);
  const hoursStatusMsgEl = document.getElementById(`hoursStatusMsg_${sensorId}`);

  if (hoursTextEl) hoursTextEl.textContent = `${Math.min(24, Math.max(0, highHours))} / 24 hours`;
  if (hoursStatusMsgEl) {
    hoursStatusMsgEl.textContent = info.hoursSubtext;
  }

  // Particulate Matter Boxes
  const pm25El = document.getElementById(`pm25Val_${sensorId}`);
  const pmDiffEl = document.getElementById(`pmDiffVal_${sensorId}`);
  const pm10El = document.getElementById(`pm10Val_${sensorId}`);

  if (pm25El) pm25El.textContent = pm25.toFixed(2);
  if (pmDiffEl) {
    // Show PM1.0 value in this card
    pmDiffEl.textContent = pm1 > 0 ? pm1.toFixed(1) : "—";
  }
  if (pm10El) pm10El.textContent = pm10.toFixed(1);

  // Maintenance Decision Support Section
  const mStatusBadgeEl = document.getElementById(`mStatusBadge_${sensorId}`);
  const mStatusMsgEl = document.getElementById(`mStatusMsg_${sensorId}`);

  if (mStatusBadgeEl) {
    mStatusBadgeEl.className = info.alertBadgeClass === "warn" ? "maint-pill-warn" : "maint-pill-ok";
    mStatusBadgeEl.textContent = info.alertBadgeText;
  }
  if (mStatusMsgEl) {
    mStatusMsgEl.textContent = info.recommendationText;
  }

  // Last Updated
  const lastUpdatedEl = document.getElementById(`lastUpdated_${sensorId}`);
  if (lastUpdatedEl) {
    lastUpdatedEl.textContent = formatLocalTimestamp(timestamp, sensorId);
  }

  // Matrix Table Row
  if (matStatus) {
    matStatus.className = `conn-pill ${isOnline ? "online" : "offline"}`;
    matStatus.innerHTML = `<span class="conn-dot"></span> ${isOnline ? "Sensor Online" : "Sensor Offline"}`;
  }
  if (matPm25) matPm25.textContent = `${pm25.toFixed(1)} µg/m³`;
  if (matDust) matDust.textContent = `${dustPct.toFixed(1)}%`;
  if (matHours) matHours.textContent = `${highHours} / 24 hrs`;
  if (matMaint) {
    if (maintenanceAlert) {
      matMaint.innerHTML = '<span class="matrix-alert-pill warn"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg> YES</span>';
    } else {
      matMaint.innerHTML = '<span class="matrix-alert-pill ok"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> YES NO</span>';
    }
  }

  updateOfficeSummary();
}

// -----------------------------------------------------------------------------
// Setup Listeners for All 4 Rooms
// -----------------------------------------------------------------------------
let livenessMonitorTimer = null;

function startLivenessMonitor() {
  if (livenessMonitorTimer) return;
  livenessMonitorTimer = setInterval(() => {
    let stateChanged = false;
    const sensorIds = Object.keys(roomsConfig);

    sensorIds.forEach(sensorId => {
      const s = roomsState[sensorId];
      if (!s || !s.isConnected) return;

      const fresh = isSensorDataFresh(s.lastTs, sensorId);
      if (s.isOnline !== fresh) {
        s.isOnline = fresh;
        stateChanged = true;

        const card = document.getElementById(`roomCard_${sensorId}`);
        const badge = document.getElementById(`badge_${sensorId}`);
        const badgeText = document.getElementById(`badgeText_${sensorId}`);
        const matStatus = document.getElementById(`matStatus_${sensorId}`);

        if (card) {
          card.className = `room-card ${s.isAlert ? "card-alert-high" : (fresh ? "card-online" : "card-offline")}`;
        }
        if (badge && badgeText) {
          badge.className = `conn-pill ${fresh ? "online" : "offline"}`;
          badgeText.textContent = fresh ? "Sensor Online" : "Sensor Offline";
        }
        if (matStatus) {
          matStatus.className = `conn-pill ${fresh ? "online" : "offline"}`;
          matStatus.innerHTML = `<span class="conn-dot"></span> ${fresh ? "Sensor Online" : "Sensor Offline"}`;
        }
        if (window.AC3D) {
          const acMode = !fresh ? "offline" : (s.dustPct >= 80 ? "high" : "online");
          window.AC3D.setState(sensorId, acMode);
        }
      }
    });

    if (stateChanged) {
      updateOfficeSummary();
    }
  }, 5000);
}

function setup4RoomListeners() {
  const sensorIds = Object.keys(roomsConfig);

  // Listen to /maintenance_logs/ to know the last service date per sensor.
  // Suppresses stale alert flags the ESP32 keeps re-pushing after a cleaning.
  const maintLogsRef = ref(db, "maintenance_logs");
  onValue(maintLogsRef, (snap) => {
    const data = snap.val();
    sensorIds.forEach(id => { latestServiceMs[id] = 0; });
    if (data && typeof data === "object") {
      Object.values(data).forEach(log => {
        if (!log || !log.sensor_id) return;
        const sid = log.sensor_id;
        if (!(sid in latestServiceMs)) return;
        let logTsMs = 0;
        if (log.timestamp) {
          const n = Number(log.timestamp);
          logTsMs = (n > 0 && n < 100000000000) ? n * 1000 : n;
        }
        if (!logTsMs && log.service_date) {
          const endOfDay = new Date(log.service_date + "T23:59:59").getTime();
          if (!isNaN(endOfDay)) logTsMs = Math.min(Date.now(), endOfDay);
        }
        if (logTsMs > (latestServiceMs[sid] || 0)) latestServiceMs[sid] = logTsMs;
      });
    }
    // Re-trigger summary so banner updates immediately when logs arrive
    sensorIds.forEach(id => { if (id in latestSensorData) updateRoomCard(id, latestSensorData[id]); });
    updateOfficeSummary();
  }, (err) => console.warn("maintenance_logs listener error:", err));

  sensorIds.forEach(sensorId => {
    const sensorRef = ref(db, `sensors/${sensorId}`);

    onValue(sensorRef, (snapshot) => {
      if (snapshot.exists()) {
        const val = snapshot.val();
        const incomingTs = val ? val.timestamp : 0;
        if (initialSnapshotLoaded[sensorId] && incomingTs && incomingTs !== prevSensorTimestamp[sensorId]) {
          lastDataReceivedAt[sensorId] = Date.now();
        }
        initialSnapshotLoaded[sensorId] = true;
        prevSensorTimestamp[sensorId] = incomingTs;
        latestSensorData[sensorId] = val;
        try {
          localStorage.setItem(`airsense_cache_live_${sensorId}`, JSON.stringify(val));
        } catch (_) {}
        updateRoomCard(sensorId, val);
      } else {
        updateRoomCard(sensorId, null);
      }
    }, (err) => {
      console.warn(`Error reading /sensors/${sensorId}:`, err);
      updateRoomCard(sensorId, null);
    });
  });

  startLivenessMonitor();

  const btnAckOffice = document.getElementById("btnAckOfficeAlert");
  if (btnAckOffice && !btnAckOffice.dataset.boundAck) {
    btnAckOffice.dataset.boundAck = "true";
    btnAckOffice.addEventListener("click", () => {
      // 1. Acknowledge each alerting sensor (ONLY dismiss the banner, keep the recommendation active!)
      sensorIds.forEach(id => {
        const s = roomsState[id];
        if (s && s.isAlert) {
          const alertDust = s.dustPct || 0;
          if (window.AirSenseAlertLatch) {
            window.AirSenseAlertLatch.acknowledge(id, alertDust);
          }
          s.showBanner = false;
          s.isAcked = true;
          // Note: s.isAlert stays true! Recommendation and cards are NOT removed!
        }
      });

      // 2. Clear global latch
      if (window.AirSenseAlertLatch) {
        window.AirSenseAlertLatch.acknowledge("all", 0);
      }

      // 3. Immediately hide the office alert banner
      const banner = document.getElementById("officeAlertBanner");
      if (banner) {
        banner.classList.add("hidden");
        banner.style.display = "none";
      }

      // 4. Update office summary numbers and header
      updateOfficeSummary();
    });
  }

  window.addEventListener("airsense:alert-acknowledged", () => {
    sensorIds.forEach(id => { if (id in latestSensorData) updateRoomCard(id, latestSensorData[id]); });
    updateOfficeSummary();
  });
}

// -----------------------------------------------------------------------------
// Live Clock (Philippine Standard Time)
// -----------------------------------------------------------------------------
function startLiveClock() {
  const clockEl = document.getElementById("officeClock");
  if (!clockEl) return;
  const update = () => {
    clockEl.textContent = new Date().toLocaleTimeString(undefined, { hour12: true });
  };
  update();
  setInterval(update, 1000);
}

// =============================================================================
// Monthly Dust Trend â€” Per-Sensor State & Engine (All 4 Rooms)
// =============================================================================

const MONTHLY_SENSOR_IDS = ["sensor1", "sensor2", "sensor3"];

// Per-sensor independent state
const monthlyState = {};
MONTHLY_SENSOR_IDS.forEach(sid => {
  monthlyState[sid] = {
    data: {},
    chart: null,
    threshold: 35,
    unsubSettings: null,
    unsubMonthlySummary: null,
    unsubDailySummary: null,
    unsubHistory: null
  };
});

// -----------------------------------------------------------------------------
// Month Format Helpers
// -----------------------------------------------------------------------------
const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

function formatMonthLabel(mKey) {
  if (!mKey || typeof mKey !== "string") return mKey || "--";
  const parts = mKey.split("-");
  if (parts.length === 2) {
    const yr = parts[0];
    const mIdx = parseInt(parts[1], 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${MONTH_NAMES_SHORT[mIdx]} ${yr}`;
    }
  }
  return mKey;
}

function formatMonthLongName(mKey) {
  if (!mKey || typeof mKey !== "string") return mKey || "--";
  const parts = mKey.split("-");
  if (parts.length === 2) {
    const yr = parts[0];
    const mIdx = parseInt(parts[1], 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${MONTH_NAMES_FULL[mIdx]} ${yr}`;
    }
  }
  return mKey;
}

// -----------------------------------------------------------------------------
// Monthly Status & Cleaning Recommendation Classification
// -----------------------------------------------------------------------------
function getMonthlyStatus(avgDust) {
  const dust = Number(avgDust) || 0;
  if (dust >= 80) return "HIGH";
  if (dust >= 40) return "MODERATE";
  return "LOW";
}

function getMonthlyRecommendation(avgDust, threshold) {
  const dust = Number(avgDust) || 0;
  const th = Number(threshold) || 35;
  if (dust >= th) {
    return {
      text: "CLEANING NEEDED",
      badgeClass: "rec-badge-needed",
      icon: "âš ï¸",
      isNeeded: true
    };
  }
  return {
    text: "CLEANING NOT YET NEEDED",
    badgeClass: "rec-badge-ok",
    icon: "âœ“",
    isNeeded: false
  };
}

// -----------------------------------------------------------------------------
// Feature 2 & 3: Compute Monthly Summary from Daily Summary and History
// -----------------------------------------------------------------------------
function computeMonthlySummaryFromSources(dailyData, historyData) {
  const monthsMap = {};

  // 1. Process daily_summary (using sample_count for properly weighted average)
  if (dailyData && typeof dailyData === "object") {
    for (const [dateStr, dVal] of Object.entries(dailyData)) {
      if (!dVal || typeof dVal !== "object") continue;
      const mKey = dateStr.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(mKey)) continue;

      if (!monthsMap[mKey]) {
        monthsMap[mKey] = {
          month: mKey,
          dailyWeightedSum: 0,
          dailySampleCount: 0,
          dailyMaxDust: 0,
          histSum: 0,
          histCount: 0,
          histMaxDust: 0
        };
      }

      const count = Number(dVal.sample_count || 1);
      const dust = Number(dVal.dust_percentage ?? dVal.avg_dust_percentage ?? 0);
      monthsMap[mKey].dailyWeightedSum += dust * count;
      monthsMap[mKey].dailySampleCount += count;
      const maxDust = dVal.max_dust_percentage !== undefined ? Number(dVal.max_dust_percentage) : dust;
      monthsMap[mKey].dailyMaxDust = Math.max(monthsMap[mKey].dailyMaxDust, maxDust);
    }
  }

  // 2. Process history (actual recorded highest and fallback averages)
  if (historyData && typeof historyData === "object") {
    for (const [k, hVal] of Object.entries(historyData)) {
      if (!hVal || typeof hVal !== "object") continue;
      const ts = hVal.timestamp;
      if (!ts) continue;
      const d = new Date(Number(ts) > 1500000000 && Number(ts) < 9999999999 ? Number(ts) * 1000 : Number(ts));
      if (isNaN(d.getTime())) continue;
      const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

      if (!monthsMap[mKey]) {
        monthsMap[mKey] = {
          month: mKey,
          dailyWeightedSum: 0,
          dailySampleCount: 0,
          dailyMaxDust: 0,
          histSum: 0,
          histCount: 0,
          histMaxDust: 0
        };
      }

      const dust = Number(hVal.dust_percentage !== undefined ? hVal.dust_percentage : ((Number(hVal.pm2_5 || 0) / 500) * 100));
      monthsMap[mKey].histSum += dust;
      monthsMap[mKey].histCount += 1;
      monthsMap[mKey].histMaxDust = Math.max(monthsMap[mKey].histMaxDust, dust);
    }
  }

  const results = {};
  const sortedMonths = Object.keys(monthsMap).sort();

  for (const mKey of sortedMonths) {
    const item = monthsMap[mKey];
    let avgDust = 0;
    let totalSamples = 0;

    // Feature 2: If daily_summary data is used, use stored sample_count
    if (item.dailySampleCount > 0) {
      avgDust = item.dailyWeightedSum / item.dailySampleCount;
      totalSamples = item.dailySampleCount;
    } else if (item.histCount > 0) {
      avgDust = item.histSum / item.histCount;
      totalSamples = item.histCount;
    }

    // Feature 3: Highest dust percentage recorded during each month
    const highestDust = Math.max(item.dailyMaxDust, item.histMaxDust);

    // Feature 4: LOW (0-39%), MODERATE (40-79%), HIGH (80%+)
    const status = getMonthlyStatus(avgDust);

    results[mKey] = {
      month: mKey,
      average_dust_percentage: Number(avgDust.toFixed(2)),
      highest_dust_percentage: Number(highestDust.toFixed(2)),
      status: status,
      sample_count: totalSamples,
      updated_at: Date.now()
    };
  }

  return results;
}

// -----------------------------------------------------------------------------
// Auto-Populate monthly_summary in Firebase
// -----------------------------------------------------------------------------
function syncMonthlySummaryToFirebase(sensorId, computedData) {
  if (!computedData || Object.keys(computedData).length === 0) return;
  for (const [mKey, mObj] of Object.entries(computedData)) {
    const targetRef = ref(db, `monthly_summary/${sensorId}/${mKey}`);
    set(targetRef, mObj).catch(err => {
      console.warn(`Could not sync monthly_summary/${sensorId}/${mKey}:`, err);
    });
  }
}

// -----------------------------------------------------------------------------
// Render Monthly Chart for ONE Sensor
// -----------------------------------------------------------------------------
function renderSensorMonthlyChart(sensorId) {
  const state = monthlyState[sensorId];
  const chartCanvas = document.getElementById(`monthlyChart_${sensorId}`);
  const overlay = document.getElementById(`noChart_${sensorId}`);
  if (!chartCanvas) return;

  const months = Object.keys(state.data || {}).sort();

  if (months.length === 0) {
    if (overlay) overlay.classList.remove("hidden");
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    return;
  }
  if (overlay) overlay.classList.add("hidden");

  const labels = months.map(m => formatMonthLabel(m));
  const avgData = months.map(m => Number(state.data[m].average_dust_percentage) || 0);
  const thresholdVal = Number(state.threshold) || 35;
  const thresholdLineData = months.map(() => thresholdVal);

  const barColors = avgData.map(v => {
    if (v >= 80) return "rgba(220, 38, 38, 0.85)";
    if (v >= 40) return "rgba(245, 158, 11, 0.85)";
    return "rgba(45, 110, 82, 0.85)";
  });
  const borderColors = barColors.map(c => c.replace("0.85", "1"));

  if (state.chart) {
    state.chart.data.labels = labels;
    state.chart.data.datasets[0].data = avgData;
    state.chart.data.datasets[0].backgroundColor = barColors;
    state.chart.data.datasets[0].borderColor = borderColors;
    state.chart.data.datasets[1].data = thresholdLineData;
    state.chart.data.datasets[1].label = `Threshold (${thresholdVal}%)`;
    state.chart.update();
    return;
  }

  const ctx = chartCanvas.getContext("2d");
  state.chart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          type: "bar",
          label: "Avg Dust %",
          data: avgData,
          backgroundColor: barColors,
          borderColor: borderColors,
          borderWidth: 1.5,
          borderRadius: 4
        },
        {
          type: "line",
          label: `Threshold (${thresholdVal}%)`,
          data: thresholdLineData,
          borderColor: "#6366f1",
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: 0,
          fill: false,
          tension: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label}: ${typeof ctx.parsed.y === "number" ? ctx.parsed.y.toFixed(1) + "%" : "--"}`
          }
        }
      },
      scales: {
        y: {
          min: 0,
          max: 100,
          ticks: { callback: v => v + "%", font: { size: 10 } },
          grid: { color: "rgba(0,0,0,0.06)" }
        },
        x: {
          ticks: { font: { size: 10 } },
          grid: { display: false }
        }
      }
    }
  });
}

// -----------------------------------------------------------------------------
// Update KPI Mini Row for ONE Sensor
// -----------------------------------------------------------------------------
function updateSensorMonthlyKPIs(sensorId) {
  const state = monthlyState[sensorId];
  const avgEl = document.getElementById(`mAvg_${sensorId}`);
  const highEl = document.getElementById(`mHigh_${sensorId}`);
  const recEl = document.getElementById(`mRec_${sensorId}`);
  const labelEl = document.getElementById(`mThreshLabel_${sensorId}`);

  if (labelEl) labelEl.textContent = state.threshold;

  const months = Object.keys(state.data || {}).sort();
  if (months.length === 0) {
    if (avgEl) { avgEl.textContent = "--%"; avgEl.className = "m-kpi-val"; }
    if (highEl) highEl.textContent = "--%";
    if (recEl) recEl.innerHTML = `<span class="rec-badge" style="background:#f1f5f9;color:var(--text-muted)">STANDBY</span>`;
    return;
  }

  const latestKey = months[months.length - 1];
  const rec = state.data[latestKey];
  const avg = Number(rec.average_dust_percentage) || 0;
  const highest = Number(rec.highest_dust_percentage) || 0;
  const recInfo = getMonthlyRecommendation(avg, state.threshold);

  if (avgEl) {
    avgEl.textContent = `${avg.toFixed(1)}%`;
    avgEl.className = avg >= state.threshold
      ? "m-kpi-val text-red"
      : avg >= 40 ? "m-kpi-val text-amber" : "m-kpi-val text-teal";
  }
  if (highEl) highEl.textContent = `${highest.toFixed(1)}%`;
  if (recEl) recEl.innerHTML = `<span class="rec-badge ${recInfo.badgeClass}"><span>${recInfo.icon}</span>&nbsp;<span>${recInfo.text}</span></span>`;
}

// -----------------------------------------------------------------------------
// Wire Firebase Listeners for ONE Sensor
// -----------------------------------------------------------------------------
function loadMonthlySensor(sensorId) {
  const state = monthlyState[sensorId];

  // Teardown previous listeners
  if (state.unsubSettings) { state.unsubSettings(); state.unsubSettings = null; }
  if (state.unsubMonthlySummary) { state.unsubMonthlySummary(); state.unsubMonthlySummary = null; }
  if (state.unsubDailySummary) { state.unsubDailySummary(); state.unsubDailySummary = null; }
  if (state.unsubHistory) { state.unsubHistory(); state.unsubHistory = null; }

  // 1. Cleaning Threshold
  state.unsubSettings = onValue(ref(db, `settings/${sensorId}/cleaning_threshold`), snap => {
    state.threshold = snap.exists() ? (Number(snap.val()) || 35) : 35;
    const inputEl = document.getElementById(`mThreshInput_${sensorId}`);
    const labelEl = document.getElementById(`mThreshLabel_${sensorId}`);
    if (inputEl) inputEl.value = state.threshold;
    if (labelEl) labelEl.textContent = state.threshold;
    renderSensorMonthlyChart(sensorId);
    updateSensorMonthlyKPIs(sensorId);
  }, err => console.warn(`settings/${sensorId}/cleaning_threshold:`, err));

  // 2. Compute from daily_summary + history
  let cachedDaily = {}, cachedHistory = {};
  const evaluate = () => {
    const computed = computeMonthlySummaryFromSources(cachedDaily, cachedHistory);
    if (Object.keys(computed).length > 0) {
      state.data = { ...state.data, ...computed };
      renderSensorMonthlyChart(sensorId);
      updateSensorMonthlyKPIs(sensorId);
      syncMonthlySummaryToFirebase(sensorId, computed);
    } else if (Object.keys(state.data).length === 0) {
      renderSensorMonthlyChart(sensorId);
      updateSensorMonthlyKPIs(sensorId);
    }
  };

  state.unsubDailySummary = onValue(ref(db, `daily_summary/${sensorId}`), snap => {
    cachedDaily = snap.exists() ? snap.val() : {};
    evaluate();
  }, err => console.warn(`daily_summary/${sensorId}:`, err));

  state.unsubHistory = onValue(ref(db, `history/${sensorId}`), snap => {
    cachedHistory = snap.exists() ? snap.val() : {};
    evaluate();
  }, err => console.warn(`history/${sensorId}:`, err));

  // 3. Listen to monthly_summary directly
  state.unsubMonthlySummary = onValue(ref(db, `monthly_summary/${sensorId}`), snap => {
    if (snap.exists()) {
      const val = snap.val();
      if (val && typeof val === "object") {
        const cleanData = {};
        for (const [k, v] of Object.entries(val)) {
          if (v && typeof v === "object" && v.average_dust_percentage !== undefined) {
            cleanData[k] = v;
          }
        }
        if (Object.keys(cleanData).length > 0) {
          state.data = { ...state.data, ...cleanData };
          renderSensorMonthlyChart(sensorId);
          updateSensorMonthlyKPIs(sensorId);
        }
      }
    }
  }, err => console.warn(`monthly_summary/${sensorId}:`, err));
}

// -----------------------------------------------------------------------------
// Save Threshold for ONE Sensor
// -----------------------------------------------------------------------------
function saveSensorThreshold(sensorId) {
  const inputEl = document.getElementById(`mThreshInput_${sensorId}`);
  const feedbackEl = document.getElementById(`mThreshFeedback_${sensorId}`);
  const btnEl = document.getElementById(`mThreshSave_${sensorId}`);
  if (!inputEl) return;

  const numVal = Number(inputEl.value.trim());
  if (isNaN(numVal) || numVal < 0 || numVal > 100) {
    if (feedbackEl) {
      feedbackEl.className = "threshold-feedback error";
      feedbackEl.innerHTML = "<span>âš ï¸ Enter a valid value between 0 and 100.</span>";
      feedbackEl.classList.remove("hidden");
    }
    return;
  }

  if (btnEl) btnEl.disabled = true;
  set(ref(db, `settings/${sensorId}/cleaning_threshold`), numVal)
    .then(() => {
      monthlyState[sensorId].threshold = numVal;
      if (feedbackEl) {
        feedbackEl.className = "threshold-feedback success";
        const roomName = roomsConfig[sensorId]?.name || sensorId;
        feedbackEl.innerHTML = `<span>âœ“ Saved <strong>${numVal}%</strong> for ${roomName}!</span>`;
        feedbackEl.classList.remove("hidden");
        setTimeout(() => feedbackEl.classList.add("hidden"), 3000);
      }
      renderSensorMonthlyChart(sensorId);
      updateSensorMonthlyKPIs(sensorId);
    })
    .catch(err => {
      if (feedbackEl) {
        feedbackEl.className = "threshold-feedback error";
        feedbackEl.innerHTML = `<span>âŒ ${err.message || err}</span>`;
        feedbackEl.classList.remove("hidden");
      }
    })
    .finally(() => { if (btnEl) btnEl.disabled = false; });
}

// -----------------------------------------------------------------------------
// Setup All 4 Monthly Trends
// -----------------------------------------------------------------------------
function setupMonthlyTrendFeature() {
  MONTHLY_SENSOR_IDS.forEach(sid => {
    const btn = document.getElementById(`mThreshSave_${sid}`);
    if (btn) btn.addEventListener("click", () => saveSensorThreshold(sid));
    loadMonthlySensor(sid);
  });
}

// -----------------------------------------------------------------------------
// Boot
// -----------------------------------------------------------------------------
function bootDashboard() {
  startLiveClock();

  onAuthStateChanged(auth, (user) => {
    if (user) {
      setup4RoomListeners();
      setupMonthlyTrendFeature();
    }
  });

  signInAnonymously(auth).catch((err) => {
    console.error("Firebase auth error on dashboard:", err);
    setup4RoomListeners();
    setupMonthlyTrendFeature();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootDashboard);
} else {
  bootDashboard();
}
