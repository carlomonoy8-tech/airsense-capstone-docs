/**
 * ============================================================================
 * AirSense - AC3DVisualization (Dynamic Split-Type & Window-Type 3D Engine)
 * ============================================================================
 * Renders either:
 *   1. Wall-Mounted Split-Type Inverter AC ("split")
 *   2. Realistic Box-Chassis Window-Type AC ("window")
 * with unified AirSense ESP32 + PMS5003 particulate sensor, dust suction motes,
 * spinning blower fan, and aerodynamic cool airflow animations.
 *
 * States (set from live Firebase data in dashboard.js / ac-units.js):
 *   waiting  - no telemetry yet: AC visible, sensor inactive, no animation
 *   offline  - stale telemetry: same inactive treatment
 *   online   - sensor active: gentle airflow + fan spin + soft particle drift
 *   high     - elevated particulates: stronger dust visualization & amber LEDs
 * ============================================================================
 */
(function () {
  var STATES = ['waiting', 'offline', 'online', 'high'];
  var stateCache = {};
  var pm25Cache = {};

  function normalizeType(rawType) {
    if (!rawType) return 'split';
    var t = String(rawType).toLowerCase().trim();
    if (t === 'window' || t === 'window-type' || t === 'window type' || t === 'window_type') {
      return 'window';
    }
    return 'split';
  }

  function getConfiguredType(sensorId) {
    try {
      if (window.ROOMS_CONFIG && window.ROOMS_CONFIG[sensorId] && window.ROOMS_CONFIG[sensorId].acType) {
        return normalizeType(window.ROOMS_CONFIG[sensorId].acType);
      }
      var stored = localStorage.getItem('airsense_room_names');
      if (stored) {
        var parsed = JSON.parse(stored);
        if (parsed && parsed[sensorId] && parsed[sensorId].acType) {
          return normalizeType(parsed[sensorId].acType);
        }
      }
    } catch (e) {}
    return 'split';
  }

  function suctionFieldHTML() {
    return '' +
      '<!-- Dust Suction Intake Stream (Ambient Particles drawn into Intake & Sensor) -->' +
      '<div class="ac3d-suction-field" aria-hidden="true">' +
      '  <span class="ac3d-mote m-1"></span>' +
      '  <span class="ac3d-mote m-2"></span>' +
      '  <span class="ac3d-mote m-3"></span>' +
      '  <span class="ac3d-mote m-4"></span>' +
      '  <span class="ac3d-mote m-5"></span>' +
      '  <span class="ac3d-mote m-6"></span>' +
      '  <span class="ac3d-mote m-7"></span>' +
      '  <span class="ac3d-mote m-8"></span>' +
      '</div>';
  }

  function breezeHTML() {
    return '' +
      '<!-- Smooth Aerodynamic Cool Airflow Wave -->' +
      '<div class="ac3d-breeze-wrap" aria-hidden="true">' +
      '  <div class="ac3d-breeze-wave wave-1"></div>' +
      '  <div class="ac3d-breeze-wave wave-2"></div>' +
      '  <div class="ac3d-breeze-wave wave-3"></div>' +
      '</div>';
  }

  /**
   * 1. Wall-Mounted Split-Type AC HTML
   */
  function vizHTML_split(sensorId, roomNo, state, pmVal) {
    return '' +
      '<div class="ac3d ac3d-type-split" data-state="' + state + '" data-ac-type="split" data-ac3d="' + sensorId + '" role="img" ' +
      'aria-label="Wall-mounted Split-Type AC with AirSense particulate sensor for Room ' + roomNo + '">' +
      suctionFieldHTML() +
      '<div class="ac3d-scene">' +
      '  <div class="ac3d-body">' +
      '    <div class="ac3d-top-bevel">' +
      '      <div class="ac3d-top-intake ac3d-intake-left"></div>' +
      '      <div class="ac3d-top-divider"></div>' +
      '      <div class="ac3d-top-intake ac3d-intake-right"></div>' +
      '    </div>' +
      '    <div class="ac3d-front-panel">' +
      '      <div class="ac3d-brand-badge">' +
      '        <span class="ac3d-brand-icon">▲</span>' +
      '        <span class="ac3d-brand-name">AIRSENSE</span>' +
      '      </div>' +
      '      <div class="ac3d-panel-seam"></div>' +
      '      <div class="ac3d-display-cluster">' +
      '        <span class="ac3d-display-temp">24°</span>' +
      '        <span class="ac3d-led-dot"></span>' +
      '      </div>' +
      '    </div>' +
      '    <div class="ac3d-discharge-vent">' +
      '      <div class="ac3d-louver-flap"></div>' +
      '    </div>' +
      '    <div class="ac3d-sensor" title="AirSense Intake Sensor (ESP32 + PMS5003)">' +
      '      <span class="ac3d-stag" id="ac3dPm_' + sensorId + '" data-ac3d-pm="' + sensorId + '">PM2.5: ' + pmVal + '</span>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      breezeHTML() +
      '<div class="ac3d-cap">SPLIT-TYPE AC &middot; ESP32 + PMS5003 PARTICULATE SENSING</div>' +
      '</div>';
  }

  /**
   * 2. Realistic Box-Chassis Window-Type AC HTML
   */
  function vizHTML_window(sensorId, roomNo, state, pmVal) {
    return '' +
      '<div class="ac3d ac3d-type-window" data-state="' + state + '" data-ac-type="window" data-ac3d="' + sensorId + '" role="img" ' +
      'aria-label="Window-Type AC unit with AirSense particulate sensor for Room ' + roomNo + '">' +
      suctionFieldHTML() +
      '<div class="ac3d-scene">' +
      '  <div class="ac3d-body ac3d-win-body">' +
      '    <!-- Top Metallic Wall-Sleeve & Vent Deck -->' +
      '    <div class="ac3d-win-top-deck">' +
      '      <div class="ac3d-win-sleeve-vents"></div>' +
      '      <div class="ac3d-win-sleeve-seam"></div>' +
      '      <div class="ac3d-win-sleeve-vents"></div>' +
      '    </div>' +
      '    <!-- Main Window Unit Front Faceplate -->' +
      '    <div class="ac3d-win-faceplate">' +
      '      <!-- Left Bay (72%): Upper Discharge Louvers + Lower Return Air Intake Grille -->' +
      '      <div class="ac3d-win-left-bay">' +
      '        <!-- Upper Recessed Cold-Air Discharge Vent with Spinning Blower & Louvers -->' +
      '        <div class="ac3d-win-discharge">' +
      '          <div class="ac3d-win-fan-housing" aria-hidden="true">' +
      '            <div class="ac3d-win-fan-wheel">' +
      '              <span class="fan-blade fb-1"></span>' +
      '              <span class="fan-blade fb-2"></span>' +
      '              <span class="fan-blade fb-3"></span>' +
      '              <span class="fan-blade fb-4"></span>' +
      '            </div>' +
      '          </div>' +
      '          <div class="ac3d-win-v-fins">' +
      '            <span></span><span></span><span></span><span></span><span></span><span></span><span></span>' +
      '          </div>' +
      '          <div class="ac3d-win-h-louvers">' +
      '            <div class="ac3d-louver-flap win-flap-1"></div>' +
      '            <div class="ac3d-louver-flap win-flap-2"></div>' +
      '          </div>' +
      '        </div>' +
      '        <!-- Center Molding Bar with Brand Badge & Filter Tab -->' +
      '        <div class="ac3d-win-divider-bar">' +
      '          <div class="ac3d-brand-badge">' +
      '            <span class="ac3d-brand-icon">▲</span>' +
      '            <span class="ac3d-brand-name">AIRSENSE</span>' +
      '          </div>' +
      '          <span class="ac3d-win-filter-tab" title="Slide-Out Mesh Dust Filter">FILTER MESH</span>' +
      '        </div>' +
      '        <!-- Lower Return-Air Slatted Intake Grille with Internal Dust Filter Mesh -->' +
      '        <div class="ac3d-win-intake-grille">' +
      '          <div class="ac3d-win-filter-mesh"></div>' +
      '          <div class="ac3d-win-intake-slats"></div>' +
      '          <div class="ac3d-win-ribs">' +
      '            <span></span><span></span><span></span>' +
      '          </div>' +
      '        </div>' +
      '      </div>' +
      '      <!-- Right Bay (28%): Control & Thermostat Fascia -->' +
      '      <div class="ac3d-win-control-panel">' +
      '        <div class="ac3d-display-cluster ac3d-win-display">' +
      '          <span class="ac3d-display-temp">24°</span>' +
      '          <span class="ac3d-led-dot"></span>' +
      '        </div>' +
      '        <div class="ac3d-win-dials-wrap">' +
      '          <div class="ac3d-win-dial-row">' +
      '            <div class="ac3d-win-dial dial-temp" title="Thermostat Control"><span class="dial-notch"></span></div>' +
      '            <div class="ac3d-win-dial-meta">' +
      '              <span class="dial-lbl">TEMP</span>' +
      '              <span class="dial-sub">COOL</span>' +
      '            </div>' +
      '          </div>' +
      '          <div class="ac3d-win-dial-row">' +
      '            <div class="ac3d-win-dial dial-mode" title="Fan Speed Selector"><span class="dial-notch"></span></div>' +
      '            <div class="ac3d-win-dial-meta">' +
      '              <span class="dial-lbl">FAN</span>' +
      '              <span class="dial-sub">HIGH</span>' +
      '            </div>' +
      '          </div>' +
      '        </div>' +
      '        <div class="ac3d-win-status-leds">' +
      '          <span class="win-micro-led led-pwr" title="Power Status"></span>' +
      '          <span class="win-micro-led led-flt" title="Filter Monitor"></span>' +
      '        </div>' +
      '      </div>' +
      '    </div>' +
      '    <!-- AirSense PMS5003 Particulate Sensor Module -->' +
      '    <div class="ac3d-sensor ac3d-win-sensor" title="AirSense Intake Sensor (ESP32 + PMS5003)">' +
      '      <span class="ac3d-stag" id="ac3dPm_' + sensorId + '" data-ac3d-pm="' + sensorId + '">PM2.5: ' + pmVal + '</span>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      breezeHTML() +
      '<div class="ac3d-cap">WINDOW-TYPE AC &middot; ESP32 + PMS5003 PARTICULATE SENSING</div>' +
      '</div>';
  }

  function vizHTML(sensorId, roomNo, forceType) {
    var acType = forceType ? normalizeType(forceType) : getConfiguredType(sensorId);
    var state = stateCache[sensorId] || 'waiting';
    var pmVal = pm25Cache[sensorId] !== undefined ? pm25Cache[sensorId] : '0';
    if (acType === 'window') {
      return vizHTML_window(sensorId, roomNo, state, pmVal);
    }
    return vizHTML_split(sensorId, roomNo, state, pmVal);
  }

  function buildAll() {
    var cards = document.querySelectorAll('.room-card[data-sensor], [data-ac3d-card][data-sensor]');
    cards.forEach(function (card) {
      var sensorId = card.getAttribute('data-sensor') || '';
      var roomNo = sensorId.replace('sensor', '') || '?';
      var existing = card.querySelector('[data-ac3d]');
      if (existing) {
        // Ensure type matches current config
        var currentType = existing.getAttribute('data-ac-type') || 'split';
        var wantedType = getConfiguredType(sensorId);
        if (currentType !== wantedType) {
          setType(sensorId, wantedType);
        }
        return;
      }
      var header = card.querySelector('.room-card-header, .acu-card-header');
      if (!header) return;
      var stage = document.createElement('div');
      stage.className = 'ac3d-stage';
      var wrap = document.createElement('div');
      wrap.className = 'ac3d-wrap';
      wrap.innerHTML = vizHTML(sensorId, roomNo);
      stage.appendChild(wrap);
      header.insertAdjacentElement('afterend', stage);
    });
  }

  function setState(sensorId, state) {
    if (STATES.indexOf(state) === -1) state = 'waiting';
    stateCache[sensorId] = state;
    var els = document.querySelectorAll('[data-ac3d="' + sensorId + '"]');
    els.forEach(function (el) {
      el.setAttribute('data-state', state);
    });
  }

  function setPm25(sensorId, val) {
    var formatted = (val !== undefined && val !== null) ? String(val) : '0';
    pm25Cache[sensorId] = formatted;
    var pmEls = document.querySelectorAll('[data-ac3d-pm="' + sensorId + '"], #ac3dPm_' + sensorId);
    pmEls.forEach(function (pmEl) {
      pmEl.textContent = 'PM2.5: ' + formatted;
    });
  }

  function setType(sensorId, newType) {
    var norm = normalizeType(newType);
    if (window.ROOMS_CONFIG && window.ROOMS_CONFIG[sensorId]) {
      window.ROOMS_CONFIG[sensorId].acType = norm;
    }
    var roomNo = String(sensorId).replace('sensor', '') || '?';
    var els = document.querySelectorAll('[data-ac3d="' + sensorId + '"]');
    els.forEach(function (el) {
      var currentState = el.getAttribute('data-state') || stateCache[sensorId] || 'waiting';
      stateCache[sensorId] = currentState;
      var pmEl = el.querySelector('[data-ac3d-pm="' + sensorId + '"], #ac3dPm_' + sensorId);
      if (pmEl && pmEl.textContent) {
        var extracted = pmEl.textContent.replace('PM2.5:', '').trim();
        if (extracted) pm25Cache[sensorId] = extracted;
      }
      var parentWrap = el.parentElement;
      if (parentWrap) {
        parentWrap.innerHTML = vizHTML(sensorId, roomNo, norm);
      }
    });
  }

  // Listen for global unit update events (fired when user saves changes in Edit Unit modal)
  window.addEventListener('airsense:unit-updated', function (e) {
    if (e && e.detail && e.detail.sensorId) {
      if (e.detail.acType) {
        setType(e.detail.sensorId, e.detail.acType);
      }
    }
  });

  window.AC3D = {
    buildAll: buildAll,
    setState: setState,
    setPm25: setPm25,
    setType: setType,
    vizHTML: vizHTML,
    getConfiguredType: getConfiguredType
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildAll);
  } else {
    buildAll();
  }
})();
