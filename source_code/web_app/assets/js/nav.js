(function () {
  function getSensor() {
    try {
      var q = new URLSearchParams(window.location.search);
      return q.get('sensor_id') || q.get('sensorId') || q.get('sensor') || '';
    } catch (e) { return ''; }
  }
  var sensor = getSensor();
  var path = '';
  try { path = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase(); } catch (e) {}
  var page = 'dashboard';
  if (path.indexOf('ac-units') === 0) page = 'ac-units';
  else if (path.indexOf('analytics') === 0) page = 'analytics';
  else if (path.indexOf('maintenance') === 0) page = 'maintenance';
  else if (path.indexOf('alerts') === 0) page = 'alerts';
  else if (path.indexOf('room') === 0) page = 'room';

  var names = {
    sensor1: ['Room 1', 'Office AC Unit 1'],
    sensor2: ['Room 2', 'Office AC Unit 2'],
    sensor3: ['Room 3', 'Office AC Unit 3']
  };
  var hasRoom = Boolean(sensor && names[sensor]);

  // Support unified room-sidebar (.room-sidebar .room-side-nav-link)
  var roomNavLinks = document.querySelectorAll('.room-sidebar .room-side-nav-link');
  if (roomNavLinks.length > 0) {
    roomNavLinks.forEach(function (a) {
      var href = (a.getAttribute('href') || '').toLowerCase();
      var hrefBase = href.split('?')[0];
      var roomAttr = a.getAttribute('data-room') || (href.indexOf('sensor_id=') !== -1 ? href.split('sensor_id=')[1].split('&')[0] : '');

      if (roomAttr) {
        if (roomAttr === sensor) {
          a.classList.add('active-room-pill');
        } else {
          a.classList.remove('active-room-pill');
        }
      } else {
        var isCurrentPage = false;
        if ((page === 'dashboard' && (hrefBase === 'index.html' || hrefBase === 'dashboard.html' || hrefBase === '')) ||
            (page === 'ac-units' && hrefBase === 'ac-units.html') ||
            (page === 'room' && hrefBase === 'ac-units.html') ||
            (page === 'analytics' && hrefBase === 'analytics.html') ||
            (page === 'maintenance' && hrefBase === 'maintenance.html') ||
            (page === 'alerts' && hrefBase === 'alerts.html')) {
          isCurrentPage = true;
        }
        if (isCurrentPage) {
          a.classList.add('active-room-pill');
        } else {
          a.classList.remove('active-room-pill');
        }
      }
    });
  }

  // Legacy compatibility
  var officeLinks = document.querySelectorAll('.apm-side-nav .side-nav-link');
  officeLinks.forEach(function (a) {
    var base = (a.getAttribute('href') || '').split('?')[0];
    a.setAttribute('href', base);
    a.classList.remove('active');
  });
  if (!hasRoom) {
    officeLinks.forEach(function (a) {
      if (a.getAttribute('data-nav') === page) a.classList.add('active');
    });
  }

  var sel = document.getElementById('sensorSelect');
  if (sel && hasRoom) { try { sel.value = sensor; } catch (e) {} }
})();
