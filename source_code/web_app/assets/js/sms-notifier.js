/**
 * ==============================================================================
 * AirSense — SMS Notification System Engine & Dark-Theme Settings UI
 * (assets/js/sms-notifier.js)
 * ==============================================================================
 * Implements:
 *   Task 1: SMS Trigger Logic, Per-Unit Anti-Spam Cooldown/Throttling, &
 *           Immediate Resolution Reset (when marked "Serviced" or dust drops
 *           back to normal baseline < 40%).
 *   Task 2: Actionable SMS Message Composition Strategy:
 *           "AirSense Alert: High dust accumulation detected in [Room Name] - [AC Unit Label]. Maintenance inspection recommended. View live status: [Dashboard URL]"
 *   Task 3: Dark-Themed Notification Settings UI (Deep Greens, Yellow Accents,
 *           Crisp White Text) with validated Philippine Phone Number(s) input
 *           (+63 9XX XXX XXXX) and smooth Global Enable/Disable Toggle Switch.
 * ==============================================================================
 */

import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, set, get, push } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCBHaLqf5MqXBCJPsU1BJwqM6P2mi6AU-w",
  authDomain: "airsense-ba372.firebaseapp.com",
  databaseURL: "https://airsense-ba372-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "airsense-ba372"
};

const app  = getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db   = getDatabase(app);

const LS_SETTINGS_KEY = "airsense_sms_settings_v1";
const LS_STATE_KEY    = "airsense_sms_state_v1";
const LS_LOGS_KEY     = "airsense_sms_logs_v1";

const SENSOR_IDS = ["sensor1", "sensor2", "sensor3"];
const SENSOR_OFFLINE_THRESHOLD_SEC = 150;
const NORMAL_BASELINE_DUST_MAX = 40; // Below 40% is LOW / Normal baseline

const TEXTBEE_DEFAULT_API_KEY   = "txb_9DPe3zLfl3jpgT8JFscauUnqDMknRFf5";
const TEXTBEE_DEFAULT_DEVICE_ID = "6aeae7d014743c91ef5ac055";

// Default Notification Settings
const DEFAULT_SETTINGS = {
  enabled: true,
  phoneNumbers: ["+639514559229"],
  cooldownSeconds: 21600, // 6 hours anti-spam cooldown per unit
  previewUnit: "sensor1",
  textbeeApiKey: TEXTBEE_DEFAULT_API_KEY,
  textbeeDeviceId: TEXTBEE_DEFAULT_DEVICE_ID,
  updatedAt: 0
};

// Runtime State
let smsSettings = loadLocalSettings();
let unitThrottleState = loadLocalThrottleState();
let smsDispatchLogs = loadLocalLogs();
const latestServiceMs = { sensor1: 0, sensor2: 0, sensor3: 0 };
const latestSensorSnapshot = {};
const dispatchInFlight = {};

// ─── 1. PHILIPPINE PHONE NUMBER VALIDATION & FORMATTING (+63) ────────────────

/**
 * Validates and normalizes a single Philippine mobile number to E.164 (+639XXXXXXXXX).
 * Accepts:
 *   +63 917 123 4567
 *   +639171234567
 *   639171234567
 *   09171234567
 * Returns null if invalid.
 */
export function normalizePhilippinePhone(rawInput) {
  if (!rawInput) return null;
  const stripped = String(rawInput).replace(/[\s\-\(\)\.]/g, "").trim();
  let match = stripped.match(/^\+63(9\d{9})$/);
  if (match) return `+63${match[1]}`;

  match = stripped.match(/^63(9\d{9})$/);
  if (match) return `+63${match[1]}`;

  match = stripped.match(/^0(9\d{9})$/);
  if (match) return `+63${match[1]}`;

  return null;
}

/**
 * Formats an E.164 Philippine number (+639171234567) for readable display (+63 917 123 4567)
 */
