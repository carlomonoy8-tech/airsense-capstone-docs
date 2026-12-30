/**
 * ==============================================================================
 * AirSense - Analytics & Historical Telemetry Engine (Redesigned)
 * ==============================================================================
 * Easy-to-read historical trends with Day 1, Day 2, Day 3... labels
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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

const urlParams = new URLSearchParams(window.location.search);
const sensorId = urlParams.get("sensor_id") || window.ACTIVE_SENSOR_ID || "sensor1";
const activeRoom = roomsConfig[sensorId] || roomsConfig.sensor1;

// Dynamically update headings
if (document.getElementById("pageTitle")) document.getElementById("pageTitle").textContent = `AirSense | ${activeRoom.name} Historical Trends & Analytics`;
if (document.getElementById("analyticsTitle")) document.getElementById("analyticsTitle").textContent = `Dust Condition & PM2.5 Trends: ${activeRoom.name}`;
if (document.getElementById("analyticsDesc")) document.getElementById("analyticsDesc").innerHTML = `Visualizing long-term particulate patterns at the AC air intake for <strong>${activeRoom.name} (${activeRoom.label})</strong> to distinguish temporary sensor spikes from persistent conditions.`;
if (document.getElementById("sensorSelect")) document.getElementById("sensorSelect").value = sensorId;

// --- Sensor identity UI elements ---

// 1. Highlight the active sensor card in the selector strip
document.querySelectorAll(".sensor-room-card").forEach(card => {
  const href = card.getAttribute("href") || "";
  if (href.includes(`sensor_id=${sensorId}`)) {
    card.classList.add("active");
  } else {
    card.classList.remove("active");
  }
});

// 2. Viewing context bar
const contextRoomNameEl = document.getElementById("contextRoomName");
const contextSensorIdEl = document.getElementById("contextSensorId");
if (contextRoomNameEl) contextRoomNameEl.textContent = `${activeRoom.name} (${activeRoom.label})`;
if (contextSensorIdEl) contextSensorIdEl.textContent = sensorId;

// 3. Chart source badges
const sensorBadgeText = `${sensorId} · ${activeRoom.name}`;
const dustBadge = document.getElementById("dustChartSensorBadge");
const pmBadge = document.getElementById("pmChartSensorBadge");
const tableBadge = document.getElementById("tableSensorBadge");
if (dustBadge) dustBadge.textContent = sensorBadgeText;
if (pmBadge) pmBadge.textContent = sensorBadgeText;
if (tableBadge) tableBadge.textContent = `${sensorId} — ${activeRoom.name} (${activeRoom.label})`;


// UI Elements
const avgDustEl = document.getElementById("statAvgDust");
const maxDustEl = document.getElementById("statMaxDust");
const alertCountEl = document.getElementById("statAlertCount");
const accumRateEl = document.getElementById("statAccumRate");

let dustTrendChartInstance = null;
let pmTrendChartInstance = null;
let allRecords = [];
let currentDaysFilter = 7;
let currentStatusFilter = 'all';
let currentSearchQuery = '';
let currentCustomRange = null;

// Global function for time range buttons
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

  // Update button states
  document.querySelectorAll('.range-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.getAttribute('data-days') == days) {
      btn.classList.add('active');
    }
  });

  // Re-render charts with filtered data
  if (allRecords.length > 0) {
    updateAnalyticsCharts(allRecords);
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

  if (allRecords.length > 0) {
    updateAnalyticsCharts(allRecords);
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

  if (allRecords.length > 0) {
    updateAnalyticsCharts(allRecords);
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

// Global function for status / condition filter pills
window.changeStatusFilter = function (status) {
  currentStatusFilter = status;

  document.querySelectorAll('.filter-pill-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.getAttribute('data-status') === status) {
      btn.classList.add('active');
    }
  });

  if (allRecords.length > 0) {
    updateAnalyticsCharts(allRecords);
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
  if (allRecords.length > 0) {
    updateAnalyticsCharts(allRecords);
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

// Format full date for tooltips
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

// Get status badge
function getStatusBadge(dustPercentage) {
  if (dustPercentage < 40) {
    return '<span class="status-badge status-low">Low</span>';
  } else if (dustPercentage < 80) {
    return '<span class="status-badge status-moderate">Moderate</span>';
  } else {
    return '<span class="status-badge status-high">High</span>';
  }
}

// Get status color
function getStatusColor(dustPercentage) {
  if (dustPercentage < 40) return '#059669';
  else if (dustPercentage < 80) return '#f59e0b';
  else return '#dc2626';
}

// -----------------------------------------------------------------------------
// Populate Daily Readings Table
// -----------------------------------------------------------------------------
function populateDailyReadingsTable(records) {
  const tableBody = document.getElementById('readingsTableBody');
  if (!tableBody) return;

  tableBody.innerHTML = '';

  if (!records || records.length === 0) {
    let emptyMsg = `No historical data available for ${activeRoom.name} (${sensorId})`;
    if (currentStatusFilter === 'fail') {
      emptyMsg = `🎉 No Fail readings (≥80%) recorded in this time range! Filter condition is clean and healthy.`;
    } else if (currentStatusFilter !== 'all') {
      emptyMsg = `No readings matching the "${currentStatusFilter}" filter in this time range.`;
    }
    tableBody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 40px; color: ${currentStatusFilter === 'fail' ? '#059669' : '#6b7280'}; font-weight: 600;">${emptyMsg}</td></tr>`;
    return;
  }

  const timestamps = records.map(r => r.timestamp);

  records.forEach((record, index) => {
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
      <td><span style="color: ${getStatusColor(dust)}; font-weight: 700; font-size: 1.125rem;">${dust.toFixed(1)}%</span></td>
      <td>${pm25.toFixed(1)}</td>
      <td>${pm1.toFixed(1)}</td>
      <td>${pm10.toFixed(1)}</td>
      <td>${getStatusBadge(dust)}</td>
      <td><span class="sensor-cell-badge"><span class="sensor-cell-dot"></span>${sensorId}</span></td>
    `;

    tableBody.appendChild(row);
  });
}

// -----------------------------------------------------------------------------
// Render / Update Charts with Day Labels & Status Filter
// -----------------------------------------------------------------------------
function updateAnalyticsCharts(records) {
  if (!records || records.length === 0) return;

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

  // 7. KPIs Calculation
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

  if (avgDustEl) avgDustEl.textContent = `${avgDust}%`;
  if (maxDustEl) maxDustEl.textContent = `${maxDust}%`;
  if (alertCountEl) alertCountEl.textContent = `${highPointsCount} hrs`;
  if (accumRateEl) accumRateEl.textContent = trendTrajectory;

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
  const ctxDust = document.getElementById("dustTrendChart")?.getContext("2d");
  if (ctxDust) {
    if (dustTrendChartInstance) {
      dustTrendChartInstance.destroy();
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
              font: { size: 13, weight: 600 }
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
              font: { size: 13, weight: 600 }
            },
            ticks: {
              color: "#1f2937",
              font: { size: 12, weight: 700 },
              maxRotation: 45,
              minRotation: 0
            },
            grid: { color: "rgba(0, 0, 0, 0.04)" }
          }
        }
      }
    });
  }

  // 2. Chart 2: PM2.5 and Particulate Spectrum with Day Labels
  const ctxPM = document.getElementById("pmTrendChart")?.getContext("2d");
  if (ctxPM) {
    if (pmTrendChartInstance) {
      pmTrendChartInstance.destroy();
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
              font: { size: 13, weight: 600 }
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
              font: { size: 13, weight: 600 }
            },
            ticks: {
              color: "#1f2937",
              font: { size: 12, weight: 700 },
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

// -----------------------------------------------------------------------------
// Load Historical Data from Firebase /history/{sensorId}/
// -----------------------------------------------------------------------------
function loadFirebaseHistory() {
  const historyPath = `history/${sensorId}`;
  const historyRef = ref(db, historyPath);

  onValue(historyRef, (snapshot) => {
    if (snapshot.exists()) {
      const raw = snapshot.val();
      const records = [];
      Object.keys(raw).forEach((k) => {
        const item = raw[k];
        if (item && typeof item === "object") {
          records.push({
            id: k,
            pm1_0: Number(item.pm1_0 || 0),
            pm2_5: Number(item.pm2_5 || 0),
            pm10: Number(item.pm10 || 0),
            dust_percentage: item.dust_percentage !== undefined ? Number(item.dust_percentage) : ((Number(item.pm2_5 || 0) / 500) * 100),
            timestamp: item.timestamp || 0
          });
        }
      });

      records.sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));

      // Enforce 15-minute historical interval spacing for the table and charts
      const toMsHist = (raw) => {
        const n = Number(raw) || 0;
        return (n > 0 && n < 100000000000) ? n * 1000 : n;
      };
      const spacedRecords = [];
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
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

      allRecords = spacedRecords;

      if (spacedRecords.length > 0) {
        updateAnalyticsCharts(spacedRecords);
      }
    }
  }, (err) => {
    console.warn("Firebase history read warning:", err);
  });
}

// -----------------------------------------------------------------------------
// Boot
// -----------------------------------------------------------------------------
function bootAnalytics() {
  onAuthStateChanged(auth, (user) => {
    if (user) loadFirebaseHistory();
  });
  signInAnonymously(auth).catch((err) => {
    console.error("Auth error on analytics:", err);
    loadFirebaseHistory();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootAnalytics);
} else {
  bootAnalytics();
}
