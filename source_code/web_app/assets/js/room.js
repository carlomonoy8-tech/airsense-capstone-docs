/**
 * ==============================================================================
 * AirSense - Room Detailed Monitoring Engine (room.js)
 * ==============================================================================
 * Real-time telemetry, persistent high condition hours, dual-metric historical charts,
 * and Maintenance Decision Support tracking for individual office rooms from Firebase.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, get, set, push, query, limitToLast } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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
  sensor1: { name: "Room 1", label: "Office AC Unit 1", hardware: "ESP32 + PMS5003", acType: "split" },
  sensor2: { name: "Room 2", label: "Office AC Unit 2", hardware: "ESP32 + PMS5003", acType: "split" },
  sensor3: { name: "Room 3", label: "Office AC Unit 3", hardware: "ESP32 + PMS5003", acType: "split" }
};

const urlParams = new URLSearchParams(window.location.search);
const sensorId = urlParams.get("sensor_id") || urlParams.get("sensor") || window.ACTIVE_ROOM_SENSOR || "sensor1";
const activeRoom = roomsConfig[sensorId] || roomsConfig.sensor1;
const roomName = activeRoom.name;

// Update page headers dynamically
if (document.getElementById("pageTitle")) document.getElementById("pageTitle").textContent = `AirSense | ${roomName} (${activeRoom.label}) Monitoring`;
if (document.getElementById("roomMainTitle")) document.getElementById("roomMainTitle").textContent = `${roomName} telemetry`;
if (document.getElementById("roomMainSub")) document.getElementById("roomMainSub").textContent = `${activeRoom.label} · Node ${sensorId} · ${activeRoom.hardware}`;
if (document.getElementById("chartRoomTitle")) document.getElementById("chartRoomTitle").textContent = `Historical telemetry trend`;
if (document.getElementById("panelUnitLabel")) document.getElementById("panelUnitLabel").textContent = activeRoom.label;
if (document.getElementById("roomAnalyticsTitle")) document.getElementById("roomAnalyticsTitle").textContent = `${roomName} — Historical Trends & Analytics`;
if (document.getElementById("roomAnalyticsDesc")) document.getElementById("roomAnalyticsDesc").innerHTML = `Visualizing long-term particulate patterns at the AC air intake for <strong>${roomName} (${activeRoom.label})</strong> to distinguish temporary sensor spikes from persistent conditions.`;
if (document.getElementById("dustChartSensorBadge")) document.getElementById("dustChartSensorBadge").textContent = `${sensorId} · ${roomName}`;
if (document.getElementById("pmChartSensorBadge")) document.getElementById("pmChartSensorBadge").textContent = `${sensorId} · ${roomName}`;
if (document.getElementById("tableSensorBadge")) document.getElementById("tableSensorBadge").textContent = `${sensorId} — ${roomName} (${activeRoom.label})`;
if (document.getElementById("roomMonthlyTitle")) document.getElementById("roomMonthlyTitle").textContent = `${roomName} — Monthly Dust Trend`;
if (document.getElementById("roomMonthlyDesc")) document.getElementById("roomMonthlyDesc").innerHTML = `Automated monthly dust accumulation evaluation for <strong>${roomName} (${activeRoom.label})</strong>. Compares monthly average dust against the Admin Cleaning Threshold to provide timely maintenance recommendations.`;
if (document.getElementById("roomMonthlyThreshRoomName")) document.getElementById("roomMonthlyThreshRoomName").textContent = `${roomName} (${activeRoom.label})`;
if (document.getElementById("roomMonthlyChartTitle")) document.getElementById("roomMonthlyChartTitle").textContent = `${roomName} Monthly Dust Trend (%)`;
if (document.getElementById("roomMonthlyTableSub")) document.getElementById("roomMonthlyTableSub").textContent = `Showing monthly summaries for ${roomName} (${sensorId})`;
if (document.getElementById("roomLogsTitle")) document.getElementById("roomLogsTitle").textContent = `${roomName} — Maintenance Logs`;
if (document.getElementById("roomLogsDesc")) document.getElementById("roomLogsDesc").innerHTML = `Servicing history, filter mesh washings, and coil sanitization records for <strong>${roomName} (${activeRoom.label})</strong>.`;
if (document.getElementById("roomAlertsTitle")) document.getElementById("roomAlertsTitle").textContent = `${roomName} — Maintenance Alerts`;
if (document.getElementById("roomAlertsDesc")) document.getElementById("roomAlertsDesc").innerHTML = `Automated maintenance recommendations generated when <strong>${roomName} (${activeRoom.label})</strong> sustains persistent high dust conditions (&ge; 80% for 24 continuous hours).`;

// Highlight active room link in the Switcher
document.querySelectorAll("#roomSwitcherNav .room-side-nav-link").forEach(link => {
  if (link.getAttribute("data-room") === sensorId) {
    link.classList.add("active-room-pill");
  } else {
    link.classList.remove("active-room-pill");
  }
});

// DOM References — matched to new room.html element IDs
const DOM = {
  roomAlertBanner: document.getElementById("roomAlertBanner"),
  roomAlertMsg: document.getElementById("roomAlertMsg"),
  // Connection / status pill (new HTML uses these IDs)
  roomConnectionBadge: document.getElementById("roomConnectionBadge"),
  headerStatusDot: document.getElementById("headerStatusDot"),
  headerStatusText: document.getElementById("headerStatusText"),
  roomLastUpdated: document.getElementById("roomLastUpdated"),

  // Telemetry cards
  roomPm1Val: document.getElementById("roomPm1Val"),
  roomPm25Val: document.getElementById("roomPm25Val"),
  roomPm10Val: document.getElementById("roomPm10Val"),
  roomDustVal: document.getElementById("roomDustVal"),
  roomDustBadge: document.getElementById("roomDustBadge"),
  dustSliderDot: document.getElementById("dustSliderDot"),

  // Maintenance panel (new HTML)
  roomMaintPill: document.getElementById("roomMaintPill"),
  roomRecommendationText: document.getElementById("roomRecommendationText"),
  roomDecisionCard: document.getElementById("roomDecisionCard"),
  roomPersistentVal: document.getElementById("roomPersistentVal"),
  roomLastCleaned: document.getElementById("roomLastCleaned"),
  roomNextSchedule: document.getElementById("roomNextSchedule"),

  noHistoryOverlay: document.getElementById("noHistoryOverlay")
};

let roomHistoryChart = null;
let currentMetric = "dust";
let currentChartType = "bar";
let historicalRecords = [];
let allAnalyticsRecords = [];
let currentDaysFilter = 7;
let dustTrendChartInstance = null;
let pmTrendChartInstance = null;

// Shared: timestamp (ms) of the last recorded service.
// Set by listenToRoomMaintenance() and used by the cumulative tracker
// to show only readings AFTER the last service (fresh start after cleaning).
let lastServiceDateMs = 0;
let lastServiceDateLabel = "";

// Live stocked readings — accumulates incoming real-time sensor updates
// into the cumulative total until staff logs a maintenance record.
let liveStockedReadings = [];
let lastStockedRawTimestamp = 0;
let liveSensorPayload = null;
let currentCycleAvgDust = 0;
let currentCycleMaxDust = 0;
let currentCycleServiceMs = -1;
let latestAdminThreshold = (sensorId === "sensor1" || sensorId === "sensor2") ? 0.2 : 80.0;

// Gradual Cumulative Loading factor per reading:
// - Calibrated for CSUCC's 1–3 month filter cleaning cycle (0.01 => ~1.3%–2.5%/day in normal lab air,
//   reaching the 80% production cleaning threshold in ~1–3 months / 30–90 days, or sooner if air is dusty).
// - In demo mode (0.2% threshold), 2–3 readings (~5% dust) show 0.1% (Low), and 4–5 readings reach 0.2% (Alert).
const GRADUAL_CUMULATIVE_FACTOR = (sensorId === "sensor2") ? 0.25 : 0.01;

// -----------------------------------------------------------------------------
// Format Local Timestamp Helper (Philippine Standard Time)
// -----------------------------------------------------------------------------
function formatLocalTimestamp(rawTs) {
  if (!rawTs && rawTs !== 0) return "Waiting for sensor data...";
  const num = Number(rawTs);
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (!isNaN(dateObj.getTime())) {
    return dateObj.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) +
      " – " +
      dateObj.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
  }
  return String(rawTs);
}

// Telemetry arrives every 60 seconds. A node is offline if no update for > 300s (5 mins).
const SENSOR_OFFLINE_THRESHOLD_SEC = 300;
const roomLastDataReceivedAt = {};

function isSensorDataFresh(rawTs, sId) {
  const sid = sId || (typeof sensorId !== "undefined" ? sensorId : "");
  if (sid && roomLastDataReceivedAt[sid] && (Date.now() - roomLastDataReceivedAt[sid]) <= SENSOR_OFFLINE_THRESHOLD_SEC * 1000) {
    return true;
  }
  if (!rawTs && rawTs !== 0) return false;
  const num = Number(rawTs);
  if (isNaN(num) || num <= 0) return false;
  const tsMs = (num > 1500000000 && num < 9999999999) ? num * 1000 : num;
  const ageSec = (Date.now() - tsMs) / 1000;
  return ageSec >= -30 && ageSec <= SENSOR_OFFLINE_THRESHOLD_SEC;
}

function formatChartTime(rawTs) {
  if (!rawTs) return "";
  const num = Number(rawTs);
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (!isNaN(dateObj.getTime())) {
    return dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " +
      dateObj.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
  }
  return String(rawTs);
}

function formatDetailedTimestamp(rawTs) {
  if (!rawTs) return "";
  const num = Number(rawTs);
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (!isNaN(dateObj.getTime())) {
    return dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) + " " +
      dateObj.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
  }
  return String(rawTs);
}

// -----------------------------------------------------------------------------
// Status Classification Helper (Exact Capstone Rules)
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
  let alertBadgeText = "🟢 NO MAINTENANCE ALERT";
  let alertValText = "NO";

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
    alertBadgeText = "🔴 MAINTENANCE INSPECTION RECOMMENDED";
    alertValText = "YES";
    recommendationText = "Maintenance inspection recommended. Inspect the AC filter and determine whether cleaning is necessary.";
  } else if (status === "HIGH" || pct >= 80) {
    alertBadgeClass = "ok";
    alertBadgeText = "🟢 NO MAINTENANCE ALERT";
    alertValText = "NO";
    recommendationText = "High dust condition detected. Continue monitoring persistent conditions.";
  } else if (status === "MODERATE" || pct >= 40) {
    alertBadgeClass = "ok";
    alertBadgeText = "🟢 NO MAINTENANCE ALERT";
    alertValText = "NO";
    recommendationText = "Elevated dust condition. Continue monitoring.";
  } else {
    alertBadgeClass = "ok";
    alertBadgeText = "🟢 NO MAINTENANCE ALERT";
    alertValText = "NO";
    recommendationText = "Normal monitoring. No maintenance inspection is currently recommended.";
  }

  // Hours subtext
  let hoursSubtext = "No persistent high condition detected.";
  if (highHours >= 24 || maintenanceAlert) {
    hoursSubtext = "Persistent high condition reached. Maintenance inspection recommended.";
  } else if (highHours > 0) {
    hoursSubtext = "High condition is being monitored.";
  }

  return { status, actionText, badgeClass, pct, recommendationText, alertBadgeClass, alertBadgeText, alertValText, hoursSubtext };
}

// -----------------------------------------------------------------------------
// Auto-Initialize Firebase Structure for a Sensor (if missing)
// -----------------------------------------------------------------------------
// Called once on boot so that sensor2, sensor3, etc. get a skeleton node
// in Firebase even before the physical ESP32 device sends its first packet.
// This ensures the Trends tab and History chart do not remain permanently
// blank when a sensor has never posted data yet.
async function autoInitSensorStructure() {
  try {
    // Only create skeleton if /sensors/{sensorId} does not exist
    const sensorSnap = await get(ref(db, `sensors/${sensorId}`));
    if (!sensorSnap.exists()) {
      console.log(`[AirSense] Auto-initialising Firebase structure for ${sensorId}…`);

      // Determine current month/date strings
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const dd = String(now.getDate()).padStart(2, "0");
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const monthStr = `${yyyy}-${mm}`;
      const tsNow = Math.floor(Date.now() / 1000);

      // 1. /sensors/{sensorId} — skeleton live record
      await set(ref(db, `sensors/${sensorId}`), {
        pm1_0: 0,
        pm2_5: 0,
        pm10: 0,
        dust_percentage: 0,
        status: "LOW",
        high_dust_alert: false,
        maintenance_alert: false,
        high_condition_hours: 0,
        monthly_average_dust: 0,
        admin_cleaning_threshold: 70,
        monthly_cleaning_recommendation: false,
        daily_average_pm25: 0,
        daily_average_dust: 0,
        current_date: dateStr,
        timestamp: 0 // Skeleton record must have 0 timestamp so it does not falsely appear online
      });

      // 2. /history/{sensorId}/{push-key} — one seed reading so charts render
      const seedHistRef = ref(db, `history/${sensorId}`);
      // Use push to generate a unique key
      const newHistKey = push(seedHistRef);
      await set(newHistKey, {
        pm1_0: 0,
        pm2_5: 0,
        pm10: 0,
        dust_percentage: 0,
        status: "LOW",
        high_dust_alert: false,
        maintenance_alert: false,
        high_condition_hours: 0,
        monthly_average_dust: 0,
        monthly_cleaning_recommendation: false,
        timestamp: 0
      });

      // 3. /daily_summary/{sensorId}/{date} — seed daily entry
      await set(ref(db, `daily_summary/${sensorId}/${dateStr}`), {
        average_pm1_0: 0,
        average_pm2_5: 0,
        average_pm10: 0,
        dust_percentage: 0,
        status: "LOW",
        high_condition_hours: 0,
        maintenance_alert: false,
        sample_count: 0,
        timestamp: tsNow
      });

      // 4. /monthly_summary/{sensorId}/{YYYY-MM} — seed monthly entry
      await set(ref(db, `monthly_summary/${sensorId}/${monthStr}`), {
        average_dust_percentage: 0,
        highest_dust_percentage: 0,
        status: "LOW",
        sample_count: 0,
        updated_at: Date.now()
      });

      // 5. /settings/{sensorId}/cleaning_threshold — default threshold
      const threshSnap = await get(ref(db, `settings/${sensorId}/cleaning_threshold`));
      if (!threshSnap.exists()) {
        await set(ref(db, `settings/${sensorId}/cleaning_threshold`), 35);
      }

      console.log(`[AirSense] Firebase structure for ${sensorId} initialised.`);
    }
  } catch (err) {
    console.warn(`[AirSense] autoInitSensorStructure failed for ${sensorId}:`, err);
  }
}

// -----------------------------------------------------------------------------
// Live Telemetry Listener (/sensors/{sensorId}/)
// -----------------------------------------------------------------------------
function listenToLiveRoomSensor() {
  const sensorRef = ref(db, `sensors/${sensorId}`);
  let roomInitialLoaded = false;
  let roomPrevSensorTs = 0;

  onValue(sensorRef, (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.val();
      if (!data || typeof data !== "object") {
        setRoomWaitingState();
        return;
      }
      if (data.timestamp) {
        roomLastDataReceivedAt[sensorId] = Date.now();
      }
      roomInitialLoaded = true;
      roomPrevSensorTs = data.timestamp || 0;

      // Parse & clamp PM values to valid PMS5003 range (0–500 µg/m³)
      const pm1Raw = data.pm1_0 !== undefined ? Number(data.pm1_0) : 0;
      const pm25Raw = data.pm2_5 !== undefined ? Number(data.pm2_5) : 0;
      const pm10Raw = data.pm10 !== undefined ? Number(data.pm10) : 0;
      const pm1 = Math.max(0, Math.min(500, isNaN(pm1Raw) ? 0 : pm1Raw));
      const pm25 = Math.max(0, Math.min(500, isNaN(pm25Raw) ? 0 : pm25Raw));
      const pm10 = Math.max(0, Math.min(500, isNaN(pm10Raw) ? 0 : pm10Raw));
      const dustPctRaw = data.dust_percentage !== undefined ? Number(data.dust_percentage) : ((pm25 / 500) * 100);
      const dustPct = Math.max(0, Math.min(100, isNaN(dustPctRaw) ? 0 : dustPctRaw));
      const rawStatus = data.status || "";
      const rawMaintenanceAlert = Boolean(data.maintenance_alert) || Boolean(data.monthly_cleaning_recommendation);
      const rawHighHours = data.high_condition_hours !== undefined ? Number(data.high_condition_hours) : (dustPct >= 80 ? 1 : 0);
      const timestamp = data.timestamp || 0;
      latestSensorTimestamp = timestamp;
      liveSensorPayload = data;

      // Check if a maintenance cleaning was recorded recently for this unit
      // (from maintenance_logs, maintenance/{sensorId}, or data.last_cleaned_at)
      const lastCleanedSec = Number(data.last_cleaned_at || 0);
      const effectiveLastCleanedMs = Math.max(
        lastServiceDateMs || 0,
        lastCleanedSec > 0 ? lastCleanedSec * 1000 : 0
      );
      const msSinceClean = effectiveLastCleanedMs > 0 ? (Date.now() - effectiveLastCleanedMs) : Infinity;
      const isRecentlyCleaned = effectiveLastCleanedMs > 0 && msSinceClean < (24 * 60 * 60 * 1000);

      // Keep stocking incoming real-time sensor readings into the Cumulative Dust Tracker first
      // so currentCycleAvgDust reflects the latest live reading before evaluating alerts
      const toMs = (raw) => {
        const n = Number(raw) || 0;
        if (n <= 0) return 0;
        return (n < 100000000000) ? n * 1000 : n;
      };
      const liveTs = toMs(timestamp);
      if (liveTs > 1577836800000 && !isNaN(dustPct) && dustPct >= 0) {
        const isAfterService = lastServiceDateMs === 0 || liveTs > lastServiceDateMs;
        const isNewReading = !lastStockedRawTimestamp || timestamp !== lastStockedRawTimestamp;
        if (isAfterService && isNewReading) {
          lastStockedRawTimestamp = timestamp;
          liveStockedReadings.push({
            id: `live_${liveTs}_${liveStockedReadings.length}`,
            dust_percentage: dustPct,
            pm1_0: pm1,
            pm2_5: pm25,
            pm10: pm10,
            timestamp: timestamp
          });
          // Refresh tracker so total readings and dust level update in real-time!
          updateCumulativeDustTracker(allAnalyticsRecords);
        }
      }

      // An active maintenance recommendation ONLY applies when:
      // 1. True persistent high condition: dust >= 80% for 24 continuous hours, AND not serviced within last 24h
      // 2. High accumulated monthly condition: dust >= threshold with monthly recommendation, AND not serviced within last 24h
      // If dust is below threshold or unit was serviced within 24 hours, suppress alert completely.
      const isFivePctUnit = (sensorId === "sensor1" || sensorId === "sensor2");
      const rawThresh = Number(data.admin_cleaning_threshold);
      const minAlertDust = (!isNaN(rawThresh) && rawThresh > 0) ? rawThresh : (isFivePctUnit ? 0.2 : 80.0);
      latestAdminThreshold = minAlertDust;
      const remoteMonthlyDust = Number(data.monthly_average_dust) || 0;
      const cycleOrMonthlyDust = Math.max(
        Number((currentCycleAvgDust || 0).toFixed(1)),
        Number(remoteMonthlyDust.toFixed(1))
      );
      const effectiveDust = cycleOrMonthlyDust;
      const maintenanceAlertRaw = Boolean(data.maintenance_alert);
      const isFirebaseAlert = maintenanceAlertRaw || Boolean(data.monthly_cleaning_recommendation);
      const isTruePersistentAlert = (rawHighHours >= 24 && dustPct >= 80);
      const isTrueMonthlyAlert = (effectiveDust >= minAlertDust);
      const tsNum = Number(liveTs) || 0;
      const hasValidTelemetry = (tsNum > 1577836800 && tsNum < 100000000000) || (tsNum >= 1577836800000) || Boolean(roomLastDataReceivedAt[sensorId]);
      const rawMaintAlert = hasValidTelemetry && (isFirebaseAlert || isTruePersistentAlert || isTrueMonthlyAlert);
      let effectiveLiveTs = 0;
      if (tsNum > 1577836800 && tsNum < 100000000000) {
        effectiveLiveTs = tsNum * 1000;
      } else if (tsNum >= 1577836800000) {
        effectiveLiveTs = tsNum;
      } else if (roomLastDataReceivedAt[sensorId]) {
        effectiveLiveTs = roomLastDataReceivedAt[sensorId];
      }

      // Auto-heal: Clear legacy alert flags in Firebase for uninitialized nodes
      if (!hasValidTelemetry && (data.maintenance_alert || data.monthly_cleaning_recommendation)) {
        set(ref(db, `sensors/${sensorId}/maintenance_alert`), false).catch(() => {});
        set(ref(db, `sensors/${sensorId}/monthly_cleaning_recommendation`), false).catch(() => {});
      }

      const latchRes = (hasValidTelemetry && window.AirSenseAlertLatch)
        ? window.AirSenseAlertLatch.evaluate(sensorId, {
            rawTriggered: rawMaintAlert,
            effectiveDust,
            liveDustPct: dustPct,
            lastCleanedMs: effectiveLastCleanedMs,
            sensorTimestampMs: effectiveLiveTs,
            adminThresh: minAlertDust,
            highHours: rawHighHours
          })
        : { isAlert: rawMaintAlert, alertDust: effectiveDust };
      const maintenanceAlert = Boolean(hasValidTelemetry && latchRes.isAlert);
      const highHours = hasValidTelemetry ? rawHighHours : 0;

      // Online status check (within 150 seconds = Online, else Offline)
      const isOnline = isSensorDataFresh(timestamp, sensorId);

      // Update Connection Badge (new HTML uses sensor-online-pill + headerStatusDot/headerStatusText)
      if (DOM.roomConnectionBadge) {
        DOM.roomConnectionBadge.className = isOnline
          ? "sensor-online-pill"
          : "sensor-online-pill offline";
      }
      if (DOM.headerStatusDot) {
        DOM.headerStatusDot.className = isOnline
          ? "status-indicator-dot dot-online"
          : "status-indicator-dot dot-offline";
      }
      if (DOM.headerStatusText) {
        DOM.headerStatusText.textContent = isOnline ? "Sensor online" : "Sensor offline";
      }

      if (DOM.roomLastUpdated) {
        DOM.roomLastUpdated.textContent = formatLocalTimestamp(timestamp);
      }

      // Cache last known live telemetry for instantaneous 0ms display on future loads
      try {
        localStorage.setItem(`airsense_cache_live_${sensorId}`, JSON.stringify({
          timestamp,
          pm1_0: pm1,
          pm2_5: pm25,
          pm10: pm10,
          dust_percentage: dustPct,
          status: rawStatus,
          maintenance_alert: maintenanceAlert,
          high_condition_hours: highHours,
          monthly_average_dust: remoteMonthlyDust,
          admin_cleaning_threshold: minAlertDust
        }));
      } catch (_) {}
      window.dispatchEvent(new CustomEvent("airsense:live-updated", { detail: data }));

      // Update Metric Values (dust value shown without % — the HTML card has '%' in a separate span)
      if (DOM.roomPm1Val) DOM.roomPm1Val.textContent = pm1.toFixed(1);
      if (DOM.roomPm25Val) DOM.roomPm25Val.textContent = pm25.toFixed(1);
      if (DOM.roomPm10Val) DOM.roomPm10Val.textContent = pm10.toFixed(1);
      if (DOM.roomDustVal) DOM.roomDustVal.textContent = dustPct.toFixed(1);

      // Auto-fill Dust Level Before Servicing (%) fallback if history hasn't populated it
      const roomMaintDustEl = document.getElementById("roomMaintDustBefore");
      if (roomMaintDustEl && !roomMaintDustEl.dataset.manuallyEdited && !roomMaintDustEl.value) {
        roomMaintDustEl.value = effectiveDust.toFixed(1);
        roomMaintDustEl.dataset.liveOnly = "true";
      } else if (roomMaintDustEl && roomMaintDustEl.dataset.liveOnly === "true" && !roomMaintDustEl.dataset.manuallyEdited) {
        roomMaintDustEl.value = effectiveDust.toFixed(1);
      }

      // Automatically suggest the Reason for Cleaning in Service Notes if not manually edited
      const roomMaintNotesEl = document.getElementById("roomMaintNotes");
      if (roomMaintNotesEl && (!roomMaintNotesEl.dataset.manuallyEdited || !roomMaintNotesEl.value)) {
        if (highHours >= 24) {
          roomMaintNotesEl.value = `Persistent high dust condition detected (${highHours} hrs sustained above reference). Cleaned filter mesh to restore airflow.`;
        } else if (maintenanceAlert || effectiveDust >= latestAdminThreshold) {
          roomMaintNotesEl.value = `Maintenance dust threshold reached (${effectiveDust.toFixed(1)}% accumulation, threshold: ${latestAdminThreshold}%). Proactive filter mesh cleaning performed.`;
        } else {
          roomMaintNotesEl.value = `Routine preventive servicing (dust accumulation at ${effectiveDust.toFixed(1)}%). Mesh filter washed and inspected.`;
        }
      }

      // Move the slider dot on the track gauge
      if (DOM.dustSliderDot) {
        DOM.dustSliderDot.style.left = `${Math.min(100, Math.max(0, dustPct))}%`;
        DOM.dustSliderDot.style.background = dustPct >= 80 ? "#dc2626" : dustPct >= 40 ? "#d97706" : "#10b981";
      }

      const info = getStatusInfo(dustPct, rawStatus, maintenanceAlert, highHours);

      // Dust badge in the KPI card (uses dust-pill-badge classes)
      if (DOM.roomDustBadge) {
        DOM.roomDustBadge.className = `dust-pill-badge ${info.badgeClass}`;
        DOM.roomDustBadge.textContent = info.status;
      }

      // Maintenance panel - status pill & decision support card
      const isAcked = Boolean(latchRes && latchRes.isAcked);
      const isCrit = Boolean(maintenanceAlert || highHours >= 24);

      if (DOM.roomMaintPill) {
        if (isCrit && isAcked) {
          DOM.roomMaintPill.className = "maint-status-pill ack";
          DOM.roomMaintPill.style.background = "#fef3c7";
          DOM.roomMaintPill.style.color = "#b45309";
          DOM.roomMaintPill.style.border = "1px solid #fde68a";
          DOM.roomMaintPill.textContent = "● Acknowledged";
        } else if (isCrit) {
          DOM.roomMaintPill.className = "maint-status-pill crit";
          DOM.roomMaintPill.style.background = "";
          DOM.roomMaintPill.style.color = "";
          DOM.roomMaintPill.style.border = "";
          DOM.roomMaintPill.textContent = "● Alert";
        } else {
          DOM.roomMaintPill.className = "maint-status-pill ok";
          DOM.roomMaintPill.style.background = "";
          DOM.roomMaintPill.style.color = "";
          DOM.roomMaintPill.style.border = "";
          DOM.roomMaintPill.textContent = "● No alert";
        }
      }

      // Decision support box
      if (DOM.roomDecisionCard) {
        DOM.roomDecisionCard.className = isCrit ? "decision-support-box is-alert" : "decision-support-box";
      }
      if (DOM.roomRecommendationText) {
        if (isCrit && isAcked) {
          DOM.roomRecommendationText.textContent = `Alert acknowledged. Filter inspection & cleaning is scheduled (${effectiveDust.toFixed(1)}% accumulation).`;
        } else if (isCrit) {
          DOM.roomRecommendationText.textContent = info.recommendationText;
        } else {
          DOM.roomRecommendationText.textContent = "Normal monitoring. No maintenance inspection is currently recommended.";
        }
      }

      // Persistent HIGH value (maintenance spec row)
      if (DOM.roomPersistentVal) {
        const hrs = Math.min(24, Math.max(0, highHours));
        DOM.roomPersistentVal.textContent = hrs > 0 ? `${hrs} / 24 hrs` : "None";
        DOM.roomPersistentVal.style.color = maintenanceAlert || hrs >= 24 ? "#dc2626" : "";
      }

      // Critical Warning Banner (Only when maintenanceAlert == true AND not dismissed by OK)
      const shouldShowRoomBanner = maintenanceAlert && (!latchRes || latchRes.showBanner !== false);
      if (DOM.roomAlertBanner && DOM.roomAlertMsg) {
        if (shouldShowRoomBanner) {
          DOM.roomAlertBanner.classList.remove("hidden");
          const shownDust = effectiveDust >= minAlertDust ? effectiveDust : (latchRes && latchRes.alertDust !== undefined ? latchRes.alertDust : effectiveDust);
          DOM.roomAlertMsg.textContent = `Accumulated dust level reached ${shownDust.toFixed(1)}% in ${roomName} (threshold: ${minAlertDust}%). Inspect the AC filter and evaluate whether cleaning is necessary.`;
        } else {
          DOM.roomAlertBanner.classList.add("hidden");
        }
      }

      // ── Room Nav Alert Dot (SWITCH ROOM / AC UNIT sidebar) ──────────────────
      (function updateNavDot() {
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
        maintenanceAlert ? dot.classList.remove("hidden") : dot.classList.add("hidden");
      })();

      // Alerts Tab updates
      const roomAlertsStatusBanner = document.getElementById("roomAlertsStatusBanner");
      const roomAlertsIcon = document.getElementById("roomAlertsIcon");
      const roomAlertsHeading = document.getElementById("roomAlertsHeading");
      const roomAlertsSub = document.getElementById("roomAlertsSub");
      const roomAlertsHoursNum = document.getElementById("roomAlertsHoursNum");
      const roomAlertsProgressBar = document.getElementById("roomAlertsProgressBar");
      const roomAlertsTrackerBadge = document.getElementById("roomAlertsTrackerBadge");

      const isAlertActive = maintenanceAlert || highHours >= 24;
      if (roomAlertsStatusBanner) {
        if (isAlertActive) {
          roomAlertsStatusBanner.style.background = "#fef2f2";
          roomAlertsStatusBanner.style.borderColor = "#fecaca";
          if (roomAlertsIcon) { roomAlertsIcon.textContent = "🔴"; roomAlertsIcon.style.color = "#dc2626"; }
          if (roomAlertsHeading) { roomAlertsHeading.textContent = "Maintenance Inspection Recommended"; roomAlertsHeading.style.color = "#991b1b"; }
          if (roomAlertsSub) { roomAlertsSub.textContent = `Persistent high dust condition detected in ${roomName} (≥ 80% for 24 continuous hours). Inspect and clean AC filter.`; roomAlertsSub.style.color = "#7f1d1d"; }
        } else {
          roomAlertsStatusBanner.style.background = "#ecfdf5";
          roomAlertsStatusBanner.style.borderColor = "#a7f3d0";
          if (roomAlertsIcon) { roomAlertsIcon.textContent = "✓"; roomAlertsIcon.style.color = "#059669"; }
          if (roomAlertsHeading) { roomAlertsHeading.textContent = "No Active Maintenance Alert"; roomAlertsHeading.style.color = "#065f46"; }
          if (roomAlertsSub) { roomAlertsSub.textContent = `Dust levels for ${roomName} are operating within normal limits. Filter cleaning is not required at this time.`; roomAlertsSub.style.color = "#047857"; }
        }
      }

      if (roomAlertsHoursNum) {
        roomAlertsHoursNum.textContent = Math.min(24, Math.max(0, highHours));
      }
      if (roomAlertsProgressBar) {
        const pct = Math.min(100, Math.max(0, (highHours / 24) * 100));
        roomAlertsProgressBar.style.width = `${pct}%`;
        roomAlertsProgressBar.style.background = highHours >= 24 ? "#dc2626" : highHours > 0 ? "#d97706" : "#10b981";
      }
      if (roomAlertsTrackerBadge) {
        if (isAlertActive) {
          roomAlertsTrackerBadge.className = "maint-status-pill crit";
          roomAlertsTrackerBadge.style.background = "#fee2e2";
          roomAlertsTrackerBadge.style.color = "#dc2626";
          roomAlertsTrackerBadge.textContent = "CRITICAL";
        } else if (highHours > 0) {
          roomAlertsTrackerBadge.className = "maint-status-pill";
          roomAlertsTrackerBadge.style.background = "#fef3c7";
          roomAlertsTrackerBadge.style.color = "#d97706";
          roomAlertsTrackerBadge.textContent = "MONITORING";
        } else {
          roomAlertsTrackerBadge.className = "maint-status-pill ok";
          roomAlertsTrackerBadge.style.background = "#e6f7ef";
          roomAlertsTrackerBadge.style.color = "#059669";
          roomAlertsTrackerBadge.textContent = "NORMAL";
        }
      }

    } else {
      // No data at /sensors/{sensorId} — auto-init and then show waiting state
      autoInitSensorStructure();
      setRoomWaitingState();
    }
  }, (err) => {
    console.warn(`Error reading sensor ${sensorId}:`, err);
    setRoomWaitingState();
  });

  startRoomLivenessMonitor();
}

let latestSensorTimestamp = 0;
let roomLivenessTimer = null;

function startRoomLivenessMonitor() {
  if (roomLivenessTimer) return;
  roomLivenessTimer = setInterval(() => {
    if (!latestSensorTimestamp) return;
    const isOnline = isSensorDataFresh(latestSensorTimestamp);
    if (DOM.roomConnectionBadge) {
      DOM.roomConnectionBadge.className = isOnline ? "sensor-online-pill" : "sensor-online-pill offline";
    }
    if (DOM.headerStatusDot) {
      DOM.headerStatusDot.className = isOnline ? "status-indicator-dot dot-online" : "status-indicator-dot dot-offline";
    }
    if (DOM.headerStatusText) {
      DOM.headerStatusText.textContent = isOnline ? "Sensor online" : "Sensor offline";
    }
  }, 5000);
}

function setRoomWaitingState() {
  if (DOM.roomConnectionBadge) DOM.roomConnectionBadge.className = "sensor-online-pill waiting";
  if (DOM.headerStatusDot) DOM.headerStatusDot.className = "status-indicator-dot";
  if (DOM.headerStatusText) DOM.headerStatusText.textContent = "Waiting…";
  if (DOM.roomLastUpdated && (!DOM.roomLastUpdated.textContent || DOM.roomLastUpdated.textContent.includes("Connecting") || DOM.roomLastUpdated.textContent.includes("Waiting"))) {
    DOM.roomLastUpdated.textContent = "Waiting for sensor data...";
  }
  if (!latestSensorTimestamp) {
    if (DOM.roomPm1Val && DOM.roomPm1Val.textContent === "--") DOM.roomPm1Val.textContent = "--";
    if (DOM.roomPm25Val && DOM.roomPm25Val.textContent === "--") DOM.roomPm25Val.textContent = "--";
    if (DOM.roomPm10Val && DOM.roomPm10Val.textContent === "--") DOM.roomPm10Val.textContent = "--";
    if (DOM.roomDustVal && DOM.roomDustVal.textContent === "--") DOM.roomDustVal.textContent = "--";
    if (DOM.roomDustBadge) {
      DOM.roomDustBadge.className = "dust-pill-badge";
      DOM.roomDustBadge.textContent = "---";
    }
  }
  if (DOM.roomAlertBanner) DOM.roomAlertBanner.classList.add("hidden");
}

// -----------------------------------------------------------------------------
// History Listener (/history/{sensorId}/)
// -----------------------------------------------------------------------------
function listenToRoomHistory() {
  const historyQuery = query(ref(db, `history/${sensorId}`), limitToLast(60));

  onValue(historyQuery, (snapshot) => {
    if (snapshot.exists()) {
      const raw = snapshot.val();
      const records = [];
      Object.keys(raw).forEach((k) => {
        const item = raw[k];
        if (item && typeof item === "object") {
          const pm1Raw = Number(item.pm1_0 || 0);
          const pm25Raw = Number(item.pm2_5 || 0);
          const pm10Raw = Number(item.pm10 || 0);
          const dustRaw = item.dust_percentage !== undefined ? Number(item.dust_percentage) : ((pm25Raw / 500) * 100);
          records.push({
            id: k,
            pm1_0: Math.max(0, Math.min(500, isNaN(pm1Raw) ? 0 : pm1Raw)),
            pm2_5: Math.max(0, Math.min(500, isNaN(pm25Raw) ? 0 : pm25Raw)),
            pm10: Math.max(0, Math.min(500, isNaN(pm10Raw) ? 0 : pm10Raw)),
            dust_percentage: Math.max(0, Math.min(100, isNaN(dustRaw) ? 0 : dustRaw)),
            timestamp: item.timestamp || 0
          });
        }
      });

      records.sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));

      // 1. Filter out invalid/epoch timestamps (must be > Jan 1, 2020)
      const toMsHist = (raw) => {
        const n = Number(raw) || 0;
        if (n <= 0) return 0;
        return (n < 100000000000) ? n * 1000 : n;
      };
      const MIN_VALID_TIMESTAMP_MS = 1577836800000;
      const validRecords = records.filter(r => toMsHist(r.timestamp) > MIN_VALID_TIMESTAMP_MS);

      // 2. 15-minute historical interval spacing
      const spacedRecords = [];
      for (let i = 0; i < validRecords.length; i++) {
        const r = validRecords[i];
        const tsMs = toMsHist(r.timestamp);
        if (spacedRecords.length === 0) {
          spacedRecords.push(r);
        } else {
          const prevTsMs = toMsHist(spacedRecords[spacedRecords.length - 1].timestamp);
          if (tsMs - prevTsMs >= 14 * 60 * 1000) {
            spacedRecords.push(r);
          }
        }
      }

      // If spacedRecords has fewer than 5 records, keep validRecords so the chart displays rich data
      const displayRecords = spacedRecords.length >= 5 ? spacedRecords : (validRecords.length > 0 ? validRecords : records);
      allAnalyticsRecords = displayRecords;
      historicalRecords = displayRecords.slice(-60);

      // Cache historical records for instant 0ms chart render on future visits
      try {
        localStorage.setItem(`airsense_cache_hist_${sensorId}`, JSON.stringify(historicalRecords));
      } catch (_) {}
      window.dispatchEvent(new CustomEvent("airsense:history-updated"));

      // Render Dashboard historical telemetry chart
      if (historicalRecords.length > 0) {
        if (DOM.noHistoryOverlay) DOM.noHistoryOverlay.classList.add("hidden");
        renderHistoryChart();
      }

      // Populate Trends tab charts and Cumulative Tracker with error isolation
      try {
        updateAnalyticsCharts(allAnalyticsRecords);
      } catch (err) {
        console.warn("updateAnalyticsCharts error:", err);
      }

      try {
        updateCumulativeDustTracker(validRecords.length > 0 ? validRecords : records);
      } catch (err) {
        console.warn("updateCumulativeDustTracker error:", err);
      }

      if (historicalRecords.length > 0) {
        return;
      }
    }

    // No Data State
    historicalRecords = [];
    allAnalyticsRecords = [];
    updateAnalyticsCharts([]);
    if (DOM.noHistoryOverlay) DOM.noHistoryOverlay.classList.remove("hidden");
    if (roomHistoryChart) {
      roomHistoryChart.destroy();
      roomHistoryChart = null;
    }
  }, (err) => {
    console.warn(`History fetch error for ${sensorId}:`, err);
    if (DOM.noHistoryOverlay) DOM.noHistoryOverlay.classList.remove("hidden");
  });
}

// -----------------------------------------------------------------------------
// Cumulative Dust Accumulation Tracker (Post-Servicing Fresh Cycle)
//
// Calculates dust accumulation starting fresh after each recorded servicing.
// - If maintenance has been logged, ONLY readings recorded AFTER the last
//   service timestamp are included. Old pre-service records are excluded!
// - If no service has been logged yet, counts all valid records from install.
// - Auto-fills "Dust Level Before Servicing (%)" with the cumulative average
//   of the current post-service cycle.
// -----------------------------------------------------------------------------
function updateCumulativeDustTracker(records) {
  if (!records || !Array.isArray(records)) return;

  const firstDateEl = document.getElementById("cumulFirstReadingDate");
  const totalReadingsEl = document.getElementById("cumulTotalReadings");
  const avgDustEl = document.getElementById("cumulAvgPerReading");
  const totalDustEl = document.getElementById("cumulTotalDust");
  const progressBarEl = document.getElementById("cumulDustProgressBar");
  const progressLabelEl = document.getElementById("cumulProgressLabel");
  const roomMaintDustEl = document.getElementById("roomMaintDustBefore");
  const autoDustBadgeEl = document.getElementById("autoDustBadge");
  const trackerSubtitleEl = document.getElementById("cumulTrackerSubtitle");
  const firstLabelEl = document.getElementById("cumulFirstReadingLabel");

  // Helper to convert any raw timestamp (seconds or milliseconds) to ms
  const toMs = (raw) => {
    const n = Number(raw) || 0;
    if (n <= 0) return 0;
    return (n < 100000000000) ? n * 1000 : n;
  };

  // 1. Filter out invalid epoch/bogus timestamps (must be after Jan 1, 2020)
  const MIN_VALID_TIMESTAMP_MS = 1577836800000;
  const validRecords = (records || []).filter(r => toMs(r.timestamp) > MIN_VALID_TIMESTAMP_MS);

  // 2. Combine historical records with incoming live-stocked readings
  //    This keeps the total records stocking continuously until staff logs a servicing!
  const pool = [...validRecords];
  liveStockedReadings.forEach(lr => {
    const lrTs = toMs(lr.timestamp);
    if (lrTs <= MIN_VALID_TIMESTAMP_MS) return;
    const exists = pool.some(pr => Math.abs(toMs(pr.timestamp) - lrTs) < 3000);
    if (!exists) {
      pool.push(lr);
    }
  });
  pool.sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp));

  // 3. If a maintenance record exists, count all records AFTER that servicing.
  //    Old records from before the servicing are excluded — starting fresh and stocking up!
  let cycleRecords = pool;
  const hasServiceRecord = lastServiceDateMs > 0;
  const msSinceClean = hasServiceRecord ? (Date.now() - lastServiceDateMs) : Infinity;
  const isRecentlyCleaned = hasServiceRecord && msSinceClean < (24 * 60 * 60 * 1000);

  if (hasServiceRecord) {
    cycleRecords = pool.filter(r => toMs(r.timestamp) > lastServiceDateMs);
  }

  // Update subtitle & labels according to whether we're post-service or lifetime
  if (trackerSubtitleEl) {
    if (hasServiceRecord && lastServiceDateLabel) {
      trackerSubtitleEl.textContent = `Tracking dust condition percentage (0–100%) since servicing on ${lastServiceDateLabel} — resets after each maintenance log`;
    } else {
      trackerSubtitleEl.textContent = `Tracking sensor dust condition percentage (0–100%) from initial install to present — resets after each maintenance log`;
    }
  }

  if (firstLabelEl) {
    firstLabelEl.textContent = hasServiceRecord ? "Cycle Start" : "First Reading";
  }

  const totalDustBoxEl = document.getElementById("cumulTotalDustBox");

  // Reset cycle high-water mark only when the active service timestamp changes
  if (currentCycleServiceMs !== lastServiceDateMs) {
    currentCycleServiceMs = lastServiceDateMs;
    currentCycleMaxDust = 0;
  }

  // Case A: 0 records in current cycle (e.g. freshly cleaned or no new readings yet)
  if (cycleRecords.length === 0) {
    currentCycleAvgDust = 0;
    currentCycleMaxDust = 0;
    if (firstDateEl) {
      firstDateEl.textContent = hasServiceRecord && lastServiceDateLabel
        ? `Cleaned (${lastServiceDateLabel})`
        : "Awaiting data";
    }
    if (totalReadingsEl) totalReadingsEl.textContent = "0";
    if (avgDustEl) avgDustEl.textContent = "0.0%";
    if (totalDustEl) totalDustEl.textContent = "0.0%";
    if (totalDustBoxEl) totalDustBoxEl.style.background = "#059669";
    if (progressBarEl) progressBarEl.style.width = "0%";
    if (progressLabelEl) {
      progressLabelEl.textContent = hasServiceRecord
        ? `Clean filter (0%) — reset after servicing on ${lastServiceDateLabel || "record"}. Awaiting new sensor readings.`
        : "Clean filter (0%) — waiting for sensor history.";
    }

    if (autoDustBadgeEl) {
      autoDustBadgeEl.textContent = hasServiceRecord
        ? "● Fresh Clean (0%)"
        : "● Auto-filled from Sensor";
    }

    if (roomMaintDustEl && !roomMaintDustEl.dataset.manuallyEdited) {
      roomMaintDustEl.value = "0.0";
      delete roomMaintDustEl.dataset.liveOnly;
    }
    const roomMaintNotesElZero = document.getElementById("roomMaintNotes");
    if (roomMaintNotesElZero && (!roomMaintNotesElZero.dataset.manuallyEdited || !roomMaintNotesElZero.value)) {
      roomMaintNotesElZero.value = `Routine preventive servicing (dust accumulation at 0.0%). Mesh filter washed and inspected.`;
    }
    // Only update alert UI if unit was genuinely serviced and no active alert exists
    const isLiveAlertActive = Boolean(liveSensorPayload && (liveSensorPayload.maintenance_alert || liveSensorPayload.monthly_cleaning_recommendation));
    if (!isLiveAlertActive && isRecentlyCleaned) {
      if (DOM.roomAlertBanner) DOM.roomAlertBanner.classList.add("hidden");
      if (DOM.roomMaintPill) {
        DOM.roomMaintPill.className = "maint-status-pill ok";
        DOM.roomMaintPill.textContent = "● No alert";
      }
      if (DOM.roomDecisionCard) DOM.roomDecisionCard.className = "decision-support-box";
    }
    return;
  }

  // Case B: Gradual Cumulative Loading (0–100%) — strictly non-decreasing within a cycle!
  // Each reading adds a scaled incremental deposit (dust_percentage * GRADUAL_CUMULATIVE_FACTOR)
  // so 0% clean-air readings add +0.0% instead of diluting/decreasing the accumulated filter load.
  const totalCount = cycleRecords.length;
  const rawCumulative = cycleRecords.reduce((acc, r) => {
    const val = Math.max(0, Number(r.dust_percentage) || 0);
    return acc + (val * GRADUAL_CUMULATIVE_FACTOR);
  }, 0);
  const existingRemoteDust = Number(liveSensorPayload && liveSensorPayload.monthly_average_dust) || 0;
  const avgDust = Math.min(100, Math.max(existingRemoteDust, currentCycleMaxDust, rawCumulative));
  currentCycleMaxDust = avgDust;
  const peakDust = Math.min(100, Math.max(0, ...cycleRecords.map(r => Number(r.dust_percentage) || 0)));
  currentCycleAvgDust = avgDust;
  const roundedAvgDust = Number(avgDust.toFixed(1));

  // First reading in current cycle
  const firstRec = cycleRecords[0];
  const firstDate = new Date(toMs(firstRec.timestamp));
  const firstDateStr = firstDate.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  // Dynamic threshold from Firebase (0.2% in demo mode, 80% in official mode)
  const alertThresh = latestAdminThreshold;
  const modThresh = alertThresh <= 5 ? Number((alertThresh / 2).toFixed(2)) : 40;
  const levelColor = roundedAvgDust >= alertThresh ? "#dc2626" : roundedAvgDust >= modThresh ? "#d97706" : "#059669";
  const levelStatus = roundedAvgDust >= alertThresh ? "Alert — Cleaning Recommended" : roundedAvgDust >= modThresh ? "Moderate" : "Low";

  if (firstDateEl) firstDateEl.textContent = firstDateStr;
  if (totalReadingsEl) totalReadingsEl.textContent = totalCount.toLocaleString();
  if (avgDustEl) avgDustEl.textContent = `${peakDust.toFixed(1)}%`;
  if (totalDustEl) {
    totalDustEl.textContent = `${roundedAvgDust.toFixed(1)}%`;
  }
  if (totalDustBoxEl) {
    totalDustBoxEl.style.background = levelColor;
  }

  // Progress bar reflects 0–100% dust percentage matching the badge
  if (progressBarEl) {
    progressBarEl.style.width = `${roundedAvgDust}%`;
    progressBarEl.style.background = levelColor;
  }

  if (progressLabelEl) {
    if (hasServiceRecord && lastServiceDateLabel) {
      progressLabelEl.textContent = `${roundedAvgDust.toFixed(1)}% Dust Level (${levelStatus}) — since servicing on ${lastServiceDateLabel} (${totalCount} reading${totalCount === 1 ? "" : "s"})`;
    } else {
      progressLabelEl.textContent = `${roundedAvgDust.toFixed(1)}% Dust Level (${levelStatus}) — across ${totalCount} reading${totalCount === 1 ? "" : "s"}`;
    }
  }

  // Trigger alert banner ONLY when rounded cycle dust level meets or exceeds alertThresh
  const payloadTs = liveSensorPayload ? Number(liveSensorPayload.timestamp) : 0;
  const hasCycleTelemetry = totalCount > 0 || (payloadTs > 1577836800 && payloadTs < 100000000000) || (payloadTs >= 1577836800000);
  const isFirebaseAlert = hasCycleTelemetry && Boolean(liveSensorPayload && (liveSensorPayload.maintenance_alert || liveSensorPayload.monthly_cleaning_recommendation));
  const isTriggered = hasCycleTelemetry && (isFirebaseAlert || (roundedAvgDust >= alertThresh || latestHighHours >= 24));
  if (hasCycleTelemetry && roundedAvgDust > (Number(data && data.monthly_average_dust) || 0)) {
    set(ref(db, `sensors/${sensorId}/monthly_average_dust`), roundedAvgDust).catch(() => { });
  }
  const cycleTsMs = hasCycleTelemetry ? ((payloadTs > 1577836800 && payloadTs < 100000000000) ? payloadTs * 1000 : (payloadTs >= 1577836800000 ? payloadTs : Date.now())) : 0;
  const latchCheck = (hasCycleTelemetry && window.AirSenseAlertLatch)
    ? window.AirSenseAlertLatch.evaluate(sensorId, {
        rawTriggered: isTriggered,
        effectiveDust: roundedAvgDust,
        liveDustPct: roundedAvgDust,
        lastCleanedMs: lastServiceDateMs,
        sensorTimestampMs: cycleTsMs,
        adminThresh: alertThresh,
        highHours: latestHighHours
      })
    : { isAlert: isTriggered, alertDust: roundedAvgDust };
  if (latchCheck.isAlert) {
    const shouldShowBannerCumul = Boolean(!latchCheck || latchCheck.showBanner !== false);
    if (DOM.roomAlertBanner && DOM.roomAlertMsg) {
      if (shouldShowBannerCumul) {
        DOM.roomAlertBanner.classList.remove("hidden");
        DOM.roomAlertMsg.textContent = `Accumulated dust level reached ${roundedAvgDust.toFixed(1)}% in ${roomName} (threshold: ${alertThresh}%). Inspect the AC filter and evaluate whether cleaning is necessary.`;
      } else {
        DOM.roomAlertBanner.classList.add("hidden");
      }
    }
    const isAckedCumul = Boolean(latchCheck && latchCheck.isAcked);
    if (DOM.roomMaintPill) {
      if (isAckedCumul) {
        DOM.roomMaintPill.className = "maint-status-pill ack";
        DOM.roomMaintPill.style.background = "#fef3c7";
        DOM.roomMaintPill.style.color = "#b45309";
        DOM.roomMaintPill.style.border = "1px solid #fde68a";
        DOM.roomMaintPill.textContent = "● Acknowledged";
      } else {
        DOM.roomMaintPill.className = "maint-status-pill crit";
        DOM.roomMaintPill.style.background = "";
        DOM.roomMaintPill.style.color = "";
        DOM.roomMaintPill.style.border = "";
        DOM.roomMaintPill.textContent = "● Alert";
      }
    }
    if (DOM.roomDecisionCard) DOM.roomDecisionCard.className = "decision-support-box is-alert";
    if (DOM.roomRecommendationText) {
      if (isAckedCumul) {
        DOM.roomRecommendationText.textContent = `Alert acknowledged. Filter inspection & cleaning is scheduled (${roundedAvgDust.toFixed(1)}% accumulation).`;
      } else {
        DOM.roomRecommendationText.textContent = `Dust accumulation reached ${roundedAvgDust.toFixed(1)}% (≥ ${alertThresh}% threshold). AC filter inspection and cleaning is recommended.`;
      }
    }
    const roomAlertsStatusBanner = document.getElementById("roomAlertsStatusBanner");
    if (roomAlertsStatusBanner) {
      roomAlertsStatusBanner.style.background = "#fef2f2";
      roomAlertsStatusBanner.style.borderColor = "#fecaca";
      const icon = document.getElementById("roomAlertsIcon");
      const head = document.getElementById("roomAlertsHeading");
      const sub = document.getElementById("roomAlertsSub");
      if (icon) { icon.textContent = "🔴"; icon.style.color = "#dc2626"; }
      if (head) { head.textContent = "Maintenance Inspection Recommended"; head.style.color = "#991b1b"; }
      if (sub) { sub.textContent = `Accumulated dust level reached ${roundedAvgDust.toFixed(1)}% in ${roomName} (≥ ${alertThresh}% threshold). Inspect and clean AC filter.`; sub.style.color = "#7f1d1d"; }
    }
    const roomAlertsTrackerBadge = document.getElementById("roomAlertsTrackerBadge");
    if (roomAlertsTrackerBadge) {
      roomAlertsTrackerBadge.className = "maint-status-pill crit";
      roomAlertsTrackerBadge.style.background = "#fee2e2";
      roomAlertsTrackerBadge.style.color = "#dc2626";
      roomAlertsTrackerBadge.textContent = "CRITICAL";
    }
    const navLink = document.querySelector(`.room-side-nav-link[href*="sensor_id=${sensorId}"], .room-side-nav-link[data-room="${sensorId}"]`);
    if (navLink) {
      let dot = navLink.querySelector(".nav-alert-dot");
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "nav-alert-dot";
        navLink.appendChild(dot);
      }
      dot.classList.remove("hidden");
    }
    set(ref(db, `sensors/${sensorId}/maintenance_alert`), true).catch(() => { });
    set(ref(db, `sensors/${sensorId}/monthly_cleaning_recommendation`), true).catch(() => { });
  } else {
    const isLiveCrit = Boolean(liveSensorPayload && (liveSensorPayload.maintenance_alert || liveSensorPayload.monthly_cleaning_recommendation));
    if (!isLiveCrit) {
      if (DOM.roomAlertBanner) DOM.roomAlertBanner.classList.add("hidden");
      if (DOM.roomMaintPill) {
        DOM.roomMaintPill.className = "maint-status-pill ok";
        DOM.roomMaintPill.style.background = "";
        DOM.roomMaintPill.style.color = "";
        DOM.roomMaintPill.style.border = "";
        DOM.roomMaintPill.textContent = "● No alert";
      }
      if (DOM.roomDecisionCard) DOM.roomDecisionCard.className = "decision-support-box";
      if (DOM.roomRecommendationText) {
        DOM.roomRecommendationText.textContent = "Normal monitoring. No maintenance inspection is currently recommended.";
      }
      const navLink = document.querySelector(`.room-side-nav-link[href*="sensor_id=${sensorId}"], .room-side-nav-link[data-room="${sensorId}"]`);
      if (navLink) {
        const dot = navLink.querySelector(".nav-alert-dot");
        if (dot) dot.classList.add("hidden");
      }
    }
  }

  if (autoDustBadgeEl) {
    autoDustBadgeEl.textContent = hasServiceRecord
      ? "● Auto-filled (Since Last Clean)"
      : "● Auto-filled from Sensor";
  }

  // Auto-fill the "Dust Level Before Servicing" form field with 0–100% cycle percentage
  if (roomMaintDustEl && !roomMaintDustEl.dataset.manuallyEdited) {
    roomMaintDustEl.value = avgDust.toFixed(1);
    delete roomMaintDustEl.dataset.liveOnly;
  }
  const roomMaintNotesEl = document.getElementById("roomMaintNotes");
  if (roomMaintNotesEl && (!roomMaintNotesEl.dataset.manuallyEdited || !roomMaintNotesEl.value)) {
    if (latestHighHours >= 24) {
      roomMaintNotesEl.value = `Persistent high dust condition detected (${latestHighHours} hrs sustained above reference). Cleaned filter mesh to restore airflow.`;
    } else if (roundedAvgDust >= alertThresh) {
      roomMaintNotesEl.value = `Maintenance dust threshold reached (${roundedAvgDust.toFixed(1)}% accumulation, threshold: ${alertThresh}%). Proactive filter mesh cleaning performed.`;
    } else {
      roomMaintNotesEl.value = `Routine preventive servicing (dust accumulation at ${roundedAvgDust.toFixed(1)}%). Mesh filter washed and inspected.`;
    }
  }
}

// -----------------------------------------------------------------------------
// Render Historical Multi-Chart with Metric Switcher
// -----------------------------------------------------------------------------
// -----------------------------------------------------------------------------
// Fix Chart.js mouse coordinates under CSS `zoom` (e.g. body { zoom: 0.8 })
// -----------------------------------------------------------------------------
const zoomFixPlugin = {
  id: "zoomFixPlugin",
  beforeEvent(chart, args) {
    if (!args || !args.event) return;
    const zoom = parseFloat(getComputedStyle(document.body).zoom) || 1;
    if (zoom !== 1) {
      const e = args.event.native || args.event;
      const canvas = chart.canvas;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const clientX = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches && e.touches.length ? e.touches[0].clientY : e.clientY;
        if (typeof clientX === "number" && typeof clientY === "number") {
          args.event.x = (clientX - rect.left) / zoom;
          args.event.y = (clientY - rect.top) / zoom;
        }
      }
    }
  }
};

if (typeof Chart !== "undefined") {
  if (Chart.helpers && !Chart.helpers._zoomFixed) {
    const origGetRelativePosition = Chart.helpers.getRelativePosition;
    Chart.helpers.getRelativePosition = function (event, chart) {
      const zoom = parseFloat(getComputedStyle(document.body).zoom) || 1;
      if (zoom !== 1 && chart && chart.canvas) {
        const e = event.native || event;
        const rect = chart.canvas.getBoundingClientRect();
        const clientX = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches && e.touches.length ? e.touches[0].clientY : e.clientY;
        if (typeof clientX === "number" && typeof clientY === "number") {
          return {
            x: (clientX - rect.left) / zoom,
            y: (clientY - rect.top) / zoom
          };
        }
      }
      return origGetRelativePosition ? origGetRelativePosition.call(this, event, chart) : { x: 0, y: 0 };
    };
    Chart.helpers._zoomFixed = true;
  }
  try {
    Chart.register(zoomFixPlugin);
  } catch (_) { }
}

const dustZonesPlugin = {
  id: "dustZonesPlugin",
  beforeDraw(chart) {
    try {
      if (currentMetric !== "dust") return;
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales || !scales.y) return;
      const { left, right, top, bottom } = chartArea;
      const yScale = scales.y;

      const y100 = yScale.getPixelForValue(100);
      const y80 = yScale.getPixelForValue(80);
      const y40 = yScale.getPixelForValue(40);
      const y0 = yScale.getPixelForValue(0);

      ctx.save();

      // Red zone: 80-100% (Critical Alert / Cleaning Required)
      ctx.fillStyle = "rgba(239, 68, 68, 0.08)";
      ctx.fillRect(left, y100, right - left, y80 - y100);

      // Amber zone: 40-80% (Moderate Accumulation)
      ctx.fillStyle = "rgba(245, 158, 11, 0.06)";
      ctx.fillRect(left, y80, right - left, y40 - y80);

      // Green zone: 0-40% (Normal Condition)
      ctx.fillStyle = "rgba(16, 185, 129, 0.05)";
      ctx.fillRect(left, y40, right - left, y0 - y40);

      // 80% Threshold reference dashed line
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "rgba(220, 38, 38, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.moveTo(left, y80);
      ctx.lineTo(right, y80);
      ctx.stroke();

      // 80% Text Badge
      ctx.font = "600 10.5px Inter, sans-serif";
      ctx.fillStyle = "#dc2626";
      ctx.textAlign = "right";
      ctx.fillText("80% Critical (Clean Filter)", right - 8, y80 - 5);

      // 40% Threshold reference dashed line
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "rgba(217, 119, 6, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.moveTo(left, y40);
      ctx.lineTo(right, y40);
      ctx.stroke();

      // 40% Text Badge
      ctx.fillStyle = "#d97706";
      ctx.fillText("40% Moderate", right - 8, y40 - 5);

      ctx.restore();
    } catch (e) {
      console.warn("dustZonesPlugin render error:", e);
    }
  }
};

function renderHistoryChart() {
  try {
    const canvasEl = document.getElementById("roomHistoryChart");
    if (!canvasEl || historicalRecords.length === 0) return;
    if (canvasEl.parentElement) {
      canvasEl.parentElement.style.height = "280px";
      canvasEl.parentElement.style.minHeight = "260px";
    }
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;

    const records = historicalRecords.slice(-50);
    const labels = records.map(r => formatChartTime(r.timestamp));
    const dustData = records.map(r => Number((Number(r.dust_percentage) || 0).toFixed(1)));
    const pm1Data = records.map(r => Number((Number(r.pm1_0) || 0).toFixed(1)));
    const pm25Data = records.map(r => Number((Number(r.pm2_5) || 0).toFixed(1)));
    const pm10Data = records.map(r => Number((Number(r.pm10) || 0).toFixed(1)));

  let datasets = [];

  if (currentMetric === "dust") {
    datasets = [
      {
        label: "Dust Condition (%)",
        data: dustData,
        backgroundColor: dustData.map(v => v >= 80 ? "rgba(239, 68, 68, 0.85)" : (v >= 40 ? "rgba(245, 158, 11, 0.85)" : "rgba(16, 185, 129, 0.85)")),
        borderColor: dustData.map(v => v >= 80 ? "#dc2626" : (v >= 40 ? "#d97706" : "#059669")),
        borderWidth: 1.5,
        borderRadius: 4,
        maxBarThickness: 24,
        hoverBackgroundColor: dustData.map(v => v >= 80 ? "#ef4444" : (v >= 40 ? "#f59e0b" : "#10b981")),
        hoverBorderColor: "#0f172a",
        hoverBorderWidth: 2
      }
    ];
  } else if (currentMetric === "pm25") {
    datasets = [{
      label: "PM2.5 (Reference Driver) µg/m³",
      data: pm25Data,
      borderColor: "#0284c7",
      backgroundColor: "rgba(2, 132, 199, 0.8)",
      borderWidth: 1,
      borderRadius: 4,
      maxBarThickness: 24,
      hoverBackgroundColor: "#0284c7",
      hoverBorderColor: "#0f172a",
      hoverBorderWidth: 2
    }];
  } else if (currentMetric === "pm1") {
    datasets = [{
      label: "PM1.0 (Ultra-Fine) µg/m³",
      data: pm1Data,
      borderColor: "#8b5cf6",
      backgroundColor: "rgba(139, 92, 246, 0.8)",
      borderWidth: 1,
      borderRadius: 4,
      maxBarThickness: 24,
      hoverBackgroundColor: "#8b5cf6",
      hoverBorderColor: "#0f172a",
      hoverBorderWidth: 2
    }];
  } else if (currentMetric === "pm10") {
    datasets = [{
      label: "PM10 (Coarse Dust) µg/m³",
      data: pm10Data,
      borderColor: "#d97706",
      backgroundColor: "rgba(217, 119, 6, 0.8)",
      borderWidth: 1,
      borderRadius: 4,
      maxBarThickness: 24,
      hoverBackgroundColor: "#d97706",
      hoverBorderColor: "#0f172a",
      hoverBorderWidth: 2
    }];
  } else if (currentMetric === "all") {
    datasets = [
      {
        label: "PM1.0",
        data: pm1Data,
        borderColor: "#8b5cf6",
        backgroundColor: "rgba(139, 92, 246, 0.75)",
        borderWidth: 1,
        borderRadius: 3,
        hoverBackgroundColor: "#8b5cf6"
      },
      {
        label: "PM2.5",
        data: pm25Data,
        borderColor: "#0284c7",
        backgroundColor: "rgba(2, 132, 199, 0.75)",
        borderWidth: 1,
        borderRadius: 3,
        hoverBackgroundColor: "#0284c7"
      },
      {
        label: "PM10",
        data: pm10Data,
        borderColor: "#d97706",
        backgroundColor: "rgba(217, 119, 6, 0.75)",
        borderWidth: 1,
        borderRadius: 3,
        hoverBackgroundColor: "#d97706"
      }
    ];
  }

  if (roomHistoryChart) {
    roomHistoryChart.data.labels = labels;
    roomHistoryChart.data.datasets = datasets;
    if (roomHistoryChart.options.scales && roomHistoryChart.options.scales.y) {
      roomHistoryChart.options.scales.y.max = currentMetric === "dust" ? 100 : undefined;
      if (roomHistoryChart.options.scales.y.title) {
        roomHistoryChart.options.scales.y.title.text = currentMetric === "dust" ? "Dust Condition (%)" : "Concentration (µg/m³)";
      }
    }
    roomHistoryChart.update("none");
    return;
  }

  const interactionMode = currentMetric === "all" ? "index" : "nearest";

  roomHistoryChart = new Chart(ctx, {
    type: "bar",
    data: { labels, datasets },
    plugins: [dustZonesPlugin],
    options: {
      animation: { duration: 0 },
      responsive: true,
      maintainAspectRatio: false,
      events: ["mousemove", "mouseout", "click", "touchstart", "touchmove"],
      interaction: {
        mode: interactionMode,
        axis: "x",
        intersect: false
      },
      hover: {
        mode: interactionMode,
        axis: "x",
        intersect: false
      },
      plugins: {
        legend: {
          display: currentMetric === "all" // Only show Chart.js legend when comparing 'All' metrics
        },
        tooltip: {
          enabled: true,
          mode: interactionMode,
          axis: "x",
          intersect: false,
          animation: {
            duration: 0 // Zero lag: tooltip immediately snaps to the hovered bar
          },
          backgroundColor: "rgba(15, 23, 42, 0.95)",
          borderColor: "rgba(255, 255, 255, 0.15)",
          borderWidth: 1,
          titleColor: "#ffffff",
          titleFont: { family: "'Inter', sans-serif", size: 12, weight: 700 },
          bodyColor: "#e2e8f0",
          bodyFont: { family: "'Inter', sans-serif", size: 11.5 },
          padding: 12,
          cornerRadius: 8,
          boxPadding: 4,
          usePointStyle: true,
          callbacks: {
            title: (items) => {
              if (!items || items.length === 0) return "";
              const idx = items[0].dataIndex;
              const rec = records[idx];
              if (rec && rec.timestamp) {
                return formatDetailedTimestamp(rec.timestamp);
              }
              return items[0].label || "";
            },
            label: (item) => {
              const val = item.parsed.y;
              if (currentMetric === "dust") {
                let statusText = val >= 80 ? " (CRITICAL - Clean Filter)" : (val >= 40 ? " (MODERATE - Monitor)" : " (NORMAL)");
                return ` ${item.dataset.label}: ${val}%${statusText}`;
              }
              return ` ${item.dataset.label}: ${val} µg/m³`;
            }
          }
        }
      },
      scales: {
        y: {
          min: 0,
          max: currentMetric === "dust" ? 100 : undefined,
          title: {
            display: true,
            text: currentMetric === "dust" ? "Dust Condition (%)" : "Concentration (µg/m³)",
            color: "#1e293b",
            font: { family: "'Inter', sans-serif", size: 12, weight: 700 },
            padding: { bottom: 8 }
          },
          ticks: {
            color: "#475569",
            font: { family: "'Inter', sans-serif", size: 11, weight: 600 },
            stepSize: currentMetric === "dust" ? 20 : undefined,
            callback: (value) => currentMetric === "dust" ? `${value}%` : value
          },
          grid: {
            color: "rgba(0, 0, 0, 0.05)",
            drawBorder: false
          }
        },
        x: {
          ticks: {
            color: "#475569",
            font: { family: "'Inter', sans-serif", size: 11, weight: 600 },
            maxTicksLimit: records.length > 30 ? 8 : 12,
            maxRotation: 0,
            minRotation: 0,
            autoSkip: true,
            padding: 8
          },
          grid: {
            color: "rgba(0, 0, 0, 0.03)",
            drawBorder: false
          }
        }
      }
    }
  });
  } catch (err) {
    console.error("renderHistoryChart error:", err);
  }
}

// -----------------------------------------------------------------------------
// Maintenance Logs Listener for Room (Populates both Dashboard & Logs Tab)
// -----------------------------------------------------------------------------
function listenToRoomMaintenance() {
  const logsRef = ref(db, "maintenance_logs");
  const sensorLogsRef = ref(db, `maintenance/${sensorId}`);

  let directLogs = [];
  let mainLogs = [];

  const updateMaintenanceUI = () => {
    // Combine logs and deduplicate
    const combined = [...directLogs, ...mainLogs];
    const unique = [];
    const seen = new Set();
    combined.forEach(item => {
      const key = item.id || `${item.service_date}_${item.action_taken || item.action}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    });

    const getLogSortMs = (item) => {
      if (item.timestamp) {
        const n = Number(item.timestamp);
        if (n > 0) return (n < 100000000000) ? n * 1000 : n;
      }
      if (item.service_date) {
        const d = new Date(item.service_date).getTime();
        if (!isNaN(d)) return d;
      }
      return 0;
    };

    unique.sort((a, b) => getLogSortMs(b) - getLogSortMs(a));

    if (unique.length > 0) {
      const latest = unique[0];
      const sDate = latest.service_date || "Date not recorded";
      if (DOM.roomLastCleaned) {
        DOM.roomLastCleaned.textContent = sDate;
        DOM.roomLastCleaned.style.color = "";
      }
      const lastEl = document.getElementById("roomLogsLastDate");
      if (lastEl) lastEl.textContent = sDate;

      if (latest.service_date) {
        const minNextDate = new Date(latest.service_date);
        minNextDate.setMonth(minNextDate.getMonth() + 1);
        const maxNextDate = new Date(latest.service_date);
        maxNextDate.setMonth(maxNextDate.getMonth() + 3);
        const fmtMin = minNextDate.toLocaleDateString(undefined, { month: "short", day: "numeric" });
        const fmtMax = maxNextDate.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
        const formattedNext = `${fmtMin} – ${fmtMax}`;
        if (DOM.roomNextSchedule) {
          DOM.roomNextSchedule.textContent = `${fmtMin} – ${fmtMax} (1–3 mos)`;
          DOM.roomNextSchedule.style.color = "#059669";
        }
        const nextEl = document.getElementById("roomLogsNextDate");
        if (nextEl) nextEl.textContent = formattedNext;

        const isOverdue = Date.now() > maxNextDate.getTime();
        const statusEl = document.getElementById("roomLogsServiceStatus");
        if (statusEl) {
          statusEl.innerHTML = isOverdue
            ? `<span class="rec-badge" style="background:#fee2e2;color:#dc2626;">DUE FOR PM</span>`
            : `<span class="rec-badge" style="background:#e6f7ef;color:#059669;">UP TO DATE</span>`;
        }
      }

      const countEl = document.getElementById("roomLogsTotalCount");
      if (countEl) countEl.textContent = unique.length;

      // Render rows in roomMaintTableBody
      const tbody = document.getElementById("roomMaintTableBody");
      if (tbody) {
        tbody.innerHTML = unique.map(log => {
          const action = log.action_taken || log.action || "AC Filter Cleaning";
          const tech = log.performed_by || log.technician || "Facilities Staff";
          const dustVal = log.dust_level_before !== undefined && log.dust_level_before !== "" ? `${log.dust_level_before}%` : "--";
          const notes = log.notes || "—";
          return `
            <tr>
              <td><strong>${log.service_date || "--"}</strong></td>
              <td><span style="font-weight:600; color:#0f172a;">${action}</span></td>
              <td><span class="maint-status-pill" style="background:#f1f5f9; color:#475569;">${dustVal}</span></td>
              <td>${tech}</td>
              <td style="color:#64748b; font-size:12.5px;">${notes}</td>
            </tr>
          `;
        }).join("");
      }

      // Compute latest service cutoff timestamp so cumulative tracker starts fresh
      let sTs = 0;
      if (latest.timestamp) {
        const tsNum = Number(latest.timestamp);
        sTs = (tsNum > 0 && tsNum < 100000000000) ? tsNum * 1000 : tsNum;
      }
      if (!sTs && latest.service_date) {
        const parsedEnd = new Date(latest.service_date + "T23:59:59").getTime();
        if (!isNaN(parsedEnd)) {
          sTs = Math.min(Date.now(), parsedEnd);
        }
      }
      lastServiceDateMs = sTs;
      lastServiceDateLabel = latest.service_date || "";

      // Prune any live-stocked readings that occurred at or before the servicing
      liveStockedReadings = liveStockedReadings.filter(r => {
        const n = Number(r.timestamp) || 0;
        const ms = (n > 0 && n < 100000000000) ? n * 1000 : n;
        return ms > lastServiceDateMs;
      });

      // Recompute cumulative tracker to exclude old pre-servicing history
      updateCumulativeDustTracker(allAnalyticsRecords || []);
    } else {
      lastServiceDateMs = 0;
      lastServiceDateLabel = "";
      updateCumulativeDustTracker(allAnalyticsRecords || []);
      if (DOM.roomLastCleaned) {
        DOM.roomLastCleaned.textContent = "Not recorded";
        DOM.roomLastCleaned.style.color = "#94a3b8";
      }
      if (DOM.roomNextSchedule) {
        DOM.roomNextSchedule.textContent = "Not set";
        DOM.roomNextSchedule.style.color = "#94a3b8";
      }
      const tbody = document.getElementById("roomMaintTableBody");
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="padding: 24px; color: #94a3b8;">No maintenance records for ${roomName} yet. Use the form on the left to record servicing.</td></tr>`;
      }
    }
  };

  onValue(logsRef, (snapshot) => {
    mainLogs = [];
    if (snapshot.exists()) {
      const data = snapshot.val();
      Object.keys(data).forEach(k => {
        const item = data[k];
        if (item && typeof item === "object" && item.sensor_id === sensorId) {
          mainLogs.push({ id: k, ...item });
        }
      });
    }
    updateMaintenanceUI();
  }, err => console.warn("logsRef read error:", err));

  onValue(sensorLogsRef, (snapshot) => {
    directLogs = [];
    if (snapshot.exists()) {
      const data = snapshot.val();
      Object.keys(data).forEach(k => {
        const item = data[k];
        if (item && typeof item === "object") directLogs.push({ id: k, ...item });
      });
    }
    updateMaintenanceUI();
  }, err => console.warn(`maintenance/${sensorId} read error:`, err));
}

// -----------------------------------------------------------------------------
// Room Tab Panel Switcher (Dashboard ↔ Trends ↔ Logs ↔ Alerts)
// -----------------------------------------------------------------------------
function setupRoomTabs() {
  // Global callback hook when tab is switched via inline onclick
  window.onRoomTabSwitched = function (target) {
    try {
      const url = new URL(window.location);
      url.searchParams.set("tab", target);
      window.history.replaceState({}, "", url);
    } catch (_) { }

    if (target === "dashboard" && historicalRecords.length > 0) {
      setTimeout(() => renderHistoryChart(), 50);
    }
    if (target === "trends") {
      setTimeout(() => {
        if (allAnalyticsRecords.length > 0) {
          updateAnalyticsCharts(allAnalyticsRecords);
        }
        renderRoomMonthlyChart();
      }, 50);
    }
  };

  const tabBtns = document.querySelectorAll(".room-nav-tabs .room-tab-link[data-tab]");
  tabBtns.forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const target = btn.getAttribute("data-tab");
      if (typeof window.switchRoomTab === "function") {
        window.switchRoomTab(target);
      }
    });
  });

  // Auto-activate tab from query param or hash on initial page load
  const initialTab = urlParams.get("tab") || (window.location.hash ? window.location.hash.replace("#", "") : "");
  if (initialTab && ["dashboard", "trends", "logs", "alerts"].includes(initialTab)) {
    if (typeof window.switchRoomTab === "function") {
      window.switchRoomTab(initialTab);
    }
  }
}

// -----------------------------------------------------------------------------
// Quick Service Log Form (Inside Logs Tab)
// -----------------------------------------------------------------------------
function setupRoomLogsForm() {
  const dateInput = document.getElementById("roomMaintDate");
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().split("T")[0];
  }

  const dustEl = document.getElementById("roomMaintDustBefore");
  if (dustEl) {
    dustEl.addEventListener("input", () => {
      dustEl.dataset.manuallyEdited = "true";
    });
  }

  const btnAckRoom = document.getElementById("btnAckRoomAlert");
  if (btnAckRoom && !btnAckRoom.dataset.boundAck) {
    btnAckRoom.dataset.boundAck = "true";
    btnAckRoom.addEventListener("click", () => {
      const currentDust = currentCycleAvgDust || Number(DOM.roomDustVal ? DOM.roomDustVal.textContent : 0) || 0;
      if (window.AirSenseAlertLatch) {
        window.AirSenseAlertLatch.acknowledge(sensorId, currentDust);
      }
      if (DOM.roomAlertBanner) DOM.roomAlertBanner.classList.add("hidden");
      if (DOM.roomMaintPill) {
        DOM.roomMaintPill.className = "maint-status-pill ack";
        DOM.roomMaintPill.style.background = "#fef3c7";
        DOM.roomMaintPill.style.color = "#b45309";
        DOM.roomMaintPill.style.border = "1px solid #fde68a";
        DOM.roomMaintPill.textContent = "● Acknowledged";
      }
      if (DOM.roomDecisionCard) {
        DOM.roomDecisionCard.className = "decision-support-box is-alert";
      }
      if (DOM.roomRecommendationText) {
        DOM.roomRecommendationText.textContent = `Alert acknowledged. Filter inspection & cleaning is scheduled (${currentDust.toFixed(1)}% accumulation).`;
      }
    });
  }

  const notesEl = document.getElementById("roomMaintNotes");
  if (notesEl) {
    notesEl.addEventListener("input", () => {
      notesEl.dataset.manuallyEdited = "true";
    });
  }

  const saveBtn = document.getElementById("btnSaveRoomMaint");
  if (!saveBtn) return;

  saveBtn.addEventListener("click", async () => {
    const date = dateInput ? dateInput.value : "";
    const actionEl = document.getElementById("roomMaintAction");
    const techEl = document.getElementById("roomMaintTech");
    const dustBeforeVal = dustEl && dustEl.value !== "" ? parseFloat(dustEl.value) : 0;
    const notesVal = notesEl && notesEl.value.trim() ? notesEl.value.trim() : "Filter servicing recorded via Room Dashboard.";
    const feedback = document.getElementById("roomMaintFeedback");

    if (!date) {
      if (feedback) {
        feedback.className = "threshold-feedback error";
        feedback.textContent = "Please select a service date.";
        feedback.classList.remove("hidden");
      }
      return;
    }

    const action = actionEl ? actionEl.value : "Filter Wash & Mesh Cleaning";
    const tech = techEl && techEl.value.trim() ? techEl.value.trim() : "HVAC Facilities Team";

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";

    const newLog = {
      sensor_id: sensorId,
      ac_unit: `${roomName} (${activeRoom.label})`,
      service_date: date,
      action_taken: action,
      performed_by: tech,
      dust_level_before: dustBeforeVal,
      notes: notesVal,
      timestamp: Date.now()
    };

    try {
      // 1. Reset high condition hours, alert flags, and monthly dust on sensor FIRST!
      const resetThresh = (sensorId === "sensor1" || sensorId === "sensor2") ? 0.2 : 80.0;
      await set(ref(db, `sensors/${sensorId}/high_condition_hours`), 0);
      await set(ref(db, `sensors/${sensorId}/maintenance_alert`), false);
      await set(ref(db, `sensors/${sensorId}/monthly_cleaning_recommendation`), false);
      await set(ref(db, `sensors/${sensorId}/monthly_average_dust`), 0);
      await set(ref(db, `sensors/${sensorId}/last_cleaned_at`), Math.floor(Date.now() / 1000));
      await set(ref(db, `sensors/${sensorId}/admin_cleaning_threshold`), resetThresh);

      // 2. Immediately reset SMS trigger & cooldown state for this serviced AC unit
      if (window.AirSenseSMS && typeof window.AirSenseSMS.resetUnitSmsState === "function") {
        window.AirSenseSMS.resetUnitSmsState(sensorId, "Unit marked as Serviced");
      }

      // 3. Push to maintenance_logs and maintenance/{sensorId}
      const newLogRef = push(ref(db, "maintenance_logs"));
      await set(newLogRef, newLog);
      const roomMaintRef = push(ref(db, `maintenance/${sensorId}`));
      await set(roomMaintRef, newLog);

      // Immediately reset cumulative dust tracker to start fresh after this servicing
      lastServiceDateMs = newLog.timestamp;
      lastServiceDateLabel = newLog.service_date;
      currentCycleServiceMs = lastServiceDateMs;
      currentCycleMaxDust = 0;
      liveStockedReadings = [];
      lastStockedRawTimestamp = 0;
      if (window.AirSenseAlertLatch) {
        window.AirSenseAlertLatch.clearOnService(sensorId, newLog.timestamp);
      }
      updateCumulativeDustTracker(allAnalyticsRecords || []);

      // Immediately clear alert banner & status indicators in the UI
      if (DOM.roomAlertBanner) DOM.roomAlertBanner.classList.add("hidden");
      if (DOM.roomMaintPill) {
        DOM.roomMaintPill.className = "maint-status-pill ok";
        DOM.roomMaintPill.textContent = "● No alert";
      }
      if (DOM.roomPersistentVal) {
        DOM.roomPersistentVal.textContent = "None";
        DOM.roomPersistentVal.style.color = "";
      }
      if (DOM.roomDecisionCard) DOM.roomDecisionCard.className = "decision-support-box";
      if (DOM.roomRecommendationText) {
        DOM.roomRecommendationText.textContent = "Servicing recorded. Normal monitoring. No maintenance inspection is currently recommended.";
      }
      const roomAlertsStatusBanner = document.getElementById("roomAlertsStatusBanner");
      if (roomAlertsStatusBanner) {
        roomAlertsStatusBanner.style.background = "#ecfdf5";
        roomAlertsStatusBanner.style.borderColor = "#a7f3d0";
        const icon = document.getElementById("roomAlertsIcon");
        const head = document.getElementById("roomAlertsHeading");
        const sub = document.getElementById("roomAlertsSub");
        if (icon) { icon.textContent = "✓"; icon.style.color = "#059669"; }
        if (head) { head.textContent = "No Active Maintenance Alert"; head.style.color = "#065f46"; }
        if (sub) { sub.textContent = `Dust levels for ${roomName} are operating within normal limits. Filter cleaning is not required at this time.`; sub.style.color = "#047857"; }
      }
      const roomAlertsHoursNum = document.getElementById("roomAlertsHoursNum");
      if (roomAlertsHoursNum) roomAlertsHoursNum.textContent = "0";
      const roomAlertsProgressBar = document.getElementById("roomAlertsProgressBar");
      if (roomAlertsProgressBar) { roomAlertsProgressBar.style.width = "0%"; roomAlertsProgressBar.style.background = "#10b981"; }
      const roomAlertsTrackerBadge = document.getElementById("roomAlertsTrackerBadge");
      if (roomAlertsTrackerBadge) {
        roomAlertsTrackerBadge.className = "maint-status-pill ok";
        roomAlertsTrackerBadge.style.background = "#e6f7ef";
        roomAlertsTrackerBadge.style.color = "#059669";
        roomAlertsTrackerBadge.textContent = "NORMAL";
      }
      const navLink = document.querySelector(`.room-side-nav-link[href*="sensor_id=${sensorId}"], .room-side-nav-link[data-room="${sensorId}"]`);
      if (navLink) {
        const dot = navLink.querySelector(".nav-alert-dot");
        if (dot) dot.classList.add("hidden");
      }

      if (feedback) {
        feedback.className = "threshold-feedback success";
        feedback.textContent = "✓ Servicing record saved and maintenance alerts reset!";
        feedback.classList.remove("hidden");
        setTimeout(() => feedback.classList.add("hidden"), 4000);
      }

      if (notesEl) {
        notesEl.value = "";
        notesEl.dataset.manuallyEdited = "";
      }
      if (dustEl) {
        dustEl.dataset.manuallyEdited = "";
      }
    } catch (err) {
      console.error("Error saving maintenance log:", err);
      if (feedback) {
        feedback.className = "threshold-feedback error";
        feedback.textContent = "Error saving to Firebase: " + (err.message || err);
        feedback.classList.remove("hidden");
      }
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Maintenance Record";
    }
  });
}

// -----------------------------------------------------------------------------
// Metric Switcher Buttons (inside Historical Chart)
// -----------------------------------------------------------------------------
function setupMetricSwitcher() {
  const buttons = document.querySelectorAll(".mockup-switcher-btn");
  buttons.forEach(btn => {
    btn.addEventListener("click", () => {
      buttons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentMetric = btn.getAttribute("data-metric") || "dust";
      if (historicalRecords.length > 0) renderHistoryChart();
    });
  });
}


// =============================================================================
// Historical Trends & Analytics Engine (Active Room)
// =============================================================================

// Global view mode switcher inside Trends tab: all / historical / monthly
window.switchTrendsView = function (view) {
  const btnHist = document.getElementById("btnSubnavHistorical");
  const btnMonth = document.getElementById("btnSubnavMonthly");
  const secHist = document.getElementById("roomHistoricalAnalyticsSection");
  const secMonth = document.getElementById("roomMonthlyTrendSection");

  [btnHist, btnMonth].forEach(b => { if (b) b.classList.remove("active"); });

  if (view === "monthly") {
    if (btnMonth) btnMonth.classList.add("active");
    if (secHist) { secHist.classList.add("hidden"); secHist.style.display = "none"; }
    if (secMonth) { secMonth.classList.remove("hidden"); secMonth.style.display = "block"; }
    setTimeout(() => { renderRoomMonthlyChart(); }, 50);
  } else {
    // historical (default)
    if (btnHist) btnHist.classList.add("active");
    if (secHist) { secHist.classList.remove("hidden"); secHist.style.display = "block"; }
    if (secMonth) { secMonth.classList.add("hidden"); secMonth.style.display = "none"; }
    setTimeout(() => { if (allAnalyticsRecords.length > 0) updateAnalyticsCharts(allAnalyticsRecords); }, 50);
  }
};

let currentStatusFilter = 'all';
let currentSearchQuery = '';
let currentCustomRange = null;

// Global function for time range buttons (7, 14, 30, 'all')
window.changeTimeRange = function (days) {
  currentDaysFilter = days;
  currentCustomRange = null;

  // Clear manual inputs
  const inputEl = document.getElementById('manualDurationInput');
  const startEl = document.getElementById('manualStartDate');
  const endEl = document.getElementById('manualEndDate');
  if (inputEl) inputEl.value = '';
  if (startEl) startEl.value = '';
  if (endEl) endEl.value = '';

  const badgeWrap = document.getElementById('customRangeBadgeWrap');
  if (badgeWrap) badgeWrap.style.display = 'none';

  document.querySelectorAll('.range-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.getAttribute('data-days') == days) {
      btn.classList.add('active');
    }
  });

  if (allAnalyticsRecords.length > 0) {
    updateAnalyticsCharts(allAnalyticsRecords);
  }
};

// Apply custom duration filter (number + days/weeks/months)
window.applyManualDurationFilter = function () {
  const inputEl = document.getElementById('manualDurationInput');
  const unitEl = document.getElementById('manualUnitSelect');
  if (!inputEl || !unitEl) return;

  const val = parseInt(inputEl.value, 10);
  if (isNaN(val) || val <= 0) {
    alert("Please enter a valid positive number for duration.");
    inputEl.focus();
    return;
  }

  const unit = unitEl.value; // 'days', 'weeks', 'months'
  currentCustomRange = { mode: 'duration', value: val, unit: unit };

  // Remove active state from preset range buttons
  document.querySelectorAll('.range-btn').forEach(btn => btn.classList.remove('active'));

  // Clear date inputs
  const startEl = document.getElementById('manualStartDate');
  const endEl = document.getElementById('manualEndDate');
  if (startEl) startEl.value = '';
  if (endEl) endEl.value = '';

  updateCustomBadgeUI();

  if (allAnalyticsRecords.length > 0) {
    updateAnalyticsCharts(allAnalyticsRecords);
  }
};

// Apply manual date range filter (start date to end date)
window.applyManualDateRangeFilter = function () {
  const startEl = document.getElementById('manualStartDate');
  const endEl = document.getElementById('manualEndDate');
  if (!startEl || !endEl || !startEl.value || !endEl.value) {
    alert("Please choose both a start date and an end date.");
    return;
  }

  const startVal = startEl.value;
  const endVal = endEl.value;

  const startDateObj = new Date(startVal + 'T00:00:00');
  const endDateObj = new Date(endVal + 'T23:59:59.999');

  if (startDateObj > endDateObj) {
    alert("Start date cannot be after end date.");
    return;
  }

  currentCustomRange = {
    mode: 'dates',
    startDate: startVal,
    endDate: endVal,
    startTs: startDateObj.getTime(),
    endTs: endDateObj.getTime()
  };

  // Remove active state from preset range buttons
  document.querySelectorAll('.range-btn').forEach(btn => btn.classList.remove('active'));

  // Clear duration input
  const inputEl = document.getElementById('manualDurationInput');
  if (inputEl) inputEl.value = '';

  updateCustomBadgeUI();

  if (allAnalyticsRecords.length > 0) {
    updateAnalyticsCharts(allAnalyticsRecords);
  }
};

window.clearCustomTimeFilter = function () {
  currentCustomRange = null;
  const inputEl = document.getElementById('manualDurationInput');
  const startEl = document.getElementById('manualStartDate');
  const endEl = document.getElementById('manualEndDate');
  if (inputEl) inputEl.value = '';
  if (startEl) startEl.value = '';
  if (endEl) endEl.value = '';

  const badgeWrap = document.getElementById('customRangeBadgeWrap');
  if (badgeWrap) badgeWrap.style.display = 'none';

  window.changeTimeRange(7);
};

function updateCustomBadgeUI() {
  const badgeWrap = document.getElementById('customRangeBadgeWrap');
  const badgeText = document.getElementById('customRangeBadgeText');
  if (!badgeWrap || !badgeText) return;

  if (currentCustomRange) {
    badgeWrap.style.display = 'inline-flex';
    if (currentCustomRange.mode === 'duration') {
      badgeText.textContent = `Custom: Last ${currentCustomRange.value} ${currentCustomRange.unit}`;
    } else if (currentCustomRange.mode === 'dates') {
      badgeText.textContent = `Custom: ${currentCustomRange.startDate} to ${currentCustomRange.endDate}`;
    }
  } else {
    badgeWrap.style.display = 'none';
  }
}

// Global function for status / fail condition filter pills
window.changeStatusFilter = function (status) {
  currentStatusFilter = status;

  document.querySelectorAll('.filter-pill-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.getAttribute('data-status') === status) {
      btn.classList.add('active');
    }
  });

  if (allAnalyticsRecords.length > 0) {
    updateAnalyticsCharts(allAnalyticsRecords);
  }
};

// Reset filter
window.resetHistoricalFilter = function () {
  window.changeStatusFilter('all');
  window.clearCustomTimeFilter();
  const searchInput = document.getElementById('readingsSearchInput');
  if (searchInput) {
    searchInput.value = '';
    currentSearchQuery = '';
  }
};

// Search filter for table
window.filterHistoricalTable = function (query) {
  currentSearchQuery = query;
  if (allAnalyticsRecords.length > 0) {
    updateAnalyticsCharts(allAnalyticsRecords);
  }
};

// -----------------------------------------------------------------------------
// Format Chart X-Axis Label (short date + time, e.g. "Oct 27, 2:30 PM")
// Shows actual date/time so labels are unique even within the same day.
// -----------------------------------------------------------------------------
function formatDayLabel(timestamp) {
  if (!timestamp) return "?";
  const num = Number(timestamp);
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (isNaN(dateObj.getTime())) return "?";
  return dateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric'
  }) + ' ' + dateObj.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

// -----------------------------------------------------------------------------
// Downsample helper — evenly picks up to maxPoints from an array.
// Keeps first and last point always. Used only for CHART rendering.
// The full dataset is still used for the table.
// -----------------------------------------------------------------------------
function sampleRecords(records, maxPoints) {
  if (records.length <= maxPoints) return records;
  const result = [];
  const step = (records.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    result.push(records[Math.round(i * step)]);
  }
  return result;
}

function formatFullDate(timestamp) {
  if (!timestamp) return "Unknown";
  const num = Number(timestamp);
  const dateObj = new Date(num > 1500000000 && num < 9999999999 ? num * 1000 : num);
  if (isNaN(dateObj.getTime())) return "Unknown";
  return dateObj.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function getStatusBadge(dustPercentage) {
  if (dustPercentage < 40) {
    return '<span class="status-badge status-low">Low</span>';
  } else if (dustPercentage < 80) {
    return '<span class="status-badge status-moderate">Moderate</span>';
  } else {
    return '<span class="status-badge status-high">High</span>';
  }
}

function getStatusColor(dustPercentage) {
  if (dustPercentage < 40) return '#059669';
  else if (dustPercentage < 80) return '#f59e0b';
  else return '#dc2626';
}

function populateDailyReadingsTable(records) {
  const tableBody = document.getElementById('readingsTableBody');
  if (!tableBody) return;

  tableBody.innerHTML = '';

  if (!records || records.length === 0) {
    let emptyMsg = `No historical telemetry records found for ${roomName} (${sensorId})`;
    if (currentStatusFilter === 'fail') {
      emptyMsg = `🎉 No Fail readings (≥80%) recorded in this time range! Filter condition is clean and healthy.`;
    } else if (currentStatusFilter !== 'all') {
      emptyMsg = `No readings matching the "${currentStatusFilter}" filter in this time range.`;
    }
    tableBody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 36px; color: ${currentStatusFilter === 'fail' ? '#059669' : '#94a3b8'}; font-weight: 600;">${emptyMsg}</td></tr>`;
    return;
  }

  records.forEach((record) => {
    const row = document.createElement('tr');
    const dayLabel = formatDayLabel(record.timestamp);
    const dateObj = new Date(record.timestamp > 1500000000 && record.timestamp < 9999999999 ? record.timestamp * 1000 : record.timestamp);

    const dateStr = !isNaN(dateObj.getTime())
      ? dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
      : '--';
    const timeStr = !isNaN(dateObj.getTime())
      ? dateObj.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true })
      : '--';

    const dust = Number(record.dust_percentage) || 0;
    const pm25 = Number(record.pm2_5) || 0;
    const pm1 = Number(record.pm1_0) || 0;
    const pm10 = Number(record.pm10) || 0;

    row.innerHTML = `
      <td class="day-label"><strong>${dayLabel}</strong></td>
      <td>${dateStr}</td>
      <td>${timeStr}</td>
      <td><span style="color: ${getStatusColor(dust)}; font-weight: 700; font-size: 1rem;">${dust.toFixed(1)}%</span></td>
      <td>${pm25.toFixed(1)}</td>
      <td>${pm1.toFixed(1)}</td>
      <td>${pm10.toFixed(1)}</td>
      <td>${getStatusBadge(dust)}</td>
      <td><span class="sensor-cell-badge"><span class="sensor-cell-dot"></span>${sensorId}</span></td>
    `;

    tableBody.appendChild(row);
  });
}

function updateAnalyticsCharts(records) {
  if (!records || records.length === 0) {
    populateDailyReadingsTable([]);
    const statAvg = document.getElementById("statAvgDust");
    const statMax = document.getElementById("statMaxDust");
    const statAlert = document.getElementById("statAlertCount");
    const statAccum = document.getElementById("statAccumRate");
    if (statAvg) statAvg.textContent = "--%";
    if (statMax) statMax.textContent = "--%";
    if (statAlert) statAlert.textContent = "--";
    if (statAccum) statAccum.textContent = "--";
    return;
  }

  // 1. Filter records based on selected time range or manual custom range
  let timeFilteredRecords = records;

  if (currentCustomRange) {
    if (currentCustomRange.mode === 'duration') {
      const now = new Date();
      const cutoffDate = new Date(now);
      const val = currentCustomRange.value;
      const unit = currentCustomRange.unit;
      if (unit === 'days') {
        cutoffDate.setDate(cutoffDate.getDate() - val);
      } else if (unit === 'weeks') {
        cutoffDate.setDate(cutoffDate.getDate() - (val * 7));
      } else if (unit === 'months') {
        cutoffDate.setMonth(cutoffDate.getMonth() - val);
      }
      const cutoffTimestamp = cutoffDate.getTime();
      timeFilteredRecords = records.filter(r => {
        const recordTime = r.timestamp > 1500000000 && r.timestamp < 9999999999 ? r.timestamp * 1000 : r.timestamp;
        return recordTime >= cutoffTimestamp;
      });
    } else if (currentCustomRange.mode === 'dates') {
      timeFilteredRecords = records.filter(r => {
        const recordTime = r.timestamp > 1500000000 && r.timestamp < 9999999999 ? r.timestamp * 1000 : r.timestamp;
        return recordTime >= currentCustomRange.startTs && recordTime <= currentCustomRange.endTs;
      });
    }
  } else if (currentDaysFilter !== 'all') {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - currentDaysFilter);
    const cutoffTimestamp = cutoffDate.getTime();

    timeFilteredRecords = records.filter(r => {
      const recordTime = r.timestamp > 1500000000 && r.timestamp < 9999999999 ? r.timestamp * 1000 : r.timestamp;
      return recordTime >= cutoffTimestamp;
    });
  }

  // 2. Compute dynamic counts across the selected time range
  const countAll = timeFilteredRecords.length;
  const countFail = timeFilteredRecords.filter(r => (r.dust_percentage || 0) >= 80).length;
  const countWarning = timeFilteredRecords.filter(r => (r.dust_percentage || 0) >= 40 && (r.dust_percentage || 0) < 80).length;
  const countNormal = timeFilteredRecords.filter(r => (r.dust_percentage || 0) < 40).length;

  const bAll = document.getElementById('badgeCountAll');
  const bFail = document.getElementById('badgeCountFail');
  const bWarn = document.getElementById('badgeCountWarning');
  const bNorm = document.getElementById('badgeCountNormal');
  if (bAll) bAll.textContent = countAll;
  if (bFail) bFail.textContent = countFail;
  if (bWarn) bWarn.textContent = countWarning;
  if (bNorm) bNorm.textContent = countNormal;

  // 3. Apply status / fail condition filter
  let statusFiltered = timeFilteredRecords;
  if (currentStatusFilter === 'fail') {
    statusFiltered = timeFilteredRecords.filter(r => (r.dust_percentage || 0) >= 80);
  } else if (currentStatusFilter === 'warning') {
    statusFiltered = timeFilteredRecords.filter(r => (r.dust_percentage || 0) >= 40 && (r.dust_percentage || 0) < 80);
  } else if (currentStatusFilter === 'normal') {
    statusFiltered = timeFilteredRecords.filter(r => (r.dust_percentage || 0) < 40);
  }

  // 4. Update filter feedback banner
  const feedbackBar = document.getElementById('filterFeedbackBar');
  const feedbackText = document.getElementById('filterFeedbackText');
  const clearBtn = document.getElementById('btnClearFilter');

  let timeRangeDesc = '';
  if (currentCustomRange) {
    if (currentCustomRange.mode === 'duration') {
      timeRangeDesc = `custom window (Last ${currentCustomRange.value} ${currentCustomRange.unit})`;
    } else {
      timeRangeDesc = `custom dates (${currentCustomRange.startDate} to ${currentCustomRange.endDate})`;
    }
  } else {
    timeRangeDesc = currentDaysFilter === 'all' ? 'entire history' : `the last ${currentDaysFilter} days`;
  }

  if (feedbackBar && feedbackText) {
    feedbackBar.className = 'filter-feedback-bar';
    const isCustomActive = !!currentCustomRange;

    if (currentStatusFilter === 'fail') {
      feedbackBar.classList.add('feedback-fail');
      feedbackText.innerHTML = `🚨 <strong>Fail Filter Active:</strong> Showing <strong>${statusFiltered.length}</strong> critical event(s) (Dust condition &ge; 80%) across ${timeRangeDesc}.`;
      if (clearBtn) clearBtn.style.display = 'inline-flex';
    } else if (currentStatusFilter === 'warning') {
      feedbackBar.classList.add('feedback-warning');
      feedbackText.innerHTML = `⚠️ <strong>Moderate Filter Active:</strong> Showing <strong>${statusFiltered.length}</strong> elevated reading(s) (40% &ndash; 79%) across ${timeRangeDesc}.`;
      if (clearBtn) clearBtn.style.display = 'inline-flex';
    } else if (currentStatusFilter === 'normal') {
      feedbackBar.classList.add('feedback-normal');
      feedbackText.innerHTML = `✅ <strong>Normal Filter Active:</strong> Showing <strong>${statusFiltered.length}</strong> clean reading(s) (&lt; 40%) across ${timeRangeDesc}.`;
      if (clearBtn) clearBtn.style.display = 'inline-flex';
    } else if (isCustomActive) {
      feedbackBar.classList.add('feedback-normal');
      feedbackText.innerHTML = `🗓️ <strong>Custom Range Active:</strong> Showing <strong>${statusFiltered.length}</strong> record(s) across ${timeRangeDesc}.`;
      if (clearBtn) clearBtn.style.display = 'inline-flex';
    } else {
      feedbackText.innerHTML = `Showing all <strong>${countAll}</strong> historical telemetry records across ${timeRangeDesc}.`;
      if (clearBtn) clearBtn.style.display = 'none';
    }
  }

  // 5. Apply table text search query
  let tableRecords = statusFiltered;
  if (currentSearchQuery) {
    const q = currentSearchQuery.toLowerCase().trim();
    tableRecords = statusFiltered.filter(r => {
      const fullDate = formatFullDate(r.timestamp).toLowerCase();
      const dust = (r.dust_percentage || 0).toFixed(1);
      const dayLabel = formatDayLabel(r.timestamp).toLowerCase();
      return fullDate.includes(q) || dust.includes(q) || dayLabel.includes(q);
    });
  }

  // 6. Populate Table
  populateDailyReadingsTable(tableRecords);

  // 7. Calculate KPIs on filtered subset
  const targetRecords = statusFiltered.length > 0 ? statusFiltered : [];
  const dustData = targetRecords.map(r => Number((r.dust_percentage || 0).toFixed(1)));
  const sumDust = dustData.reduce((a, b) => a + b, 0);
  const avgDust = dustData.length > 0 ? (sumDust / dustData.length).toFixed(1) : "0.0";
  const maxDust = dustData.length > 0 ? Math.max(...dustData).toFixed(1) : "0.0";
  const highPointsCount = timeFilteredRecords.filter(r => (r.dust_percentage || 0) >= 80).length;

  let trendTrajectory = "Stable Condition";
  if (dustData.length >= 2) {
    const diff = dustData[dustData.length - 1] - dustData[0];
    if (diff > 5) trendTrajectory = "↗ Increasing";
    else if (diff < -5) trendTrajectory = "↘ Decreasing";
    else if (highPointsCount > 0 && dustData[dustData.length - 1] < 80) trendTrajectory = "⚡ Temporary Spike";
    else trendTrajectory = "→ Stable";
  } else if (currentStatusFilter === 'fail' && dustData.length > 0) {
    trendTrajectory = "⚠️ Fail Events Detected";
  } else if (currentStatusFilter === 'fail' && dustData.length === 0) {
    trendTrajectory = "✅ Zero Fail Events";
  }

  const statAvg = document.getElementById("statAvgDust");
  const statMax = document.getElementById("statMaxDust");
  const statAlert = document.getElementById("statAlertCount");
  const statAccum = document.getElementById("statAccumRate");
  if (statAvg) statAvg.textContent = `${avgDust}%`;
  if (statMax) statMax.textContent = `${maxDust}%`;
  if (statAlert) statAlert.textContent = `${highPointsCount} hrs`;
  if (statAccum) statAccum.textContent = trendTrajectory;

  // 8. Prepare chart data points
  // Downsample to max 100 points for chart readability.
  // The table (above) always receives the full statusFiltered set.
  const MAX_CHART_POINTS = 100;
  const chartRecords = sampleRecords(statusFiltered, MAX_CHART_POINTS);
  const labels = chartRecords.map(r => formatDayLabel(r.timestamp));
  const fullDates = chartRecords.map(r => formatFullDate(r.timestamp));
  const chartDustData = chartRecords.map(r => Number((r.dust_percentage || 0).toFixed(1)));
  const pm1Data = chartRecords.map(r => Number((r.pm1_0 || 0).toFixed(1)));
  const pm25Data = chartRecords.map(r => Number((r.pm2_5 || 0).toFixed(1)));
  const pm10Data = chartRecords.map(r => Number((r.pm10 || 0).toFixed(1)));

  // 1. Chart 1: Dust Condition Trend with Day Labels
  const canvasDust = document.getElementById("dustTrendChart");
  if (canvasDust) {
    const ctxDust = canvasDust.getContext("2d");
    if (ctxDust) {
      if (dustTrendChartInstance) {
        dustTrendChartInstance.destroy();
        dustTrendChartInstance = null;
      }

      dustTrendChartInstance = new Chart(ctxDust, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Dust Condition (%)",
              data: chartDustData,
              borderColor: "#2d6e52",
              backgroundColor: "rgba(45, 110, 82, 0.15)",
              borderWidth: 3,
              fill: true,
              tension: 0.4,
              pointBackgroundColor: chartDustData.map(d => getStatusColor(d)),
              pointBorderColor: "#ffffff",
              pointBorderWidth: 2,
              pointRadius: 6,
              pointHoverRadius: 8
            },
            {
              label: "80% High Threshold",
              data: labels.map(() => 80),
              borderColor: "#dc2626",
              borderDash: [8, 4],
              borderWidth: 2,
              pointRadius: 0,
              fill: false
            },
            {
              label: "40% Moderate Threshold",
              data: labels.map(() => 40),
              borderColor: "#f59e0b",
              borderDash: [6, 3],
              borderWidth: 2,
              pointRadius: 0,
              fill: false
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: "top",
              labels: {
                color: "#1f2937",
                font: { family: "'Inter', sans-serif", size: 12, weight: 600 },
                padding: 15,
                usePointStyle: true
              }
            },
            tooltip: {
              backgroundColor: "rgba(255, 255, 255, 0.98)",
              borderColor: "#2d6e52",
              borderWidth: 2,
              titleColor: "#1f2937",
              bodyColor: "#4b5563",
              padding: 12,
              cornerRadius: 8,
              titleFont: { size: 13, weight: 700 },
              bodyFont: { size: 12 },
              callbacks: {
                title: (ctx) => `${ctx[0].label} - ${fullDates[ctx[0].dataIndex]}`,
                label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y}%`,
                afterLabel: (ctx) => {
                  if (ctx.datasetIndex === 0) {
                    const val = ctx.parsed.y;
                    if (val < 40) return 'Status: Low - Normal condition';
                    else if (val < 80) return 'Status: Moderate - Monitor closely';
                    else return 'Status: High - Requires attention';
                  }
                }
              }
            }
          },
          scales: {
            y: {
              min: 0,
              max: 100,
              title: {
                display: true,
                text: "Dust Condition (%)",
                color: "#4b5563",
                font: { size: 12, weight: 600 }
              },
              ticks: {
                color: "#6b7280",
                font: { size: 11, weight: 600 },
                callback: (value) => value + '%'
              },
              grid: { color: "rgba(0, 0, 0, 0.06)" }
            },
            x: {
              title: {
                display: true,
                text: "Timeline (Days)",
                color: "#4b5563",
                font: { size: 12, weight: 600 }
              },
              ticks: {
                color: "#1f2937",
                font: { size: 11, weight: 700 },
                maxRotation: 45,
                minRotation: 0
              },
              grid: { color: "rgba(0, 0, 0, 0.04)" }
            }
          }
        }
      });
    }
  }

  // 2. Chart 2: PM2.5, PM1.0, PM10 Particulate Spectrum
  const canvasPM = document.getElementById("pmTrendChart");
  if (canvasPM) {
    const ctxPM = canvasPM.getContext("2d");
    if (ctxPM) {
      if (pmTrendChartInstance) {
        pmTrendChartInstance.destroy();
        pmTrendChartInstance = null;
      }

      pmTrendChartInstance = new Chart(ctxPM, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "PM2.5 (Reference Driver)",
              data: pm25Data,
              borderColor: "#2d6e52",
              backgroundColor: "rgba(45, 110, 82, 0.15)",
              borderWidth: 3,
              fill: true,
              tension: 0.4,
              pointBackgroundColor: "#2d6e52",
              pointBorderColor: "#ffffff",
              pointBorderWidth: 2,
              pointRadius: 6,
              pointHoverRadius: 8
            },
            {
              label: "PM1.0 (Ultra-Fine)",
              data: pm1Data,
              borderColor: "#9333ea",
              backgroundColor: "transparent",
              borderWidth: 2.5,
              tension: 0.4,
              pointBackgroundColor: "#9333ea",
              pointBorderColor: "#ffffff",
              pointBorderWidth: 2,
              pointRadius: 5,
              pointHoverRadius: 7
            },
            {
              label: "PM10 (Coarse Dust)",
              data: pm10Data,
              borderColor: "#f59e0b",
              backgroundColor: "transparent",
              borderWidth: 2.5,
              tension: 0.4,
              pointBackgroundColor: "#f59e0b",
              pointBorderColor: "#ffffff",
              pointBorderWidth: 2,
              pointRadius: 5,
              pointHoverRadius: 7
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: "top",
              labels: {
                color: "#1f2937",
                font: { family: "'Inter', sans-serif", size: 12, weight: 600 },
                padding: 15,
                usePointStyle: true
              }
            },
            tooltip: {
              backgroundColor: "rgba(255, 255, 255, 0.98)",
              borderColor: "#2d6e52",
              borderWidth: 2,
              titleColor: "#1f2937",
              bodyColor: "#4b5563",
              padding: 12,
              cornerRadius: 8,
              titleFont: { size: 13, weight: 700 },
              bodyFont: { size: 12 },
              callbacks: {
                title: (ctx) => `${ctx[0].label} - ${fullDates[ctx[0].dataIndex]}`,
                label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y} µg/m³`
              }
            }
          },
          scales: {
            y: {
              min: 0,
              title: {
                display: true,
                text: "Concentration (µg/m³)",
                color: "#4b5563",
                font: { size: 12, weight: 600 }
              },
              ticks: {
                color: "#6b7280",
                font: { size: 11, weight: 600 }
              },
              grid: { color: "rgba(0, 0, 0, 0.06)" }
            },
            x: {
              title: {
                display: true,
                text: "Timeline (Days)",
                color: "#4b5563",
                font: { size: 12, weight: 600 }
              },
              ticks: {
                color: "#1f2937",
                font: { size: 11, weight: 700 },
                maxRotation: 45,
                minRotation: 0
              },
              grid: { color: "rgba(0, 0, 0, 0.04)" }
            }
          }
        }
      });
    }
  }
}


// =============================================================================
// Monthly Dust Trend Engine (Active Room)
// =============================================================================

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const roomMonthlyState = {
  data: {},
  chart: null,
  threshold: 35
};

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
      icon: "\u26A0\uFE0F",
      isNeeded: true
    };
  }
  return {
    text: "CLEANING NOT YET NEEDED",
    badgeClass: "rec-badge-ok",
    icon: "\u2713",
    isNeeded: false
  };
}

function computeRoomMonthlySummary(dailyData, historyData) {
  const monthsMap = {};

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
  for (const mKey of Object.keys(monthsMap).sort()) {
    const item = monthsMap[mKey];
    let avgDust = 0;
    let totalSamples = 0;

    if (item.dailySampleCount > 0) {
      avgDust = item.dailyWeightedSum / item.dailySampleCount;
      totalSamples = item.dailySampleCount;
    } else if (item.histCount > 0) {
      avgDust = item.histSum / item.histCount;
      totalSamples = item.histCount;
    }

    const highestDust = Math.max(item.dailyMaxDust, item.histMaxDust);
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

function syncRoomMonthlySummaryToFirebase(computedData) {
  if (!computedData || Object.keys(computedData).length === 0) return;
  for (const [mKey, mObj] of Object.entries(computedData)) {
    const targetRef = ref(db, `monthly_summary/${sensorId}/${mKey}`);
    set(targetRef, mObj).catch(err => {
      console.warn(`Could not sync monthly_summary/${sensorId}/${mKey}:`, err);
    });
  }
}

function renderRoomMonthlyChart() {
  const chartCanvas = document.getElementById("roomMonthlyTrendChart");
  const overlay = document.getElementById("noRoomMonthlyChartOverlay");
  if (!chartCanvas) return;

  const months = Object.keys(roomMonthlyState.data || {}).sort();

  if (months.length === 0) {
    if (overlay) overlay.classList.remove("hidden");
    if (roomMonthlyState.chart) {
      roomMonthlyState.chart.destroy();
      roomMonthlyState.chart = null;
    }
    return;
  }
  if (overlay) overlay.classList.add("hidden");

  const labels = months.map(m => formatMonthLabel(m));
  const avgData = months.map(m => Number(roomMonthlyState.data[m].average_dust_percentage) || 0);
  const thresholdVal = Number(roomMonthlyState.threshold) || 35;
  const thresholdLineData = months.map(() => thresholdVal);

  const barColors = avgData.map(v => {
    if (v >= 80) return "rgba(220, 38, 38, 0.85)";
    if (v >= 40) return "rgba(245, 158, 11, 0.85)";
    return "rgba(45, 110, 82, 0.85)";
  });
  const borderColors = barColors.map(c => c.replace("0.85", "1"));

  if (roomMonthlyState.chart) {
    roomMonthlyState.chart.data.labels = labels;
    roomMonthlyState.chart.data.datasets[0].data = avgData;
    roomMonthlyState.chart.data.datasets[0].backgroundColor = barColors;
    roomMonthlyState.chart.data.datasets[0].borderColor = borderColors;
    roomMonthlyState.chart.data.datasets[1].data = thresholdLineData;
    roomMonthlyState.chart.data.datasets[1].label = `Threshold (${thresholdVal}%)`;
    roomMonthlyState.chart.update();
    return;
  }

  const ctx = chartCanvas.getContext("2d");
  roomMonthlyState.chart = new Chart(ctx, {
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
        legend: { display: true, position: "top", labels: { boxWidth: 12, font: { size: 11 } } },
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
          ticks: { font: { size: 11 } },
          grid: { display: false }
        }
      }
    }
  });
}

function renderRoomMonthlyTable() {
  const tbody = document.getElementById("roomMonthlyTableBody");
  if (!tbody) return;

  const months = Object.keys(roomMonthlyState.data || {}).sort().reverse();

  if (months.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="text-center" style="padding: 28px; color: var(--text-muted);">
          No monthly summary records found for this room.
        </td>
      </tr>`;
    return;
  }

  let html = "";
  months.forEach(mKey => {
    const rec = roomMonthlyState.data[mKey];
    const avg = Number(rec.average_dust_percentage) || 0;
    const highest = Number(rec.highest_dust_percentage) || 0;
    const status = rec.status || getMonthlyStatus(avg);
    const recInfo = getMonthlyRecommendation(avg, roomMonthlyState.threshold);

    const statusBadge = status === "HIGH"
      ? `<span class="dust-status-badge high" style="padding:2px 8px;font-size:0.75rem;">HIGH</span>`
      : status === "MODERATE"
        ? `<span class="dust-status-badge mod" style="padding:2px 8px;font-size:0.75rem;">MODERATE</span>`
        : `<span class="dust-status-badge low" style="padding:2px 8px;font-size:0.75rem;">LOW</span>`;

    const recBadge = `<span class="rec-badge ${recInfo.badgeClass}"><span>${recInfo.icon}</span>&nbsp;<span>${recInfo.text}</span></span>`;

    html += `
      <tr>
        <td class="font-bold">${formatMonthLongName(mKey)}</td>
        <td class="font-mono ${avg >= roomMonthlyState.threshold ? "text-red font-bold" : ""}">${avg.toFixed(1)}%</td>
        <td class="font-mono text-amber">${highest.toFixed(1)}%</td>
        <td>${statusBadge}</td>
        <td>${recBadge}</td>
      </tr>`;
  });

  tbody.innerHTML = html;
}

function updateRoomMonthlyKPIs() {
  const latestMonthEl = document.getElementById("roomKpiLatestMonth");
  const monthRangeEl = document.getElementById("roomKpiMonthRange");
  const avgDustEl = document.getElementById("roomKpiAvgDust");
  const avgDustSubEl = document.getElementById("roomKpiAvgDustSub");
  const highestDustEl = document.getElementById("roomKpiHighestDust");
  const cleaningRecEl = document.getElementById("roomKpiCleaningRec");
  const threshLabelEl = document.getElementById("roomMonthlyThreshLabel");
  const lblActiveTh = document.getElementById("lblRoomActiveThreshold");

  if (threshLabelEl) threshLabelEl.textContent = roomMonthlyState.threshold;
  if (lblActiveTh) lblActiveTh.textContent = `${roomMonthlyState.threshold}%`;

  const months = Object.keys(roomMonthlyState.data || {}).sort();

  if (months.length === 0) {
    if (latestMonthEl) latestMonthEl.textContent = "--";
    if (monthRangeEl) monthRangeEl.textContent = "No data yet";
    if (avgDustEl) { avgDustEl.textContent = "--%"; avgDustEl.className = "m-kpi-val"; }
    if (highestDustEl) highestDustEl.textContent = "--%";
    if (cleaningRecEl) cleaningRecEl.innerHTML = `<span class="rec-badge" style="background:#f1f5f9;color:var(--text-muted)">STANDBY</span>`;
    return;
  }

  const latestKey = months[months.length - 1];
  const rec = roomMonthlyState.data[latestKey];
  const avg = Number(rec.average_dust_percentage) || 0;
  const highest = Number(rec.highest_dust_percentage) || 0;
  const recInfo = getMonthlyRecommendation(avg, roomMonthlyState.threshold);

  if (latestMonthEl) latestMonthEl.textContent = formatMonthLongName(latestKey);
  if (monthRangeEl) monthRangeEl.textContent = `${rec.sample_count || Object.keys(roomMonthlyState.data).length} record(s) processed`;

  if (avgDustEl) {
    avgDustEl.textContent = `${avg.toFixed(1)}%`;
    avgDustEl.className = avg >= roomMonthlyState.threshold
      ? "m-kpi-val text-red"
      : avg >= 40 ? "m-kpi-val text-amber" : "m-kpi-val text-teal";
  }
  if (avgDustSubEl) {
    avgDustSubEl.textContent = avg >= roomMonthlyState.threshold
      ? `Exceeds threshold (${roomMonthlyState.threshold}%)`
      : `Within safe limit (< ${roomMonthlyState.threshold}%)`;
  }

  if (highestDustEl) highestDustEl.textContent = `${highest.toFixed(1)}%`;
  if (cleaningRecEl) {
    cleaningRecEl.innerHTML = `<span class="rec-badge ${recInfo.badgeClass}"><span>${recInfo.icon}</span>&nbsp;<span>${recInfo.text}</span></span>`;
  }
}

function saveRoomCleaningThreshold() {
  const inputEl = document.getElementById("roomMonthlyThreshInput");
  const feedbackEl = document.getElementById("roomMonthlyThreshFeedback");
  const btnEl = document.getElementById("btnSaveRoomThreshold");
  if (!inputEl) return;

  const numVal = Number(inputEl.value.trim());
  if (isNaN(numVal) || numVal < 0 || numVal > 100) {
    if (feedbackEl) {
      feedbackEl.className = "threshold-feedback error";
      feedbackEl.innerHTML = "<span>\u26A0\uFE0F Enter a valid percentage between 0 and 100.</span>";
      feedbackEl.classList.remove("hidden");
    }
    return;
  }

  if (btnEl) btnEl.disabled = true;
  set(ref(db, `settings/${sensorId}/cleaning_threshold`), numVal)
    .then(() => {
      roomMonthlyState.threshold = numVal;
      if (feedbackEl) {
        feedbackEl.className = "threshold-feedback success";
        feedbackEl.innerHTML = `<span>\u2713 Cleaning threshold saved as <strong>${numVal}%</strong> for ${roomName}!</span>`;
        feedbackEl.classList.remove("hidden");
        setTimeout(() => feedbackEl.classList.add("hidden"), 3000);
      }
      renderRoomMonthlyChart();
      renderRoomMonthlyTable();
      updateRoomMonthlyKPIs();
    })
    .catch(err => {
      if (feedbackEl) {
        feedbackEl.className = "threshold-feedback error";
        feedbackEl.innerHTML = `<span>\u2715 Failed to save: ${err.message || err}</span>`;
        feedbackEl.classList.remove("hidden");
      }
    })
    .finally(() => {
      if (btnEl) btnEl.disabled = false;
    });
}

function listenToRoomMonthlyTrend() {
  const btnSave = document.getElementById("btnSaveRoomThreshold");
  if (btnSave) btnSave.addEventListener("click", saveRoomCleaningThreshold);

  // 1. Cleaning Threshold listener
  onValue(ref(db, `settings/${sensorId}/cleaning_threshold`), snap => {
    roomMonthlyState.threshold = snap.exists() ? (Number(snap.val()) || 35) : 35;
    const inputEl = document.getElementById("roomMonthlyThreshInput");
    if (inputEl) inputEl.value = roomMonthlyState.threshold;
    renderRoomMonthlyChart();
    renderRoomMonthlyTable();
    updateRoomMonthlyKPIs();
  }, err => console.warn(`settings/${sensorId}/cleaning_threshold:`, err));

  // 2. Daily summary and history listener for month computation
  let cachedDaily = {}, cachedHistory = {}, cachedLiveSensor = null;

  const evaluate = () => {
    const computed = computeRoomMonthlySummary(cachedDaily, cachedHistory);
    if (Object.keys(computed).length > 0) {
      roomMonthlyState.data = { ...roomMonthlyState.data, ...computed };
      renderRoomMonthlyChart();
      renderRoomMonthlyTable();
      updateRoomMonthlyKPIs();
      syncRoomMonthlySummaryToFirebase(computed);
    } else {
      // Fallback: if no daily_summary or history yet but we have a live reading,
      // synthesise a minimal monthly entry so the chart is not permanently blank.
      if (cachedLiveSensor && typeof cachedLiveSensor === "object") {
        const now = new Date();
        const mKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
        const dust = Number(cachedLiveSensor.dust_percentage) || 0;
        const fallback = {};
        fallback[mKey] = {
          month: mKey,
          average_dust_percentage: Number(dust.toFixed(2)),
          highest_dust_percentage: Number(dust.toFixed(2)),
          status: dust >= 80 ? "HIGH" : dust >= 40 ? "MODERATE" : "LOW",
          sample_count: 1,
          updated_at: Date.now()
        };
        roomMonthlyState.data = { ...roomMonthlyState.data, ...fallback };
      }
      renderRoomMonthlyChart();
      renderRoomMonthlyTable();
      updateRoomMonthlyKPIs();
    }
  };

  onValue(ref(db, `daily_summary/${sensorId}`), snap => {
    cachedDaily = snap.exists() ? snap.val() : {};
    evaluate();
  }, err => console.warn(`daily_summary/${sensorId}:`, err));

  // Reuse history from listenToRoomHistory to eliminate duplicate heavy downloads
  window.addEventListener("airsense:history-updated", () => {
    cachedHistory = allAnalyticsRecords;
    evaluate();
  });

  // Reuse live sensor data from listenToLiveRoomSensor to eliminate duplicate queries
  window.addEventListener("airsense:live-updated", (e) => {
    cachedLiveSensor = e.detail;
    if (Object.keys(cachedDaily).length === 0 && (!cachedHistory || Object.keys(cachedHistory).length === 0)) {
      evaluate();
    }
  });

  // 3. Direct monthly summary listener
  onValue(ref(db, `monthly_summary/${sensorId}`), snap => {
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
          roomMonthlyState.data = { ...roomMonthlyState.data, ...cleanData };
          renderRoomMonthlyChart();
          renderRoomMonthlyTable();
          updateRoomMonthlyKPIs();
        }
      }
    }
  }, err => console.warn(`monthly_summary/${sensorId}:`, err));
}

// -----------------------------------------------------------------------------
// Instant Cache Hydration: Render last known telemetry and history in < 5ms
// -----------------------------------------------------------------------------
function hydrateFromCache() {
  try {
    const rawLive = localStorage.getItem(`airsense_cache_live_${sensorId}`);
    if (rawLive) {
      const data = JSON.parse(rawLive);
      if (data && typeof data === "object") {
        const timestamp = data.timestamp || 0;
        const pm1 = Number(data.pm1_0) || 0;
        const pm25 = Number(data.pm2_5) || 0;
        const pm10 = Number(data.pm10) || 0;
        const dustPct = Number(data.dust_percentage) || 0;
        const status = data.status || "LOW";
        const highHours = Number(data.high_condition_hours) || 0;
        const isAlert = Boolean(data.maintenance_alert);

        if (timestamp && DOM.roomLastUpdated) {
          DOM.roomLastUpdated.textContent = formatLocalTimestamp(timestamp);
        }
        if (DOM.roomDustVal) DOM.roomDustVal.textContent = dustPct.toFixed(1);
        if (DOM.roomPm1Val) DOM.roomPm1Val.textContent = pm1.toFixed(1);
        if (DOM.roomPm25Val) DOM.roomPm25Val.textContent = pm25.toFixed(1);
        if (DOM.roomPm10Val) DOM.roomPm10Val.textContent = pm10.toFixed(1);

        if (DOM.dustSliderDot) {
          DOM.dustSliderDot.style.left = `${Math.min(100, Math.max(0, dustPct))}%`;
          DOM.dustSliderDot.style.background = dustPct >= 80 ? "#dc2626" : dustPct >= 40 ? "#d97706" : "#10b981";
        }

        const info = getStatusInfo(dustPct, status, isAlert, highHours);
        if (DOM.roomDustBadge) {
          DOM.roomDustBadge.className = `dust-pill-badge ${info.badgeClass}`;
          DOM.roomDustBadge.textContent = info.status;
        }
        if (DOM.roomMaintPill) {
          DOM.roomMaintPill.className = isAlert ? "maint-status-pill crit" : "maint-status-pill ok";
          DOM.roomMaintPill.textContent = isAlert ? "● Alert" : "● No alert";
        }
        if (DOM.roomRecommendationText) {
          DOM.roomRecommendationText.textContent = info.recommendationText;
        }
        if (DOM.roomDecisionCard) {
          DOM.roomDecisionCard.className = isAlert ? "decision-support-box is-alert" : "decision-support-box";
        }
      }
    }

    const rawHist = localStorage.getItem(`airsense_cache_hist_${sensorId}`);
    if (rawHist) {
      const hist = JSON.parse(rawHist);
      if (Array.isArray(hist) && hist.length > 0) {
        historicalRecords = hist;
        allAnalyticsRecords = hist;
        if (DOM.noHistoryOverlay) DOM.noHistoryOverlay.classList.add("hidden");
        renderHistoryChart();
      }
    }
  } catch (err) {
    console.warn("[AirSense] hydrateFromCache error:", err);
  }
}

// -----------------------------------------------------------------------------
// Boot
// -----------------------------------------------------------------------------
let listenersAttached = false;
function attachAllRoomListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  listenToLiveRoomSensor();
  listenToRoomHistory();
  listenToRoomMaintenance();
  listenToRoomMonthlyTrend();

  // Expose to window for resize/tab updates
  window.historicalRecords = historicalRecords;
  window.renderHistoryChart = renderHistoryChart;
  window.roomHistoryChart = roomHistoryChart;

  // Failsafe auto-render timer once page styles and layout have settled
  setTimeout(() => {
    if (historicalRecords.length > 0) {
      renderHistoryChart();
    }
  }, 100);
}

function boot() {
  // 1. Instantly hydrate cached values and chart in 0ms (no waiting for network)
  hydrateFromCache();

  setupRoomTabs();
  setupMetricSwitcher();
  setupRoomLogsForm();

  // Ensure Chart handles window resizing seamlessly
  window.addEventListener("resize", () => {
    if (roomHistoryChart) {
      try { roomHistoryChart.resize(); } catch (_) {}
    }
  });

  // 2. Authenticate first, then attach listeners to prevent unauthenticated Permission Denied errors
  onAuthStateChanged(auth, (user) => {
    if (user) {
      attachAllRoomListeners();
      if (sensorId !== "sensor1") {
        autoInitSensorStructure().catch(() => {});
      }
    }
  });

  signInAnonymously(auth).then(() => {
    attachAllRoomListeners();
  }).catch((err) => {
    console.warn("Auth fallback in room.js:", err);
    attachAllRoomListeners();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}