export function formatPhilippinePhoneDisplay(e164) {
  const norm = normalizePhilippinePhone(e164);
  if (!norm) return String(e164 || "");
  const digits = norm.slice(3); // 9171234567
  return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 10)}`;
}

/**
 * Parses a comma/semicolon-separated string or array of phone numbers and returns
 * { valid: ['+63917...'], invalid: ['...'], isValid: boolean }
 */
export function validatePhoneInputList(rawInput) {
  const parts = Array.isArray(rawInput)
    ? rawInput
    : String(rawInput || "").split(/[,;\n]+/);

  const valid = [];
  const invalid = [];

  parts.forEach(part => {
    const trimmed = String(part || "").trim();
    if (!trimmed) return;
    const norm = normalizePhilippinePhone(trimmed);
    if (norm) {
      if (!valid.includes(norm)) valid.push(norm);
    } else {
      invalid.push(trimmed);
    }
  });

  return {
    valid,
    invalid,
    isValid: valid.length > 0 && invalid.length === 0
  };
}

// ─── 2. TASK 2: ACTIONABLE SMS MESSAGE COMPOSITION STRATEGY ──────────────────

/**
 * Resolves the canonical Dashboard URL for a given AC unit or general dashboard
 */
export function getDashboardLiveUrl(sensorId) {
  try {
    const origin = window.location.origin && window.location.origin !== "null"
      ? window.location.origin
      : "http://localhost";
    const pathParts = window.location.pathname.split("/");
    pathParts.pop(); // remove current file
    const basePath = pathParts.join("/") || "";
    if (sensorId) {
      return `${origin}${basePath}/room.html?sensor_id=${encodeURIComponent(sensorId)}`;
    }
    return `${origin}${basePath}/index.html`;
  } catch (_) {
    return "http://localhost/Capstone_Final_Presentation/index.html";
  }
}

/**
 * Generates the exact required SMS payload from Task 2:
 * "AirSense Alert: High dust accumulation detected in [Room Name] - [AC Unit Label]. Maintenance inspection recommended. View live status: [Dashboard URL]"
 */
export function composeSmsPayload(roomName, unitLabel, dashboardUrl) {
  const cleanRoom = String(roomName || "Room 1").trim();
  const cleanUnit = String(unitLabel || "Office AC Unit 1").trim();
  const cleanUrl  = String(dashboardUrl || getDashboardLiveUrl()).trim();

  return `AirSense Alert: High dust accumulation detected in ${cleanRoom} - ${cleanUnit}. Maintenance inspection recommended. View live status: ${cleanUrl}`;
}

export function composeSmsPayloadForSensor(sensorId) {
  const cfg = (window.ROOMS_CONFIG && window.ROOMS_CONFIG[sensorId]) || {};
  const roomName  = cfg.name  || sensorId;
  const unitLabel = cfg.label || "Office AC Unit";
  const url       = getDashboardLiveUrl(sensorId);
  return composeSmsPayload(roomName, unitLabel, url);
}

// ─── 3. PERSISTENCE HELPERS (LOCALSTORAGE + FIREBASE) ────────────────────────

function loadLocalSettings() {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : DEFAULT_SETTINGS.enabled,
          phoneNumbers: Array.isArray(parsed.phoneNumbers) && parsed.phoneNumbers.length > 0
            ? parsed.phoneNumbers
            : DEFAULT_SETTINGS.phoneNumbers,
          cooldownSeconds: Number(parsed.cooldownSeconds) > 0
            ? Number(parsed.cooldownSeconds)
            : DEFAULT_SETTINGS.cooldownSeconds,
          previewUnit: parsed.previewUnit || "sensor1",
          textbeeApiKey: parsed.textbeeApiKey || TEXTBEE_DEFAULT_API_KEY,
          textbeeDeviceId: parsed.textbeeDeviceId || TEXTBEE_DEFAULT_DEVICE_ID,
          updatedAt: Number(parsed.updatedAt) || 0
        };
      }
    }
  } catch (_) {}
  return { ...DEFAULT_SETTINGS };
}

function saveLocalSettings(settings) {
  smsSettings = { ...smsSettings, ...settings, updatedAt: Date.now() };
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(smsSettings));
  } catch (_) {}
}

function loadLocalThrottleState() {
  const baseline = {};
  SENSOR_IDS.forEach(id => {
    baseline[id] = {
      sensorId: id,
      triggerActive: false,
      lastSentAt: 0,      // unix seconds
      cooldownUntil: 0,   // unix seconds
      dispatchCount: 0,
      lastResetAt: 0,
      resetReason: "Initial armed state"
    };
  });
  try {
    const raw = localStorage.getItem(LS_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        SENSOR_IDS.forEach(id => {
          if (parsed[id]) {
            baseline[id] = { ...baseline[id], ...parsed[id] };
          }
        });
      }
    }
  } catch (_) {}
  return baseline;
}

function saveLocalThrottleState() {
  try {
    localStorage.setItem(LS_STATE_KEY, JSON.stringify(unitThrottleState));
  } catch (_) {}
}

function loadLocalLogs() {
  try {
    const raw = localStorage.getItem(LS_LOGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
}

function saveLocalLogs(logs) {
  smsDispatchLogs = (logs || []).slice(0, 30);
  try {
    localStorage.setItem(LS_LOGS_KEY, JSON.stringify(smsDispatchLogs));
  } catch (_) {}
}

// ─── 4. TASK 1: SMS TRIGGER LOGIC, THROTTLING & RESOLUTION RESET ─────────────

function isSensorDataFresh(rawTs) {
  if (!rawTs && rawTs !== 0) return false;
  const num = Number(rawTs);
  if (isNaN(num) || num <= 0) return false;
  const tsMs = (num > 1500000000 && num < 9999999999) ? num * 1000 : num;
  const ageSec = (Date.now() - tsMs) / 1000;
  return ageSec >= -30 && ageSec <= SENSOR_OFFLINE_THRESHOLD_SEC;
}

/**
 * Evaluates whether a specific AC unit currently meets the critical maintenance
 * criteria OR has returned to normal baseline / been serviced.
 */
function evaluateUnitCriticalState(sensorId, data) {
  if (!data || typeof data !== "object") {
    return { isOnline: false, isCritical: false, isNormalBaseline: false, isServiced: false, dustPct: 0, highHours: 0 };
  }

  const pm25Raw = data.pm2_5 !== undefined ? Number(data.pm2_5) : 0;
  const pm25 = Math.max(0, Math.min(500, isNaN(pm25Raw) ? 0 : pm25Raw));
  const dustPctRaw = data.dust_percentage !== undefined ? Number(data.dust_percentage) : ((pm25 / 500) * 100);
  const dustPct = Math.max(0, Math.min(100, isNaN(dustPctRaw) ? 0 : dustPctRaw));
  const timestamp = data.timestamp || 0;
  const isOnline = isSensorDataFresh(timestamp);

  const lastCleanedAt = Number(data.last_cleaned_at || 0);
  const lastCleanedMs = Math.max(
    lastCleanedAt > 0 ? lastCleanedAt * 1000 : 0,
    latestServiceMs[sensorId] || 0
  );
  const sensorTsSec = Number(data.timestamp || 0);
  const sensorTsMs = (sensorTsSec > 1577836800 && sensorTsSec < 100000000000) ? sensorTsSec * 1000 : (sensorTsSec >= 1577836800000 ? sensorTsSec : 0);

  const rawHighHours = data.high_condition_hours !== undefined ? Number(data.high_condition_hours) : 0;
  const isFivePctUnit = (sensorId === "sensor1" || sensorId === "sensor2");
  const minAlertDust = (data.admin_cleaning_threshold !== undefined && !isNaN(Number(data.admin_cleaning_threshold))) ? Number(data.admin_cleaning_threshold) : (isFivePctUnit ? 0.2 : 80);
  const effectiveDust = Number((Number(data.monthly_average_dust) || 0).toFixed(1));

  // Critical maintenance criteria:
  const is24hCritical = rawHighHours >= 24 && dustPct >= 80;
  const isFlaggedAlert = (effectiveDust >= minAlertDust) || Boolean(data.maintenance_alert);
  const isCritical = isOnline && (is24hCritical || isFlaggedAlert);

  // Normal baseline check (for Resolution Reset):
  const isNormalBaseline = isOnline && !isCritical && dustPct < NORMAL_BASELINE_DUST_MAX && rawHighHours === 0 && !Boolean(data.maintenance_alert);

  // Serviced check: ONLY in clean serviced state when dust is clean and no alert flag
  const isServiced = !isCritical && (effectiveDust === 0 || (lastCleanedMs > 0 && sensorTsMs <= lastCleanedMs));

  return {
    isOnline,
    isCritical,
    isNormalBaseline,
    isServiced,
    lastCleanedSec: Math.floor(lastCleanedMs / 1000),
    dustPct,
    highHours: rawHighHours
  };
}

/**
 * Task 1 (Resolution Reset):
 * Immediately resets the SMS trigger & cooldown state for a specific AC unit
 * when it is marked as "Serviced" or when dust levels drop back to normal baseline.
 */
export async function resetUnitSmsState(sensorId, reason = "Unit serviced / Normal baseline restored") {
  const nowSec = Math.floor(Date.now() / 1000);
  const targets = sensorId === "all" ? SENSOR_IDS : [sensorId];

  targets.forEach(id => {
    const prev = unitThrottleState[id] || { sensorId: id, dispatchCount: 0, lastSentAt: 0 };
    unitThrottleState[id] = {
      ...prev,
      sensorId: id,
      triggerActive: false,
      cooldownUntil: 0,
      lastResetAt: nowSec,
      resetReason: reason
    };

    // Immediately clear local snapshot alert flags and mark serviced timestamp
    latestServiceMs[id] = Math.max(latestServiceMs[id] || 0, nowSec * 1000);
    if (latestSensorSnapshot[id]) {
      latestSensorSnapshot[id].maintenance_alert = false;
      latestSensorSnapshot[id].monthly_cleaning_recommendation = false;
      latestSensorSnapshot[id].monthly_average_dust = 0;
      latestSensorSnapshot[id].high_condition_hours = 0;
      latestSensorSnapshot[id].last_cleaned_at = nowSec;
    }
  });

  saveLocalThrottleState();
  refreshSettingsUiElements();

  // Sync reset to Firebase
  try {
    await Promise.all(targets.map(id =>
      set(ref(db, `sms_notifications/state/${id}`), unitThrottleState[id])
    ));
  } catch (_) {}

  // Sync reset to PHP Backend
  try {
    await fetch("api/send_sms.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reset",
        sensor_id: sensorId,
        reason: reason
      })
    });
  } catch (_) {}

  window.dispatchEvent(new CustomEvent("airsense:sms-state-changed", {
    detail: { sensorId, status: "reset", reason }
  }));
}

/**
 * Task 1 & Task 2:
 * Dispatches an SMS alert for a specific AC unit if not throttled by cooldown.
 */
export async function dispatchUnitSmsAlert(sensorId, options = {}) {
  const isTest = Boolean(options.isTest);
  if (dispatchInFlight[sensorId] && !isTest) return { ok: false, status: "in_flight" };

  const nowSec = Math.floor(Date.now() / 1000);
  const uState = unitThrottleState[sensorId] || {
    sensorId,
    triggerActive: false,
    lastSentAt: 0,
    cooldownUntil: 0,
    dispatchCount: 0
  };

  // 1. Check Global Enable Toggle (unless explicit user test)
  if (!smsSettings.enabled && !isTest) {
    return { ok: false, status: "disabled", reason: "SMS notifications are globally disabled." };
  }

  // 2. Validate Recipients
  const check = validatePhoneInputList(smsSettings.phoneNumbers);
  if (check.valid.length === 0) {
    return { ok: false, status: "no_recipients", reason: "No valid Philippine phone number configured." };
  }

  // 3. Enforce Per-Unit Anti-Spam Cooldown (unless explicit user test)
  if (!isTest && uState.cooldownUntil > nowSec) {
    return {
      ok: false,
      status: "throttled",
      remainingSeconds: uState.cooldownUntil - nowSec,
      cooldownUntil: uState.cooldownUntil
    };
  }

  dispatchInFlight[sensorId] = true;

  try {
    const cfg = (window.ROOMS_CONFIG && window.ROOMS_CONFIG[sensorId]) || {};
    const roomName = cfg.name || sensorId;
    const unitLabel = cfg.label || "Office AC Unit";
    const dashboardUrl = getDashboardLiveUrl(sensorId);
    const snap = latestSensorSnapshot[sensorId] || {};
    const dustPct = options.dustPct !== undefined
      ? Number(options.dustPct)
      : Number(snap.dust_percentage ?? ((Number(snap.pm2_5 || 0) / 500) * 100));
    const highHours = options.highHours !== undefined
      ? Number(options.highHours)
      : Number(snap.high_condition_hours || 0);

    // Compose exact Task 2 SMS payload
    const message = composeSmsPayload(roomName, unitLabel, dashboardUrl);
    const cooldownSec = Number(smsSettings.cooldownSeconds) || 21600;

    // 1. Dispatch directly via TextBee Cloud Gateway (works directly on 127.0.0.1:5500!)
    const tbApiKey = smsSettings.textbeeApiKey || TEXTBEE_DEFAULT_API_KEY;
    let tbDeviceId = smsSettings.textbeeDeviceId || TEXTBEE_DEFAULT_DEVICE_ID;
    let textbeeSent = false;
    let textbeeError = "";

    if (tbApiKey) {
      try {
        if (!tbDeviceId) {
          const devResp = await fetch("https://api.textbee.dev/api/v1/gateway/devices", {
            method: "GET",
            headers: { "x-api-key": tbApiKey }
          });
          if (devResp.ok) {
            const devJson = await devResp.json();
            if (devJson && Array.isArray(devJson.data) && devJson.data.length > 0) {
              tbDeviceId = devJson.data[0]._id || "";
              if (tbDeviceId) saveLocalSettings({ textbeeDeviceId: tbDeviceId });
            }
          }
        }

        if (tbDeviceId) {
          // Strip http:// or https:// for carrier SMS delivery because Smart/TNT/Globe
          // automatically block/drop SMS messages containing clickable URL links!
          const carrierSafeMessage = `AirSense Alert: High dust accumulation detected in ${roomName} - ${unitLabel} (${isNaN(dustPct) ? "Alert" : dustPct.toFixed(1) + "%"}). Maintenance inspection recommended. Please check the AirSense Dashboard.`;
          const tbResp = await fetch(`https://api.textbee.dev/api/v1/gateway/devices/${tbDeviceId}/send-sms`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": tbApiKey
            },
            body: JSON.stringify({
              recipients: check.valid,
              message: carrierSafeMessage
            })
          });
          if (tbResp.ok) {
            textbeeSent = true;
          } else {
            const errBody = await tbResp.text().catch(() => "");
            let parsedMsg = "";
            let limitReached = false;
            try {
              const j = JSON.parse(errBody);
              if (j && j.message) parsedMsg = j.message;
              if (j && j.hasReachedLimit) limitReached = true;
            } catch (_) {}
            if (tbResp.status === 429 || limitReached) {
              textbeeError = "TextBee daily quota limit of 50 SMS reached for today. Sending resumes automatically at midnight UTC (8:00 AM Manila time). To send immediately, enter a new API Key in Gateway Settings or upgrade at textbee.dev.";
            } else {
              textbeeError = parsedMsg || `TextBee HTTP ${tbResp.status}: ${errBody}`;
            }
            console.warn("AirSense TextBee SMS warning:", textbeeError);
          }
        }
      } catch (tbErr) {
        textbeeError = tbErr.message || String(tbErr);
        console.warn("AirSense TextBee SMS fetch error:", tbErr);
      }
    }

    // 2. Also call PHP Backend SMS Service if running on a PHP server
    let backendRes = null;
    if (!textbeeSent) {
      try {
        const resp = await fetch("api/send_sms.php", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: isTest ? "test" : "dispatch",
            enabled: smsSettings.enabled,
            sensor_id: sensorId,
            room_name: roomName,
            unit_label: unitLabel,
            dashboard_url: dashboardUrl,
            dust_pct: isNaN(dustPct) ? 82.5 : dustPct,
            high_hours: isNaN(highHours) ? 24 : highHours,
            is_critical: true,
            cooldown_seconds: cooldownSec,
            recipients: check.valid,
            gateway_config: {
              textbee_api_key: tbApiKey,
              textbee_device_id: tbDeviceId
            }
          })
        });
        if (resp.ok) {
          backendRes = await resp.json();
        }
      } catch (fetchErr) {
        console.warn("AirSense SMS: PHP endpoint unreachable, using TextBee + Firebase:", fetchErr);
      }
    }

    // If backend explicitly says throttled, sync its cooldownUntil
    if (backendRes && backendRes.status === "throttled" && !isTest) {
      unitThrottleState[sensorId] = {
        ...uState,
        triggerActive: true,
        cooldownUntil: Number(backendRes.cooldown_until) || (nowSec + cooldownSec)
      };
      saveLocalThrottleState();
      refreshSettingsUiElements();
      return { ok: false, status: "throttled", cooldownUntil: unitThrottleState[sensorId].cooldownUntil };
    }

    // Check if delivery was actually successful by either TextBee or Backend
    const backendDelivered = Boolean(backendRes && (backendRes.delivered || backendRes.ok));
    const wasDelivered = textbeeSent || backendDelivered;

    if (!wasDelivered) {
      const failReason = textbeeError || (backendRes && backendRes.error) || "SMS Gateway delivery failed. Physical phone or daily plan quota limit reached.";
      console.error("AirSense SMS Delivery Failed:", failReason);

      const failedEntry = {
        id: `sms_fail_${nowSec}_${Math.random().toString(36).slice(2, 7)}`,
        sensor_id: sensorId,
        room_name: roomName,
        unit_label: unitLabel,
        recipients: check.valid,
        message: message,
        dust_pct: isNaN(dustPct) ? 0 : Number(dustPct.toFixed(1)),
        is_test: isTest,
        timestamp: Date.now(),
        status: "failed",
        error: failReason
      };

      smsDispatchLogs.unshift(failedEntry);
      saveLocalLogs(smsDispatchLogs);

      try {
        const fbLogRef = push(ref(db, "sms_notifications/logs"));
        await set(fbLogRef, failedEntry);
      } catch (_) {}

      refreshSettingsUiElements();

      return {
        ok: false,
        status: "gateway_failed",
        reason: failReason,
        recipients: check.valid,
        logEntry: failedEntry
      };
    }

    // Update Cooldown State (for real critical triggers)
    if (!isTest) {
      const newCooldownUntil = (backendRes && backendRes.cooldown_until)
        ? Number(backendRes.cooldown_until)
        : (nowSec + cooldownSec);

      unitThrottleState[sensorId] = {
        ...uState,
        sensorId,
        roomName,
        unitLabel,
        triggerActive: true,
        lastSentAt: nowSec,
        cooldownUntil: newCooldownUntil,
        dispatchCount: (Number(uState.dispatchCount) || 0) + 1,
        lastPayload: message,
        lastDustPct: isNaN(dustPct) ? 0 : Number(dustPct.toFixed(1))
      };
      saveLocalThrottleState();

      try {
        await set(ref(db, `sms_notifications/state/${sensorId}`), unitThrottleState[sensorId]);
      } catch (_) {}
    }

    // Record Dispatch Log Entry
    const logEntry = (backendRes && backendRes.log_entry) ? backendRes.log_entry : {
      id: `sms_${nowSec}_${Math.random().toString(36).slice(2, 7)}`,
      sensor_id: sensorId,
      room_name: roomName,
      unit_label: unitLabel,
      recipients: check.valid,
      message: message,
      dust_pct: isNaN(dustPct) ? 0 : Number(dustPct.toFixed(1)),
      high_hours: isNaN(highHours) ? 0 : highHours,
      is_test: isTest,
      timestamp: Date.now(),
      cooldown_sec: isTest ? 0 : cooldownSec,
      status: "delivered"
    };

    smsDispatchLogs.unshift(logEntry);
    saveLocalLogs(smsDispatchLogs);

    try {
      const fbLogRef = push(ref(db, "sms_notifications/logs"));
      await set(fbLogRef, logEntry);
    } catch (_) {}

    refreshSettingsUiElements();
    showSmsDispatchToast(logEntry);

    window.dispatchEvent(new CustomEvent("airsense:sms-dispatched", {
      detail: logEntry
    }));

    return {
      ok: true,
      status: "dispatched",
      message,
      recipients: check.valid,
      logEntry
    };
  } finally {
    dispatchInFlight[sensorId] = false;
  }
}

