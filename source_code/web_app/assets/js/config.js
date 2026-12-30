/**
 * ==============================================================================
 * AirSense - Room Name & Hardware Configuration
 * ==============================================================================
 * Edit this file or use the "Edit Unit" modal on the AC Units page to rename
 * rooms, update AC unit labels, and switch between Split Type and Window Type.
 * Changes automatically apply across all pages:
 *   dashboard, AC units, room details, alerts, analytics, and maintenance.
 *
 * Properties:
 *   - "name"     -> The room label shown on cards, charts, and navigation
 *   - "label"    -> The AC unit description shown below the room name
 *   - "hardware" -> Sensor node hardware info
 *   - "acType"   -> "split" (Split Type AC) or "window" (Window Type AC)
 * ==============================================================================
 */

window.ROOMS_CONFIG = {

  sensor1: {
    id:       "sensor1",
    name:     "Laboratory 5",
    label:    "Laboratory 5 AC Unit 1",
    hardware: "ESP32 + PMS5003",
    acType:   "window"
  },

  sensor2: {
    id:       "sensor2",
    name:     "Laboratory 6",
    label:    "Laboratory 6 AC Unit 2",
    hardware: "ESP32 + PMS5003",
    acType:   "window"
  },

  sensor3: {
    id:       "sensor3",
    name:     "Room 3",
    label:    "Office AC Unit 3",
    hardware: "ESP32 + PMS5003",
    acType:   "split"
  }

};

// Hydrate saved customizations (name, label, acType) from localStorage immediately
// so synchronous scripts like ac3d.js render the exact configured hardware type on first paint.
(function hydrateRoomsConfig() {
  try {
    var raw = localStorage.getItem("airsense_room_names");
    if (raw) {
      var saved = JSON.parse(raw);
      Object.keys(window.ROOMS_CONFIG).forEach(function (id) {
        if (saved && saved[id]) {
          if (saved[id].name)   window.ROOMS_CONFIG[id].name   = saved[id].name;
          if (saved[id].label)  window.ROOMS_CONFIG[id].label  = saved[id].label;
          if (saved[id].acType) window.ROOMS_CONFIG[id].acType = saved[id].acType;
        }
      });
    }
    var rawTypes = localStorage.getItem("airsense_ac_types");
    if (rawTypes) {
      var savedTypes = JSON.parse(rawTypes);
      Object.keys(window.ROOMS_CONFIG).forEach(function (id) {
        if (savedTypes && savedTypes[id]) {
          window.ROOMS_CONFIG[id].acType = savedTypes[id];
        }
      });
    }
  } catch (e) {
    // Ignore storage errors
  }
})();

