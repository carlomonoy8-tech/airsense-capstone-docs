/**
 * ==============================================================================
 * AirSense - Maintenance Management Engine (maintenance.js)
 * ==============================================================================
 * Connects to Firebase Realtime Database (/maintenance_logs/) & local storage
 * to record and display AC servicing history without requiring PHP/MySQL.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, push, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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

const defaultRoomsConfig = {
  sensor1: { name: "Lab 105", label: "Office AC Unit 1" },
  sensor2: { name: "Lab 106", label: "Office AC Unit 2" },
  sensor3: { name: "Room 3", label: "Office AC Unit 3" }
};
const roomsConfig = (window.ROOMS_CONFIG && typeof window.ROOMS_CONFIG === "object")
  ? window.ROOMS_CONFIG
  : defaultRoomsConfig;

// Extract query param if pre-selected
const urlParams = new URLSearchParams(window.location.search);
const targetSensor = urlParams.get("sensor_id") || urlParams.get("sensorId") || urlParams.get("sensor") || "";
const hasSensorFilter = Boolean(targetSensor && roomsConfig[targetSensor]);

function bootMaintenance() {
  const form = document.getElementById("maintenanceForm");
  const sensorSelect = document.getElementById("sensor_id");
  const topSensorSelect = document.getElementById("sensorSelect");
  const alertBox = document.getElementById("alertBox");
  const maintAlertBanner = document.getElementById("maintAlertBanner");
  const maintAlertMsg = document.getElementById("maintAlertMsg");
  const btnAckMaintAlert = document.getElementById("btnAckMaintAlert");
  const tableBody = document.getElementById("maintTableBody");
  const serviceDateInput = document.getElementById("service_date");

  function syncRoomLabelsUI() {
    const cfg = (window.ROOMS_CONFIG && typeof window.ROOMS_CONFIG === "object") ? window.ROOMS_CONFIG : roomsConfig;
    if (sensorSelect) {
      Array.from(sensorSelect.options).forEach(opt => {
        const info = cfg[opt.value];
        if (info) opt.textContent = `${info.name} (${info.label})`;
      });
    }
    if (hasSensorFilter) {
      const info = cfg[targetSensor] || roomsConfig[targetSensor];
      const banner = document.getElementById("maintUnitBanner");
      const title = document.getElementById("maintUnitTitle");
      const desc = document.getElementById("maintUnitDesc");
      if (banner) banner.classList.remove("hidden");
      if (title && info) title.textContent = `${info.name} Maintenance Logs`;
      if (desc && info) {
        desc.innerHTML = `Showing servicing history filtered to <strong>${info.name} (${info.label})</strong>. <a href="maintenance.html" style="color:#059669; font-weight:700; text-decoration:underline; margin-left:4px;">View all units</a>`;
      }
    }
  }

  if (serviceDateInput) {
    serviceDateInput.value = new Date().toISOString().split("T")[0];
  }

  syncRoomLabelsUI();
  window.addEventListener("roomsConfigUpdated", () => {
    syncRoomLabelsUI();
    renderLogsTable(allCachedLogs);
  });

  if (sensorSelect && targetSensor && roomsConfig[targetSensor]) {
    sensorSelect.value = targetSensor;
  }
  if (topSensorSelect && targetSensor && roomsConfig[targetSensor]) {
    topSensorSelect.value = targetSensor;
  }

  // Real-time sensor listener for auto-populating dust level and suggested reason
  const dustInput = document.getElementById("dust_level_before");
  const notesInput = document.getElementById("notes");
  let activeSensorUnsub = null;
  let activeHistoryUnsub = null;
  let currentUnitHistory = [];
  let unitLiveStocked = [];
  let unitLastStockedTs = 0;
  let currentUnitLastServiceMs = 0;
  let currentUnitLastServiceLabel = "";
  let unitCycleMaxDust = 0;
  let unitCurrentAvgDust = 0;
  let unitCycleKey = "";
  let unitAdminThresh = 0.2;
  let unitHighHours = 0;
  let unitLiveDustPct = 0;
  let unitSensorMonthlyAvg = 0;
  let unitSensorPayload = null;
  let allCachedLogs = [];

  if (btnAckMaintAlert && !btnAckMaintAlert.dataset.boundAck) {
    btnAckMaintAlert.dataset.boundAck = "true";
    btnAckMaintAlert.addEventListener("click", () => {
      const activeUnit = sensorSelect ? sensorSelect.value : "sensor1";
      if (window.AirSenseAlertLatch) {
        window.AirSenseAlertLatch.acknowledge(activeUnit, unitCurrentAvgDust || 0);
      }
      if (maintAlertBanner) maintAlertBanner.classList.add("hidden");
    });
  }

  // Gradual Cumulative Loading factor per reading:
  // - Calibrated for CSUCC's 1–3 month filter cleaning cycle (0.01 => ~1.3%–2.5%/day in normal lab air,
  //   reaching the 80% production cleaning threshold in ~1–3 months / 30–90 days, or sooner if air is dusty).
  // - In demo mode (0.2% threshold), 2–3 readings (~5% dust) show 0.1% (Low), and 4–5 readings reach 0.2% (Alert).
  const getGradualFactor = (unitId) => (unitId === "sensor2" ? 0.25 : 0.01);

  const toMs = (raw) => {
    const n = Number(raw) || 0;
    if (n <= 0) return 0;
    return (n < 100000000000) ? n * 1000 : n;
  };

  function updateMaintCumulativeTracker() {
    const firstDateEl = document.getElementById("cumulFirstReadingDate");
    const totalReadingsEl = document.getElementById("cumulTotalReadings");
    const avgDustEl = document.getElementById("cumulAvgPerReading");
    const totalDustEl = document.getElementById("cumulTotalDust");
    const progressBarEl = document.getElementById("cumulDustProgressBar");
    const progressLabelEl = document.getElementById("cumulProgressLabel");
    const subtitleEl = document.getElementById("cumulTrackerSubtitle");
    const firstLabelEl = document.getElementById("cumulFirstReadingLabel");
    const autoBadgeEl = document.getElementById("maintAutoDustBadge");

    if (!firstDateEl) return;

    const MIN_VALID_TIMESTAMP_MS = 1577836800000;
    const validHistory = currentUnitHistory.filter(r => toMs(r.timestamp) > MIN_VALID_TIMESTAMP_MS);

    // Merge history with incoming live-stocked readings
    const pool = [...validHistory];
    unitLiveStocked.forEach(lr => {
      const lrTs = toMs(lr.timestamp);
      if (lrTs <= MIN_VALID_TIMESTAMP_MS) return;
      const exists = pool.some(pr => Math.abs(toMs(pr.timestamp) - lrTs) < 3000);
      if (!exists) pool.push(lr);
    });
    pool.sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp));

    let cycleRecords = pool;
    const hasServiceRecord = currentUnitLastServiceMs > 0;
    if (hasServiceRecord) {
      cycleRecords = pool.filter(r => toMs(r.timestamp) > currentUnitLastServiceMs);
    }

    if (subtitleEl) {
      if (hasServiceRecord && currentUnitLastServiceLabel) {
        subtitleEl.textContent = `Tracking dust condition percentage (0–100%) since servicing on ${currentUnitLastServiceLabel} — resets after each maintenance log`;
      } else {
        subtitleEl.textContent = `Tracking sensor dust condition percentage (0–100%) from install to present — resets after each maintenance log`;
      }
    }

    if (firstLabelEl) {
      firstLabelEl.textContent = hasServiceRecord ? "Cycle Start" : "First Reading";
    }

    const totalDustBoxEl = document.getElementById("cumulTotalDustBox");
    const activeUnit = sensorSelect ? sensorSelect.value : "sensor1";
    const unitInfo = roomsConfig[activeUnit] || { name: activeUnit, label: "AC Unit" };
    const cycleKey = `${activeUnit}_${currentUnitLastServiceMs}`;
    if (unitCycleKey !== cycleKey) {
      unitCycleKey = cycleKey;
      unitCycleMaxDust = 0;
    }

    if (cycleRecords.length === 0) {
      unitCycleMaxDust = 0;
      unitCurrentAvgDust = 0;
      if (hasServiceRecord && window.AirSenseAlertLatch) {
        window.AirSenseAlertLatch.clearOnService(activeUnit, currentUnitLastServiceMs);
      }
      if (firstDateEl) firstDateEl.textContent = hasServiceRecord && currentUnitLastServiceLabel ? `Cleaned (${currentUnitLastServiceLabel})` : "Awaiting data";
      if (totalReadingsEl) totalReadingsEl.textContent = "0";
      if (avgDustEl) avgDustEl.textContent = "0.0%";
      if (totalDustEl) totalDustEl.textContent = "0.0%";
      if (totalDustBoxEl) totalDustBoxEl.style.background = "#059669";
      if (progressBarEl) progressBarEl.style.width = "0%";
      if (progressLabelEl) {
        progressLabelEl.style.color = "#059669";
        progressLabelEl.textContent = hasServiceRecord
          ? `Clean filter (0%) — reset after servicing on ${currentUnitLastServiceLabel}. Awaiting new sensor readings.`
          : "Clean filter (0%) — waiting for sensor history.";
      }
      if (autoBadgeEl) autoBadgeEl.textContent = hasServiceRecord ? "● Clean (0%)" : "● Auto-filled";
      if (dustInput && !dustInput.dataset.manuallyEdited) {
        dustInput.value = "0.0";
      }
      if (notesInput && (!notesInput.dataset.manuallyEdited || !notesInput.value)) {
        notesInput.value = `Routine preventive servicing (dust accumulation at 0.0%). Filter mesh cleaned and inspected.`;
      }
      const isFirebaseAlertZero = Boolean(unitSensorPayload && (unitSensorPayload.maintenance_alert || unitSensorPayload.monthly_cleaning_recommendation));
      if (!isFirebaseAlertZero && hasServiceRecord && maintAlertBanner) {
        maintAlertBanner.classList.add("hidden");
      }
      return;
    }

    // Gradual Cumulative Loading (0–100%) — strictly non-decreasing within a cycle!
    // Each reading adds a scaled incremental deposit (dust_percentage * GRADUAL_CUMULATIVE_FACTOR)
    // so 0% clean-air readings add +0.0% instead of diluting/decreasing the accumulated filter load.
    const totalCount = cycleRecords.length;
    const unitFactor = getGradualFactor(activeUnit);
    const rawCumulative = cycleRecords.reduce((acc, r) => {
      const val = Math.max(0, Number(r.dust_percentage) || 0);
      return acc + (val * unitFactor);
    }, 0);
    const remoteMonthlyAvg = Number(unitSensorMonthlyAvg) || 0;
    const avgDust = Math.min(100, Math.max(unitCycleMaxDust, rawCumulative, remoteMonthlyAvg));
    unitCycleMaxDust = avgDust;
    unitCurrentAvgDust = avgDust;
    const peakDust = Math.min(100, Math.max(0, ...cycleRecords.map(r => Number(r.dust_percentage) || 0)));

    const firstRec = cycleRecords[0];
    const firstDate = new Date(toMs(firstRec.timestamp));
    const firstDateStr = firstDate.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

    const isFivePctUnit = (activeUnit === "sensor1" || activeUnit === "sensor2");
    const roundedAvgDust = Number(avgDust.toFixed(1));
    const alertThresh = isFivePctUnit
      ? ((unitAdminThresh > 0 && unitAdminThresh < 80) ? unitAdminThresh : 0.2)
      : 80;
    const modThresh = alertThresh <= 5 ? Number((alertThresh / 2).toFixed(2)) : 40;
    const levelColor = roundedAvgDust >= alertThresh ? "#dc2626" : roundedAvgDust >= modThresh ? "#d97706" : "#059669";
    const levelStatus = roundedAvgDust >= alertThresh ? "Alert — Cleaning Recommended" : roundedAvgDust >= modThresh ? "Moderate" : "Low";

    if (firstDateEl) firstDateEl.textContent = firstDateStr;
    if (totalReadingsEl) totalReadingsEl.textContent = totalCount.toLocaleString();
    if (avgDustEl) avgDustEl.textContent = `${peakDust.toFixed(1)}%`;
    if (totalDustEl) {
      totalDustEl.textContent = `${avgDust.toFixed(1)}%`;
    }
    if (totalDustBoxEl) {
      totalDustBoxEl.style.background = levelColor;
    }

    if (progressBarEl) {
      progressBarEl.style.width = `${avgDust}%`;
      progressBarEl.style.background = levelColor;
    }

    if (progressLabelEl) {
      progressLabelEl.style.color = levelColor;
      if (hasServiceRecord && currentUnitLastServiceLabel) {
        progressLabelEl.textContent = `${avgDust.toFixed(1)}% Dust Level (${levelStatus}) — since servicing on ${currentUnitLastServiceLabel} (${totalCount} reading${totalCount === 1 ? "" : "s"})`;
      } else {
        progressLabelEl.textContent = `${avgDust.toFixed(1)}% Dust Level (${levelStatus}) — across ${totalCount} reading${totalCount === 1 ? "" : "s"})`;
      }
    }

    if (autoBadgeEl) {
      autoBadgeEl.textContent = hasServiceRecord ? "● Auto-filled (Since Last Clean)" : "● Auto-filled";
    }

    if (dustInput && !dustInput.dataset.manuallyEdited) {
      dustInput.value = avgDust.toFixed(1);
    }

    const payloadTs = unitSensorPayload ? Number(unitSensorPayload.timestamp) : 0;
    const hasValidHardwareTelemetry = totalCount > 0 || (payloadTs > 1577836800 && payloadTs < 100000000000) || (payloadTs >= 1577836800000);

    // Sync accumulated dust level upwards to Firebase if history exceeds sensor (only for valid units)
    if (hasValidHardwareTelemetry && roundedAvgDust > remoteMonthlyAvg) {
      set(ref(db, `sensors/${activeUnit}/monthly_average_dust`), roundedAvgDust).catch(() => {});
    }

    const isFirebaseAlert = hasValidHardwareTelemetry && Boolean(unitSensorPayload && (unitSensorPayload.maintenance_alert || unitSensorPayload.monthly_cleaning_recommendation));
    const isTriggered = hasValidHardwareTelemetry && (isFirebaseAlert || roundedAvgDust >= alertThresh || unitHighHours >= 24);
    const unitTsMs = hasValidHardwareTelemetry ? ((payloadTs > 1577836800 && payloadTs < 100000000000) ? payloadTs * 1000 : (payloadTs >= 1577836800000 ? payloadTs : Date.now())) : 0;
    const latchCheck = (hasValidHardwareTelemetry && window.AirSenseAlertLatch)
      ? window.AirSenseAlertLatch.evaluate(activeUnit, {
          rawTriggered: isTriggered,
          effectiveDust: roundedAvgDust,
          liveDustPct: unitLiveDustPct,
          lastCleanedMs: currentUnitLastServiceMs,
          sensorTimestampMs: unitTsMs,
          adminThresh: alertThresh,
          highHours: unitHighHours
        })
      : { isAlert: isTriggered, alertDust: roundedAvgDust };

    const shouldShowMaintBanner = latchCheck.isAlert && (!latchCheck || latchCheck.showBanner !== false);
    if (latchCheck.isAlert) {
      if (maintAlertBanner) {
        if (shouldShowMaintBanner) {
          maintAlertBanner.classList.remove("hidden");
        } else {
          maintAlertBanner.classList.add("hidden");
        }
      }
      if (maintAlertMsg) {
        maintAlertMsg.textContent = `Accumulated dust level reached ${roundedAvgDust.toFixed(1)}% in ${unitInfo.name} (threshold: ${alertThresh}%). Inspect the AC filter and evaluate whether cleaning is necessary.`;
      }
      set(ref(db, `sensors/${activeUnit}/maintenance_alert`), true).catch(() => {});
      set(ref(db, `sensors/${activeUnit}/monthly_cleaning_recommendation`), true).catch(() => {});
    } else {
      if (maintAlertBanner) maintAlertBanner.classList.add("hidden");
      // Auto-heal: If unit is uninitialized with zero telemetry, clear any legacy Firebase alert flags
      if (!hasValidHardwareTelemetry && (unitSensorPayload?.maintenance_alert || unitSensorPayload?.monthly_cleaning_recommendation)) {
        set(ref(db, `sensors/${activeUnit}/maintenance_alert`), false).catch(() => {});
        set(ref(db, `sensors/${activeUnit}/monthly_cleaning_recommendation`), false).catch(() => {});
      }
    }

    if (notesInput && (!notesInput.dataset.manuallyEdited || !notesInput.value)) {
      if (unitHighHours >= 24) {
        notesInput.value = `Persistent high dust condition (${unitHighHours} hrs sustained above reference). Cleaned filter mesh to restore airflow.`;
      } else if (roundedAvgDust >= alertThresh) {
        notesInput.value = `Maintenance threshold reached (${roundedAvgDust.toFixed(1)}% accumulation, threshold: ${alertThresh}%). Proactive filter cleaning performed.`;
      } else {
        notesInput.value = `Routine preventive servicing (dust accumulation at ${roundedAvgDust.toFixed(1)}%). Filter mesh cleaned and inspected.`;
      }
    }
  }

  function bindSensorDustAutoFill(sId) {
    if (activeSensorUnsub) {
      activeSensorUnsub();
      activeSensorUnsub = null;
    }
    if (activeHistoryUnsub) {
      activeHistoryUnsub();
      activeHistoryUnsub = null;
    }

    unitLiveStocked = [];
    unitLastStockedTs = 0;

    // Determine latest service date for this sensor from cached logs
    const unitLogs = allCachedLogs.filter(l => (l.sensor_id || "") === sId);
    if (unitLogs.length > 0) {
      const latest = unitLogs[0];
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
      currentUnitLastServiceMs = sTs;
      currentUnitLastServiceLabel = latest.service_date || "";
    } else {
      currentUnitLastServiceMs = 0;
      currentUnitLastServiceLabel = "";
    }

    // 1. Listen to historical records for this unit
    const hRef = ref(db, `history/${sId}`);
    activeHistoryUnsub = onValue(hRef, (snapshot) => {
      const records = [];
      if (snapshot.exists()) {
        const raw = snapshot.val();
        Object.keys(raw).forEach(k => {
          const item = raw[k];
          if (item && typeof item === "object") {
            const pm25 = Number(item.pm2_5 || 0);
            const dustRaw = item.dust_percentage !== undefined ? Number(item.dust_percentage) : ((pm25 / 500) * 100);
            records.push({
              id: k,
              dust_percentage: Math.max(0, Math.min(100, isNaN(dustRaw) ? 0 : dustRaw)),
              timestamp: item.timestamp || 0
            });
          }
        });
        records.sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp));
      }
      currentUnitHistory = records;
      updateMaintCumulativeTracker();
    }, err => console.warn(`history/${sId} read error:`, err));

    // 2. Listen to live sensor data and keep stocking
    const sRef = ref(db, `sensors/${sId}`);
    activeSensorUnsub = onValue(sRef, (snapshot) => {
      const sData = snapshot.val();
      if (!sData) return;
      const pm25Raw = sData.pm2_5 !== undefined ? Number(sData.pm2_5) : 0;
      const pm25 = Math.max(0, Math.min(500, isNaN(pm25Raw) ? 0 : pm25Raw));
      const dustPctRaw = sData.dust_percentage !== undefined ? Number(sData.dust_percentage) : ((pm25 / 500) * 100);
      const dustPct = Math.max(0, Math.min(100, isNaN(dustPctRaw) ? 0 : dustPctRaw));
      const highHrs = sData.high_condition_hours !== undefined ? Number(sData.high_condition_hours) : 0;
      const adminThreshRaw = Number(sData.admin_cleaning_threshold);
      const isDemoUnit = (sensorSelect && (sensorSelect.value === "sensor1" || sensorSelect.value === "sensor2"));
      unitAdminThresh = (adminThreshRaw > 0 && adminThreshRaw <= 100) ? adminThreshRaw : (isDemoUnit ? 0.2 : 80);
      unitHighHours = highHrs;
      unitLiveDustPct = dustPct;
      unitSensorMonthlyAvg = Number(sData.monthly_average_dust) || 0;
      unitSensorPayload = sData;
      const rawTs = sData.timestamp || 0;
      const liveTs = toMs(rawTs);

      // Live stocking: add every new incoming reading to the cumulative tracker!
      if (liveTs > 1577836800000 && !isNaN(dustPct) && dustPct >= 0) {
        const isAfterService = currentUnitLastServiceMs === 0 || liveTs > currentUnitLastServiceMs;
        const isNewReading = !unitLastStockedTs || rawTs !== unitLastStockedTs;
        if (isAfterService && isNewReading) {
          unitLastStockedTs = rawTs;
          unitLiveStocked.push({
            id: `live_${liveTs}_${unitLiveStocked.length}`,
            dust_percentage: dustPct,
            timestamp: rawTs
          });
        }
      }
      updateMaintCumulativeTracker();
    });
  }

  if (dustInput) {
    dustInput.addEventListener("input", () => {
      dustInput.dataset.manuallyEdited = "true";
    });
  }
  if (notesInput) {
    notesInput.addEventListener("input", () => {
      notesInput.dataset.manuallyEdited = "true";
    });
  }

  if (sensorSelect) {
    bindSensorDustAutoFill(sensorSelect.value || "sensor1");
    sensorSelect.addEventListener("change", () => {
      if (dustInput) dustInput.dataset.manuallyEdited = "";
      if (notesInput) notesInput.dataset.manuallyEdited = "";
      bindSensorDustAutoFill(sensorSelect.value);
    });
  }

  // Listen to Firebase /maintenance_logs/
  const logsRef = ref(db, "maintenance_logs");
  onValue(logsRef, (snapshot) => {
    const data = snapshot.val();
    const logs = [];
    if (data) {
      Object.keys(data).forEach(key => {
        logs.push({ id: key, ...data[key] });
      });
      // Sort newest first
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
      logs.sort((a, b) => getLogSortMs(b) - getLogSortMs(a));
    }
    allCachedLogs = logs;
    renderLogsTable(logs);
    if (sensorSelect) bindSensorDustAutoFill(sensorSelect.value || "sensor1");
  }, (err) => {
    console.warn("Firebase logs read error, fallback to localStorage:", err);
    const localLogs = JSON.parse(localStorage.getItem("airsense_maintenance_logs") || "[]");
    allCachedLogs = localLogs;
    renderLogsTable(localLogs);
  });

  // Handle Form Submission
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const selectedUnit = sensorSelect.value;
      const unitInfo = roomsConfig[selectedUnit] || { name: selectedUnit, label: "AC Unit" };
      const dustBefore = parseFloat(document.getElementById("dust_level_before").value) || 0;
      const actionTaken = document.getElementById("action_taken").value;
      const notes = document.getElementById("notes").value;
      const techName = document.getElementById("technician_name").value;
      const serviceDate = serviceDateInput.value;

      const newLog = {
        sensor_id: selectedUnit,
        ac_unit: `${unitInfo.name} (${unitInfo.label})`,
        service_date: serviceDate,
        dust_level_before: dustBefore,
        action_taken: actionTaken,
        performed_by: techName,
        notes: notes,
        timestamp: Date.now()
      };

      try {
        // 1. Reset sensor alert flags and high condition hours, and record clean timestamp FIRST!
        const cleanedAt = Math.floor(Date.now() / 1000); // Unix seconds, same unit as sensor timestamp
        const resetThresh = (selectedUnit === "sensor1" || selectedUnit === "sensor2") ? 0.2 : 80.0;
        try {
          await set(ref(db, `sensors/${selectedUnit}/maintenance_alert`), false);
          await set(ref(db, `sensors/${selectedUnit}/monthly_cleaning_recommendation`), false);
          await set(ref(db, `sensors/${selectedUnit}/monthly_average_dust`), 0);
          await set(ref(db, `sensors/${selectedUnit}/high_condition_hours`), 0);
          await set(ref(db, `sensors/${selectedUnit}/last_cleaned_at`), cleanedAt);
          await set(ref(db, `sensors/${selectedUnit}/admin_cleaning_threshold`), resetThresh);
        } catch (resetErr) {
          console.warn("Could not reset sensor alert flags:", resetErr);
        }

        // 2. Immediately reset SMS trigger & cooldown state for this serviced AC unit
        if (window.AirSenseSMS && typeof window.AirSenseSMS.resetUnitSmsState === "function") {
          window.AirSenseSMS.resetUnitSmsState(selectedUnit, "Unit marked as Serviced");
        }

        // 3. Save to Firebase (/maintenance_logs and /maintenance/{selectedUnit})
        const newLogRef = push(logsRef);
        await set(newLogRef, newLog);
        const unitLogRef = push(ref(db, `maintenance/${selectedUnit}`));
        await set(unitLogRef, newLog);

        // Reset cumulative tracker for this unit so it starts fresh!
        currentUnitLastServiceMs = newLog.timestamp;
        currentUnitLastServiceLabel = newLog.service_date;
        unitCycleKey = `${selectedUnit}_${currentUnitLastServiceMs}`;
        unitCycleMaxDust = 0;
        unitLiveStocked = [];
        unitLastStockedTs = 0;
        if (window.AirSenseAlertLatch) {
          window.AirSenseAlertLatch.clearOnService(selectedUnit, newLog.timestamp);
        }
        if (maintAlertBanner) maintAlertBanner.classList.add("hidden");

        // Also save to localStorage as backup
        const existing = JSON.parse(localStorage.getItem("airsense_maintenance_logs") || "[]");
        existing.unshift(newLog);
        localStorage.setItem("airsense_maintenance_logs", JSON.stringify(existing));

        showAlert("Maintenance record saved successfully to Firebase and sensor alerts reset!", "success");
        form.reset();
        if (dustInput) dustInput.dataset.manuallyEdited = "";
        if (notesInput) notesInput.dataset.manuallyEdited = "";
        serviceDateInput.value = new Date().toISOString().split("T")[0];
        sensorSelect.value = selectedUnit;
        updateMaintCumulativeTracker();
      } catch (err) {
        console.error("Save error:", err);
        // Fallback localStorage
        const existing = JSON.parse(localStorage.getItem("airsense_maintenance_logs") || "[]");
        existing.unshift(newLog);
        localStorage.setItem("airsense_maintenance_logs", JSON.stringify(existing));
        renderLogsTable(existing);
        showAlert("Maintenance record saved locally.", "success");
      }
    });
  }

  function showAlert(msg, type) {
    if (!alertBox) return;
    alertBox.className = `alert-box ${type}`;
    alertBox.innerHTML = `<span class="icon">${type === 'success' ? '✅' : '⚠️'}</span><span>${msg}</span>`;
    alertBox.classList.remove("hidden");
    setTimeout(() => {
      alertBox.classList.add("hidden");
    }, 5000);
  }

  function renderLogsTable(logs) {
    if (!tableBody) return;
    const countBadge = document.getElementById("maintRecordCountBadge");
    const visible = hasSensorFilter ? (logs || []).filter((l) => (l.sensor_id || "") === targetSensor) : (logs || []);
    
    if (countBadge) {
      countBadge.textContent = visible.length > 0
        ? `${visible.length} RECORD${visible.length === 1 ? "" : "S"}`
        : "0 RECORDS";
    }

    if (!visible || visible.length === 0) {
      tableBody.innerHTML = hasSensorFilter
        ? `<tr><td colspan="6" class="text-center empty-state">No maintenance records for ${roomsConfig[targetSensor]?.name || targetSensor} yet.</td></tr>`
        : `<tr><td colspan="6" class="text-center empty-state">No maintenance records logged yet.</td></tr>`;
      return;
    }

    tableBody.innerHTML = visible.map(log => {
      const dustVal = Number(log.dust_level_before) || 0;
      const pillClass = dustVal >= 80 ? "high" : (dustVal >= 40 ? "moderate" : "low");
      const formattedDate = log.service_date ? new Date(log.service_date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "--";
      const cfgInfo = log.sensor_id ? roomsConfig[log.sensor_id] : null;
      const unitLabel = cfgInfo ? `${cfgInfo.name} (${cfgInfo.label})` : (log.ac_unit || log.sensor_id || "All Units");

      return `
        <tr>
          <td class="font-medium">${formattedDate}</td>
          <td><strong>${unitLabel}</strong></td>
          <td><span class="badge-action">${log.action_taken || "Filter Wash"}</span></td>
          <td><span class="dust-pill ${pillClass}">${dustVal.toFixed(1)}%</span></td>
          <td>${log.performed_by || "Technician"}</td>
          <td class="cell-notes" title="${log.notes || ""}">${log.notes || "—"}</td>
        </tr>
      `;
    }).join("");
  }

  onAuthStateChanged(auth, (user) => {
    if (user && sensorSelect) {
      bindSensorDustAutoFill(sensorSelect.value || "sensor1");
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootMaintenance);
} else {
  bootMaintenance();
}

// Authenticate anonymously
signInAnonymously(auth).catch(() => { });