/**
 * Evaluates a sensor snapshot against Task 1 Trigger, Cooldown, and Resolution Reset rules
 */
function handleSensorTelemetryForSms(sensorId, data) {
  latestSensorSnapshot[sensorId] = data;
  const evalResult = evaluateUnitCriticalState(sensorId, data);
  const uState = unitThrottleState[sensorId] || {
    sensorId,
    triggerActive: false,
    lastSentAt: 0,
    cooldownUntil: 0,
    dispatchCount: 0,
    lastResetAt: 0
  };

  // CASE 1: Resolution Reset — Unit was recently serviced
  if (evalResult.isServiced) {
    if (uState.triggerActive || uState.cooldownUntil > 0) {
      resetUnitSmsState(sensorId, "Unit marked as Serviced — Cooldown & trigger reset");
    }
    refreshSettingsUiElements();
    return; // STOP: Never evaluate or dispatch alerts for a recently serviced unit!
  }

  // CASE 2: Resolution Reset — Dust levels dropped back to normal baseline (< 40% & no alert)
  if (evalResult.isNormalBaseline) {
    if (uState.triggerActive || uState.cooldownUntil > 0) {
      resetUnitSmsState(sensorId, `Dust returned to normal baseline (${evalResult.dustPct.toFixed(1)}%)`);
    }
    refreshSettingsUiElements();
    return;
  }

  // CASE 3: Critical Maintenance Trigger — Unit meets critical criteria
  if (evalResult.isCritical) {
    const nowSec = Math.floor(Date.now() / 1000);
    const inCooldown = uState.cooldownUntil > nowSec;
    if (!inCooldown && smsSettings.enabled) {
      dispatchUnitSmsAlert(sensorId, {
        isTest: false,
        dustPct: evalResult.dustPct,
        highHours: evalResult.highHours
      });
    }
  }

  refreshSettingsUiElements();
}