// =============================================================================
// Latched Alert & "OK" Acknowledgment State Manager
// Ensures triggered maintenance alerts DO NOT stop showing when live readings
// fluctuate back down or pause, until either:
//   1. A maintenance servicing log is recorded for the unit, OR
//   2. Staff clicks the "OK" button to acknowledge/dismiss the alert.
// =============================================================================
(function initAirSenseAlertLatch() {
  var STORAGE_KEY = "airsense_latched_alerts_v1";

  function loadMap() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var map = raw ? JSON.parse(raw) : {};
      // Purge any invalid/phantom alerts for uninitialized units (missing or pre-2020 epoch timestamps)
      var changed = false;
      Object.keys(map).forEach(function (k) {
        var it = map[k];
        if (!it) return;
        var trig = Number(it.triggeredAt) || 0;
        if (trig < 1577836800000) {
          delete map[k];
          changed = true;
        }
      });
      if (changed) saveMap(map);
      return map;
    } catch (e) {
      return {};
    }
  }

  function saveMap(map) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (e) {
      // Ignore storage errors
    }
  }

  window.AirSenseAlertLatch = {
    evaluate: function (sensorId, opts) {
      opts = opts || {};
      var map = loadMap();
      var entry = map[sensorId] || {
        latched: false,
        peakDust: 0,
        triggeredAt: 0,
        ackAt: 0,
        ackDust: 0,
        lastCleanedMs: 0
      };

      var lastCleanedMs = Number(opts.lastCleanedMs || opts.lastServiceMs) || 0;
      var isRecentlyCleaned = Boolean(opts.isRecentlyCleaned);
      var effectiveDust = Number(opts.effectiveDust !== undefined ? opts.effectiveDust : (opts.monthlyDust !== undefined ? opts.monthlyDust : opts.dustPct)) || 0;
      var liveDustPct = Number(opts.liveDustPct !== undefined ? opts.liveDustPct : opts.dustPct) || 0;
      var highHours = Number(opts.highHours) || 0;
      var rawTriggered = Boolean(opts.rawTriggered !== undefined ? opts.rawTriggered : opts.maintenanceAlert);
      
      // Hardware Telemetry Validity Guard: strictly parse timestamp (never fallback to Date.now() for missing/zero telemetry)
      var rawSensorTs = opts.sensorTimestampMs;
      var sensorTsMs = 0;
      if (rawSensorTs !== undefined && rawSensorTs !== null && !isNaN(Number(rawSensorTs))) {
        var n = Number(rawSensorTs);
        sensorTsMs = (n > 1577836800 && n < 100000000000) ? n * 1000 : (n >= 1577836800000 ? n : 0);
      }

      // Demo units (sensor1, sensor2) use configured threshold (default: 0.2% for live defense demo, or 80.0% for production)
      var rawThresh = opts.adminThresh !== undefined ? Number(opts.adminThresh) : NaN;
      var isDemoUnit = (sensorId === "sensor1" || sensorId === "sensor2");
      var defaultThresh = isDemoUnit ? 0.2 : 80.0;
      var minThresh = (!isNaN(rawThresh) && rawThresh > 0) ? rawThresh : defaultThresh;

      // 1. Guard: If sensor has never reported valid telemetry (missing timestamp or 1970 epoch), NEVER alert!
      var hasValidTelemetry = (sensorTsMs >= 1577836800000);
      if (!hasValidTelemetry) {
        if (entry.latched || map[sensorId]) {
          delete map[sensorId];
          saveMap(map);
        }
        return { isAlert: false, showBanner: false, isAcked: false, alertDust: 0, triggeredAt: 0 };
      }

      // 2. If a newer maintenance service was recorded, clear pre-service latch
      if (lastCleanedMs > 0 && lastCleanedMs > (entry.lastCleanedMs || 0)) {
        entry.lastCleanedMs = lastCleanedMs;
        // If the telemetry is at/before servicing time or dust is in clean baseline, clear latch
        if (sensorTsMs <= lastCleanedMs || (!rawTriggered && effectiveDust < minThresh)) {
          entry.latched = false;
          entry.bannerDismissed = false;
          entry.peakDust = 0;
          entry.triggeredAt = 0;
          entry.ackAt = 0;
          entry.ackDust = 0;
          map[sensorId] = entry;
          saveMap(map);
          return { isAlert: false, showBanner: false, isAcked: false, alertDust: effectiveDust, triggeredAt: 0 };
        }
      }

      // 3. Check if alert condition is genuinely met (>= threshold OR persistent >= 24h OR Firebase flag OR previously latched)
      var isGenuinelyExceeded = (effectiveDust >= minThresh) || (highHours >= 24 && liveDustPct >= 80);
      var isAlert = Boolean(rawTriggered || isGenuinelyExceeded || entry.latched);

      var isAcked = entry.ackAt > 0 && entry.ackAt > (lastCleanedMs || 0);
      var spikeDelta = minThresh <= 5 ? 2.0 : 10.0;
      var minSpikeThreshold = (Number(entry.ackDust) > 0 ? Number(entry.ackDust) : minThresh) + spikeDelta;
      var hasNewSpikeAfterAck = isAcked && (
        (effectiveDust >= minSpikeThreshold) ||
        (highHours >= 24 && sensorTsMs > (entry.ackAt + 86400000))
      );

      // If a major new spike occurs after acknowledgment, re-arm the banner
      if (hasNewSpikeAfterAck) {
        entry.bannerDismissed = false;
        entry.ackAt = 0;
        entry.ackDust = 0;
        isAcked = false;
        map[sensorId] = entry;
        saveMap(map);
      }

      if (isAlert) {
        entry.latched = true;
        entry.peakDust = Math.max(entry.peakDust || 0, effectiveDust, minThresh);
        if (!entry.triggeredAt) {
          entry.triggeredAt = sensorTsMs || Date.now();
        }
        map[sensorId] = entry;
        saveMap(map);
      } else {
        entry.latched = false;
        entry.peakDust = 0;
        entry.triggeredAt = 0;
        entry.bannerDismissed = false;
        entry.ackAt = 0;
        entry.ackDust = 0;
        map[sensorId] = entry;
        saveMap(map);
      }

      var showBanner = isAlert && !entry.bannerDismissed;
      var reportedDust = Math.max(effectiveDust, Number(entry.peakDust) || 0);

      return {
        isAlert: isAlert,
        showBanner: showBanner,
        isAcked: isAcked,
        alertDust: reportedDust,
        triggeredAt: entry.triggeredAt || sensorTsMs || Date.now()
      };
    },

    acknowledge: function (sensorId, currentDust) {
      var map = loadMap();
      var targets = sensorId === "all" ? Object.keys(window.ROOMS_CONFIG || { sensor1: 1, sensor2: 1, sensor3: 1 }) : [sensorId];
      var now = Date.now();
      targets.forEach(function (id) {
        var prev = map[id] || {};
        var dust = Number(currentDust) || Number(prev.peakDust) || 0;
        map[id] = {
          latched: true, // Recommendation remains active
          bannerDismissed: true, // ONLY the top banner is dismissed
          peakDust: Math.max(dust, Number(prev.peakDust) || 0),
          triggeredAt: prev.triggeredAt || now,
          ackAt: now,
          ackDust: Math.max(dust, Number(prev.peakDust) || 0, Number(prev.ackDust) || 0),
          lastCleanedMs: Number(prev.lastCleanedMs) || 0
        };
      });
      saveMap(map);
      window.dispatchEvent(new CustomEvent("airsense:alert-acknowledged", {
        detail: { sensorId: sensorId, timestamp: now }
      }));
    },

    clearOnService: function (sensorId, serviceMs) {
      var map = loadMap();
      var ts = Number(serviceMs) || Date.now();
      map[sensorId] = {
        latched: false,
        bannerDismissed: false,
        peakDust: 0,
        triggeredAt: 0,
        ackAt: 0,
        ackDust: 0,
        lastCleanedMs: ts
      };
      saveMap(map);
      window.dispatchEvent(new CustomEvent("airsense:alert-acknowledged", {
        detail: { sensorId: sensorId, timestamp: ts, serviced: true }
      }));
    }
  };

  window.acknowledgeAirSenseAlert = function (sensorId, currentDust) {
    window.AirSenseAlertLatch.acknowledge(sensorId, currentDust);
  };
})();
