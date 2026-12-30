/**
 * ==============================================================================
 * AirSense - Nav Notification Badge Engine (nav-notif.js)
 * ==============================================================================
 * Shared across ALL pages (dashboard, ac-units, room, analytics, maintenance, alerts).
 *
 * Shows a blinking red dot on the AC Units nav link (and any room-specific nav link)
 * when a monitored unit has an active maintenance_alert in Firebase.
 * ==============================================================================
 */

import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import "./sms-notifier.js";

const firebaseConfig = {
  apiKey: "AIzaSyCBHaLqf5MqXBCJPsU1BJwqM6P2mi6AU-w",
  authDomain: "airsense-ba372.firebaseapp.com",
  databaseURL: "https://airsense-ba372-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "airsense-ba372",
  storageBucket: "airsense-ba372.firebasestorage.app",
  messagingSenderId: "409387199979",
  appId: "1:409387199979:web:8efa7cbb7c631f6a84bdae"
};

const NAV_APP_NAME = "nav-notif-app";
let app;
try {
  app = getApp(NAV_APP_NAME);
} catch (e) {
  app = initializeApp(firebaseConfig, NAV_APP_NAME);
}

const auth = getAuth(app);
const db   = getDatabase(app);

const SENSOR_IDS = ["sensor1", "sensor2", "sensor3"];
const alertState = { sensor1: false, sensor2: false, sensor3: false };
const navLatestServiceMs = { sensor1: 0, sensor2: 0, sensor3: 0 };

function getOrCreateDot(link) {
  let dot = link.querySelector(".nav-alert-dot");
  if (!dot) {
    dot = document.createElement("span");
    dot.className = "nav-alert-dot hidden";
    link.appendChild(dot);
  }
  return dot;
}

function findRoomNavLinks(sensorId) {
  return document.querySelectorAll(
    `.room-side-nav-link[data-room="${sensorId}"], .room-side-nav-link[href*="sensor_id=${sensorId}"]`
  );
}

function updateNavDots() {
  let anyAlert = false;
  SENSOR_IDS.forEach(sensorId => {
    if (alertState[sensorId]) anyAlert = true;
    const links = findRoomNavLinks(sensorId);
    links.forEach(link => {
      const dot = getOrCreateDot(link);
      if (alertState[sensorId]) {
        dot.classList.remove("hidden");
      } else {
        dot.classList.add("hidden");
      }
    });
  });

  // Also update the unified "AC Units" sidebar link if any unit has an active alert
  const acUnitsLinks = document.querySelectorAll('.room-side-nav-link[href="ac-units.html"]');
  acUnitsLinks.forEach(link => {
    const dot = getOrCreateDot(link);
    if (anyAlert) {
      dot.classList.remove("hidden");
    } else {
      dot.classList.add("hidden");
    }
  });
}

function startListeners() {
  const latestNavSensorData = {};

  const evaluateNavSensorAlert = (sensorId, data) => {
    if (!data) { alertState[sensorId] = false; return; }
    const lastCleanedAt = Number(data.last_cleaned_at || 0);
    const lastCleanedMs = Math.max(
      lastCleanedAt > 0 ? lastCleanedAt * 1000 : 0,
      navLatestServiceMs[sensorId] || 0
    );
    const msSinceClean = lastCleanedMs > 0 ? (Date.now() - lastCleanedMs) : Infinity;
    const isRecentlyCleaned = lastCleanedMs > 0 && msSinceClean < (24 * 60 * 60 * 1000);
    const isFivePctUnit = (sensorId === "sensor1" || sensorId === "sensor2");
    const minAlertDust = (data.admin_cleaning_threshold !== undefined && !isNaN(Number(data.admin_cleaning_threshold))) ? Number(data.admin_cleaning_threshold) : (isFivePctUnit ? 0.2 : 80);
    const pm25Raw = data.pm2_5 !== undefined ? Number(data.pm2_5) : 0;
    const dustPct = data.dust_percentage !== undefined ? Number(data.dust_percentage) : ((pm25Raw / 500) * 100);
    const effectiveDust = Number((Number(data.monthly_average_dust) || 0).toFixed(1));
    const rawHighHours = Number(data.high_condition_hours || data.high_hours || 0);
    const isFirebaseAlert = Boolean(data.maintenance_alert) || Boolean(data.monthly_cleaning_recommendation);
    const tsNum = Number(data.timestamp) || 0;
    const hasValidTelemetry = (tsNum > 1577836800 && tsNum < 100000000000) || (tsNum >= 1577836800000);
    const rawAlert = hasValidTelemetry && (
      isFirebaseAlert ||
      (rawHighHours >= 24 && dustPct >= 80) ||
      (effectiveDust >= minAlertDust)
    );
    let sensorTsMs = 0;
    if (tsNum > 1577836800 && tsNum < 100000000000) {
      sensorTsMs = tsNum * 1000;
    } else if (tsNum >= 1577836800000) {
      sensorTsMs = tsNum;
    }
    const latchRes = (hasValidTelemetry && window.AirSenseAlertLatch)
      ? window.AirSenseAlertLatch.evaluate(sensorId, {
          rawTriggered: rawAlert,
          effectiveDust,
          liveDustPct: dustPct,
          lastCleanedMs,
          sensorTimestampMs: sensorTsMs,
          adminThresh: minAlertDust
        })
      : { isAlert: rawAlert };
    alertState[sensorId] = Boolean(hasValidTelemetry && latchRes.isAlert);
  };

  const maintLogsRef = ref(db, "maintenance_logs");
  onValue(maintLogsRef, (snap) => {
    const data = snap.val();
    SENSOR_IDS.forEach(id => { navLatestServiceMs[id] = 0; });
    if (data && typeof data === "object") {
      Object.values(data).forEach(log => {
        if (!log || !log.sensor_id) return;
        const sid = log.sensor_id;
        if (!(sid in navLatestServiceMs)) return;
        let logTsMs = 0;
        if (log.timestamp) {
          const n = Number(log.timestamp);
          logTsMs = (n > 0 && n < 100000000000) ? n * 1000 : n;
        }
        if (!logTsMs && log.service_date) {
          const endOfDay = new Date(log.service_date + "T23:59:59").getTime();
          if (!isNaN(endOfDay)) logTsMs = Math.min(Date.now(), endOfDay);
        }
        if (logTsMs > (navLatestServiceMs[sid] || 0)) navLatestServiceMs[sid] = logTsMs;
      });
    }
    SENSOR_IDS.forEach(id => {
      if (id in latestNavSensorData) {
        evaluateNavSensorAlert(id, latestNavSensorData[id]);
      }
    });
    updateNavDots();
  }, () => {});

  SENSOR_IDS.forEach(sensorId => {
    const sensorRef = ref(db, `sensors/${sensorId}`);
    onValue(sensorRef, (snapshot) => {
      const data = snapshot.val();
      latestNavSensorData[sensorId] = data;
      evaluateNavSensorAlert(sensorId, data);
      updateNavDots();
    }, () => {});
  });

  window.addEventListener("airsense:alert-acknowledged", () => {
    SENSOR_IDS.forEach(id => {
      if (id in latestNavSensorData) {
        evaluateNavSensorAlert(id, latestNavSensorData[id]);
      }
    });
    updateNavDots();
  });
}

function boot() {
  signInAnonymously(auth).catch(() => {});
  onAuthStateChanged(auth, (user) => {
    if (user) startListeners();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