// ─── 5. TOAST NOTIFICATION ON SMS DISPATCH ───────────────────────────────────

function showSmsDispatchToast(logEntry) {
  if (!document.body) return;
  const existing = document.getElementById("airsenseSmsToast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.id = "airsenseSmsToast";
  toast.className = "sms-toast-banner";
  const recipientStr = (logEntry.recipients || []).map(formatPhilippinePhoneDisplay).join(", ");

  toast.innerHTML = `
    <div class="sms-toast-icon">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.3">
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"></path>
      </svg>
    </div>
    <div class="sms-toast-content">
      <div class="sms-toast-title">
        <span>${logEntry.is_test ? "TEST SMS DISPATCHED" : "SMS MAINTENANCE ALERT SENT"}</span>
        <span class="sms-toast-badge">${logEntry.room_name}</span>
      </div>
      <div class="sms-toast-recipient">To: <strong>${recipientStr}</strong></div>
      <div class="sms-toast-msg">${logEntry.message}</div>
    </div>
    <button type="button" class="sms-toast-close" aria-label="Dismiss">&times;</button>
  `;

  document.body.appendChild(toast);
  toast.querySelector(".sms-toast-close").addEventListener("click", () => toast.remove());
  setTimeout(() => {
    if (toast.parentNode) {
      toast.classList.add("hiding");
      setTimeout(() => toast.remove(), 250);
    }
  }, 7500);
}

// ─── 6. TASK 3: DARK-THEMED NOTIFICATION SETTINGS UI (CARD + MODAL) ──────────

function formatRemainingCooldown(cooldownUntilSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, (Number(cooldownUntilSec) || 0) - nowSec);
  if (diff <= 0) return null;
  const hrs = Math.floor(diff / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  if (hrs > 0) return `${hrs}h ${mins}m cooldown left`;
  if (mins > 0) return `${mins}m ${secs}s cooldown left`;
  return `${secs}s cooldown left`;
}

function buildUnitThrottleRowsHTML() {
  return SENSOR_IDS.map(id => {
    const cfg = (window.ROOMS_CONFIG && window.ROOMS_CONFIG[id]) || {};
    const name = cfg.name || id;
    const label = cfg.label || "Office AC Unit";
    const uState = unitThrottleState[id] || {};
    const remText = formatRemainingCooldown(uState.cooldownUntil);
    const isCooldown = Boolean(remText);

    let badgeClass = "armed";
    let badgeText = "● ARMED / READY";
    if (!smsSettings.enabled) {
      badgeClass = "paused";
      badgeText = "○ PAUSED (GLOBAL OFF)";
    } else if (isCooldown) {
      badgeClass = "cooldown";
      badgeText = `⏳ THROTTLED (${remText})`;
    }

    return `
      <div class="sms-unit-status-card" data-sms-unit-row="${id}">
        <div class="sms-unit-meta">
          <div class="sms-unit-title-line">
            <strong class="sms-unit-name" data-room-name="${id}">${name}</strong>
            <span class="sms-unit-code">${id}</span>
          </div>
          <span class="sms-unit-sub" data-room-label="${id}">${label}</span>
        </div>
        <div class="sms-unit-right">
          <span class="sms-unit-state-pill ${badgeClass}" data-sms-unit-pill="${id}">${badgeText}</span>
          <button type="button" class="sms-unit-reset-btn" data-sms-reset-btn="${id}"
                  title="Immediately reset SMS cooldown & trigger state for ${name}"
                  ${!isCooldown && !uState.triggerActive ? "disabled" : ""}>
            Reset State
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function buildNotificationSettingsInnerHTML(contextId) {
  const isEnabled = Boolean(smsSettings.enabled);
  const phoneStr = (smsSettings.phoneNumbers || []).map(formatPhilippinePhoneDisplay).join(", ");
  const previewSensor = smsSettings.previewUnit || "sensor1";
  const previewPayload = composeSmsPayloadForSensor(previewSensor);
  const charCount = previewPayload.length;
  const segments = Math.ceil(charCount / 160) || 1;
  const cooldownVal = String(smsSettings.cooldownSeconds || 21600);

  return `
    <div class="sms-settings-panel" data-sms-panel="${contextId}">
      <!-- Top Header Strip -->
      <div class="sms-panel-header">
        <div class="sms-panel-brand">
          <div class="sms-panel-icon-badge">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"></path>
              <path d="M14.05 2a9 9 0 0 1 8 7.94"></path>
              <path d="M14.05 6A5 5 0 0 1 18 10"></path>
            </svg>
          </div>
          <div>
            <div class="sms-panel-eyebrow">OFF-SCREEN STAFF DISPATCH &middot; ANTI-SPAM THROTTLING ENGINE</div>
            <h2 class="sms-panel-title">SMS Notification Settings</h2>
          </div>
        </div>

        <!-- Global Enable/Disable Smooth Toggle Switch -->
        <div class="sms-toggle-cluster">
          <div class="sms-toggle-text">
            <span class="sms-toggle-label">Global SMS Alerts</span>
            <span class="sms-toggle-state ${isEnabled ? 'on' : 'off'}" data-sms-toggle-status="${contextId}">
              ${isEnabled ? "● ENABLED (ARMED)" : "○ DISABLED (PAUSED)"}
            </span>
          </div>
          <label class="sms-switch" title="Globally Enable or Disable SMS Maintenance Alerts">
            <input type="checkbox" class="sms-switch-input" data-sms-enable-toggle="${contextId}"
                   role="switch" aria-checked="${isEnabled}" ${isEnabled ? "checked" : ""} />
            <span class="sms-switch-track">
              <span class="sms-switch-thumb"></span>
            </span>
          </label>
        </div>
      </div>

      <!-- Main Body Grid -->
      <div class="sms-panel-body">
        <!-- Left Column: Phone Number Input, Cooldown Selector, Save & Test -->
        <div class="sms-col-config">
          <div class="sms-field-group">
            <label class="sms-field-label" for="smsPhoneInput_${contextId}">
              <span>Maintenance Staff Phone Number(s)</span>
              <span class="sms-ph-badge">🇵🇭 PH Format (+63)</span>
            </label>
            <div class="sms-input-wrap">
              <span class="sms-input-prefix">+63</span>
              <input type="text" id="smsPhoneInput_${contextId}" class="sms-phone-input"
                     data-sms-phone-input="${contextId}"
                     value="${phoneStr.replace(/"/g, '&quot;')}"
                     placeholder="e.g., +63 917 123 4567, +63 918 987 6543"
                     autocomplete="tel" spellcheck="false" />
            </div>
            <div class="sms-field-helper" data-sms-phone-feedback="${contextId}">
              Enter one or more Philippine mobile numbers separated by commas (<code>+63 9XX XXX XXXX</code> or <code>09XXXXXXXXX</code>).
            </div>
          </div>

          <div class="sms-field-row-2col">
            <!-- Cooldown / Anti-Spam Throttling Window -->
            <div class="sms-field-group">
              <label class="sms-field-label" for="smsCooldownSelect_${contextId}">
                <span>Per-Unit Cooldown Period</span>
                <span class="sms-hint-tag">Anti-Spam</span>
              </label>
              <select id="smsCooldownSelect_${contextId}" class="sms-select" data-sms-cooldown-select="${contextId}">
                <option value="3600" ${cooldownVal === "3600" ? "selected" : ""}>1 Hour Cooldown / Unit</option>
                <option value="21600" ${cooldownVal === "21600" ? "selected" : ""}>6 Hours Cooldown / Unit (Recommended)</option>
                <option value="43200" ${cooldownVal === "43200" ? "selected" : ""}>12 Hours Cooldown / Unit</option>
                <option value="86400" ${cooldownVal === "86400" ? "selected" : ""}>24 Hours Cooldown / Unit</option>
              </select>
            </div>

            <!-- Preview & Test Unit Selector -->
            <div class="sms-field-group">
              <label class="sms-field-label" for="smsPreviewUnit_${contextId}">
                <span>Target Unit for Preview / Test</span>
              </label>
              <select id="smsPreviewUnit_${contextId}" class="sms-select" data-sms-preview-unit="${contextId}">
                ${SENSOR_IDS.map(id => {
                  const c = (window.ROOMS_CONFIG && window.ROOMS_CONFIG[id]) || {};
                  const n = c.name || id;
                  const l = c.label || "Office AC Unit";
                  return `<option value="${id}" ${previewSensor === id ? "selected" : ""}>${n} - ${l}</option>`;
                }).join("")}
              </select>
            </div>
          </div>

          <!-- Gateway Configuration (TextBee API) Section -->
          <div class="sms-field-group" style="margin-top: 12px; padding: 12px 14px; background: rgba(0, 0, 0, 0.28); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px; flex-wrap:wrap; gap:6px;">
              <label class="sms-field-label" style="margin-bottom:0;">
                <span>SMS Gateway Credentials (TextBee)</span>
                <span class="sms-hint-tag" style="background: rgba(234, 179, 8, 0.15); color: #facc15; border: 1px solid rgba(234, 179, 8, 0.3);">Android Gateway</span>
              </label>
              <button type="button" class="sms-unit-reset-btn" data-sms-check-gateway="${contextId}" style="font-size: 11px; padding: 4px 10px; cursor: pointer;">
                🔍 Check Gateway Status
              </button>
            </div>
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 6px;">
              <div>
                <span style="font-size:11px; color:#94a3b8; display:block; margin-bottom:3px; font-weight:600;">TextBee API Key</span>
                <input type="password" id="smsApiKey_${contextId}" class="sms-phone-input" style="font-size:12px; font-family:monospace; padding: 7px 10px; width: 100%; border-radius: 6px;"
                       data-sms-api-key="${contextId}"
                       value="${(smsSettings.textbeeApiKey || TEXTBEE_DEFAULT_API_KEY).replace(/"/g, '&quot;')}"
                       placeholder="txb_..." autocomplete="off" spellcheck="false" />
              </div>
              <div>
                <span style="font-size:11px; color:#94a3b8; display:block; margin-bottom:3px; font-weight:600;">TextBee Device ID</span>
                <input type="text" id="smsDeviceId_${contextId}" class="sms-phone-input" style="font-size:12px; font-family:monospace; padding: 7px 10px; width: 100%; border-radius: 6px;"
                       data-sms-device-id="${contextId}"
                       value="${(smsSettings.textbeeDeviceId || TEXTBEE_DEFAULT_DEVICE_ID).replace(/"/g, '&quot;')}"
                       placeholder="6aeae..." autocomplete="off" spellcheck="false" />
              </div>
            </div>
            <div class="sms-field-helper" data-sms-gateway-status="${contextId}" style="margin-top: 6px; font-size: 11px; line-height: 1.45;">
              Active Gateway: <strong>Xiaomi POCO 2311DRK48G</strong> (TNT SIM). Free Tier: <strong>50 SMS/day</strong>. Click <em>Check Gateway Status</em> to test live quota and device signal.
            </div>
          </div>

          <!-- Action Buttons Row -->
          <div class="sms-actions-bar">
            <button type="button" class="sms-btn-save" data-sms-save-btn="${contextId}">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
              <span>Save Notification Settings</span>
            </button>

            <button type="button" class="sms-btn-test" data-sms-test-btn="${contextId}"
                    title="Dispatch a test SMS payload to the configured phone number(s)">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2">
                <line x1="22" y1="2" x2="11" y2="13"></line>
                <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
              </svg>
              <span>Send Test SMS</span>
            </button>
          </div>

          <div class="sms-save-feedback hidden" data-sms-save-feedback="${contextId}" role="status" aria-live="polite"></div>
        </div>

        <!-- Right Column: Actionable SMS Payload Preview & Per-Unit Throttling Status -->
        <div class="sms-col-preview">
          <div class="sms-preview-card">
            <div class="sms-preview-header">
              <span class="sms-preview-title">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                ACTIONABLE SMS PAYLOAD PREVIEW
              </span>
              <span class="sms-preview-counter" data-sms-char-count="${contextId}">${charCount} chars &middot; ${segments} SMS</span>
            </div>
            <div class="sms-preview-bubble" data-sms-preview-box="${contextId}">${previewPayload}</div>
            <div class="sms-preview-rules">
              <span><strong>Trigger:</strong> Critical Maintenance Alert (&ge;80% for 24h)</span>
              <span>&bull;</span>
              <span><strong>Auto-Reset:</strong> Marked Serviced or &lt;40% Baseline</span>
            </div>
          </div>

          <!-- Per-Unit Cooldown & Resolution Reset Status -->
          <div class="sms-unit-status-list" data-sms-unit-list="${contextId}">
            ${buildUnitThrottleRowsHTML()}
          </div>
        </div>
      </div>
    </div>
  `;
}

function bindSmsPanelEvents(container, contextId) {
  if (!container) return;

  const toggleEl        = container.querySelector(`[data-sms-enable-toggle="${contextId}"]`);
  const toggleStatusEl  = container.querySelector(`[data-sms-toggle-status="${contextId}"]`);
  const phoneInput      = container.querySelector(`[data-sms-phone-input="${contextId}"]`);
  const phoneFeedback   = container.querySelector(`[data-sms-phone-feedback="${contextId}"]`);
  const cooldownSelect  = container.querySelector(`[data-sms-cooldown-select="${contextId}"]`);
  const previewSelect   = container.querySelector(`[data-sms-preview-unit="${contextId}"]`);
  const previewBox      = container.querySelector(`[data-sms-preview-box="${contextId}"]`);
  const charCountEl     = container.querySelector(`[data-sms-char-count="${contextId}"]`);
  const saveBtn         = container.querySelector(`[data-sms-save-btn="${contextId}"]`);
  const testBtn         = container.querySelector(`[data-sms-test-btn="${contextId}"]`);
  const saveFeedback    = container.querySelector(`[data-sms-save-feedback="${contextId}"]`);
  const apiKeyInput     = container.querySelector(`[data-sms-api-key="${contextId}"]`);
  const deviceIdInput   = container.querySelector(`[data-sms-device-id="${contextId}"]`);
  const checkGatewayBtn = container.querySelector(`[data-sms-check-gateway="${contextId}"]`);
  const gatewayStatusEl = container.querySelector(`[data-sms-gateway-status="${contextId}"]`);

  function showBannerFeedback(msg, isError = false) {
    if (!saveFeedback) return;
    saveFeedback.className = `sms-save-feedback ${isError ? "err" : "ok"}`;
    saveFeedback.innerHTML = msg;
    saveFeedback.classList.remove("hidden");
    setTimeout(() => {
      if (saveFeedback) saveFeedback.classList.add("hidden");
    }, isError ? 10000 : 4500);
  }

  function validatePhoneLive() {
    if (!phoneInput || !phoneFeedback) return null;
    const res = validatePhoneInputList(phoneInput.value);
    if (res.valid.length > 0 && res.invalid.length === 0) {
      phoneInput.classList.remove("input-invalid");
      phoneInput.classList.add("input-valid");
      const formatted = res.valid.map(formatPhilippinePhoneDisplay).join(", ");
      phoneFeedback.className = "sms-field-helper valid";
      phoneFeedback.innerHTML = `✓ <strong>${res.valid.length} verified PH recipient${res.valid.length > 1 ? "s" : ""}:</strong> ${formatted}`;
    } else if (res.invalid.length > 0) {
      phoneInput.classList.remove("input-valid");
      phoneInput.classList.add("input-invalid");
      phoneFeedback.className = "sms-field-helper invalid";
      phoneFeedback.innerHTML = `⚠️ Invalid PH format: <code>${res.invalid.join(", ")}</code>. Use <code>+63 9XX XXX XXXX</code> or <code>09XXXXXXXXX</code>.`;
    } else {
      phoneInput.classList.remove("input-valid");
      phoneInput.classList.add("input-invalid");
      phoneFeedback.className = "sms-field-helper invalid";
      phoneFeedback.innerHTML = `⚠️ Please enter at least one Philippine mobile number (e.g. <code>+63 917 123 4567</code>).`;
    }
    return res;
  }

  if (phoneInput) {
    phoneInput.addEventListener("input", validatePhoneLive);
    phoneInput.addEventListener("blur", () => {
      const res = validatePhoneLive();
      if (res && res.isValid) {
        phoneInput.value = res.valid.map(formatPhilippinePhoneDisplay).join(", ");
      }
    });
    validatePhoneLive();
  }

  if (toggleEl) {
    toggleEl.addEventListener("change", async () => {
      const enabled = Boolean(toggleEl.checked);
      toggleEl.setAttribute("aria-checked", String(enabled));
      saveLocalSettings({ enabled });
      if (toggleStatusEl) {
        toggleStatusEl.className = `sms-toggle-state ${enabled ? "on" : "off"}`;
        toggleStatusEl.textContent = enabled ? "● ENABLED (ARMED)" : "○ DISABLED (PAUSED)";
      }
      refreshSettingsUiElements();
      try {
        await set(ref(db, "settings/sms_notifications/enabled"), enabled);
      } catch (_) {}
      showBannerFeedback(
        enabled
          ? "✓ Global SMS Alerts <strong>ENABLED</strong>. Off-screen maintenance staff will be alerted on critical dust events."
          : "○ Global SMS Alerts <strong>PAUSED</strong>. No outbound SMS messages will be dispatched."
      );
    });
  }

  if (previewSelect) {
    previewSelect.addEventListener("change", () => {
      const unitId = previewSelect.value || "sensor1";
      saveLocalSettings({ previewUnit: unitId });
      const msg = composeSmsPayloadForSensor(unitId);
      if (previewBox) previewBox.textContent = msg;
      if (charCountEl) {
        const len = msg.length;
        charCountEl.innerHTML = `${len} chars &middot; ${Math.ceil(len / 160) || 1} SMS`;
      }
    });
  }

  // Interactive Live Gateway Health & Quota Checker
  if (checkGatewayBtn && gatewayStatusEl) {
    checkGatewayBtn.addEventListener("click", async () => {
      const curKey = apiKeyInput ? apiKeyInput.value.trim() : (smsSettings.textbeeApiKey || TEXTBEE_DEFAULT_API_KEY);
      const curDev = deviceIdInput ? deviceIdInput.value.trim() : (smsSettings.textbeeDeviceId || TEXTBEE_DEFAULT_DEVICE_ID);

      if (!curKey) {
        gatewayStatusEl.innerHTML = `<span style="color:#ef4444;">⚠️ Please enter a TextBee API Key.</span>`;
        return;
      }
      checkGatewayBtn.disabled = true;
      gatewayStatusEl.innerHTML = `<span style="color:#94a3b8;">⏳ Querying TextBee Cloud & Device status…</span>`;

      try {
        let devId = curDev;
        if (!devId) {
          const dResp = await fetch("https://api.textbee.dev/api/v1/gateway/devices", {
            headers: { "x-api-key": curKey }
          });
          if (dResp.ok) {
            const dData = await dResp.json();
            if (dData && Array.isArray(dData.data) && dData.data.length > 0) {
              devId = dData.data[0]._id;
              if (deviceIdInput) deviceIdInput.value = devId;
            }
          }
        }

        if (!devId) {
          gatewayStatusEl.innerHTML = `<span style="color:#ef4444;">⚠️ No device found for this API Key. Ensure the TextBee Android app is logged in.</span>`;
          checkGatewayBtn.disabled = false;
          return;
        }

        const devResp = await fetch(`https://api.textbee.dev/api/v1/gateway/devices/${devId}`, {
          headers: { "x-api-key": curKey }
        });

        if (devResp.ok) {
          const devJson = await devResp.json();
          const dev = devJson.data || {};
          const battery = dev.batteryInfo?.percentage ?? "--";
          const brand = dev.brand || "Android";
          const model = dev.model || "Device";
          const simCarrier = dev.simInfo?.sims?.[0]?.carrierName || "SIM";
          const simState = dev.simInfo?.sims?.[0]?.serviceState || "IN_SERVICE";

          // Probe live quota with a test request to send-sms
          const quotaResp = await fetch(`https://api.textbee.dev/api/v1/gateway/devices/${devId}/send-sms`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": curKey
            },
            body: JSON.stringify({
              recipients: ["+639000000000"],
              message: "AirSense probe"
            })
          });

          if (quotaResp.status === 429) {
            const qData = await quotaResp.json().catch(() => ({}));
            gatewayStatusEl.innerHTML = `
              <span style="color:#10b981; font-weight:600;">✓ Gateway Connected:</span> <strong>${brand} ${model}</strong> (🔋 ${battery}%, ${simCarrier} ${simState})<br>
              <span style="color:#f59e0b; font-weight:600;">⚠️ Daily Plan Limit Reached:</span> ${qData.message || "50/50 SMS used today. Resets daily at midnight UTC (8:00 AM Manila)."}<br>
              <span style="color:#cbd5e1; font-size:10px;">To resume sending immediately, register a new free key at textbee.dev or wait until 8:00 AM PHT.</span>
            `;
          } else if (quotaResp.ok || quotaResp.status === 400) {
            gatewayStatusEl.innerHTML = `
              <span style="color:#10b981; font-weight:600;">✓ Gateway Armed & Ready!</span><br>
              Device: <strong>${brand} ${model}</strong> (${simCarrier} ${simState}, 🔋 ${battery}%). Free daily SMS quota is available!
            `;
          } else {
            const errTxt = await quotaResp.text().catch(() => "");
            gatewayStatusEl.innerHTML = `
              <span style="color:#10b981;">✓ Device Online:</span> <strong>${brand} ${model}</strong>.<br>
              <span style="color:#f59e0b;">Quota Status HTTP ${quotaResp.status}: ${errTxt.slice(0, 100)}</span>
            `;
          }
        } else {
          const errText = await devResp.text().catch(() => "");
          gatewayStatusEl.innerHTML = `<span style="color:#ef4444;">⚠️ Gateway Error (HTTP ${devResp.status}):</span> ${errText.slice(0, 150)}`;
        }
      } catch (err) {
        gatewayStatusEl.innerHTML = `<span style="color:#ef4444;">⚠️ Connection failed:</span> ${err.message || err}`;
      } finally {
        checkGatewayBtn.disabled = false;
      }
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener("click", async () => {
      const res = validatePhoneLive();
      if (!res || !res.isValid) {
        if (phoneInput) phoneInput.focus();
        showBannerFeedback("⚠️ Please fix the Philippine phone number format before saving (e.g., <code>+63 917 123 4567</code>).", true);
        return;
      }

      const enabled = toggleEl ? Boolean(toggleEl.checked) : smsSettings.enabled;
      const cooldownSeconds = cooldownSelect ? (parseInt(cooldownSelect.value, 10) || 21600) : 21600;
      const previewUnit = previewSelect ? previewSelect.value : "sensor1";
      const textbeeApiKey = apiKeyInput ? apiKeyInput.value.trim() : (smsSettings.textbeeApiKey || TEXTBEE_DEFAULT_API_KEY);
      const textbeeDeviceId = deviceIdInput ? deviceIdInput.value.trim() : (smsSettings.textbeeDeviceId || TEXTBEE_DEFAULT_DEVICE_ID);

      phoneInput.value = res.valid.map(formatPhilippinePhoneDisplay).join(", ");
      saveBtn.disabled = true;

      saveLocalSettings({
        enabled,
        phoneNumbers: res.valid,
        cooldownSeconds,
        previewUnit,
        textbeeApiKey,
        textbeeDeviceId
      });

      try {
        await set(ref(db, "settings/sms_notifications"), {
          enabled,
          phoneNumbers: res.valid,
          cooldownSeconds,
          textbeeApiKey,
          textbeeDeviceId,
          updatedAt: Date.now()
        });
      } catch (err) {
        console.warn("AirSense SMS: Could not sync settings to Firebase:", err);
      }

      saveBtn.disabled = false;
      refreshSettingsUiElements();
      showBannerFeedback(
        `✓ SMS Notification Settings saved! Alerting <strong>${res.valid.map(formatPhilippinePhoneDisplay).join(", ")}</strong> with a <strong>${Math.round(cooldownSeconds / 3600)}h</strong> anti-spam cooldown per unit.`
      );
    });
  }

  if (testBtn) {
    testBtn.addEventListener("click", async () => {
      const res = validatePhoneLive();
      if (!res || !res.isValid) {
        if (phoneInput) phoneInput.focus();
        showBannerFeedback("⚠️ Enter a valid Philippine mobile number (+63 9XX XXX XXXX) before sending a test SMS.", true);
        return;
      }
      const textbeeApiKey = apiKeyInput ? apiKeyInput.value.trim() : (smsSettings.textbeeApiKey || TEXTBEE_DEFAULT_API_KEY);
      const textbeeDeviceId = deviceIdInput ? deviceIdInput.value.trim() : (smsSettings.textbeeDeviceId || TEXTBEE_DEFAULT_DEVICE_ID);

      saveLocalSettings({
        phoneNumbers: res.valid,
        textbeeApiKey,
        textbeeDeviceId
      });

      const targetUnit = previewSelect ? (previewSelect.value || "sensor1") : "sensor1";
      testBtn.disabled = true;
      const origHtml = testBtn.innerHTML;
      testBtn.innerHTML = `<span>Dispatching Test SMS…</span>`;

      const result = await dispatchUnitSmsAlert(targetUnit, { isTest: true });
      testBtn.disabled = false;
      testBtn.innerHTML = origHtml;

      if (result && result.ok) {
        showBannerFeedback(
          `✓ Test SMS dispatched for <strong>${(window.ROOMS_CONFIG?.[targetUnit]?.name) || targetUnit}</strong> to <strong>${res.valid.map(formatPhilippinePhoneDisplay).join(", ")}</strong>!`
        );
      } else {
        showBannerFeedback(`⚠️ Could not dispatch test SMS: ${(result && result.reason) || "Unknown error"}`, true);
      }
    });
  }

  // Bind Per-Unit Reset Buttons
  container.querySelectorAll("[data-sms-reset-btn]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const sid = btn.getAttribute("data-sms-reset-btn");
      if (!sid) return;
      await resetUnitSmsState(sid, "Manual cooldown reset by administrator");
      showBannerFeedback(`✓ Cooldown and trigger state reset for <strong>${(window.ROOMS_CONFIG?.[sid]?.name) || sid}</strong>.`);
    });
  });
}

/**
 * Refreshes all active Notification Settings panels/modals and sidebar status badges
 */
export function refreshSettingsUiElements() {
  const isEnabled = Boolean(smsSettings.enabled);

  // Update sidebar SMS status pill if present
  document.querySelectorAll("[data-sms-sidebar-status]").forEach(el => {
    el.className = `sms-sidebar-pill ${isEnabled ? "on" : "off"}`;
    el.textContent = isEnabled ? "ON" : "OFF";
  });

  // Update unit throttle rows in any mounted panel or open modal
  document.querySelectorAll("[data-sms-unit-list]").forEach(listEl => {
    listEl.innerHTML = buildUnitThrottleRowsHTML();
    listEl.querySelectorAll("[data-sms-reset-btn]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const sid = btn.getAttribute("data-sms-reset-btn");
        if (sid) await resetUnitSmsState(sid, "Manual cooldown reset by administrator");
      });
    });
  });

  // Update preview boxes if Room Names / AC Labels changed
  document.querySelectorAll("[data-sms-panel]").forEach(panel => {
    const ctxId = panel.getAttribute("data-sms-panel");
    const sel = panel.querySelector(`[data-sms-preview-unit="${ctxId}"]`);
    const previewBox = panel.querySelector(`[data-sms-preview-box="${ctxId}"]`);
    const charCountEl = panel.querySelector(`[data-sms-char-count="${ctxId}"]`);
    const toggleInput = panel.querySelector(`[data-sms-enable-toggle="${ctxId}"]`);
    const toggleStatus = panel.querySelector(`[data-sms-toggle-status="${ctxId}"]`);

    if (toggleInput && toggleInput.checked !== isEnabled) {
      toggleInput.checked = isEnabled;
      toggleInput.setAttribute("aria-checked", String(isEnabled));
    }
    if (toggleStatus) {
      toggleStatus.className = `sms-toggle-state ${isEnabled ? "on" : "off"}`;
      toggleStatus.textContent = isEnabled ? "● ENABLED (ARMED)" : "○ DISABLED (PAUSED)";
    }

    if (sel && previewBox) {
      const curVal = sel.value || "sensor1";
      // Refresh option labels in case room names were edited
      SENSOR_IDS.forEach(id => {
        const opt = sel.querySelector(`option[value="${id}"]`);
        const c = (window.ROOMS_CONFIG && window.ROOMS_CONFIG[id]) || {};
        if (opt && c.name) {
          opt.textContent = `${c.name} - ${c.label || "Office AC Unit"}`;
        }
      });
      const msg = composeSmsPayloadForSensor(curVal);
      previewBox.textContent = msg;
      if (charCountEl) {
        const len = msg.length;
        charCountEl.innerHTML = `${len} chars &middot; ${Math.ceil(len / 160) || 1} SMS`;
      }
    }
  });
}

// ─── 7. MODAL & EMBEDDED SECTION MOUNTING ────────────────────────────────────

let activeSmsModalBackdrop = null;

export function openSmsSettingsModal() {
  if (activeSmsModalBackdrop) {
    activeSmsModalBackdrop.remove();
    activeSmsModalBackdrop = null;
  }

  const backdrop = document.createElement("div");
  backdrop.className = "sms-modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "SMS Notification Settings");

  backdrop.innerHTML = `
    <div class="sms-modal-dialog">
      <button type="button" class="sms-modal-close-btn" aria-label="Close SMS Settings Modal" title="Close (Esc)">&times;</button>
      ${buildNotificationSettingsInnerHTML("modal")}
    </div>
  `;

  document.body.appendChild(backdrop);
  activeSmsModalBackdrop = backdrop;

  bindSmsPanelEvents(backdrop, "modal");

  function closeModal() {
    if (!backdrop.parentNode) return;
    backdrop.classList.add("closing");
    setTimeout(() => {
      backdrop.remove();
      if (activeSmsModalBackdrop === backdrop) activeSmsModalBackdrop = null;
    }, 160);
    document.removeEventListener("keydown", onEsc);
  }

  function onEsc(e) {
    if (e.key === "Escape") closeModal();
  }
  document.addEventListener("keydown", onEsc);

  backdrop.querySelector(".sms-modal-close-btn").addEventListener("click", closeModal);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
}

window.openSmsSettingsModal = openSmsSettingsModal;

function mountEmbeddedSettingsCards() {
  const mountEl = document.getElementById("smsNotificationSettingsMount");
  if (mountEl && !mountEl.dataset.mounted) {
    mountEl.dataset.mounted = "true";
    mountEl.innerHTML = buildNotificationSettingsInnerHTML("page");
    bindSmsPanelEvents(mountEl, "page");
  }
}

function injectSidebarSmsButton() {
  const navGroup = document.querySelector(".room-sidebar .sidebar-links-group");
  if (!navGroup || document.getElementById("sidebarSmsSettingsBtn")) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "sidebarSmsSettingsBtn";
  btn.className = "room-side-nav-link sms-sidebar-trigger-btn";
  const isEnabled = Boolean(smsSettings.enabled);

  btn.innerHTML = `
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"></path>
    </svg>
    <span>SMS Alert Settings</span>
    <span class="sms-sidebar-pill ${isEnabled ? 'on' : 'off'}" data-sms-sidebar-status>${isEnabled ? "ON" : "OFF"}</span>
  `;

  btn.addEventListener("click", () => {
    const embedded = document.getElementById("smsNotificationSettingsMount");
    if (embedded) {
      embedded.scrollIntoView({ behavior: "smooth", block: "center" });
      const input = embedded.querySelector(".sms-phone-input");
      if (input) setTimeout(() => input.focus(), 300);
    } else {
      openSmsSettingsModal();
    }
  });

  navGroup.appendChild(btn);
}

// ─── 8. FIREBASE LISTENERS & BOOT ────────────────────────────────────────────

function startSmsFirebaseSync() {
  // 1. Sync global SMS settings from Firebase
  onValue(ref(db, "settings/sms_notifications"), (snap) => {
    if (!snap.exists()) return;
    const val = snap.val();
    if (val && typeof val === "object") {
      const updated = {
        enabled: val.enabled !== undefined ? Boolean(val.enabled) : smsSettings.enabled,
        phoneNumbers: Array.isArray(val.phoneNumbers) && val.phoneNumbers.length > 0
          ? val.phoneNumbers
          : smsSettings.phoneNumbers,
        cooldownSeconds: Number(val.cooldownSeconds) > 0
          ? Number(val.cooldownSeconds)
          : smsSettings.cooldownSeconds,
        textbeeApiKey: val.textbeeApiKey || smsSettings.textbeeApiKey,
        textbeeDeviceId: val.textbeeDeviceId || smsSettings.textbeeDeviceId
      };
      saveLocalSettings(updated);
      refreshSettingsUiElements();
    }
  }, () => {});

  // 2. Sync per-unit throttle states from Firebase
  onValue(ref(db, "sms_notifications/state"), (snap) => {
    if (!snap.exists()) return;
    const val = snap.val();
    if (val && typeof val === "object") {
      SENSOR_IDS.forEach(id => {
        if (val[id] && typeof val[id] === "object") {
          unitThrottleState[id] = { ...unitThrottleState[id], ...val[id] };
        }
      });
      saveLocalThrottleState();
      refreshSettingsUiElements();
    }
  }, () => {});

  // 3. Listen to maintenance_logs for Resolution Reset when any unit is serviced
  onValue(ref(db, "maintenance_logs"), (snap) => {
    const data = snap.val();
    SENSOR_IDS.forEach(id => { latestServiceMs[id] = 0; });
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
        if (logTsMs > (latestServiceMs[sid] || 0)) {
          latestServiceMs[sid] = logTsMs;
        }
      });
    }
    // Only perform Resolution Reset on serviced units; NEVER trigger alerts from maintenance_logs events!
    SENSOR_IDS.forEach(id => {
      const serviceMs = latestServiceMs[id] || 0;
      if (serviceMs > 0 && (Date.now() - serviceMs) < 24 * 60 * 60 * 1000) {
        resetUnitSmsState(id, "Servicing record logged — reset SMS state");
      }
    });
  }, () => {});

  // 4. Listen to each sensor node for real-time Trigger & Normal Baseline Resolution Reset
  SENSOR_IDS.forEach(sensorId => {
    onValue(ref(db, `sensors/${sensorId}`), (snap) => {
      const val = snap.exists() ? snap.val() : null;
      handleSensorTelemetryForSms(sensorId, val);
    }, () => {});
  });

  // Periodic ticker to refresh remaining cooldown timers in the UI
  setInterval(() => {
    refreshSettingsUiElements();
  }, 15000);
}

// Listen for unit name/label updates from Edit Unit Modal
window.addEventListener("airsense:unit-updated", () => {
  refreshSettingsUiElements();
});

function bootSmsNotifier() {
  mountEmbeddedSettingsCards();
  injectSidebarSmsButton();
  signInAnonymously(auth).catch(() => {});
  startSmsFirebaseSync();
}

// Expose global API for maintenance.js, room.js, and manual inspection
window.AirSenseSMS = {
  composeSmsPayload,
  composeSmsPayloadForSensor,
  normalizePhilippinePhone,
  formatPhilippinePhoneDisplay,
  validatePhoneInputList,
  dispatchUnitSmsAlert,
  resetUnitSmsState,
  openSmsSettingsModal,
  getSettings: () => ({ ...smsSettings }),
  getThrottleState: () => ({ ...unitThrottleState }),
  getLogs: () => [...smsDispatchLogs]
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootSmsNotifier);
} else {
  bootSmsNotifier();
}

