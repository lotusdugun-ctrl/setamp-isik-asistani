// GüneşYolu — Bağımsız Güneş Yönü, Yükseklik Eğrisi, Bina Gölge, Canlı AR & Bulut Enstrümanı
(function () {
  const Solar = window.SetSolar;
  if (!Solar) return;

  const SOLAR_STORAGE_KEY = 'setamp_solar_state_v2';
  const LEGACY_SOLAR_KEY = 'setamp_solar_state_v1';
  const DEG = Math.PI / 180;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid() {
    return `loc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysIso(baseIso, deltaDays) {
    const { year, month, day } = parseIsoDate(baseIso);
    const d = new Date(year, month - 1, day + deltaDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nowMinutes() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  function parseIsoDate(iso) {
    const parts = String(iso || todayIso()).split('-').map(Number);
    if (parts.length === 3 && parts[0] > 1990) {
      return { year: parts[0], month: parts[1], day: parts[2] };
    }
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  }

  function formatSec(sec) {
    const s = Math.max(0, Math.round(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function formatClock(msTimestamp) {
    const d = new Date(msTimestamp);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  function shortestAngleDelta(fromDeg, toDeg) {
    return ((toDeg - fromDeg + 540) % 360) - 180;
  }

  function loadSolarState() {
    const defaults = {
      theme: 'studio',
      cityId: 'istanbul',
      locationName: 'İstanbul',
      locationSource: 'default',
      lat: 41.0082,
      lng: 28.9784,
      tz: 3,
      dateIso: todayIso(),
      minute: nowMinutes(),
      windowFacing: 180,
      subjectHeight: 1.8,
      obstacleEnabled: false,
      obstacleMode: 'sector',
      obstacleHeight: 18,
      obstacleDist: 25,
      obstacleAngle: 35.8,
      obstacleAz: 225,
      obstacleHalfWidth: 45,
      savedLocations: [],
      cloudHistory: []
    };

    try {
      const raw = localStorage.getItem(SOLAR_STORAGE_KEY) || localStorage.getItem(LEGACY_SOLAR_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        const h = Number.isFinite(Number(p.obstacleHeight)) ? Number(p.obstacleHeight) : defaults.obstacleHeight;
        const dist = Number.isFinite(Number(p.obstacleDist)) ? Number(p.obstacleDist) : defaults.obstacleDist;
        const ang = Number.isFinite(Number(p.obstacleAngle)) ? Number(p.obstacleAngle) : Solar.calcObstructionAngle(h, dist);
        return {
          ...defaults,
          theme: ['studio', 'light', 'night'].includes(p.theme) ? p.theme : defaults.theme,
          cityId: p.cityId || defaults.cityId,
          locationName: p.locationName || defaults.locationName,
          locationSource: p.locationSource || (p.cityId === 'gps' ? 'gps' : p.cityId && p.cityId !== 'istanbul' ? 'city' : 'default'),
          lat: Number(p.lat) || defaults.lat,
          lng: Number(p.lng) || defaults.lng,
          tz: Number.isFinite(Number(p.tz)) ? Number(p.tz) : defaults.tz,
          windowFacing: Number.isFinite(Number(p.windowFacing)) ? Solar.normalizeDeg(Number(p.windowFacing)) : defaults.windowFacing,
          subjectHeight: Number.isFinite(Number(p.subjectHeight)) ? Number(p.subjectHeight) : defaults.subjectHeight,
          obstacleEnabled: Boolean(p.obstacleEnabled),
          obstacleMode: p.obstacleMode === 'all' ? 'all' : 'sector',
          obstacleHeight: h,
          obstacleDist: dist,
          obstacleAngle: ang,
          obstacleAz: Number.isFinite(Number(p.obstacleAz)) ? Solar.normalizeDeg(Number(p.obstacleAz)) : defaults.obstacleAz,
          obstacleHalfWidth: Number.isFinite(Number(p.obstacleHalfWidth)) ? Number(p.obstacleHalfWidth) : defaults.obstacleHalfWidth,
          savedLocations: Array.isArray(p.savedLocations) ? p.savedLocations.slice(0, 20) : [],
          cloudHistory: Array.isArray(p.cloudHistory) ? p.cloudHistory.slice(0, 8) : []
        };
      }
    } catch (_) {
      // ignore
    }
    return defaults;
  }

  const sState = loadSolarState();

  const live = {
    subtab: 'camera', // Varsayılan: açılışta anında Canlı AR Kamera
    saveDrawerOpen: false,
    cameraActive: false,
    cameraStarting: false,
    userClosedCamera: false,
    needsSensorTap: false,
    sensorPromptTimer: null,
    autoGpsAttempted: false,
    deferredInstallPrompt: null,
    isInstalled: false,
    cameraStream: null,
    absSensor: null,
    lastSensorQuat: null,
    sensorListenersAttached: false,
    sensorActive: false,
    sensorSource: 'manual', // 'absolute-sensor' | 'absolute-event' | 'relative' | 'manual'
    hasAbsoluteOrientation: false,
    sensorReceived: false,
    lastIosYawFix: null,
    fullscreen: true,
    manualAz: 180,
    manualEl: 22,
    headingOffsetDeg: 0,
    smoothBasis: null,
    targetBasis: null,
    lastOrientation: null,
    rafId: null,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragStartAz: 180,
    dragStartEl: 22,
    dragStartOffset: 0,
    compassEnabled: false,
    compassHeading: 0,
    pendingFacadeCapture: false,
    weatherLoading: false,
    weatherError: null,
    weather: null,
    playingDay: false,
    playDayTimer: null,
    cloudPhase: 'idle',
    tStart: null,
    tHalf: null,
    tTarget: null,
    estDurationSec: 0,
    lastSunOpenStart: null,
    tickTimer: null,
    cachedKey: '',
    cachedSummary: null,
    cachedPathPts: [],
    cachedHourPts: [],
    cachedCurvePts: []
  };

  function saveSolarState() {
    try {
      localStorage.setItem(SOLAR_STORAGE_KEY, JSON.stringify({
        theme: sState.theme,
        cityId: sState.cityId,
        locationName: sState.locationName,
        locationSource: sState.locationSource,
        lat: sState.lat,
        lng: sState.lng,
        tz: sState.tz,
        windowFacing: sState.windowFacing,
        subjectHeight: sState.subjectHeight,
        obstacleEnabled: sState.obstacleEnabled,
        obstacleMode: sState.obstacleMode,
        obstacleHeight: sState.obstacleHeight,
        obstacleDist: sState.obstacleDist,
        obstacleAngle: sState.obstacleAngle,
        obstacleAz: sState.obstacleAz,
        obstacleHalfWidth: sState.obstacleHalfWidth,
        savedLocations: sState.savedLocations,
        cloudHistory: sState.cloudHistory
      }));
    } catch (_) {
      // ignore
    }
  }

  // ==================== TOAST, TEMA & RAPOR MODALI ====================
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function setTheme(themeName) {
    const valid = ['studio', 'light', 'night'].includes(themeName) ? themeName : 'studio';
    sState.theme = valid;
    document.body.classList.add('theme-switching');
    document.body.classList.toggle('theme-light', valid === 'light');
    document.body.classList.toggle('night-red', valid === 'night');
    void document.body.offsetWidth;
    requestAnimationFrame(() => document.body.classList.remove('theme-switching'));

    document.querySelectorAll('.theme-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === valid);
    });
    const mobBtn = document.getElementById('mobileThemeBtn');
    const labels = { studio: 'Stüdyo', light: 'Açık', night: 'Gece' };
    if (mobBtn) mobBtn.textContent = labels[valid];

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', valid === 'night' ? '#000000' : valid === 'light' ? '#f7f6f2' : '#0b0c0e');
    }
    saveSolarState();
  }

  function openReportModal(title, text) {
    const titleEl = document.getElementById('reportModalTitle');
    const bodyEl = document.getElementById('reportPreviewText');
    const modal = document.getElementById('reportModal');
    if (titleEl) titleEl.textContent = title;
    if (bodyEl) bodyEl.textContent = text;
    if (modal) modal.classList.add('open');
  }

  function isStandaloneApp() {
    return window.matchMedia?.('(display-mode: standalone)')?.matches
      || window.matchMedia?.('(display-mode: fullscreen)')?.matches
      || window.navigator.standalone === true;
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '')
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function updateInstallUI() {
    live.isInstalled = isStandaloneApp();
    const canShow = !live.isInstalled && (Boolean(live.deferredInstallPrompt) || isIosDevice() || /android/i.test(navigator.userAgent || ''));
    const topBtn = document.getElementById('installAppTopBtn');
    const arBtn = document.getElementById('installAppArBtn');
    if (topBtn) topBtn.style.display = canShow ? 'inline-flex' : 'none';
    if (arBtn) arBtn.style.display = canShow ? 'inline-flex' : 'none';
  }

  async function triggerInstallApp() {
    if (live.deferredInstallPrompt) {
      try {
        live.deferredInstallPrompt.prompt();
        const choice = await live.deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          live.deferredInstallPrompt = null;
          live.isInstalled = true;
          updateInstallUI();
          toast('GüneşYolu ana ekrana yükleniyor...');
          return;
        }
      } catch (_) {
        // fallback to guide
      }
    }
    const body = document.getElementById('installGuideBody');
    if (body) {
      if (isIosDevice()) {
        body.innerHTML = `
          <div>iPhone / iPad cihazlarda Safari güvenlik politikası gereği kurulum 2 kısa adımda yapılır:</div>
          <div class="install-step"><strong>1. Adım:</strong> Safari'nin alt çubuğundaki <strong>Paylaş (↑)</strong> simgesine dokunun.</div>
          <div class="install-step"><strong>2. Adım:</strong> Listeden <strong>"Ana Ekrana Ekle"</strong> seçeneğine dokunup <strong>Ekle</strong> deyin.</div>
          <div style="font-size:12px;">Kurulumdan sonra GüneşYolu tam ekran uygulama olarak internetsiz de çalışır.</div>
        `;
      } else {
        body.innerHTML = `
          <div>Tarayıcınızdan tek adımda ana ekrana uygulama olarak kurabilirsiniz:</div>
          <div class="install-step"><strong>1. Adım:</strong> Tarayıcı menüsünü (<strong>⋮</strong>) açın.</div>
          <div class="install-step"><strong>2. Adım:</strong> <strong>"Uygulamayı yükle"</strong> veya <strong>"Ana ekrana ekle"</strong> seçeneğine dokunun.</div>
          <div style="font-size:12px;">Kurulumdan sonra GüneşYolu tam ekran uygulama olarak çevrimdışı çalışır.</div>
        `;
      }
    }
    document.getElementById('installGuideModal')?.classList.add('open');
  }

  async function shareAppLink() {
    const shareUrl = `${window.location.origin}${window.location.pathname}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'GüneşYolu',
          text: 'Canlı AR kamera ile güneş yönü, saat ve bina gölge ölçümü:',
          url: shareUrl
        });
        return;
      } catch (_) {
        // user cancelled or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast('Uygulama bağlantısı kopyalandı');
    } catch (_) {
      toast(shareUrl);
    }
  }

  // ==================== 3D ENU VEKTÖR MATEMATİĞİ (AR) ====================
  function skyVec(azDeg, elDeg) {
    const az = azDeg * DEG;
    const el = elDeg * DEG;
    const ce = Math.cos(el);
    return { e: ce * Math.sin(az), n: ce * Math.cos(az), u: Math.sin(el) };
  }
  function dot(a, b) { return a.e * b.e + a.n * b.n + a.u * b.u; }
  function cross(a, b) {
    return { e: a.n * b.u - a.u * b.n, n: a.u * b.e - a.e * b.u, u: a.e * b.n - a.n * b.e };
  }
  function normalize(v) {
    const len = Math.hypot(v.e, v.n, v.u) || 1;
    return { e: v.e / len, n: v.n / len, u: v.u / len };
  }
  function lerpVec(a, b, t) {
    return { e: a.e + (b.e - a.e) * t, n: a.n + (b.n - a.n) * t, u: a.u + (b.u - a.u) * t };
  }
  function rotateCW(v, deg) {
    const rad = deg * DEG;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return { e: v.e * c + v.n * s, n: -v.e * s + v.n * c, u: v.u };
  }
  function manualBasis(azDeg, elDeg) {
    const az = azDeg * DEG;
    const el = elDeg * DEG;
    const f = { e: Math.cos(el) * Math.sin(az), n: Math.cos(el) * Math.cos(az), u: Math.sin(el) };
    const r = { e: Math.cos(az), n: -Math.sin(az), u: 0 };
    const u = { e: -Math.sin(el) * Math.sin(az), n: -Math.sin(el) * Math.cos(az), u: Math.cos(el) };
    return { f, r, u };
  }
  function getScreenAngle() {
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle;
    }
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }
  function quatBasis(q, offsetDeg) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    // W3C Orientation Sensor birim kuaterniyonu [x, y, z, w]: v_earth = q * v_device * q^-1 (ENU: e=Doğu, n=Kuzey, u=Yukarı)
    const xDev = {
      e: 1 - 2 * (y * y + z * z),
      n: 2 * (x * y + z * w),
      u: 2 * (x * z - y * w)
    };
    const yDev = {
      e: 2 * (x * y - z * w),
      n: 1 - 2 * (x * x + z * z),
      u: 2 * (y * z + x * w)
    };
    let f = {
      e: -(2 * (x * z + y * w)),
      n: -(2 * (y * z - x * w)),
      u: -(1 - 2 * (x * x + y * y))
    };

    const th = getScreenAngle() * DEG;
    const ct = Math.cos(th), st = Math.sin(th);
    let r = { e: ct * xDev.e - st * yDev.e, n: ct * xDev.n - st * yDev.n, u: ct * xDev.u - st * yDev.u };
    let u = { e: st * xDev.e + ct * yDev.e, n: st * xDev.n + ct * yDev.n, u: st * xDev.u + ct * yDev.u };

    const yawFix = offsetDeg || 0;
    if (Math.abs(yawFix) > 0.01) {
      f = rotateCW(f, yawFix);
      r = rotateCW(r, yawFix);
      u = rotateCW(u, yawFix);
    }
    f = normalize(f);
    r = normalize(cross(f, u));
    u = normalize(cross(r, f));
    return { f, r, u };
  }
  function sensorBasis(alphaDeg, betaDeg, gammaDeg, webkitHeading, offsetDeg) {
    const a = (alphaDeg || 0) * DEG;
    const b = (betaDeg || 0) * DEG;
    const g = (gammaDeg || 0) * DEG;
    const ca = Math.cos(a), sa = Math.sin(a);
    const cb = Math.cos(b), sb = Math.sin(b);
    const cg = Math.cos(g), sg = Math.sin(g);

    const xDev = { e: ca * cg - sa * sb * sg, n: sa * cg + ca * sb * sg, u: -cb * sg };
    const yDev = { e: -sa * cb, n: ca * cb, u: sb };
    let f = { e: -ca * sg - sa * sb * cg, n: -sa * sg + ca * sb * cg, u: -cb * cg };

    const th = getScreenAngle() * DEG;
    const ct = Math.cos(th), st = Math.sin(th);
    let r = { e: ct * xDev.e - st * yDev.e, n: ct * xDev.n - st * yDev.n, u: ct * xDev.u - st * yDev.u };
    let u = { e: st * xDev.e + ct * yDev.e, n: st * xDev.n + ct * yDev.n, u: st * xDev.u + ct * yDev.u };

    let yawFix = offsetDeg || 0;
    if (typeof webkitHeading === 'number' && !Number.isNaN(webkitHeading)) {
      if (Math.hypot(f.e, f.n) > 0.16) {
        const rawAz = Solar.normalizeDeg(Math.atan2(f.e, f.n) / DEG);
        live.lastIosYawFix = webkitHeading - rawAz;
      }
      if (typeof live.lastIosYawFix === 'number') {
        yawFix = live.lastIosYawFix + (offsetDeg || 0);
      }
    }
    if (Math.abs(yawFix) > 0.01) {
      f = rotateCW(f, yawFix);
      r = rotateCW(r, yawFix);
      u = rotateCW(u, yawFix);
    }
    f = normalize(f);
    r = normalize(cross(f, u));
    u = normalize(cross(r, f));
    return { f, r, u };
  }
  function reapplyHeadingOffset() {
    if (live.sensorSource === 'absolute-sensor' && live.lastSensorQuat) {
      live.targetBasis = quatBasis(live.lastSensorQuat, live.headingOffsetDeg);
    } else if (live.lastOrientation) {
      const o = live.lastOrientation;
      live.targetBasis = sensorBasis(o.alpha, o.beta, o.gamma, o.wk, live.headingOffsetDeg);
    }
  }
  function basisToAzEl(basis) {
    const az = Solar.normalizeDeg(Math.atan2(basis.f.e, basis.f.n) / DEG);
    const el = Math.asin(Math.max(-1, Math.min(1, basis.f.u))) / DEG;
    return { az, el };
  }

  function ensureDayCache() {
    const key = `${sState.dateIso}|${sState.lat.toFixed(4)}|${sState.lng.toFixed(4)}|${sState.tz}`;
    if (live.cachedKey === key && live.cachedSummary) return;

    const { year, month, day } = parseIsoDate(sState.dateIso);
    const summary = Solar.getDaySolarSummary(year, month, day, sState.lat, sState.lng, sState.tz);

    const pathPts = [];
    const curvePts = [];
    for (let m = 240; m <= 1320; m += 10) {
      const p = Solar.getSolarPosition(year, month, day, m, sState.lat, sState.lng, sState.tz);
      curvePts.push({ minute: m, azimuth: p.azimuth, elevation: p.elevation });
      if (p.elevation >= -2) {
        pathPts.push({ minute: m, azimuth: p.azimuth, elevation: p.elevation, vec: skyVec(p.azimuth, p.elevation) });
      }
    }

    const hourPts = [];
    for (let h = 5; h <= 21; h++) {
      const p = Solar.getSolarPosition(year, month, day, h * 60, sState.lat, sState.lng, sState.tz);
      if (p.elevation > 0.2) {
        hourPts.push({ hour: h, minute: h * 60, label: `${String(h).padStart(2, '0')}:00`, azimuth: p.azimuth, elevation: p.elevation, vec: skyVec(p.azimuth, p.elevation) });
      }
    }

    live.cachedKey = key;
    live.cachedSummary = summary;
    live.cachedPathPts = pathPts;
    live.cachedHourPts = hourPts;
    live.cachedCurvePts = curvePts;
  }

  function getCurrentObstruction() {
    const { year, month, day } = parseIsoDate(sState.dateIso);
    return Solar.getObstructionAnalysis(year, month, day, sState.lat, sState.lng, sState.tz, {
      obstacleAngleDeg: sState.obstacleEnabled ? sState.obstacleAngle : 0,
      obstacleMode: sState.obstacleMode,
      obstacleAzDeg: sState.obstacleAz,
      obstacleHalfWidthDeg: sState.obstacleHalfWidth,
      selectedMinute: sState.minute
    });
  }

  function aimManualAtSun(minuteOverride = null) {
    const { year, month, day } = parseIsoDate(sState.dateIso);
    const m = minuteOverride !== null ? minuteOverride : sState.minute;
    const pos = Solar.getSolarPosition(year, month, day, m, sState.lat, sState.lng, sState.tz);
    if (pos.elevation > -4) {
      live.manualAz = pos.azimuth;
      live.manualEl = Math.max(8, Math.min(54, pos.elevation * 0.6));
    } else {
      ensureDayCache();
      live.manualAz = 180;
      live.manualEl = Math.max(12, Math.min(34, (live.cachedSummary?.noonElevation || 35) * 0.55));
    }
  }

  // ==================== SENSÖR & AR KAMERA ====================

  function isLiveSensorTracking() {
    return Boolean(live.sensorActive && live.sensorReceived);
  }

  function isMobileTouchDevice() {
    return isIosDevice()
      || /android|mobile|tablet/i.test(navigator.userAgent || '')
      || (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  }

  function clearSensorPromptTimer() {
    if (live.sensorPromptTimer) {
      clearTimeout(live.sensorPromptTimer);
      live.sensorPromptTimer = null;
    }
  }

  function handleCompassHeadingUpdate(headingDeg) {
    if (typeof headingDeg !== 'number' || Number.isNaN(headingDeg)) return;
    live.compassHeading = Math.round(Solar.normalizeDeg(headingDeg));
    if (live.pendingFacadeCapture) {
      live.pendingFacadeCapture = false;
      sState.windowFacing = live.compassHeading;
      saveSolarState();
      renderSolarTab();
      toast(`Cephe açısı alındı: ${sState.windowFacing}° ${Solar.azimuthToCompass(sState.windowFacing, false)}`);
      if (!live.compassEnabled && !live.sensorActive) stopOrientationSensorsIfUnused();
      return;
    }
    if (live.compassEnabled && live.subtab === 'compass') {
      renderCompassOnly();
    }
  }

  function markSensorDataReceived(source) {
    const wasManual = !live.sensorReceived;
    const firstLock = wasManual || live.needsSensorTap || live.sensorSource !== source;
    if (wasManual) live.smoothBasis = null;
    live.sensorReceived = true;
    live.needsSensorTap = false;
    live.sensorSource = source;
    clearSensorPromptTimer();
    if (firstLock) updateArControlsUI();
  }

  function startAbsoluteSensor() {
    if (live.absSensor || typeof window.AbsoluteOrientationSensor !== 'function') return;
    let sensor = null;
    try {
      // referenceFrame: 'device' + doğrudan quaternion [x,y,z,w] ile tüm tarayıcılarda kesin ENU eksen eşleşmesi
      sensor = new window.AbsoluteOrientationSensor({ frequency: 60, referenceFrame: 'device' });
    } catch (_) {
      return;
    }

    sensor.addEventListener('reading', () => {
      const q = sensor.quaternion;
      if (!q || q.length < 4) return;
      const qNorm = Math.hypot(q[0], q[1], q[2], q[3]);
      if (qNorm < 0.5) return;
      const qUnit = [q[0] / qNorm, q[1] / qNorm, q[2] / qNorm, q[3] / qNorm];

      live.lastSensorQuat = qUnit;
      live.hasAbsoluteOrientation = true;
      const basis = quatBasis(qUnit, live.headingOffsetDeg);
      if (live.sensorActive) {
        live.targetBasis = basis;
        markSensorDataReceived('absolute-sensor');
      }
      const heading = Math.hypot(basis.f.e, basis.f.n) > 0.2
        ? basisToAzEl(basis).az
        : Solar.normalizeDeg(Math.atan2(basis.u.e, basis.u.n) / DEG);
      handleCompassHeadingUpdate(heading);
    });

    sensor.addEventListener('error', () => {
      stopAbsoluteSensor();
    });

    try {
      sensor.start();
      live.absSensor = sensor;
    } catch (_) {
      live.absSensor = null;
    }
  }

  function stopAbsoluteSensor() {
    if (live.absSensor) {
      try { live.absSensor.stop(); } catch (_) {}
      live.absSensor = null;
    }
  }

  function onArOrientation(e) {
    // Donanım füzyonlu AbsoluteOrientationSensor aktifse Euler olaylarını ezme
    if (live.sensorSource === 'absolute-sensor' && live.absSensor) return;

    const alpha = typeof e.alpha === 'number' && !Number.isNaN(e.alpha) ? e.alpha : null;
    const beta = typeof e.beta === 'number' && !Number.isNaN(e.beta) ? e.beta : null;
    const gamma = typeof e.gamma === 'number' && !Number.isNaN(e.gamma) ? e.gamma : null;
    const wk = typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading) ? e.webkitCompassHeading : null;
    if (alpha === null && wk === null) return;

    const isAbsolute = e.type === 'deviceorientationabsolute' || e.absolute === true || wk !== null;
    if (isAbsolute) {
      live.hasAbsoluteOrientation = true;
    } else if (live.hasAbsoluteOrientation) {
      return;
    }

    live.lastOrientation = { alpha, beta: beta ?? 90, gamma: gamma ?? 0, wk };
    const basis = sensorBasis(alpha, beta ?? 90, gamma ?? 0, wk, live.headingOffsetDeg);

    if (live.sensorActive) {
      live.targetBasis = basis;
      markSensorDataReceived(isAbsolute ? 'absolute-event' : 'relative');
    }

    const tiltHeading = Math.hypot(basis.f.e, basis.f.n) > 0.2
      ? basisToAzEl(basis).az
      : (wk !== null ? wk : (alpha !== null ? Solar.normalizeDeg(360 - alpha) : null));
    handleCompassHeadingUpdate(tiltHeading);
  }

  function attachOrientationListeners() {
    if (live.sensorListenersAttached) return;
    window.addEventListener('deviceorientationabsolute', onArOrientation, true);
    window.addEventListener('deviceorientation', onArOrientation, true);
    live.sensorListenersAttached = true;
  }

  function stopOrientationSensorsIfUnused() {
    if (!live.sensorActive && !live.compassEnabled && !live.pendingFacadeCapture) {
      clearSensorPromptTimer();
      stopAbsoluteSensor();
      if (live.sensorListenersAttached) {
        window.removeEventListener('deviceorientationabsolute', onArOrientation, true);
        window.removeEventListener('deviceorientation', onArOrientation, true);
        live.sensorListenersAttached = false;
      }
      live.sensorSource = 'manual';
      live.hasAbsoluteOrientation = false;
      live.lastSensorQuat = null;
    }
  }

  async function requestSensorPermissionIfNeeded() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        return res === 'granted';
      }
      return typeof DeviceOrientationEvent !== 'undefined' || typeof window.AbsoluteOrientationSensor === 'function';
    } catch (_) {
      return false;
    }
  }

  function startOrientationSensors(options = {}) {
    const userGesture = Boolean(options && options.userGesture);
    live.sensorActive = true;
    clearSensorPromptTimer();

    // Android Chrome / Samsung Internet / Edge: 9-eksen füzyonlu gerçek kuzey sensörü + event dinleyicileri hemen bağla
    startAbsoluteSensor();
    attachOrientationListeners();

    const hasRequestFn = typeof DeviceOrientationEvent !== 'undefined'
      && typeof DeviceOrientationEvent.requestPermission === 'function';

    if (hasRequestFn) {
      if (userGesture) {
        requestSensorPermissionIfNeeded().then((ok) => {
          if (ok) {
            live.needsSensorTap = false;
            startAbsoluteSensor();
            attachOrientationListeners();
          } else if (!live.sensorReceived) {
            live.needsSensorTap = true;
          }
          updateArControlsUI();
        });
      } else {
        // Dokunuşsuz otomatik izin destekleyen tarayıcılarda sessizce dene; iOS reddederse bekleme süresinden sonra buton göster
        try {
          Promise.resolve(DeviceOrientationEvent.requestPermission())
            .then((res) => {
              if (res === 'granted') {
                live.needsSensorTap = false;
                startAbsoluteSensor();
                attachOrientationListeners();
                updateArControlsUI();
              }
            })
            .catch(() => {});
        } catch (_) {
          // iOS Safari kullanıcı dokunuşu bekler
        }

        live.sensorPromptTimer = setTimeout(() => {
          live.sensorPromptTimer = null;
          if (live.sensorActive && !live.sensorReceived && isMobileTouchDevice()) {
            live.needsSensorTap = true;
            updateArControlsUI();
          }
        }, 1100);
      }
    } else {
      live.needsSensorTap = false;
    }
    updateArControlsUI();
  }

  async function enableSensorOnGesture() {
    const ok = await requestSensorPermissionIfNeeded();
    if (ok) {
      live.sensorActive = true;
      live.needsSensorTap = false;
      clearSensorPromptTimer();
      startAbsoluteSensor();
      attachOrientationListeners();
      updateArControlsUI();
      toast('Canlı pusula ve jiroskop etkinleştirildi');
    } else if (!live.sensorReceived) {
      toast('Pusula izni verilmedi — ekranı sürükleyerek yönlendirebilirsiniz');
    }
  }

  async function startLiveCamera(options = {}) {
    const isAuto = Boolean(options && options.auto);

    if (live.cameraActive) {
      if (!isAuto) {
        live.userClosedCamera = true;
        stopLiveCamera();
      }
      return;
    }
    if (live.cameraStarting) return;
    live.cameraStarting = true;
    if (!isAuto) live.userClosedCamera = false;

    // Pusula ve jiroskopu kamerayı beklemeden ANINDA başlat
    startOrientationSensors({ userGesture: !isAuto });

    const videoEl = document.getElementById('solarArVideo');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      live.cameraStarting = false;
      updateArControlsUI();
      if (isAuto) autoDetectLocationOnStart();
      if (!isAuto) toast('Arka kamera açılamadı — ekranı sürükleyerek kullanabilirsiniz');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      // Kullanıcı kamera açılırken başka sekmeye geçtiyse akışı hemen kapat
      if (live.subtab !== 'camera') {
        stream.getTracks().forEach((t) => t.stop());
        live.cameraStarting = false;
        return;
      }
      live.cameraStream = stream;
      live.cameraActive = true;
      if (videoEl) {
        videoEl.srcObject = stream;
        videoEl.play().catch(() => {});
      }
      document.getElementById('solarArStage')?.classList.add('camera-live');
      updateArControlsUI();
      startArLoop();
      if (!isAuto) toast('Canlı kamera aktif — sarı ok yönünde telefonu çevirin');
    } catch (_) {
      live.cameraActive = false;
      updateArControlsUI();
      if (!isAuto) toast('Kamera izni verilmedi — pusula önizlemesinde devam');
    } finally {
      live.cameraStarting = false;
      if (isAuto) autoDetectLocationOnStart();
    }
  }

  function stopLiveCamera() {
    if (live.cameraStream) {
      live.cameraStream.getTracks().forEach((t) => t.stop());
      live.cameraStream = null;
    }
    const videoEl = document.getElementById('solarArVideo');
    if (videoEl) videoEl.srcObject = null;
    live.cameraActive = false;
    live.sensorActive = false;
    live.sensorReceived = false;
    live.needsSensorTap = false;
    live.smoothBasis = null;
    live.targetBasis = null;
    stopOrientationSensorsIfUnused();
    document.getElementById('solarArStage')?.classList.remove('camera-live');
    if (live.fullscreen) toggleArFullscreen(false);
    updateArControlsUI();
  }

  function calibrateToRealSun() {
    const { year, month, day } = parseIsoDate(sState.dateIso);
    const refMin = sState.dateIso === todayIso() ? nowMinutes() : sState.minute;
    const realSun = Solar.getSolarPosition(year, month, day, refMin, sState.lat, sState.lng, sState.tz);

    if (live.sensorActive && live.sensorReceived && live.smoothBasis) {
      const cur = basisToAzEl(live.smoothBasis);
      const delta = shortestAngleDelta(cur.az, realSun.azimuth);
      live.headingOffsetDeg = Math.round((live.headingOffsetDeg + delta) * 10) / 10;
      reapplyHeadingOffset();
      toast(`Pusula güneşe hizalandı (${live.headingOffsetDeg >= 0 ? '+' : ''}${Math.round(live.headingOffsetDeg)}°)`);
    } else {
      aimManualAtSun(refMin);
      toast('Görünüm güncel güneş konumuna çevrildi');
    }
  }

  function aimOrGuideToSun() {
    const { year, month, day } = parseIsoDate(sState.dateIso);
    const selPos = Solar.getSolarPosition(year, month, day, sState.minute, sState.lat, sState.lng, sState.tz);

    if (live.sensorActive && live.sensorReceived && live.smoothBasis) {
      if (Math.abs(live.headingOffsetDeg) > 0.5) {
        live.headingOffsetDeg = 0;
        reapplyHeadingOffset();
      }
      const look = basisToAzEl(live.smoothBasis);
      const dAz = Math.round(shortestAngleDelta(look.az, selPos.azimuth));
      const dEl = Math.round(selPos.elevation - look.el);
      if (selPos.elevation <= 0) {
        toast(`Güneş ufuk altında (${Math.round(selPos.elevation)}°) · ${Math.round(selPos.azimuth)}° ${selPos.compass}`);
      } else if (Math.abs(dAz) <= 10 && Math.abs(dEl) <= 10) {
        toast(`Güneş tam karşınızda (${Math.round(selPos.azimuth)}° ${selPos.compass}, ${Math.round(selPos.elevation)}°)`);
      } else {
        const hTxt = Math.abs(dAz) > 10 ? `${dAz > 0 ? 'sağa' : 'sola'} ${Math.abs(dAz)}° çevirin` : '';
        const vTxt = Math.abs(dEl) > 10 ? `${dEl > 0 ? 'yukarı' : 'aşağı'} ${Math.abs(dEl)}° eğin` : '';
        const dirTxt = [hTxt, vTxt].filter(Boolean).join(', ');
        toast(`Güneş ${Math.round(selPos.azimuth)}° ${selPos.compass} yönünde — ${dirTxt}`);
      }
      drawArFrame();
      return;
    }

    aimManualAtSun();
    drawArFrame();
  }

  function captureRoofFromArCrosshair() {
    const basis = live.smoothBasis || manualBasis(live.manualAz, live.manualEl);
    const look = basisToAzEl(basis);
    const elev = Math.round(Math.max(1, Math.min(85, look.el)) * 10) / 10;
    const az = Math.round(Solar.normalizeDeg(look.az));

    sState.obstacleEnabled = true;
    sState.obstacleMode = 'sector';
    sState.obstacleAngle = elev;
    sState.obstacleAz = az;
    sState.obstacleHeight = Math.round(sState.obstacleDist * Math.tan(elev * DEG) * 10) / 10;
    saveSolarState();

    const obs = getCurrentObstruction();
    renderSolarTab();
    toast(`Çatı engeli kaydedildi (${elev}° @ ${az}° ${Solar.azimuthToCompass(az, false)}) — ${obs.summaryText}`);
  }

  function toggleArFullscreen(forceVal = null) {
    live.fullscreen = forceVal !== null ? forceVal : !live.fullscreen;
    document.getElementById('solarArStage')?.classList.toggle('ar-fullscreen', live.fullscreen);
    document.body.style.overflow = live.fullscreen ? 'hidden' : '';
    updateArControlsUI();
  }

  function updateArControlsUI() {
    const camBtn = document.getElementById('solarArCameraBtn');
    if (camBtn) {
      camBtn.textContent = live.cameraActive ? 'Kamera Kapat' : 'Kamerayı Aç';
      camBtn.classList.toggle('btn-danger-soft', live.cameraActive);
      camBtn.classList.toggle('btn-primary', !live.cameraActive);
    }
    const fsBtn = document.getElementById('solarArFullscreenBtn');
    if (fsBtn) fsBtn.textContent = live.fullscreen ? 'Küçült' : 'Tam Ekran';
    const modePill = document.getElementById('solarArModePill');
    if (modePill) {
      const liveCompass = live.sensorActive && live.sensorReceived;
      modePill.textContent = liveCompass ? 'PUSULA AKTİF' : live.cameraActive ? 'KAMERA' : 'ÖNİZLEME';
      modePill.classList.toggle('live-on', live.cameraActive || liveCompass);
    }
    const sensorBtn = document.getElementById('solarArSensorBtn');
    if (sensorBtn) {
      sensorBtn.style.display = (live.needsSensorTap && !live.sensorReceived) ? 'inline-flex' : 'none';
    }
    const gpsBtn = document.getElementById('solarArGpsBtn');
    if (gpsBtn) {
      gpsBtn.classList.toggle('is-gps-ok', sState.cityId === 'gps');
      gpsBtn.title = sState.cityId === 'gps' ? `Aktif konum: ${sState.locationName} (yenilemek için dokunun)` : `Aktif konum: ${sState.locationName} — GPS almak için dokunun`;
    }
    const aimBtn = document.getElementById('solarArAimSunBtn');
    if (aimBtn) {
      aimBtn.textContent = (live.sensorActive && live.sensorReceived) ? 'Güneşi Bul' : 'Güneşe Çevir';
    }
  }

  // ==================== AR CANVAS ÇİZİM MOTORU ====================
  function projectSky(vec, basis, cx, cy, focal) {
    const z = dot(vec, basis.f);
    if (z <= 0.05) return null;
    const x = dot(vec, basis.r);
    const y = dot(vec, basis.u);
    return { x: cx + (x / z) * focal, y: cy - (y / z) * focal, z };
  }

  function drawPill(ctx, x, y, text, bg, fg, border = null, font = '600 10.5px ui-monospace, monospace') {
    ctx.save();
    ctx.font = font;
    const padX = 7;
    const h = 19;
    const w = ctx.measureText(text).width + padX * 2;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 3);
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawArrowHead(ctx, x, y, angleRad, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angleRad);
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.75, -size * 0.55);
    ctx.lineTo(-size * 0.35, 0);
    ctx.lineTo(-size * 0.75, size * 0.55);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function drawArFrame() {
    const canvas = document.getElementById('solarArCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const cx = W / 2;
    const cy = H / 2;
    const focal = (Math.min(W, H) / 2) / Math.tan((56 * DEG) / 2);

    let basis;
    if (live.sensorActive && live.sensorReceived && live.targetBasis) {
      if (!live.smoothBasis || dot(live.smoothBasis.f, live.targetBasis.f) < -0.5 || dot(live.smoothBasis.u, live.targetBasis.u) < -0.5) {
        live.smoothBasis = live.targetBasis;
      } else {
        const f = normalize(lerpVec(live.smoothBasis.f, live.targetBasis.f, 0.30));
        const u0 = normalize(lerpVec(live.smoothBasis.u, live.targetBasis.u, 0.30));
        const r = normalize(cross(f, u0));
        const u = normalize(cross(r, f));
        live.smoothBasis = { f, r, u };
      }
      basis = live.smoothBasis;
    } else {
      basis = manualBasis(live.manualAz, live.manualEl);
      live.smoothBasis = basis;
    }

    const look = basisToAzEl(basis);
    const { year, month, day } = parseIsoDate(sState.dateIso);
    const selPos = Solar.getSolarPosition(year, month, day, sState.minute, sState.lat, sState.lng, sState.tz);
    const liveSensorsOn = live.sensorActive && live.sensorReceived;
    const isTrueNorth = liveSensorsOn && (live.sensorSource === 'absolute-sensor' || live.sensorSource === 'absolute-event');
    const aimEl = document.getElementById('solarArAimReadout');
    if (aimEl) {
      const modeTag = isTrueNorth ? 'PUSULA' : liveSensorsOn ? 'JİRO' : 'MANUEL';
      const tail = (liveSensorsOn && !isTrueNorth) ? ' · Hizala' : ` · Güneş ${Math.round(selPos.azimuth)}°`;
      aimEl.textContent = `${modeTag} · ${Math.round(look.az)}° ${Solar.azimuthToCompass(look.az, false)} (${Math.round(look.el)}°)${tail}`;
      aimEl.classList.toggle('live-on', isTrueNorth || live.cameraActive);
    }

    // Güneş 3D yön vektörü ve ekrandaki projeksiyonu (çakışma önleme ve 3D yön oku için önden hesapla)
    const selVec = skyVec(selPos.azimuth, selPos.elevation);
    const selScr = projectSky(selVec, basis, cx, cy, focal);
    const sx = dot(selVec, basis.r);
    const sy = dot(selVec, basis.u);
    const sz = dot(selVec, basis.f);
    const angDistDeg = Math.acos(Math.max(-1, Math.min(1, sz))) / DEG;
    const dAz = shortestAngleDelta(look.az, selPos.azimuth);
    const dEl = selPos.elevation - look.el;
    const projLen = Math.hypot(sx, sy);
    const dirAngle = projLen > 0.08 ? Math.atan2(-sy, sx) : (dAz >= 0 ? 0 : Math.PI);
    const safeTopY = live.fullscreen ? 82 : 48;
    const safeBottomY = live.fullscreen ? H - 126 : H - 64;
    const sunInFrame = Boolean(selScr && selScr.x >= 20 && selScr.x <= W - 20 && selScr.y >= safeTopY && selScr.y <= safeBottomY);
    const distToSunPx = sunInFrame ? Math.hypot(selScr.x - cx, selScr.y - cy) : Infinity;
    const sunLocked = Boolean(sunInFrame && angDistDeg <= 7.5 && selPos.elevation > -2);
    const showFinderRing = !sunLocked && (!sunInFrame || distToSunPx > 105);
    const sunPillX = sunInFrame ? Math.max(76, Math.min(W - 76, selScr.x)) : cx;
    const sunPillOffsetY = sunInFrame && selScr.y < cy && selScr.y > safeTopY + 36 ? -24 : 24;
    const sunPillY = sunInFrame ? Math.max(safeTopY + 12, Math.min(safeBottomY - 12, selScr.y + sunPillOffsetY)) : cy;

    ctx.clearRect(0, 0, W, H);

    if (!live.cameraActive) {
      const horizVec = projectSky(skyVec(look.az, 0), basis, cx, cy, focal);
      const horizY = horizVec ? horizVec.y : cy + Math.tan(look.el * DEG) * focal;
      const clampedStop = Math.max(0.05, Math.min(0.95, horizY / H));
      const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      skyGrad.addColorStop(0, '#090a0d');
      skyGrad.addColorStop(clampedStop, '#171b24');
      skyGrad.addColorStop(Math.min(0.99, clampedStop + 0.015), '#0f1014');
      skyGrad.addColorStop(1, '#08090b');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);

      [-10, -24].forEach((gEl) => {
        ctx.beginPath();
        let gDown = false;
        for (let az = 0; az <= 360; az += 8) {
          const pt = projectSky(skyVec(az, gEl), basis, cx, cy, focal);
          if (pt && pt.x > -100 && pt.x < W + 100 && pt.y > -40 && pt.y < H + 80) {
            if (!gDown) { ctx.moveTo(pt.x, pt.y); gDown = true; }
            else ctx.lineTo(pt.x, pt.y);
          } else gDown = false;
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.045)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }

    // Yükseklik referans yayları
    [15, 30, 60].forEach((elevDeg) => {
      ctx.beginPath();
      let penDown = false;
      for (let az = 0; az <= 360; az += 6) {
        const pt = projectSky(skyVec(az, elevDeg), basis, cx, cy, focal);
        if (pt && pt.x > -100 && pt.x < W + 100 && pt.y > -100 && pt.y < H + 100) {
          if (!penDown) { ctx.moveTo(pt.x, pt.y); penDown = true; }
          else ctx.lineTo(pt.x, pt.y);
        } else penDown = false;
      }
      ctx.strokeStyle = elevDeg === 15 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.13)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // Bina / Engel Çatı Çizgisi
    if (sState.obstacleEnabled && sState.obstacleAngle > 0.5) {
      const obsEl = sState.obstacleAngle;
      const azStart = sState.obstacleMode === 'all' ? 0 : sState.obstacleAz - sState.obstacleHalfWidth;
      const azEnd = sState.obstacleMode === 'all' ? 360 : sState.obstacleAz + sState.obstacleHalfWidth;
      ctx.beginPath();
      let obsDown = false;
      for (let a = azStart; a <= azEnd; a += 4) {
        const pt = projectSky(skyVec(Solar.normalizeDeg(a), obsEl), basis, cx, cy, focal);
        if (pt && pt.x > -100 && pt.x < W + 100 && pt.y > -100 && pt.y < H + 100) {
          if (!obsDown) { ctx.moveTo(pt.x, pt.y); obsDown = true; }
          else ctx.lineTo(pt.x, pt.y);
        } else obsDown = false;
      }
      ctx.strokeStyle = 'rgba(220, 76, 70, 0.88)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      const midObsAz = sState.obstacleMode === 'all' ? look.az : sState.obstacleAz;
      const obsLblPt = projectSky(skyVec(midObsAz, obsEl), basis, cx, cy, focal);
      if (obsLblPt && obsLblPt.x > 40 && obsLblPt.x < W - 40 && obsLblPt.y > safeTopY && obsLblPt.y < safeBottomY) {
        let obsPillY = obsLblPt.y - 13;
        if (sunInFrame && Math.abs(obsLblPt.x - sunPillX) < 124 && Math.abs(obsPillY - sunPillY) < 30) {
          obsPillY = obsLblPt.y + 15;
        }
        drawPill(ctx, obsLblPt.x, obsPillY, `ENGEL ${obsEl}°`, 'rgba(110, 24, 24, 0.90)', '#fecaca', 'rgba(220, 76, 70, 0.7)', '700 9.5px ui-monospace, monospace');
      }
    }

    // Ufuk Çizgisi + Yönler
    ctx.beginPath();
    let hDown = false;
    for (let az = 0; az <= 360; az += 4) {
      const pt = projectSky(skyVec(az, 0), basis, cx, cy, focal);
      if (pt && pt.x > -120 && pt.x < W + 120 && pt.y > -120 && pt.y < H + 120) {
        if (!hDown) { ctx.moveTo(pt.x, pt.y); hDown = true; }
        else ctx.lineTo(pt.x, pt.y);
      } else hDown = false;
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const cardinals = [
      { az: 0, lbl: 'K 0°', main: true }, { az: 45, lbl: 'KD', main: false },
      { az: 90, lbl: 'D 90°', main: true }, { az: 135, lbl: 'GD', main: false },
      { az: 180, lbl: 'G 180°', main: true }, { az: 225, lbl: 'GB', main: false },
      { az: 270, lbl: 'B 270°', main: true }, { az: 315, lbl: 'KB', main: false }
    ];
    for (let az = 0; az < 360; az += 15) {
      const p0 = projectSky(skyVec(az, 0), basis, cx, cy, focal);
      const p1 = projectSky(skyVec(az, az % 45 === 0 ? 2.4 : 1.1), basis, cx, cy, focal);
      if (p0 && p1 && p0.x > -20 && p0.x < W + 20 && p0.y > -20 && p0.y < H + 20) {
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = az % 45 === 0 ? 1.5 : 1;
        ctx.stroke();
      }
    }
    for (const c of cardinals) {
      const pt = projectSky(skyVec(c.az, -3.5), basis, cx, cy, focal);
      if (pt && pt.x > 20 && pt.x < W - 20 && pt.y > safeTopY && pt.y < safeBottomY) {
        drawPill(ctx, pt.x, pt.y, c.lbl, 'rgba(11, 12, 14, 0.80)', c.az === 0 ? '#dc4c46' : c.main ? '#f2f1ed' : '#9a9992', 'rgba(255,255,255,0.14)', c.main ? '700 10px ui-monospace, monospace' : '600 9px ui-monospace, monospace');
      }
    }

    // Güneş Yolu Yayı
    ensureDayCache();
    const summary = live.cachedSummary;
    const projPath = live.cachedPathPts.map((pt) => ({ ...pt, scr: projectSky(pt.vec, basis, cx, cy, focal) }));

    ctx.beginPath();
    let started = false;
    for (const p of projPath) {
      if (p.scr && p.scr.x > -180 && p.scr.x < W + 180 && p.scr.y > -180 && p.scr.y < H + 180) {
        if (!started) { ctx.moveTo(p.scr.x, p.scr.y); started = true; }
        else ctx.lineTo(p.scr.x, p.scr.y);
      } else started = false;
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    for (let i = 0; i < projPath.length - 1; i++) {
      const p0 = projPath[i], p1 = projPath[i + 1];
      if (!p0.scr || !p1.scr) continue;
      const avgEl = (p0.elevation + p1.elevation) / 2;
      ctx.beginPath();
      ctx.moveTo(p0.scr.x, p0.scr.y);
      ctx.lineTo(p1.scr.x, p1.scr.y);
      ctx.strokeStyle = avgEl <= 0 ? '#5d9ee6' : avgEl <= 6 ? '#df7b38' : '#e5a93c';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    const nextArcPts = projPath.filter((p) => p.minute >= sState.minute && p.minute <= sState.minute + 65 && p.scr);
    if (nextArcPts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(nextArcPts[0].scr.x, nextArcPts[0].scr.y);
      for (let i = 1; i < nextArcPts.length; i++) ctx.lineTo(nextArcPts[i].scr.x, nextArcPts[i].scr.y);
      ctx.strokeStyle = '#f2f1ed';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    for (const hm of live.cachedHourPts) {
      if (hm.hour % 2 !== 0) continue;
      if (Math.abs(hm.minute - sState.minute) < 45) continue;
      const pt = projectSky(hm.vec, basis, cx, cy, focal);
      if (!pt || pt.x < 24 || pt.x > W - 24 || pt.y < safeTopY + 14 || pt.y > safeBottomY) continue;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#0b0c0e';
      ctx.fill();
      ctx.strokeStyle = '#e5a93c';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawPill(ctx, pt.x, pt.y - 15, hm.label, 'rgba(11, 12, 14, 0.82)', '#e6e5e0', 'rgba(229, 169, 60, 0.35)', '600 9.5px ui-monospace, monospace');
    }

    if (summary.sunriseAzimuth !== null) {
      const pr = projectSky(skyVec(summary.sunriseAzimuth, 1.5), basis, cx, cy, focal);
      if (pr && pr.x > 34 && pr.x < W - 34 && pr.y > safeTopY + 14 && pr.y < safeBottomY) {
        drawPill(ctx, pr.x, pr.y - 14, `DOĞUŞ ${Solar.formatMinutes(summary.sunriseMin)}`, 'rgba(120, 68, 12, 0.90)', '#fef3c7', '#e5a93c', '700 9.5px ui-monospace, monospace');
      }
    }
    if (summary.sunsetAzimuth !== null) {
      const ps = projectSky(skyVec(summary.sunsetAzimuth, 1.5), basis, cx, cy, focal);
      if (ps && ps.x > 34 && ps.x < W - 34 && ps.y > safeTopY + 14 && ps.y < safeBottomY) {
        drawPill(ctx, ps.x, ps.y - 14, `BATIŞ ${Solar.formatMinutes(summary.sunsetMin)}`, 'rgba(110, 26, 24, 0.90)', '#fee2e2', '#dc4c46', '700 9.5px ui-monospace, monospace');
      }
    }

    if (sunInFrame) {
      const sunCol = selPos.phaseKey === 'BLUE' ? '#5d9ee6' : selPos.phaseKey === 'GOLDEN' ? '#df7b38' : '#e5a93c';
      const aheadPos = Solar.getSolarPosition(year, month, day, sState.minute + 20, sState.lat, sState.lng, sState.tz);
      const aheadScr = projectSky(skyVec(aheadPos.azimuth, aheadPos.elevation), basis, cx, cy, focal);
      if (aheadScr) {
        const vx = aheadScr.x - selScr.x, vy = aheadScr.y - selScr.y, vLen = Math.hypot(vx, vy);
        if (vLen > 4) {
          const ux = vx / vLen, uy = vy / vLen;
          const tipX = selScr.x + ux * 30, tipY = selScr.y + uy * 30;
          ctx.beginPath();
          ctx.moveTo(selScr.x + ux * 13, selScr.y + uy * 13);
          ctx.lineTo(tipX, tipY);
          ctx.strokeStyle = '#f2f1ed';
          ctx.lineWidth = 2;
          ctx.stroke();
          drawArrowHead(ctx, tipX, tipY, Math.atan2(uy, ux), 7, '#f2f1ed');
        }
      }
      ctx.beginPath();
      ctx.arc(selScr.x, selScr.y, sunLocked ? 18 : 14, 0, Math.PI * 2);
      ctx.strokeStyle = sunCol;
      ctx.lineWidth = sunLocked ? 1.8 : 1.3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(selScr.x, selScr.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = sunCol;
      ctx.fill();
      ctx.strokeStyle = '#f2f1ed';
      ctx.lineWidth = 2;
      ctx.stroke();
      const sunPillTxt = sunLocked
        ? `HİZADA · ${Solar.formatMinutes(sState.minute)} · ${Math.round(selPos.azimuth)}° ${selPos.compass}`
        : `${Solar.formatMinutes(sState.minute)} · ${Math.round(selPos.azimuth)}° ${selPos.compass}`;
      drawPill(ctx, sunPillX, sunPillY, sunPillTxt, 'rgba(11, 12, 14, 0.90)', '#e5a93c', '#e5a93c', '700 10px ui-monospace, monospace');
    } else {
      // Ekran kenarı yön işareti (güvenli HUD boşlukları içinde)
      const cosD = Math.cos(dirAngle);
      const sinD = Math.sin(dirAngle);
      const safeLeft = 24;
      const safeRight = W - 24;
      const safeTop = 74;
      const safeBottom = H - 132;
      const tx = cosD > 0.001 ? (safeRight - cx) / cosD : cosD < -0.001 ? (safeLeft - cx) / cosD : 1e9;
      const ty = sinD > 0.001 ? (safeBottom - cy) / sinD : sinD < -0.001 ? (safeTop - cy) / sinD : 1e9;
      const tEdge = Math.max(0, Math.min(tx, ty));
      const edgeX = cx + cosD * tEdge;
      const edgeY = cy + sinD * tEdge;
      const beaconCol = selPos.elevation <= 0 ? '#5d9ee6' : '#e5a93c';
      drawArrowHead(ctx, edgeX, edgeY, dirAngle, 12, 'rgba(11, 12, 14, 0.85)');
      drawArrowHead(ctx, edgeX, edgeY, dirAngle, 9, beaconCol);

      // Merkez altı net yönlendirme etiketi
      const absAz = Math.abs(Math.round(dAz));
      const absEl = Math.abs(Math.round(dEl));
      let guideText;
      if (selPos.elevation <= 0) {
        guideText = `UFUK ALTI (${Math.round(selPos.elevation)}°) · ${Math.round(selPos.azimuth)}° ${selPos.compass}`;
      } else if (look.el < -38) {
        guideText = `↑ TELEFONU KALDIR · GÜNEŞ ${Math.round(selPos.azimuth)}° ${selPos.compass}`;
      } else if (look.el > 75 && selPos.elevation < 65) {
        guideText = `↓ TELEFONU İNDİR · GÜNEŞ ${Math.round(selPos.azimuth)}° ${selPos.compass}`;
      } else if (absAz > 135) {
        guideText = `ARKANIZDA · ${dAz >= 0 ? 'SAĞA' : 'SOLA'} DÖN ${absAz}°`;
      } else if (absAz > 16) {
        const horiz = dAz > 0 ? `SAĞA ${absAz}° →` : `← SOLA ${absAz}°`;
        const vert = absEl > 12 ? ` · ${dEl > 0 ? '↑' : '↓'} ${absEl}°` : '';
        guideText = `${horiz}${vert}`;
      } else {
        guideText = dEl > 0 ? `↑ YUKARI KALDIR +${absEl}°` : `↓ AŞAĞI EĞ −${absEl}°`;
      }
      const guideY = Math.min(H - 122, cy + 70);
      drawPill(
        ctx,
        cx,
        guideY,
        guideText,
        'rgba(11, 12, 14, 0.90)',
        selPos.elevation <= 0 ? '#93c5fd' : '#f4c55b',
        beaconCol,
        '700 10.5px ui-monospace, monospace'
      );
    }

    // Optik nişangah + 360° Güneş Bulucu yön halkası
    const guideCol = selPos.elevation <= 0 ? '#5d9ee6' : '#e5a93c';
    if (sunLocked) {
      // Kilitli telemetre köşe parantezleri
      const b = 22;
      const bl = 7;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx - b, cy - b + bl); ctx.lineTo(cx - b, cy - b); ctx.lineTo(cx - b + bl, cy - b);
      ctx.moveTo(cx + b - bl, cy - b); ctx.lineTo(cx + b, cy - b); ctx.lineTo(cx + b, cy - b + bl);
      ctx.moveTo(cx - b, cy + b - bl); ctx.lineTo(cx - b, cy + b); ctx.lineTo(cx - b + bl, cy + b);
      ctx.moveTo(cx + b - bl, cy + b); ctx.lineTo(cx + b, cy + b); ctx.lineTo(cx + b, cy + b - bl);
      ctx.stroke();

      ctx.strokeStyle = '#e5a93c';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (showFinderRing) {
      // Merkez etrafında hassas yön bulucu halka ve canlı dönen yön oku (güneş kadraj dışındayken veya uzaktayken)
      const ringR = 38;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(242, 241, 237, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Hedef yöne hizalı yay vurgusu
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, dirAngle - 0.42, dirAngle + 0.42);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = guideCol;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Halka kenarında doğrudan güneşi işaret eden canlı ok ucu
      const tipR = ringR + 11;
      const tipX = cx + Math.cos(dirAngle) * tipR;
      const tipY = cy + Math.sin(dirAngle) * tipR;
      drawArrowHead(ctx, tipX, tipY, dirAngle, 9.5, 'rgba(11, 12, 14, 0.88)');
      drawArrowHead(ctx, tipX, tipY, dirAngle, 7.2, guideCol);
    }

    ctx.strokeStyle = sunLocked ? '#e5a93c' : 'rgba(242, 241, 237, 0.78)';
    ctx.lineWidth = sunLocked ? 1.4 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy); ctx.lineTo(cx - 5, cy);
    ctx.moveTo(cx + 5, cy); ctx.lineTo(cx + 14, cy);
    ctx.moveTo(cx, cy - 14); ctx.lineTo(cx, cy - 5);
    ctx.moveTo(cx, cy + 5); ctx.lineTo(cx, cy + 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = '#e5a93c';
    ctx.fill();

    ctx.restore();
  }

  function startArLoop() {
    if (live.rafId) return;
    const tick = () => {
      if (live.subtab !== 'camera') { live.rafId = null; return; }
      drawArFrame();
      live.rafId = requestAnimationFrame(tick);
    };
    live.rafId = requestAnimationFrame(tick);
  }

  function stopArLoop() {
    if (live.rafId) { cancelAnimationFrame(live.rafId); live.rafId = null; }
  }

  // ==================== 360° OPTİK GÜNEŞ & GÖLGE PUSULASI ====================
  function polarToXY(cx, cy, r, degFromNorth) {
    const rad = (degFromNorth - 90) * DEG;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function elevToRadius(elev, maxR) {
    return maxR * (1 - Math.max(0, Math.min(90, elev)) / 90);
  }

  function buildCompassSVG(pos, summary, winInfo, obsInfo) {
    const size = 360;
    const cx = size / 2;
    const cy = size / 2;
    const maxR = 136;
    const rot = live.compassEnabled ? -live.compassHeading : 0;

    let ticks = '';
    for (let deg = 0; deg < 360; deg += 5) {
      const is45 = deg % 45 === 0;
      const is15 = deg % 15 === 0;
      const len = is45 ? 8 : is15 ? 4.5 : 2.2;
      const p1 = polarToXY(cx, cy, maxR, deg);
      const p2 = polarToXY(cx, cy, maxR + len, deg);
      ticks += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="${is45 ? 'var(--text-muted)' : 'var(--border-strong)'}" stroke-width="${is45 ? 1.5 : is15 ? 1 : 0.7}" opacity="${is15 ? 0.95 : 0.45}"/>`;
    }

    const dirs = [
      { d: 0, t: 'K', main: true }, { d: 45, t: 'KD', main: false },
      { d: 90, t: 'D', main: true }, { d: 135, t: 'GD', main: false },
      { d: 180, t: 'G', main: true }, { d: 225, t: 'GB', main: false },
      { d: 270, t: 'B', main: true }, { d: 315, t: 'KB', main: false }
    ];
    let dirLabels = '';
    for (const item of dirs) {
      const p = polarToXY(cx, cy, maxR + 23, item.d);
      const fill = item.d === 0 ? 'var(--danger)' : item.main ? 'var(--text)' : 'var(--text-dim)';
      dirLabels += `<text x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="middle" fill="${fill}" font-size="${item.main ? 12.5 : 9.5}" font-weight="${item.main ? 700 : 600}" font-family="var(--font-mono)">${item.t}</text>`;
    }

    // Cephe / Kamera FOV Konisi
    const wStart = polarToXY(cx, cy, maxR, winInfo.facingDeg - 75);
    const wEnd = polarToXY(cx, cy, maxR, winInfo.facingDeg + 75);
    const wAxis = polarToXY(cx, cy, maxR, winInfo.facingDeg);
    const wAxisLbl = polarToXY(cx, cy, maxR - 15, winInfo.facingDeg);
    const winWedge = `
      <path d="M ${cx} ${cy} L ${wStart.x.toFixed(1)} ${wStart.y.toFixed(1)} A ${maxR} ${maxR} 0 0 1 ${wEnd.x.toFixed(1)} ${wEnd.y.toFixed(1)} Z"
        fill="${winInfo.hittingNow ? 'var(--accent-soft)' : 'var(--info-soft)'}"
        stroke="${winInfo.hittingNow ? 'var(--accent)' : 'var(--info)'}" stroke-opacity="0.45" stroke-width="1"/>
      <line x1="${cx}" y1="${cy}" x2="${wAxis.x.toFixed(1)}" y2="${wAxis.y.toFixed(1)}"
        stroke="var(--info)" stroke-width="1.4" stroke-dasharray="3 3" opacity="0.85"/>
      <circle cx="${wAxis.x.toFixed(1)}" cy="${wAxis.y.toFixed(1)}" r="3.4" fill="var(--info)"/>
      <text x="${wAxisLbl.x.toFixed(1)}" y="${(wAxisLbl.y + 3).toFixed(1)}" text-anchor="middle" fill="var(--info)" font-size="8.5" font-weight="700" font-family="var(--font-mono)">C ${winInfo.facingDeg}°</text>
    `;

    // Bina / Engel Bölgesi
    let obsOverlay = '';
    if (obsInfo && obsInfo.active && obsInfo.angleDeg > 0.5) {
      const innerR = elevToRadius(obsInfo.angleDeg, maxR);
      if (obsInfo.mode === 'all' || obsInfo.halfWidth >= 179) {
        obsOverlay = `
          <path d="M ${cx} ${cy - maxR} A ${maxR} ${maxR} 0 1 1 ${cx - 0.1} ${cy - maxR} Z M ${cx} ${cy - innerR} A ${innerR} ${innerR} 0 1 0 ${cx - 0.1} ${cy - innerR} Z"
            fill="var(--danger-soft)" fill-rule="evenodd" stroke="var(--danger)" stroke-opacity="0.65" stroke-width="1.1" stroke-dasharray="4 3"/>
        `;
      } else {
        const a1 = obsInfo.centerAz - obsInfo.halfWidth;
        const a2 = obsInfo.centerAz + obsInfo.halfWidth;
        const largeArc = obsInfo.halfWidth * 2 > 180 ? 1 : 0;
        const o1 = polarToXY(cx, cy, maxR, a1);
        const o2 = polarToXY(cx, cy, maxR, a2);
        const i2 = polarToXY(cx, cy, innerR, a2);
        const i1 = polarToXY(cx, cy, innerR, a1);
        obsOverlay = `
          <path d="M ${o1.x.toFixed(1)} ${o1.y.toFixed(1)} A ${maxR} ${maxR} 0 ${largeArc} 1 ${o2.x.toFixed(1)} ${o2.y.toFixed(1)} L ${i2.x.toFixed(1)} ${i2.y.toFixed(1)} A ${innerR} ${innerR} 0 ${largeArc} 0 ${i1.x.toFixed(1)} ${i1.y.toFixed(1)} Z"
            fill="var(--danger-soft)" stroke="var(--danger)" stroke-opacity="0.78" stroke-width="1.4"/>
        `;
      }
    }

    // Doğuş / Batış çizgileri
    let riseSetLines = '';
    if (summary.sunriseAzimuth !== null) {
      const pr = polarToXY(cx, cy, maxR, summary.sunriseAzimuth);
      riseSetLines += `<line x1="${cx}" y1="${cy}" x2="${pr.x.toFixed(1)}" y2="${pr.y.toFixed(1)}" stroke="var(--accent)" stroke-width="1.1" stroke-dasharray="4 3" opacity="0.62"/>`;
      riseSetLines += `<circle cx="${pr.x.toFixed(1)}" cy="${pr.y.toFixed(1)}" r="3.2" fill="var(--accent)"/>`;
    }
    if (summary.sunsetAzimuth !== null) {
      const ps = polarToXY(cx, cy, maxR, summary.sunsetAzimuth);
      riseSetLines += `<line x1="${cx}" y1="${cy}" x2="${ps.x.toFixed(1)}" y2="${ps.y.toFixed(1)}" stroke="var(--golden)" stroke-width="1.1" stroke-dasharray="4 3" opacity="0.65"/>`;
      riseSetLines += `<circle cx="${ps.x.toFixed(1)}" cy="${ps.y.toFixed(1)}" r="3.2" fill="var(--golden)"/>`;
    }

    // Günlük Güneş Yayı
    let arcPath = '';
    if (summary.arcPoints.length > 1) {
      const pts = summary.arcPoints.map((pt) => polarToXY(cx, cy, elevToRadius(pt.elevation, maxR), pt.azimuth));
      arcPath = `<polyline fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" opacity="0.9" points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`;
    }

    // Tıklanabilir Saat Noktaları
    let hourDots = '';
    for (const hm of summary.hourMarks) {
      const p = polarToXY(cx, cy, elevToRadius(hm.elevation, maxR), hm.azimuth);
      const isNearSel = Math.abs(hm.minute - sState.minute) < 25;
      const showLabel = hm.hour % 2 === 0 && !isNearSel;
      const lblPt = polarToXY(cx, cy, Math.max(20, elevToRadius(hm.elevation, maxR) - 13), hm.azimuth);
      hourDots += `
        <g class="dial-hour-hit" data-dial-min="${hm.minute}" style="cursor:pointer;">
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="10" fill="transparent"/>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isNearSel ? 2 : 3.2}" fill="var(--bg)" stroke="var(--accent)" stroke-width="1.5"/>
          ${showLabel ? `<text x="${lblPt.x.toFixed(1)}" y="${(lblPt.y + 3).toFixed(1)}" text-anchor="middle" fill="var(--text-muted)" font-size="9" font-weight="600" font-family="var(--font-mono)">${hm.label}</text>` : ''}
        </g>
      `;
    }

    // Güneş Işını + Karşıt Gölge
    let sunMarker = '';
    if (pos.elevation >= -6) {
      const sp = polarToXY(cx, cy, elevToRadius(Math.max(0, pos.elevation), maxR), pos.azimuth);
      const isBlocked = obsInfo && obsInfo.blockedNow;
      const shadowR = Math.min(maxR * 0.78, pos.shadowRatio ? Math.min(maxR * 0.76, 22 * pos.shadowRatio) : 44);
      const shPt = polarToXY(cx, cy, shadowR, pos.shadowAzimuth);
      const sunColor = isBlocked ? 'var(--danger)' : pos.phaseKey === 'BLUE' ? 'var(--info)' : pos.phaseKey === 'GOLDEN' ? 'var(--golden)' : 'var(--accent)';

      sunMarker = `
        ${pos.elevation > 0 ? `
          <line x1="${cx}" y1="${cy}" x2="${shPt.x.toFixed(1)}" y2="${shPt.y.toFixed(1)}"
            stroke="var(--text-dim)" stroke-width="3.2" stroke-linecap="round"
            ${isBlocked ? 'stroke-dasharray="3 3" opacity="0.35"' : 'opacity="0.72"'}/>
        ` : ''}
        <line x1="${sp.x.toFixed(1)}" y1="${sp.y.toFixed(1)}" x2="${cx}" y2="${cy}"
          stroke="${sunColor}" stroke-width="${isBlocked ? 1.5 : 2.2}" ${isBlocked ? 'stroke-dasharray="4 3"' : ''}/>
        <circle cx="${sp.x.toFixed(1)}" cy="${sp.y.toFixed(1)}" r="10.5" fill="${sunColor}" opacity="0.20"/>
        <circle cx="${sp.x.toFixed(1)}" cy="${sp.y.toFixed(1)}" r="5.8" fill="${sunColor}" stroke="var(--bg)" stroke-width="1.8"/>
      `;
    }

    const r30 = (maxR * 2 / 3).toFixed(1);
    const r60 = (maxR / 3).toFixed(1);

    return `
      <svg class="sun-compass-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="360 derece güneş ve gölge pusulası">
        <g transform="rotate(${rot.toFixed(1)} ${cx} ${cy})">
          <circle cx="${cx}" cy="${cy}" r="${maxR + 10}" fill="none" stroke="var(--border)" stroke-width="1" opacity="0.5"/>
          <circle cx="${cx}" cy="${cy}" r="${maxR}" fill="var(--input-bg)" stroke="var(--border-strong)" stroke-width="1.3"/>
          <circle cx="${cx}" cy="${cy}" r="${r30}" fill="none" stroke="var(--border)" stroke-width="1" stroke-dasharray="2 3"/>
          <circle cx="${cx}" cy="${cy}" r="${r60}" fill="none" stroke="var(--border)" stroke-width="1" stroke-dasharray="2 3"/>
          <line x1="${cx - maxR}" y1="${cy}" x2="${cx + maxR}" y2="${cy}" stroke="var(--hairline)" stroke-width="1"/>
          <line x1="${cx}" y1="${cy - maxR}" x2="${cx}" y2="${cy + maxR}" stroke="var(--hairline)" stroke-width="1"/>
          <text x="${cx + 5}" y="${(cy - Number(r30) + 10).toFixed(1)}" fill="var(--text-dim)" font-size="8" font-family="var(--font-mono)">30°</text>
          <text x="${cx + 5}" y="${(cy - Number(r60) + 10).toFixed(1)}" fill="var(--text-dim)" font-size="8" font-family="var(--font-mono)">60°</text>
          ${ticks}
          ${winWedge}
          ${obsOverlay}
          ${riseSetLines}
          ${arcPath}
          ${hourDots}
          ${sunMarker}
          <circle cx="${cx}" cy="${cy}" r="3.6" fill="var(--text)" stroke="var(--bg)" stroke-width="1.4"/>
          ${dirLabels}
        </g>
        ${live.compassEnabled ? `<polygon points="${cx},4 ${cx - 5},13 ${cx + 5},13" fill="var(--accent)"/>` : ''}
      </svg>
    `;
  }

  function bindDialClickEvents() {
    document.querySelectorAll('[data-dial-min]').forEach((g) => {
      g.addEventListener('click', () => {
        stopPlayDay();
        sState.minute = Number(g.dataset.dialMin);
        if (!isLiveSensorTracking()) aimManualAtSun();
        renderSolarTab();
      });
    });
  }

  // ==================== GÜNEŞ YÜKSEKLİK EĞRİSİ (ETKİLEŞİMLİ SVG) ====================
  function renderElevationChart(pos, summary, obsInfo) {
    const wrap = document.getElementById('solarElevationChart');
    if (!wrap) return;

    const W = 520;
    const H = 118;
    const padL = 26;
    const padR = 8;
    const padT = 12;
    const padB = 14;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minStart = 240; // 04:00
    const minEnd = 1320;  // 22:00
    const maxEl = Math.max(45, Math.ceil(((summary.noonElevation || 45) + 12) / 15) * 15);
    const minEl = -8;

    const xOf = (m) => padL + ((m - minStart) / (minEnd - minStart)) * plotW;
    const yOf = (el) => padT + ((maxEl - Math.max(minEl, Math.min(maxEl, el))) / (maxEl - minEl)) * plotH;
    const yZero = yOf(0);

    // Yatay açı kılavuzları (0°, 30°, 60°)
    const gridLevels = [0, 30, 60].filter((v) => v <= maxEl);
    const gridSvg = gridLevels.map((deg) => {
      const y = yOf(deg);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"
          stroke="${deg === 0 ? 'var(--border-strong)' : 'var(--border)'}"
          stroke-width="${deg === 0 ? 1.1 : 0.8}" ${deg === 0 ? '' : 'stroke-dasharray="3 3"'}/>
        <text x="${padL - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--text-dim)" font-size="8.5" font-family="var(--font-mono)">${deg}°</text>
      `;
    }).join('');

    // Altın saat bandı (0° - 6°)
    const yGolden = yOf(6);
    const goldenBandSvg = `<rect x="${padL}" y="${yGolden.toFixed(1)}" width="${plotW}" height="${(yZero - yGolden).toFixed(1)}" fill="var(--golden)" opacity="0.07"/>`;

    // Gün ışığı eğrisi ve alan dolgusu (ufuk üstü parlak altın, ufuk altı hafif çizgi)
    const curvePts = live.cachedCurvePts || [];
    const dayPts = curvePts.filter((p) => p.elevation >= 0);
    let areaPath = '';
    let dayLinePts = '';
    if (dayPts.length >= 2) {
      const firstX = xOf(dayPts[0].minute).toFixed(1);
      const lastX = xOf(dayPts[dayPts.length - 1].minute).toFixed(1);
      const polyPts = dayPts.map((p) => `${xOf(p.minute).toFixed(1)},${yOf(p.elevation).toFixed(1)}`).join(' L ');
      areaPath = `<path d="M ${firstX},${yZero.toFixed(1)} L ${polyPts} L ${lastX},${yZero.toFixed(1)} Z" fill="var(--accent)" opacity="0.14"/>`;
      dayLinePts = dayPts.map((p) => `${xOf(p.minute).toFixed(1)},${yOf(p.elevation).toFixed(1)}`).join(' ');
    }

    const fullLinePts = curvePts.map((p) => `${xOf(p.minute).toFixed(1)},${yOf(p.elevation).toFixed(1)}`).join(' ');

    // Engel yüksekliği çizgisi ve gölge blokları
    let obsSvg = '';
    if (obsInfo && obsInfo.active && obsInfo.angleDeg > 0.5) {
      const yObs = yOf(obsInfo.angleDeg);
      if (obsInfo.mode === 'all') {
        obsSvg += `<line x1="${padL}" y1="${yObs.toFixed(1)}" x2="${W - padR}" y2="${yObs.toFixed(1)}" stroke="var(--danger)" stroke-width="1.3" stroke-dasharray="5 3" opacity="0.85"/>`;
      }
      for (const w of obsInfo.blockedWindows) {
        const bx1 = xOf(w.startMin);
        const bx2 = xOf(w.endMin);
        obsSvg += `<rect x="${bx1.toFixed(1)}" y="${yObs.toFixed(1)}" width="${Math.max(2, bx2 - bx1).toFixed(1)}" height="${Math.max(1, yZero - yObs).toFixed(1)}" fill="var(--danger)" opacity="0.18"/>`;
        obsSvg += `<line x1="${bx1.toFixed(1)}" y1="${yObs.toFixed(1)}" x2="${bx2.toFixed(1)}" y2="${yObs.toFixed(1)}" stroke="var(--danger)" stroke-width="1.8" stroke-dasharray="4 2"/>`;
      }
    }

    // Seçili dakika imleci ve güneş noktası
    const sx = xOf(sState.minute);
    const sy = yOf(pos.elevation);
    const dotCol = obsInfo.blockedNow ? 'var(--danger)' : pos.phaseKey === 'BLUE' ? 'var(--info)' : pos.phaseKey === 'GOLDEN' ? 'var(--golden)' : 'var(--accent)';

    wrap.innerHTML = `
      <svg class="elev-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Günlük güneş yükseklik eğrisi">
        ${goldenBandSvg}
        ${gridSvg}
        ${areaPath}
        ${obsSvg}
        <polyline fill="none" stroke="var(--text-dim)" stroke-width="1.2" opacity="0.4" points="${fullLinePts}"/>
        ${dayLinePts ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" points="${dayLinePts}"/>` : ''}
        <line x1="${sx.toFixed(1)}" y1="${padT}" x2="${sx.toFixed(1)}" y2="${H - padB}" stroke="var(--text)" stroke-width="1" stroke-dasharray="2 2" opacity="0.55"/>
        <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="7.5" fill="${dotCol}" opacity="0.22"/>
        <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="4.2" fill="${dotCol}" stroke="var(--bg)" stroke-width="1.5"/>
      </svg>
    `;

    // Eğriye dokunarak/sürükleyerek doğrudan saat seçimi
    const svgEl = wrap.querySelector('.elev-svg');
    if (svgEl) {
      const scrubFromPointer = (clientX) => {
        const r = svgEl.getBoundingClientRect();
        const rel = ((clientX - r.left) / r.width) * W;
        const t = Math.max(0, Math.min(1, (rel - padL) / plotW));
        const rawMin = minStart + t * (minEnd - minStart);
        sState.minute = Math.round(rawMin / 5) * 5;
        stopPlayDay();
        if (!isLiveSensorTracking()) aimManualAtSun();
        renderSolarTab();
      };
      let draggingChart = false;
      svgEl.addEventListener('pointerdown', (e) => {
        draggingChart = true;
        scrubFromPointer(e.clientX);
        try { svgEl.setPointerCapture(e.pointerId); } catch (_) {}
      });
      svgEl.addEventListener('pointermove', (e) => {
        if (draggingChart) scrubFromPointer(e.clientX);
      });
      svgEl.addEventListener('pointerup', () => { draggingChart = false; });
      svgEl.addEventListener('pointercancel', () => { draggingChart = false; });
    }
  }

  // ==================== 24 SAATLİK GÜN IŞIĞI BANDI ====================
  function renderDaylightBand(summary, obsInfo) {
    const bandEl = document.getElementById('solarDaylightBand');
    if (!bandEl) return;

    const minStart = 240;
    const minEnd = 1320;
    const span = minEnd - minStart;
    const pct = (m) => Math.max(0, Math.min(100, ((m - minStart) / span) * 100));

    const segs = [];
    const addSeg = (a, b, cls) => {
      if (a === null || b === null || b <= a) return;
      const left = pct(a);
      const width = Math.max(0.4, pct(b) - left);
      segs.push(`<span class="dayband-seg ${cls}" style="left:${left.toFixed(2)}%; width:${width.toFixed(2)}%;"></span>`);
    };

    addSeg(summary.blueStartAM, summary.sunriseMin, 'seg-blue');
    addSeg(summary.sunriseMin, summary.goldenEndAM, 'seg-golden');
    addSeg(summary.goldenEndAM, summary.goldenStartPM, 'seg-day');
    addSeg(summary.goldenStartPM, summary.sunsetMin, 'seg-golden');
    addSeg(summary.sunsetMin, summary.blueEndPM, 'seg-blue');

    if (obsInfo && obsInfo.active && obsInfo.blockedWindows.length > 0) {
      for (const w of obsInfo.blockedWindows) addSeg(w.startMin, w.endMin, 'seg-blocked');
    }

    const noonLeft = summary.noonMin ? pct(summary.noonMin) : 50;
    const selLeft = pct(sState.minute);
    const showNowNeedle = sState.dateIso === todayIso();
    const nowLeft = showNowNeedle ? pct(nowMinutes()) : -10;

    bandEl.innerHTML = `
      <div class="dayband-track">
        ${segs.join('')}
        <span class="dayband-noon" style="left:${noonLeft.toFixed(2)}%;" title="Tepe ${Solar.formatMinutes(summary.noonMin)}"></span>
        ${showNowNeedle ? `<span class="dayband-now" style="left:${nowLeft.toFixed(2)}%;" title="Şu an"></span>` : ''}
        <span class="dayband-cursor" style="left:${selLeft.toFixed(2)}%;"></span>
      </div>
      <div class="dayband-ticks mono">
        <span>04:00</span><span>08:00</span><span>12:00</span><span>16:00</span><span>20:00</span><span>22:00</span>
      </div>
    `;
  }

  // ==================== CANLI BULUT, 15DK IŞINIM (DNI) & RÜZGAR (OPEN-METEO) ====================
  function classifyIrradiance(dni, diffuse, ghi, cloudLow) {
    const totalBeam = dni + diffuse;
    const directPct = totalBeam > 10 ? Math.round((dni / totalBeam) * 100) : 0;
    if (ghi < 8 && dni < 8) {
      return {
        key: 'NIGHT',
        label: 'UFUK ALTI / GECE',
        cls: '',
        directPct: 0,
        advice: 'Direkt güneş ışınımı 0 W/m²; aşağıda yarın sabahın 15 dakikalık DNI eğilimi ve 6 saatlik bulut öngörüsü yer alır.'
      };
    }
    if (dni >= 450 && directPct >= 65) {
      return {
        key: 'HARD',
        label: 'SERT DİREKT GÜNEŞ',
        cls: 'tag-caution',
        directPct,
        advice: `Keskin güneş (${dni} W/m² DNI, %${directPct} direkt oran) — sert gölge ve yüksek kontrast.`
      };
    }
    if (dni >= 160 && directPct >= 38) {
      return {
        key: 'DIFFUSED',
        label: cloudLow >= 25 ? 'DEĞİŞKEN / DİFÜZE' : 'HAFİF DİFÜZE GÜNEŞ',
        cls: cloudLow >= 25 ? 'tag-danger' : 'tag-caution',
        directPct,
        advice: `Yarı yumuşak güneş (${dni} W/m² DNI · ${diffuse} W/m² difüze) — ince bulut / 1/4–1/2 silk etkisi.`
      };
    }
    return {
      key: 'SOFTBOX',
      label: 'DOĞAL SOFTBOX',
      cls: 'tag-safe',
      directPct,
      advice: `Direkt güneş düşük (${dni} W/m² DNI · ${diffuse} W/m² difüze) — yumuşak, gölgesiz ortam ışığı.`
    };
  }

  async function fetchLiveCloudData(silent = false) {
    if (live.weatherLoading) return;
    live.weatherLoading = true;
    live.weatherError = null;
    renderCloudWeatherPanel();

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${sState.lat.toFixed(4)}&longitude=${sState.lng.toFixed(4)}&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,direct_normal_irradiance,diffuse_radiation,shortwave_radiation&minutely_15=direct_normal_irradiance,diffuse_radiation,shortwave_radiation,sunshine_duration&hourly=cloud_cover,cloud_cover_low,wind_speed_850hPa,wind_direction_850hPa,direct_normal_irradiance,diffuse_radiation&timezone=auto&forecast_days=2`;
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const cur = data.current || {};
      const hr = data.hourly || {};
      const m15 = data.minutely_15 || {};
      const hrTimes = hr.time || [];
      const m15Times = m15.time || [];
      const curIso = String(cur.time || '');

      let idxHr = curIso ? hrTimes.findIndex((t) => t.slice(0, 13) === curIso.slice(0, 13)) : -1;
      if (idxHr < 0) {
        const nowHour = new Date().getHours();
        idxHr = hrTimes.findIndex((t) => Number(t.slice(11, 13)) === nowHour);
      }
      if (idxHr < 0) idxHr = 0;

      let idxM15 = curIso ? m15Times.findIndex((t) => t >= curIso) : -1;
      if (idxM15 < 0) idxM15 = Math.min(m15Times.length - 1, idxHr * 4);
      if (idxM15 < 0) idxM15 = 0;

      const wind850Kmh = Number(hr.wind_speed_850hPa?.[idxHr]) || Number(cur.wind_speed_10m) || 18;
      const wind850Dir = Number(hr.wind_direction_850hPa?.[idxHr] ?? cur.wind_direction_10m ?? 0);

      const curDni = Math.round(Number(cur.direct_normal_irradiance ?? m15.direct_normal_irradiance?.[idxM15]) || 0);
      const curDif = Math.round(Number(cur.diffuse_radiation ?? m15.diffuse_radiation?.[idxM15]) || 0);
      const curGhi = Math.round(Number(cur.shortwave_radiation ?? m15.shortwave_radiation?.[idxM15]) || 0);
      const curSunSec = Number(m15.sunshine_duration?.[idxM15]) || 0;
      const curSunPct = Math.max(0, Math.min(100, Math.round((curSunSec / 900) * 100)));

      // 15 dakikalık 8 slot (2 saat): geceyse otomatik ertesi sabah ilk ışınım penceresini göster
      let start15 = idxM15;
      let min15Title = '15 DK DİREKT GÜNEŞ (DNI · ÖNÜMÜZDEKİ 2 SAAT)';
      const upcomingAnyLight = m15Times
        .slice(idxM15, idxM15 + 8)
        .some((_, k) => (Number(m15.shortwave_radiation?.[idxM15 + k]) || 0) >= 10 || (Number(m15.direct_normal_irradiance?.[idxM15 + k]) || 0) >= 10);
      if (!upcomingAnyLight && m15Times.length > idxM15 + 8) {
        const nextDayIdx = m15Times.findIndex((t, i) => i > idxM15 && ((Number(m15.shortwave_radiation?.[i]) || 0) >= 15 || (Number(m15.direct_normal_irradiance?.[i]) || 0) >= 15));
        if (nextDayIdx >= 0) {
          start15 = nextDayIdx;
          min15Title = '15 DK DİREKT GÜNEŞ (DNI · SONRAKİ GÜNDOĞUMU)';
        }
      }

      const min15Slots = [];
      for (let i = start15; i < Math.min(m15Times.length, start15 + 8); i++) {
        const dni = Math.round(Number(m15.direct_normal_irradiance?.[i]) || 0);
        const dif = Math.round(Number(m15.diffuse_radiation?.[i]) || 0);
        const sunSec = Number(m15.sunshine_duration?.[i]) || 0;
        min15Slots.push({
          time: m15Times[i].slice(11, 16),
          dni,
          dif,
          sunPct: Math.max(0, Math.min(100, Math.round((sunSec / 900) * 100)))
        });
      }

      const nextHours = [];
      for (let i = idxHr; i < Math.min(hrTimes.length, idxHr + 6); i++) {
        nextHours.push({
          hour: hrTimes[i].slice(11, 16),
          total: Math.round(Number(hr.cloud_cover?.[i]) || 0),
          low: Math.round(Number(hr.cloud_cover_low?.[i]) || 0),
          dni: Math.round(Number(hr.direct_normal_irradiance?.[i]) || 0),
          windKmh: Math.round(Number(hr.wind_speed_850hPa?.[i]) || wind850Kmh)
        });
      }

      const cloudLow = Math.round(Number(cur.cloud_cover_low) || 0);
      const lightQuality = classifyIrradiance(curDni, curDif, curGhi, cloudLow);

      live.weather = {
        fetchedAt: formatClock(Date.now()).slice(0, 5),
        modelTime: curIso ? curIso.slice(11, 16) : formatClock(Date.now()).slice(0, 5),
        cloudTotal: Math.round(Number(cur.cloud_cover) || 0),
        cloudLow,
        cloudMid: Math.round(Number(cur.cloud_cover_mid) || 0),
        cloudHigh: Math.round(Number(cur.cloud_cover_high) || 0),
        dni: curDni,
        diffuse: curDif,
        ghi: curGhi,
        sunshinePct: curSunPct,
        lightQuality,
        min15Title,
        min15: min15Slots,
        windSpeedKmh: Math.round(wind850Kmh),
        windSpeedMs: Math.round((wind850Kmh / 3.6) * 10) / 10,
        windDirDeg: Math.round(wind850Dir),
        windDirCompass: Solar.azimuthToCompass(wind850Dir, false),
        driftToCompass: Solar.azimuthToCompass(Solar.normalizeDeg(wind850Dir + 180), false),
        hourly: nextHours
      };
      if (!silent) toast('15 dk ışınım (DNI) ve bulut verisi güncellendi');
    } catch (_) {
      live.weatherError = 'Canlı hava verisi alınamadı. Pusula, engel hesabı ve bulut sayacı çevrimdışı çalışır.';
      if (!silent) toast('İnternet yok — çevrimdışı modda devam');
    } finally {
      live.weatherLoading = false;
      renderCloudWeatherPanel();
      renderCloudTimerCard();
    }
  }

  // ==================== BULUT GİRİŞ / ÇIKIŞ ZAMANLAYICISI ====================
  function ensureTick() {
    if (live.tickTimer) return;
    live.tickTimer = setInterval(() => {
      if (live.cloudPhase === 'idle') {
        clearInterval(live.tickTimer);
        live.tickTimer = null;
        return;
      }
      renderCloudTimerCard();
    }, 250);
  }

  function startApproachMeasure() {
    live.cloudPhase = 'approach_measuring';
    live.tStart = Date.now();
    live.tHalf = null;
    live.tTarget = null;
    ensureTick();
    renderCloudTimerCard();
  }

  function markApproachHalfway() {
    if (live.cloudPhase !== 'approach_measuring' || !live.tStart) return;
    const now = Date.now();
    const elapsedMs = Math.max(1000, now - live.tStart);
    live.tHalf = now;
    live.tTarget = now + elapsedMs;
    live.estDurationSec = Math.round(elapsedMs / 1000);
    live.cloudPhase = 'approach_countdown';
    ensureTick();
    renderCloudTimerCard();
    toast(`Tahmini buluta giriş: ${live.estDurationSec} sn`);
  }

  function markEnteredCloud(presetEstSec = null) {
    const now = Date.now();
    if (live.lastSunOpenStart && now - live.lastSunOpenStart >= 3000) {
      const openSec = Math.round((now - live.lastSunOpenStart) / 1000);
      if (sState.cloudHistory.length > 0 && sState.cloudHistory[0].sunOpenSec === null) {
        sState.cloudHistory[0].sunOpenSec = openSec;
        saveSolarState();
      }
    }
    live.tStart = now;
    live.tHalf = null;
    live.lastSunOpenStart = null;
    if (presetEstSec && presetEstSec > 0) {
      live.estDurationSec = presetEstSec;
      live.tTarget = now + presetEstSec * 1000;
      live.cloudPhase = 'in_cloud_countdown';
    } else {
      live.estDurationSec = 0;
      live.tTarget = null;
      live.cloudPhase = 'in_cloud_measuring';
    }
    ensureTick();
    renderCloudTimerCard();
  }

  function markCloudHalfway() {
    if (live.cloudPhase !== 'in_cloud_measuring' || !live.tStart) return;
    const now = Date.now();
    const elapsedMs = Math.max(1000, now - live.tStart);
    live.tHalf = now;
    live.tTarget = now + elapsedMs;
    live.estDurationSec = Math.round((elapsedMs * 2) / 1000);
    live.cloudPhase = 'in_cloud_countdown';
    ensureTick();
    renderCloudTimerCard();
    toast(`Tahmini çıkış: ~${Math.round(elapsedMs / 1000)} sn`);
  }

  function markExitedCloud() {
    const now = Date.now();
    if ((live.cloudPhase === 'in_cloud_measuring' || live.cloudPhase === 'in_cloud_countdown') && live.tStart) {
      const cloudSec = Math.max(1, Math.round((now - live.tStart) / 1000));
      sState.cloudHistory.unshift({ time: formatClock(now).slice(0, 5), cloudSec, sunOpenSec: null });
      if (sState.cloudHistory.length > 8) sState.cloudHistory.length = 8;
      saveSolarState();
      toast(`Bulut süresi kaydedildi: ${formatSec(cloudSec)}`);
    }
    live.cloudPhase = 'sun_open';
    live.lastSunOpenStart = now;
    live.tStart = now;
    live.tHalf = null;
    live.tTarget = null;
    ensureTick();
    renderCloudTimerCard();
  }

  function resetCloudTimer() {
    live.cloudPhase = 'idle';
    live.tStart = null;
    live.tHalf = null;
    live.tTarget = null;
    live.lastSunOpenStart = null;
    renderCloudTimerCard();
  }

  function estimateByCloudSize(widthMeters) {
    const speedMs = live.weather?.windSpeedMs > 1 ? live.weather.windSpeedMs : 6.0;
    return Math.max(10, Math.round(widthMeters / speedMs));
  }

  function renderCloudTimerCard() {
    const box = document.getElementById('cloudTimerBody');
    if (!box) return;

    const now = Date.now();
    const avgCloud = sState.cloudHistory.length
      ? Math.round(sState.cloudHistory.reduce((s, x) => s + x.cloudSec, 0) / sState.cloudHistory.length)
      : null;
    const openEntries = sState.cloudHistory.filter((x) => x.sunOpenSec !== null);
    const avgOpen = openEntries.length
      ? Math.round(openEntries.reduce((s, x) => s + x.sunOpenSec, 0) / openEntries.length)
      : null;

    let statusBadge = 'HAZIR';
    let statusCls = '';
    let bigMain = '00:00';
    let mainSub = 'Bulut yaklaşırken veya güneş kapandığında iki dokunuşla giriş/çıkış süresini ölçün.';
    let primaryActions = `
      <button class="btn btn-primary btn-sm" id="ctApproachStart">Yaklaşmayı Ölç</button>
      <button class="btn btn-soft btn-sm" id="ctEnterCloud">Buluta Girdi</button>
    `;
    let countdownBarHtml = '';

    if (live.cloudPhase === 'approach_measuring') {
      statusBadge = 'YAKLAŞMA';
      statusCls = 'tag-caution';
      bigMain = formatSec((now - live.tStart) / 1000);
      mainSub = 'Bulut ön kenarı yarı mesafeye gelince dokunun:';
      primaryActions = `
        <button class="btn btn-primary btn-sm" id="ctApproachHalf">Yarıya Geldi</button>
        <button class="btn btn-soft btn-sm" id="ctEnterCloud">Buluta Girdi</button>
        <button class="btn btn-danger-soft btn-sm" id="ctReset">İptal</button>
      `;
    } else if (live.cloudPhase === 'approach_countdown') {
      const remSec = (live.tTarget - now) / 1000;
      const totalMs = Math.max(1000, live.tTarget - live.tHalf);
      const progPct = Math.min(100, Math.max(0, ((now - live.tHalf) / totalMs) * 100));
      countdownBarHtml = `<div class="bar-track"><div class="bar-fill ${remSec <= 10 ? 'DANGER' : 'CAUTION'}" style="width:${progPct.toFixed(0)}%;"></div></div>`;
      statusBadge = remSec <= 10 ? 'GİRİYOR' : 'GİRİŞE GERİ SAYIM';
      statusCls = remSec <= 10 ? 'tag-danger' : 'tag-caution';
      bigMain = remSec > 0 ? `-${formatSec(remSec)}` : `+${formatSec(-remSec)}`;
      mainSub = remSec > 0 ? `Tahmini giriş: ${formatClock(live.tTarget)}` : 'Süre doldu — girdiyse işaretleyin:';
      primaryActions = `
        <button class="btn btn-primary btn-sm" id="ctEnterCloud">Buluta Girdi</button>
        <button class="btn btn-danger-soft btn-sm" id="ctReset">Sıfırla</button>
      `;
    } else if (live.cloudPhase === 'in_cloud_measuring') {
      statusBadge = 'BULUTTA';
      statusCls = 'tag-danger';
      bigMain = formatSec((now - live.tStart) / 1000);
      mainSub = 'Bulut ortası güneşe gelince "Yarısında"ya dokunun:';
      primaryActions = `
        <button class="btn btn-primary btn-sm" id="ctCloudHalf">Bulut Yarısında</button>
        <button class="btn btn-safe btn-sm" id="ctExitCloud">Güneş Çıktı</button>
        <button class="btn btn-danger-soft btn-sm" id="ctReset">Sıfırla</button>
      `;
    } else if (live.cloudPhase === 'in_cloud_countdown') {
      const elSec = (now - live.tStart) / 1000;
      const remSec = (live.tTarget - now) / 1000;
      const totalMs = Math.max(1000, live.tTarget - live.tStart);
      const progPct = Math.min(100, Math.max(0, ((now - live.tStart) / totalMs) * 100));
      countdownBarHtml = `<div class="bar-track"><div class="bar-fill ${remSec <= 12 ? 'SAFE' : 'CAUTION'}" style="width:${progPct.toFixed(0)}%;"></div></div>`;
      statusBadge = remSec <= 12 ? 'ÇIKIYOR' : 'ÇIKIŞA GERİ SAYIM';
      statusCls = remSec <= 12 ? 'tag-safe' : 'tag-caution';
      bigMain = remSec > 0 ? `-${formatSec(remSec)}` : `+${formatSec(-remSec)}`;
      mainSub = remSec > 0
        ? `Geçen: ${formatSec(elSec)} · Tahmini çıkış: ${formatClock(live.tTarget)}`
        : `Geçen: ${formatSec(elSec)} — Güneş açtığında işaretleyin:`;
      primaryActions = `
        <button class="btn btn-safe btn-sm" id="ctExitCloud">Güneş Çıktı</button>
        <button class="btn btn-danger-soft btn-sm" id="ctReset">Sıfırla</button>
      `;
    } else if (live.cloudPhase === 'sun_open') {
      statusBadge = 'GÜNEŞ AÇIK';
      statusCls = 'tag-safe';
      bigMain = formatSec((now - live.tStart) / 1000);
      mainSub = avgOpen
        ? `Açık sürüyor (Ort. açık ${formatSec(avgOpen)} / bulut ${formatSec(avgCloud || 0)}).`
        : 'Açık güneş süresi ölçülüyor.';
      primaryActions = `
        <button class="btn btn-primary btn-sm" id="ctApproachStart">Yeni Yaklaşma</button>
        <button class="btn btn-soft btn-sm" id="ctEnterCloud">Buluta Girdi</button>
        <button class="btn btn-danger-soft btn-sm" id="ctReset">Durdur</button>
      `;
    }

    const estSmall = estimateByCloudSize(320);
    const estMed = estimateByCloudSize(900);
    const estLarge = estimateByCloudSize(2200);
    const windNote = live.weather
      ? `850hPa rüzgar (${live.weather.windSpeedKmh} km/s) bazlı hızlı boyut tahmini:`
      : 'Rüzgar verisi olmadan hızlı boyut tahmini (~22 km/s):';

    const histHtml = sState.cloudHistory.length > 0 ? `
      <div class="cloud-hist-bar mono">
        <span><strong>Set Ritmi (${sState.cloudHistory.length}):</strong> Ort. Bulut <strong>${formatSec(avgCloud)}</strong>${avgOpen ? ` · Açık <strong>${formatSec(avgOpen)}</strong>` : ''}</span>
        <button class="micro-btn" id="ctClearHist">Temizle</button>
      </div>
    ` : '';

    box.innerHTML = `
      <div class="cloud-timer-display">
        <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
          <div>
            <span class="tag ${statusCls} mono">${statusBadge}</span>
            <div class="cloud-big-clock mono">${bigMain}</div>
          </div>
          <div style="flex:1; min-width:170px; font-size:12px; color:var(--text-muted);">${esc(mainSub)}</div>
        </div>
        ${countdownBarHtml}
      </div>
      <div class="cloud-actions-row">${primaryActions}</div>
      <div class="cloud-quick-sizes">
        <div style="font-size:11px; color:var(--text-dim); margin-bottom:6px;">${esc(windNote)}</div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button class="micro-btn mono" data-cloud-est="${estSmall}">Küçük (~${formatSec(estSmall)})</button>
          <button class="micro-btn mono" data-cloud-est="${estMed}">Orta (~${formatSec(estMed)})</button>
          <button class="micro-btn mono" data-cloud-est="${estLarge}">Büyük (~${formatSec(estLarge)})</button>
          ${avgCloud ? `<button class="micro-btn mono" data-cloud-est="${avgCloud}">Son Ort. (~${formatSec(avgCloud)})</button>` : ''}
        </div>
      </div>
      ${histHtml}
    `;

    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('ctApproachStart', startApproachMeasure);
    bind('ctApproachHalf', markApproachHalfway);
    bind('ctEnterCloud', () => markEnteredCloud(null));
    bind('ctCloudHalf', markCloudHalfway);
    bind('ctExitCloud', markExitedCloud);
    bind('ctReset', resetCloudTimer);
    bind('ctClearHist', () => { sState.cloudHistory = []; saveSolarState(); renderCloudTimerCard(); });
    box.querySelectorAll('[data-cloud-est]').forEach((b) => {
      b.addEventListener('click', () => {
        const sec = Number(b.dataset.cloudEst);
        markEnteredCloud(sec);
        toast(`Bulut çıkış geri sayımı (~${formatSec(sec)})`);
      });
    });

    renderCameraCloudBar(now, estSmall, estMed, estLarge);
  }

  function renderCameraCloudBar(now, estSmall, estMed, estLarge) {
    const camBar = document.getElementById('solarCameraCloudBar');
    if (!camBar) return;

    let statusHtml = '';
    let actionsHtml = '';
    let toneCls = '';

    if (live.cloudPhase === 'idle') {
      statusHtml = `<div class="scc-status"><span class="tag mono">BULUT SAYACI</span></div>`;
      actionsHtml = `
        <button type="button" class="micro-btn mono" data-cam-cloud="approach">Yaklaşıyor</button>
        <button type="button" class="micro-btn mono" data-cam-est="${estSmall}">Küçük</button>
        <button type="button" class="micro-btn mono" data-cam-est="${estMed}">Orta</button>
        <button type="button" class="micro-btn mono" data-cam-est="${estLarge}">Büyük</button>
      `;
    } else if (live.cloudPhase === 'approach_measuring') {
      toneCls = 'is-caution';
      statusHtml = `<div class="scc-status"><span class="tag tag-caution mono">YAKLAŞIYOR</span><strong class="mono scc-clock">${formatSec((now - live.tStart) / 1000)}</strong></div>`;
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-xs" data-cam-cloud="appHalf">Yarı Yolda</button>
        <button type="button" class="btn btn-soft btn-xs" data-cam-cloud="enter">Girdi</button>
        <button type="button" class="btn btn-danger-soft btn-xs" data-cam-cloud="reset" aria-label="Sıfırla">×</button>
      `;
    } else if (live.cloudPhase === 'approach_countdown') {
      const remSec = (live.tTarget - now) / 1000;
      toneCls = remSec <= 10 ? 'is-danger' : 'is-caution';
      statusHtml = `<div class="scc-status"><span class="tag ${remSec <= 10 ? 'tag-danger' : 'tag-caution'} mono">GİRİŞE</span><strong class="mono scc-clock">${remSec > 0 ? `-${formatSec(remSec)}` : `+${formatSec(-remSec)}`}</strong></div>`;
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-xs" data-cam-cloud="enter">Girdi</button>
        <button type="button" class="btn btn-danger-soft btn-xs" data-cam-cloud="reset" aria-label="Sıfırla">×</button>
      `;
    } else if (live.cloudPhase === 'in_cloud_measuring') {
      toneCls = 'is-danger';
      statusHtml = `<div class="scc-status"><span class="tag tag-danger mono">BULUTTA</span><strong class="mono scc-clock">${formatSec((now - live.tStart) / 1000)}</strong></div>`;
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-xs" data-cam-cloud="cloudHalf">Yarısında</button>
        <button type="button" class="btn btn-safe btn-xs" data-cam-cloud="exit">Çıktı</button>
        <button type="button" class="btn btn-danger-soft btn-xs" data-cam-cloud="reset" aria-label="Sıfırla">×</button>
      `;
    } else if (live.cloudPhase === 'in_cloud_countdown') {
      const remSec = (live.tTarget - now) / 1000;
      toneCls = remSec <= 12 ? 'is-safe' : 'is-caution';
      statusHtml = `<div class="scc-status"><span class="tag ${remSec <= 12 ? 'tag-safe' : 'tag-caution'} mono">ÇIKIŞA</span><strong class="mono scc-clock">${remSec > 0 ? `-${formatSec(remSec)}` : `+${formatSec(-remSec)}`}</strong></div>`;
      actionsHtml = `
        <button type="button" class="btn btn-safe btn-xs" data-cam-cloud="exit">Çıktı</button>
        <button type="button" class="btn btn-danger-soft btn-xs" data-cam-cloud="reset" aria-label="Sıfırla">×</button>
      `;
    } else if (live.cloudPhase === 'sun_open') {
      toneCls = 'is-safe';
      statusHtml = `<div class="scc-status"><span class="tag tag-safe mono">AÇIK</span><strong class="mono scc-clock">${formatSec((now - live.tStart) / 1000)}</strong></div>`;
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-xs" data-cam-cloud="approach">Yaklaşıyor</button>
        <button type="button" class="btn btn-soft btn-xs" data-cam-cloud="enter">Girdi</button>
        <button type="button" class="btn btn-danger-soft btn-xs" data-cam-cloud="reset" aria-label="Durdur">×</button>
      `;
    }

    camBar.className = `cam-cloud-bar ${toneCls}`;
    camBar.innerHTML = `${statusHtml}<div class="scc-actions">${actionsHtml}</div>`;
    camBar.querySelectorAll('[data-cam-cloud]').forEach((b) => {
      b.addEventListener('click', () => {
        const act = b.dataset.camCloud;
        if (act === 'approach') startApproachMeasure();
        else if (act === 'appHalf') markApproachHalfway();
        else if (act === 'enter') markEnteredCloud(null);
        else if (act === 'cloudHalf') markCloudHalfway();
        else if (act === 'exit') markExitedCloud();
        else if (act === 'reset') resetCloudTimer();
      });
    });
    camBar.querySelectorAll('[data-cam-est]').forEach((b) => {
      b.addEventListener('click', () => {
        const sec = Number(b.dataset.camEst);
        markEnteredCloud(sec);
        toast(`Bulut çıkış geri sayımı (~${formatSec(sec)})`);
      });
    });
  }

  function renderCloudWeatherPanel() {
    const el = document.getElementById('cloudWeatherBody');
    if (!el) return;

    if (live.weatherLoading) {
      el.innerHTML = `<div class="empty-box">Canlı bulut ve rüzgar verisi alınıyor...</div>`;
      return;
    }

    if (!live.weather) {
      el.innerHTML = `
        <div style="font-size:12.5px; color:var(--text-muted); margin-bottom:12px;">
          ${esc(live.weatherError || '15 dakikalık direkt güneş ışınımı (DNI W/m²), difüze ışık oranı, bulut katmanları ve 850hPa rüzgar yönü için canlı veriyi çekin.')}
        </div>
        <button id="fetchWeatherBtnInline" class="btn btn-soft btn-sm">Canlı Işınım &amp; Bulutu Getir</button>
      `;
      document.getElementById('fetchWeatherBtnInline')?.addEventListener('click', () => fetchLiveCloudData(false));
      return;
    }

    const w = live.weather;
    const lq = w.lightQuality || classifyIrradiance(w.dni || 0, w.diffuse || 0, w.ghi || 0, w.cloudLow || 0);
    let riskLabel = 'AÇIK GÖKYÜZÜ';
    let riskCls = 'tag-safe';
    let riskAdvice = lq.advice;
    if (w.cloudLow >= 75 || w.cloudTotal >= 85) {
      riskLabel = 'KAPALI / YUMUŞAK';
      riskCls = 'tag-safe';
      if (lq.key !== 'NIGHT') {
        riskAdvice = `${lq.advice} Alçak bulut %${w.cloudLow}.`;
      }
    } else if (w.cloudLow >= 25 || (w.cloudTotal >= 30 && w.cloudTotal < 85)) {
      riskLabel = 'PARÇALI — KESİNTİ RİSKİ';
      riskCls = 'tag-danger';
      riskAdvice = `Alçak bulut %${w.cloudLow}, ${w.windSpeedKmh} km/s hızla ${w.driftToCompass} yönüne akıyor. ${lq.key !== 'NIGHT' ? lq.advice : ''}`;
    }

    const dniCol = w.dni >= 450 ? 'var(--accent)' : w.dni >= 160 ? 'var(--golden)' : 'var(--text-muted)';
    const min15Html = (w.min15 && w.min15.length > 0) ? `
      <div class="cloud-strip-label mono">
        <span>${esc(w.min15Title || '15 DK DİREKT GÜNEŞ (DNI)')}</span>
        <span>W/m²</span>
      </div>
      <div class="cloud-min15-strip mono">
        ${w.min15.map((slot) => {
          const dniPct = Math.max(slot.dni > 0 ? 10 : 0, Math.min(100, Math.round((slot.dni / 850) * 100)));
          const difPct = Math.max(slot.dif > 0 ? 8 : 0, Math.min(100, Math.round((slot.dif / 450) * 100)));
          const barCol = slot.dni >= 450 ? 'var(--accent)' : slot.dni >= 160 ? 'var(--golden)' : 'var(--info)';
          return `
            <div class="cloud-hour-col" title="DNI ${slot.dni} W/m² · Difüze ${slot.dif} W/m² · Güneş %${slot.sunPct}">
              <div class="cloud-min15-bar-wrap">
                <div class="cloud-min15-dif" style="height:${difPct}%;"></div>
                <div class="cloud-min15-dni" style="height:${dniPct}%; background:${barCol};"></div>
              </div>
              <div style="font-size:10.5px; font-weight:700; color:${slot.dni >= 160 ? 'var(--text)' : 'var(--text-muted)'};">${slot.dni}</div>
              <div style="font-size:9.5px; color:var(--text-dim);">${slot.time}</div>
            </div>
          `;
        }).join('')}
      </div>
    ` : '';

    el.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <span class="tag ${lq.cls} mono">${esc(lq.label)}</span>
          <span class="tag ${riskCls} mono">${riskLabel}</span>
        </div>
        <span class="mono" style="font-size:11px; color:var(--text-dim);">15dk · ${esc(w.modelTime || w.fetchedAt)}</span>
      </div>
      <div style="font-size:12px; color:var(--text-muted); margin-bottom:10px;">${esc(riskAdvice)}</div>
      <div class="cloud-layers-grid mono">
        <div class="cloud-layer-box"><span class="metric-label">Direkt Işınım (DNI)</span><strong style="color:${dniCol};">${w.dni} W/m²</strong></div>
        <div class="cloud-layer-box"><span class="metric-label">Difüze · Direkt Pay</span><strong>${w.diffuse} W/m² · %${lq.directPct}</strong></div>
        <div class="cloud-layer-box"><span class="metric-label">Alçak (Kesen)</span><strong style="color:${w.cloudLow >= 25 ? 'var(--caution)' : 'var(--text)'};">%${w.cloudLow}</strong></div>
        <div class="cloud-layer-box"><span class="metric-label">Orta / Yüksek</span><strong>%${w.cloudMid} / %${w.cloudHigh}</strong></div>
        <div class="cloud-layer-box"><span class="metric-label">15dk Güneş Payı</span><strong>%${w.sunshinePct}</strong></div>
        <div class="cloud-layer-box"><span class="metric-label">850hPa Rüzgar</span><strong style="color:var(--info);">${w.windSpeedKmh} km/s → ${w.driftToCompass}</strong></div>
      </div>
      ${min15Html}
      <div class="cloud-strip-label mono">
        <span>6 SAATLİK BULUT ÖRTÜSÜ</span>
        <span>%</span>
      </div>
      <div class="cloud-hourly-strip mono">
        ${w.hourly.map((h) => {
          const barCol = h.low >= 70 ? 'var(--text-muted)' : h.low >= 25 ? 'var(--caution)' : 'var(--safe)';
          return `
            <div class="cloud-hour-col" title="Bulut %${h.total} (Alçak %${h.low}) · DNI ${h.dni} W/m²">
              <div class="cloud-hour-bar-wrap"><div class="cloud-hour-bar" style="height:${Math.max(8, h.total)}%; background:${barCol};"></div></div>
              <div style="font-size:11px; font-weight:700;">%${h.total}</div>
              <div style="font-size:10px; color:var(--text-dim);">${h.hour}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // ==================== PUSULA, CEPHE, GPS & KAYITLI MEKANLAR ====================
  async function toggle2DCompass() {
    if (live.compassEnabled) {
      live.compassEnabled = false;
      stopOrientationSensorsIfUnused();
      renderSolarTab();
      toast('Canlı pusula kapatıldı');
      return;
    }
    const ok = await requestSensorPermissionIfNeeded();
    if (!ok) {
      toast('Bu cihazda pusula sensörü alınamadı');
      return;
    }
    live.compassEnabled = true;
    startAbsoluteSensor();
    attachOrientationListeners();
    renderSolarTab();
    toast('Canlı pusula açıldı');
  }

  async function captureFacadeFromCompass() {
    if (live.compassEnabled && live.compassHeading >= 0) {
      sState.windowFacing = live.compassHeading;
      saveSolarState();
      renderSolarTab();
      toast(`Cephe açısı alındı: ${sState.windowFacing}° ${Solar.azimuthToCompass(sState.windowFacing, false)}`);
      return;
    }
    const ok = await requestSensorPermissionIfNeeded();
    if (!ok) {
      toast('Pusula sensörü desteklenmiyor — kaydırıcıdan derece seçebilirsiniz');
      return;
    }
    live.pendingFacadeCapture = true;
    startAbsoluteSensor();
    attachOrientationListeners();
    toast('Telefonu cepheye doğrultun — yön okunuyor...');
    setTimeout(() => {
      if (live.pendingFacadeCapture) {
        live.pendingFacadeCapture = false;
        stopOrientationSensorsIfUnused();
        toast('Pusula verisi alınamadı — açıyı kaydırıcıdan ayarlayabilirsiniz');
      }
    }, 3500);
  }

  function requestGPS(options = {}) {
    const silent = Boolean(options && options.silent);
    if (!navigator.geolocation) {
      if (!silent) toast('Bu tarayıcıda GPS desteklenmiyor');
      return;
    }
    if (!silent) toast('GPS konumu alınıyor...');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        sState.cityId = 'gps';
        sState.locationSource = 'gps';
        sState.lat = Math.round(p.coords.latitude * 10000) / 10000;
        sState.lng = Math.round(p.coords.longitude * 10000) / 10000;
        sState.tz = Math.round((-new Date().getTimezoneOffset() / 60) * 4) / 4;
        sState.locationName = `GPS (${sState.lat.toFixed(3)}, ${sState.lng.toFixed(3)})`;
        saveSolarState();
        if (!live.sensorActive || !live.sensorReceived) aimManualAtSun();
        renderSolarTab();
        fetchLiveCloudData(true);
        toast(silent ? 'GPS konumu güncellendi' : 'Set GPS konumu ayarlandı');
      },
      () => {
        if (!silent) toast('GPS izni alınamadı — listeden şehir seçebilirsiniz');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 180000 }
    );
  }

  async function autoDetectLocationOnStart() {
    if (live.autoGpsAttempted || !navigator.geolocation) return;
    live.autoGpsAttempted = true;
    const shouldAuto = sState.locationSource === 'default' || sState.cityId === 'gps';
    if (!shouldAuto) return;

    try {
      if (navigator.permissions && typeof navigator.permissions.query === 'function') {
        const perm = await navigator.permissions.query({ name: 'geolocation' });
        if (perm.state === 'granted') {
          requestGPS({ silent: true });
        } else if (perm.state === 'prompt' && sState.locationSource === 'default' && isMobileTouchDevice()) {
          requestGPS({ silent: true });
        }
        return;
      }
    } catch (_) {
      // Permissions API desteklenmiyorsa yalnızca varsayılan mobil açılışta dene
    }

    if (sState.locationSource === 'default' && isMobileTouchDevice()) {
      requestGPS({ silent: true });
    }
  }

  function saveCurrentLocationPreset(customName) {
    const clean = String(customName || '').trim();
    if (!clean) return;
    const entry = {
      id: uid(),
      name: clean,
      lat: sState.lat,
      lng: sState.lng,
      tz: sState.tz,
      windowFacing: sState.windowFacing,
      obstacleEnabled: sState.obstacleEnabled,
      obstacleMode: sState.obstacleMode,
      obstacleHeight: sState.obstacleHeight,
      obstacleDist: sState.obstacleDist,
      obstacleAngle: sState.obstacleAngle,
      obstacleAz: sState.obstacleAz,
      obstacleHalfWidth: sState.obstacleHalfWidth
    };
    const existingIdx = sState.savedLocations.findIndex((x) => x.name.toLowerCase() === clean.toLowerCase());
    if (existingIdx !== -1) sState.savedLocations[existingIdx] = entry;
    else sState.savedLocations.unshift(entry);
    if (sState.savedLocations.length > 20) sState.savedLocations.length = 20;
    sState.cityId = `saved:${entry.id}`;
    sState.locationSource = 'saved';
    sState.locationName = clean;
    live.saveDrawerOpen = false;
    saveSolarState();
    renderSolarTab();
    toast(`Mekan kaydedildi: ${clean}`);
  }

  function loadSavedLocation(locId) {
    const found = sState.savedLocations.find((x) => x.id === locId);
    if (!found) return;
    sState.cityId = `saved:${found.id}`;
    sState.locationSource = 'saved';
    sState.locationName = found.name;
    sState.lat = found.lat;
    sState.lng = found.lng;
    sState.tz = found.tz;
    sState.windowFacing = found.windowFacing ?? 180;
    sState.obstacleEnabled = Boolean(found.obstacleEnabled);
    sState.obstacleMode = found.obstacleMode || 'sector';
    sState.obstacleHeight = found.obstacleHeight ?? 18;
    sState.obstacleDist = found.obstacleDist ?? 25;
    sState.obstacleAngle = found.obstacleAngle ?? 35.8;
    sState.obstacleAz = found.obstacleAz ?? 225;
    sState.obstacleHalfWidth = found.obstacleHalfWidth ?? 45;
    live.weather = null;
    saveSolarState();
    aimManualAtSun();
    renderSolarTab();
    toast(`Mekan yüklendi: ${found.name}`);
  }

  function deleteSavedLocation(locId) {
    sState.savedLocations = sState.savedLocations.filter((x) => x.id !== locId);
    if (sState.cityId === `saved:${locId}`) {
      sState.cityId = 'istanbul';
      sState.locationName = 'İstanbul';
      sState.lat = 41.0082;
      sState.lng = 28.9784;
      sState.tz = 3;
    }
    saveSolarState();
    renderSolarTab();
    toast('Kayıtlı mekan silindi');
  }

  // ==================== GÜNÜ OYNAT ====================
  function stopPlayDay() {
    if (live.playDayTimer) { clearInterval(live.playDayTimer); live.playDayTimer = null; }
    if (live.playingDay) { live.playingDay = false; updatePlayBtnUI(); }
  }

  function updatePlayBtnUI() {
    const playBtn = document.getElementById('solarPlayDayBtn');
    if (playBtn) {
      playBtn.classList.toggle('active', live.playingDay);
      playBtn.textContent = live.playingDay ? 'Durdur' : 'Oynat';
    }
  }

  function togglePlayDay() {
    if (live.playingDay) { stopPlayDay(); return; }
    ensureDayCache();
    const startMin = Math.max(240, Math.floor((live.cachedSummary?.sunriseMin || 390) - 25));
    const endMin = Math.min(1320, Math.ceil((live.cachedSummary?.sunsetMin || 1110) + 25));
    if (sState.minute < startMin || sState.minute >= endMin - 5) sState.minute = startMin;
    live.playingDay = true;
    updatePlayBtnUI();

    const stepMin = Math.max(5, Math.round((endMin - startMin) / 100));
    live.playDayTimer = setInterval(() => {
      sState.minute += stepMin;
      if (sState.minute >= endMin) {
        sState.minute = endMin;
        if (!isLiveSensorTracking()) aimManualAtSun();
        renderSolarTab();
        stopPlayDay();
        return;
      }
      if (!isLiveSensorTracking()) aimManualAtSun();
      renderSolarTab();
    }, 85);
  }

  // ==================== GÖRÜNÜM GEÇİŞİ ====================
  function setSolarSubtab(sub) {
    stopPlayDay();
    const valid = ['compass', 'camera', 'cloud'].includes(sub) ? sub : 'camera';
    live.subtab = valid;
    document.body.classList.toggle('ar-view-active', valid === 'camera');
    document.querySelectorAll('[data-solar-subtab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.solarSubtab === valid);
    });
    const panels = {
      compass: document.getElementById('solar-subtab-compass'),
      camera: document.getElementById('solar-subtab-camera'),
      cloud: document.getElementById('solar-subtab-cloud')
    };
    Object.entries(panels).forEach(([k, el]) => {
      if (el) el.style.display = k === valid ? 'flex' : 'none';
    });

    if (valid === 'camera') {
      startArLoop();
      drawArFrame();
      if (!live.userClosedCamera) {
        if (!live.cameraActive) {
          startLiveCamera({ auto: true });
        } else if (!live.sensorActive) {
          startOrientationSensors({ userGesture: false });
        }
      }
    } else {
      if (live.fullscreen) toggleArFullscreen(false);
      stopArLoop();
      if (live.cameraActive) stopLiveCamera();
      else {
        live.sensorActive = false;
        stopOrientationSensorsIfUnused();
      }
      if (valid === 'cloud' && !live.weather && !live.weatherLoading) {
        fetchLiveCloudData(true);
      }
    }
  }

  function renderCompassOnly() {
    ensureDayCache();
    const { year, month, day } = parseIsoDate(sState.dateIso);
    const pos = Solar.getSolarPosition(year, month, day, sState.minute, sState.lat, sState.lng, sState.tz);
    const winInfo = Solar.getWindowSunWindow(year, month, day, sState.lat, sState.lng, sState.tz, sState.windowFacing, sState.minute);
    const obsInfo = getCurrentObstruction();
    const el = document.getElementById('solarCompassWrap');
    if (el) {
      el.innerHTML = buildCompassSVG(pos, live.cachedSummary, winInfo, obsInfo);
      bindDialClickEvents();
    }
  }

  // ==================== ANA RENDER ====================
  function renderSolarTab() {
    ensureDayCache();
    const { year, month, day } = parseIsoDate(sState.dateIso);
    const pos = Solar.getSolarPosition(year, month, day, sState.minute, sState.lat, sState.lng, sState.tz);
    const summary = live.cachedSummary;
    const winInfo = Solar.getWindowSunWindow(year, month, day, sState.lat, sState.lng, sState.tz, sState.windowFacing, sState.minute);
    const obsInfo = getCurrentObstruction();

    // Üst bar koordinat göstergesi
    const coordEl = document.getElementById('solarCoordMeta');
    if (coordEl) {
      const ns = sState.lat >= 0 ? 'K' : 'G';
      const ew = sState.lng >= 0 ? 'D' : 'B';
      coordEl.textContent = `${Math.abs(sState.lat).toFixed(2)}°${ns} · ${Math.abs(sState.lng).toFixed(2)}°${ew}`;
    }

    // Konum seçici
    const citySel = document.getElementById('solarCitySelect');
    if (citySel) {
      const savedOpts = sState.savedLocations.length > 0
        ? `<optgroup label="Kayıtlı Mekanlar">${sState.savedLocations.map((l) => `<option value="saved:${esc(l.id)}">${esc(l.name)}</option>`).join('')}</optgroup>`
        : '';
      const cityOpts = `<optgroup label="Şehirler">${Solar.TR_CITIES.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</optgroup>`;
      const gpsOpt = `<option value="gps">${sState.cityId === 'gps' ? esc(sState.locationName) : 'GPS Konumu Al'}</option>`;
      citySel.innerHTML = savedOpts + cityOpts + gpsOpt;
      citySel.value = sState.cityId;
    }

    const dateInp = document.getElementById('solarDateInput');
    if (dateInp && document.activeElement !== dateInp) dateInp.value = sState.dateIso;

    const saveDrawer = document.getElementById('solarSaveLocDrawer');
    if (saveDrawer) saveDrawer.style.display = live.saveDrawerOpen ? 'flex' : 'none';

    const savedBar = document.getElementById('solarSavedLocationsBar');
    if (savedBar) {
      if (sState.savedLocations.length === 0) {
        savedBar.style.display = 'none';
        savedBar.innerHTML = '';
      } else {
        savedBar.style.display = 'flex';
        savedBar.innerHTML = sState.savedLocations.map((loc) => {
          const isAct = sState.cityId === `saved:${loc.id}`;
          return `
            <span class="saved-loc-pill ${isAct ? 'active' : ''}">
              <button type="button" class="saved-loc-load" data-load-loc="${esc(loc.id)}">${esc(loc.name)}</button>
              <button type="button" class="saved-loc-del" data-del-loc="${esc(loc.id)}" title="Sil">×</button>
            </span>
          `;
        }).join('');
        savedBar.querySelectorAll('[data-load-loc]').forEach((b) => b.addEventListener('click', () => loadSavedLocation(b.dataset.loadLoc)));
        savedBar.querySelectorAll('[data-del-loc]').forEach((b) => b.addEventListener('click', () => deleteSavedLocation(b.dataset.delLoc)));
      }
    }

    const tIso = todayIso();
    const yIso = addDaysIso(tIso, 1);
    const wIso = addDaysIso(tIso, 7);
    const yr = new Date().getFullYear();
    document.querySelectorAll('[data-solar-date-preset]').forEach((b) => {
      const p = b.dataset.solarDatePreset;
      const target = p === 'today' ? tIso : p === 'tomorrow' ? yIso : p === 'week' ? wIso : p === 'summer' ? `${yr}-06-21` : `${yr}-12-21`;
      b.classList.toggle('active', sState.dateIso === target);
    });

    // Saat & Kaydırıcılar
    const timeStr = Solar.formatMinutes(sState.minute);
    ['solarTimeSlider', 'solarArInlineSlider', 'solarArFsSlider'].forEach((id) => {
      const sl = document.getElementById(id);
      if (sl) sl.value = sState.minute;
    });
    ['solarSelectedTime', 'solarArInlineTime', 'solarArFsTime'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = timeStr;
    });

    const badge = document.getElementById('solarPhaseBadge');
    if (badge) {
      if (obsInfo.active && obsInfo.blockedNow) {
        badge.textContent = 'Engel Gölgesinde';
        badge.className = 'phase-pill phase-blocked';
      } else {
        badge.textContent = pos.phaseLabel;
        badge.className = `phase-pill ${pos.phaseKey === 'GOLDEN' ? 'phase-golden' : pos.phaseKey === 'BLUE' ? 'phase-blue' : ''}`;
      }
    }

    let nextCountdown = '';
    if (obsInfo.active && obsInfo.blockedNow && obsInfo.nextClearMin) {
      nextCountdown = `Engelden çıkışa ${Solar.formatDuration(obsInfo.nextClearMin - sState.minute)}`;
    } else if (obsInfo.active && !obsInfo.blockedNow && obsInfo.nextDropMin) {
      nextCountdown = `Bina gölgesine ${Solar.formatDuration(obsInfo.nextDropMin - sState.minute)}`;
    } else if (sState.dateIso === todayIso()) {
      const mNow = nowMinutes();
      if (summary.sunriseMin && mNow < summary.sunriseMin) nextCountdown = `Doğuşa ${Solar.formatDuration(summary.sunriseMin - mNow)}`;
      else if (summary.goldenStartPM && mNow < summary.goldenStartPM) nextCountdown = `Altın saate ${Solar.formatDuration(summary.goldenStartPM - mNow)}`;
      else if (summary.sunsetMin && mNow < summary.sunsetMin) nextCountdown = `Batışa ${Solar.formatDuration(summary.sunsetMin - mNow)}`;
      else if (summary.blueEndPM && mNow < summary.blueEndPM) nextCountdown = `Karanlığa ${Solar.formatDuration(summary.blueEndPM - mNow)}`;
    }
    const cdEl = document.getElementById('solarNextCountdown');
    if (cdEl) cdEl.textContent = nextCountdown || `Gün ışığı ${Solar.formatDuration(summary.daylightMinutes)}`;

    // Yükseklik Eğrisi & Gün Bandı
    renderElevationChart(pos, summary, obsInfo);
    renderDaylightBand(summary, obsInfo);

    const quickChips = document.getElementById('solarQuickTimeChips');
    if (quickChips) {
      const items = [
        { lbl: `Doğuş ${Solar.formatMinutes(summary.sunriseMin)}`, m: Math.round(summary.sunriseMin || 420) },
        { lbl: `Öğle ${Solar.formatMinutes(summary.noonMin)}`, m: Math.round(summary.noonMin || 720) },
        { lbl: `Altın ${Solar.formatMinutes(summary.goldenStartPM)}`, m: Math.round(summary.goldenStartPM || 1000) },
        { lbl: `Batış ${Solar.formatMinutes(summary.sunsetMin)}`, m: Math.round(summary.sunsetMin || 1060) }
      ];
      quickChips.innerHTML = items.map((it) =>
        `<button type="button" class="micro-btn mono" data-quick-min="${it.m}">${it.lbl}</button>`
      ).join('');
      quickChips.querySelectorAll('[data-quick-min]').forEach((b) => {
        b.addEventListener('click', () => {
          stopPlayDay();
          sState.minute = Number(b.dataset.quickMin);
          if (!isLiveSensorTracking()) aimManualAtSun();
          renderSolarTab();
        });
      });
    }

    const shVal = pos.shadowRatio !== null ? `${(sState.subjectHeight * pos.shadowRatio).toFixed(1)}m → ${pos.shadowCompass}` : '—';
    const rel = winInfo.relation;
    const metricsEl = document.getElementById('solarLiveMetrics');
    if (metricsEl) {
      metricsEl.innerHTML = `
        <div class="metric-cell">
          <span class="metric-label">Azimut / Yön</span>
          <strong class="metric-val mono">${pos.azimuth.toFixed(1)}° ${pos.compass}</strong>
        </div>
        <div class="metric-cell">
          <span class="metric-label">Yükseklik</span>
          <strong class="metric-val mono" style="color:${obsInfo.blockedNow ? 'var(--danger)' : pos.elevation > 0 ? 'var(--accent)' : 'var(--text-muted)'};">${pos.elevation.toFixed(1)}°</strong>
        </div>
        <div class="metric-cell">
          <span class="metric-label">Gölge (${sState.subjectHeight}m)</span>
          <strong class="metric-val mono">${shVal}</strong>
        </div>
        <div class="metric-cell">
          <span class="metric-label">Cepheye Açı · K</span>
          <strong class="metric-val mono">${esc(rel.shortLabel)} · ${pos.estKelvin}</strong>
        </div>
      `;
    }

    const tipEl = document.getElementById('solarSetTip');
    if (tipEl) tipEl.textContent = pos.setTip;

    // 360° Pusula
    const compassBtn = document.getElementById('solarCompassLockBtn');
    if (compassBtn) {
      compassBtn.classList.toggle('active', live.compassEnabled);
      compassBtn.textContent = live.compassEnabled ? `Pusula ${live.compassHeading}°` : 'Canlı Pusula';
    }
    const compassWrap = document.getElementById('solarCompassWrap');
    if (compassWrap) {
      compassWrap.innerHTML = buildCompassSVG(pos, summary, winInfo, obsInfo);
      bindDialClickEvents();
    }

    // Gün Işığı Takvimi
    const tlEl = document.getElementById('solarTimelineGrid');
    if (tlEl) {
      tlEl.innerHTML = `
        <button class="milestone-cell" data-jump-min="${Math.round(summary.blueStartAM || 0)}"><span class="milestone-k">Mavi (Sabah)</span><strong class="milestone-v mono">${Solar.formatMinutes(summary.blueStartAM)}</strong><span class="milestone-sub mono">→ ${Solar.formatMinutes(summary.sunriseMin)}</span></button>
        <button class="milestone-cell is-gold" data-jump-min="${Math.round(summary.sunriseMin || 0)}"><span class="milestone-k">Gündoğumu</span><strong class="milestone-v mono">${Solar.formatMinutes(summary.sunriseMin)}</strong><span class="milestone-sub mono">${summary.sunriseAzimuth !== null ? `${Math.round(summary.sunriseAzimuth)}° ${summary.sunriseCompass}` : '—'}</span></button>
        <button class="milestone-cell" data-jump-min="${Math.round(summary.goldenEndAM || 0)}"><span class="milestone-k">Altın Bitiş</span><strong class="milestone-v mono">${Solar.formatMinutes(summary.goldenEndAM)}</strong><span class="milestone-sub mono">+6° açı</span></button>
        <button class="milestone-cell" data-jump-min="${Math.round(summary.noonMin || 720)}"><span class="milestone-k">Tepe</span><strong class="milestone-v mono">${Solar.formatMinutes(summary.noonMin)}</strong><span class="milestone-sub mono">Max ${summary.noonElevation}°</span></button>
        <button class="milestone-cell is-gold" data-jump-min="${Math.round(summary.goldenStartPM || 0)}"><span class="milestone-k">Altın (Akşam)</span><strong class="milestone-v mono">${Solar.formatMinutes(summary.goldenStartPM)}</strong><span class="milestone-sub mono">→ ${Solar.formatMinutes(summary.sunsetMin)}</span></button>
        <button class="milestone-cell is-set" data-jump-min="${Math.round(summary.sunsetMin || 0)}"><span class="milestone-k">Günbatımı</span><strong class="milestone-v mono">${Solar.formatMinutes(summary.sunsetMin)}</strong><span class="milestone-sub mono">${summary.sunsetAzimuth !== null ? `${Math.round(summary.sunsetAzimuth)}° ${summary.sunsetCompass}` : '—'}</span></button>
        <button class="milestone-cell" data-jump-min="${Math.round(summary.blueEndPM || 0)}"><span class="milestone-k">Mavi Sonu</span><strong class="milestone-v mono">${Solar.formatMinutes(summary.blueEndPM)}</strong><span class="milestone-sub mono">Karanlık</span></button>
      `;
      tlEl.querySelectorAll('[data-jump-min]').forEach((b) => {
        b.addEventListener('click', () => {
          const m = Number(b.dataset.jumpMin);
          if (m > 0) { stopPlayDay(); sState.minute = m; if (!isLiveSensorTracking()) aimManualAtSun(m); renderSolarTab(); }
        });
      });
    }

    // Cephe / Kamera Ekseni
    const winDirs = [
      { d: 0, l: 'K' }, { d: 45, l: 'KD' }, { d: 90, l: 'D' }, { d: 135, l: 'GD' },
      { d: 180, l: 'G' }, { d: 225, l: 'GB' }, { d: 270, l: 'B' }, { d: 315, l: 'KB' }
    ];
    const winBar = document.getElementById('windowDirButtons');
    if (winBar) {
      winBar.innerHTML = winDirs.map((w) =>
        `<button type="button" class="dir-btn ${Math.round(sState.windowFacing) === w.d ? 'active' : ''}" data-wdir="${w.d}">${w.l} <span class="mono">${w.d}°</span></button>`
      ).join('');
      winBar.querySelectorAll('[data-wdir]').forEach((b) => {
        b.addEventListener('click', () => { sState.windowFacing = Number(b.dataset.wdir); saveSolarState(); renderSolarTab(); });
      });
    }

    const fSlider = document.getElementById('solarFacadeSlider');
    if (fSlider) fSlider.value = Math.round(sState.windowFacing);
    const fInput = document.getElementById('solarFacadeDegInput');
    if (fInput && document.activeElement !== fInput) fInput.value = Math.round(sState.windowFacing);

    const winSumEl = document.getElementById('windowSunSummary');
    if (winSumEl) {
      const relDegTxt = rel.key !== 'BELOW' ? `${rel.relDeg > 0 ? '+' : ''}${rel.relDeg}°` : '—';
      winSumEl.innerHTML = `
        <div class="facade-summary">
          <div>
            <div class="metric-label">${esc(winInfo.facingFull)} (${winInfo.facingDeg}°) Direkt Güneş</div>
            <div class="mono" style="font-size:14.5px; font-weight:700; margin-top:2px; color:${winInfo.hasDirectSun ? 'var(--accent)' : 'var(--text-muted)'};">
              ${esc(winInfo.rangeText)} ${winInfo.hasDirectSun ? `(${Solar.formatDuration(winInfo.durationMin)})` : ''}
            </div>
          </div>
          <div style="text-align:right;">
            <span class="tag ${winInfo.hittingNow ? 'tag-caution' : 'tag-safe'} mono">${winInfo.hittingNow ? 'Direkt Güneş' : 'Gölgede'}</span>
            <div class="mono" style="font-size:11px; color:var(--text-muted); margin-top:4px;">${esc(rel.label)} (${relDegTxt})</div>
          </div>
        </div>
      `;
    }

    renderObstaclePanel(obsInfo, pos);
    renderHourlyTable(year, month, day);
    updateArControlsUI();
    updatePlayBtnUI();
    renderCloudTimerCard();
    renderCloudWeatherPanel();
    if (live.subtab === 'camera') { startArLoop(); drawArFrame(); }
  }

  function renderObstaclePanel(obsInfo, pos) {
    const toggleBtn = document.getElementById('solarObstacleToggleBtn');
    const bodyEl = document.getElementById('solarObstacleBody');
    const summaryEl = document.getElementById('solarObstacleSummary');

    if (toggleBtn) {
      toggleBtn.classList.toggle('active', sState.obstacleEnabled);
      toggleBtn.textContent = sState.obstacleEnabled ? 'Aktif' : 'Kapalı';
    }
    if (bodyEl) bodyEl.style.display = sState.obstacleEnabled ? 'flex' : 'none';

    const hInp = document.getElementById('solarObsHeightInput');
    const dInp = document.getElementById('solarObsDistInput');
    const aInp = document.getElementById('solarObsAngleInput');
    const azInp = document.getElementById('solarObsAzInput');
    const azValLbl = document.getElementById('solarObsAzReadout');
    const sectorControls = document.getElementById('solarObsSectorWrap');

    if (hInp && document.activeElement !== hInp) hInp.value = sState.obstacleHeight;
    if (dInp && document.activeElement !== dInp) dInp.value = sState.obstacleDist;
    if (aInp && document.activeElement !== aInp) aInp.value = sState.obstacleAngle;
    if (azInp) azInp.value = Math.round(sState.obstacleAz);
    if (azValLbl) azValLbl.textContent = `${Math.round(sState.obstacleAz)}° ${Solar.azimuthToCompass(sState.obstacleAz, false)}`;
    if (sectorControls) sectorControls.style.display = sState.obstacleMode === 'sector' ? 'flex' : 'none';

    document.querySelectorAll('[data-obs-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.obsMode === sState.obstacleMode);
    });
    document.querySelectorAll('[data-obs-width]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.obsWidth) === Number(sState.obstacleHalfWidth));
    });

    if (summaryEl) {
      if (!sState.obstacleEnabled) {
        summaryEl.innerHTML = `<div style="font-size:12px; color:var(--text-muted);">Karşı bina, tepe veya dar sokak gölgesini hesaplamak için aktif edin ya da AR kamerayla çatıyı ölçün.</div>`;
      } else {
        const stCls = obsInfo.blockedNow ? 'tag-danger' : obsInfo.nextDropMin ? 'tag-caution' : 'tag-safe';
        const stTxt = obsInfo.blockedNow ? 'GÖLGEDE' : obsInfo.nextDropMin ? `DÜŞÜŞ ${Solar.formatMinutes(obsInfo.nextDropMin)}` : 'ENGEL YOK';
        const winList = obsInfo.blockedWindows.length > 0
          ? `Gölge saatleri: ${obsInfo.blockedWindows.map((w) => `${Solar.formatMinutes(w.startMin)}–${Solar.formatMinutes(w.endMin)}`).join(', ')}`
          : `Açık güneş: ${Solar.formatDuration(obsInfo.directMinutes)}`;
        summaryEl.innerHTML = `
          <div class="callout-box ${obsInfo.blockedNow ? 'is-blocked' : ''}">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
              <span class="mono" style="font-size:11.5px; font-weight:700;">Engel ${sState.obstacleAngle}° ${sState.obstacleMode === 'all' ? '(360° Çevre)' : `(@ ${Math.round(sState.obstacleAz)}° ${Solar.azimuthToCompass(sState.obstacleAz, false)} ±${sState.obstacleHalfWidth}°)`}</span>
              <span class="tag ${stCls} mono">${stTxt}</span>
            </div>
            <div style="font-size:12.5px; color:var(--text); font-weight:600;">${esc(obsInfo.summaryText)}</div>
            <div class="mono" style="font-size:11px; color:var(--text-muted); margin-top:4px;">${esc(winList)} · Seçili saatte güneş ${pos.elevation.toFixed(1)}°</div>
          </div>
        `;
      }
    }
  }

  function renderHourlyTable(year, month, day) {
    const wrap = document.getElementById('solarHourlyTableWrap');
    if (!wrap) return;

    document.querySelectorAll('[data-subj-height]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.subjHeight) === Number(sState.subjectHeight));
    });

    const rows = Solar.getHourlySchedule(year, month, day, sState.lat, sState.lng, sState.tz, {
      facingDeg: sState.windowFacing,
      subjectHeight: sState.subjectHeight,
      obstacleAngleDeg: sState.obstacleEnabled ? sState.obstacleAngle : 0,
      obstacleMode: sState.obstacleMode,
      obstacleAzDeg: sState.obstacleAz,
      obstacleHalfWidthDeg: sState.obstacleHalfWidth
    });

    const activeHour = Math.round(sState.minute / 60);

    wrap.innerHTML = `
      <table class="hourly-table mono">
        <thead>
          <tr>
            <th>Saat</th>
            <th>Azimut</th>
            <th>Yüks.</th>
            <th>Gölge (${sState.subjectHeight}m)</th>
            <th>Cephe (${Math.round(sState.windowFacing)}°)</th>
            <th>Faz</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => {
            const isSel = r.hour === activeHour;
            const shTxt = r.shadowMeters !== null ? `${r.shadowMeters.toFixed(1)}m ${r.shadowCompass}` : '—';
            const fazCls = r.blockedByObstacle ? 'st-blocked' : r.phaseKey === 'GOLDEN' ? 'st-golden' : r.phaseKey === 'BLUE' ? 'st-blue' : '';
            const fazTxt = r.blockedByObstacle ? 'Bina Gölgesi' : r.phaseLabel;
            return `
              <tr class="hourly-row ${isSel ? 'active' : ''} ${r.blockedByObstacle ? 'is-blocked' : ''}" data-hour-jump="${r.minute}">
                <td class="col-time">${r.timeText}</td>
                <td>${r.azimuth.toFixed(0)}° ${r.compass}</td>
                <td>${r.elevation.toFixed(1)}°</td>
                <td>${shTxt}</td>
                <td class="${r.relation.directIntoFacade ? 'col-direct' : ''}">${esc(r.relation.shortLabel)}</td>
                <td><span class="phase-dot ${fazCls}"></span>${esc(fazTxt)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-hour-jump]').forEach((tr) => {
      tr.addEventListener('click', () => {
        stopPlayDay();
        sState.minute = Number(tr.dataset.hourJump);
        if (!isLiveSensorTracking()) aimManualAtSun();
        renderSolarTab();
      });
    });
  }

  function buildSolarReport() {
    ensureDayCache();
    const { year, month, day } = parseIsoDate(sState.dateIso);
    const summary = live.cachedSummary;
    const winInfo = Solar.getWindowSunWindow(year, month, day, sState.lat, sState.lng, sState.tz, sState.windowFacing, sState.minute);
    const obsInfo = getCurrentObstruction();
    const rows = Solar.getHourlySchedule(year, month, day, sState.lat, sState.lng, sState.tz, {
      facingDeg: sState.windowFacing,
      subjectHeight: sState.subjectHeight,
      obstacleAngleDeg: sState.obstacleEnabled ? sState.obstacleAngle : 0,
      obstacleMode: sState.obstacleMode,
      obstacleAzDeg: sState.obstacleAz,
      obstacleHalfWidthDeg: sState.obstacleHalfWidth
    });

    const lines = [
      `GÜNEŞYOLU — GÜNEŞ & DOĞAL IŞIK PLANI`,
      `Konum: ${sState.locationName} (${sState.lat.toFixed(4)}, ${sState.lng.toFixed(4)})`,
      `Tarih: ${sState.dateIso}`,
      `────────────────────────────────`,
      `Sabah Mavi Saat: ${Solar.formatMinutes(summary.blueStartAM)} – ${Solar.formatMinutes(summary.sunriseMin)}`,
      `Gündoğumu: ${Solar.formatMinutes(summary.sunriseMin)} (${summary.sunriseAzimuth}° ${summary.sunriseCompass})`,
      `Sabah Altın Bitiş: ${Solar.formatMinutes(summary.goldenEndAM)}`,
      `Tepe Güneşi: ${Solar.formatMinutes(summary.noonMin)} (Max ${summary.noonElevation}°)`,
      `Akşam Altın Saat: ${Solar.formatMinutes(summary.goldenStartPM)} – ${Solar.formatMinutes(summary.sunsetMin)}`,
      `Günbatımı: ${Solar.formatMinutes(summary.sunsetMin)} (${summary.sunsetAzimuth}° ${summary.sunsetCompass})`,
      `Akşam Mavi Sonu: ${Solar.formatMinutes(summary.blueEndPM)}`,
      `Toplam Gün Işığı: ${Solar.formatDuration(summary.daylightMinutes)}`,
      ``,
      `CEPHE / PENCERE (${winInfo.facingFull} ${winInfo.facingDeg}°):`,
      `• Direkt Güneş: ${winInfo.rangeText}${winInfo.hasDirectSun ? ` (${Solar.formatDuration(winInfo.durationMin)})` : ''}`
    ];

    if (obsInfo.active) {
      lines.push(``);
      lines.push(`BİNA / ENGEL GÖLGE HESABI (${sState.obstacleAngle}°):`);
      lines.push(`• ${obsInfo.summaryText}`);
    }

    lines.push(``);
    lines.push(`SAATLİK ÖZET (Gölge ${sState.subjectHeight}m):`);
    rows.forEach((r) => {
      if (r.elevation >= -2) {
        const sh = r.shadowMeters !== null ? `${r.shadowMeters.toFixed(1)}m ${r.shadowCompass}` : '—';
        lines.push(`${r.timeText} | ${String(Math.round(r.azimuth)).padStart(3, ' ')}° ${r.compass.padEnd(2, ' ')} | Yüks ${r.elevation.toFixed(0).padStart(2, ' ')}° | Gölge ${sh} | ${r.blockedByObstacle ? 'ENGEL GÖLGESİ' : r.relation.shortLabel}`);
      }
    });

    if (live.weather) {
      const lq = live.weather.lightQuality;
      lines.push(``);
      lines.push(`CANLI BULUT, IŞINIM & RÜZGAR (${live.weather.modelTime || live.weather.fetchedAt}):`);
      lines.push(`• Işık Karakteri: ${lq ? lq.label : '—'} | DNI: ${live.weather.dni} W/m² · Difüze: ${live.weather.diffuse} W/m² (%${lq ? lq.directPct : 0} direkt)`);
      lines.push(`• Bulut: %${live.weather.cloudTotal} (Alçak: %${live.weather.cloudLow}) | 850hPa: ${live.weather.windSpeedKmh} km/s → ${live.weather.driftToCompass}`);
    }
    return lines.join('\n');
  }

  // ==================== OLAY BAĞLANTILARI ====================
  function bindArCanvasDrag() {
    const canvas = document.getElementById('solarArCanvas');
    if (!canvas) return;
    const onDown = (x, y) => {
      live.dragging = true;
      live.dragStartX = x;
      live.dragStartY = y;
      live.dragStartAz = live.manualAz;
      live.dragStartEl = live.manualEl;
      live.dragStartOffset = live.headingOffsetDeg;
    };
    const onMove = (x, y) => {
      if (!live.dragging) return;
      const dx = x - live.dragStartX;
      const dy = y - live.dragStartY;
      if (live.sensorActive && live.sensorReceived) {
        live.headingOffsetDeg = live.dragStartOffset - dx * 0.25;
        reapplyHeadingOffset();
      } else {
        live.manualAz = Solar.normalizeDeg(live.dragStartAz - dx * 0.35);
        live.manualEl = Math.max(-15, Math.min(82, live.dragStartEl + dy * 0.28));
      }
      drawArFrame();
    };
    const onUp = () => { live.dragging = false; };
    canvas.addEventListener('pointerdown', (e) => {
      if (live.needsSensorTap && !live.sensorReceived) {
        enableSensorOnGesture();
      }
      onDown(e.clientX, e.clientY);
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener('pointermove', (e) => { if (live.dragging) { e.preventDefault(); onMove(e.clientX, e.clientY); } });
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
  }

  function bindAllEvents() {
    // Tema geçişi
    const themeLabels = { studio: 'Stüdyo teması', light: 'Açık tema (Gün ışığı)', night: 'Gece kırmızı set modu' };
    document.querySelectorAll('.theme-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTheme(btn.dataset.theme);
        toast(themeLabels[btn.dataset.theme] || 'Tema güncellendi');
      });
    });
    document.getElementById('mobileThemeBtn')?.addEventListener('click', () => {
      const order = ['studio', 'light', 'night'];
      const next = order[(order.indexOf(sState.theme) + 1) % order.length];
      setTheme(next);
      toast(themeLabels[next]);
    });

    // Görünüm sekmeleri (Desktop + Mobil Alt Menü)
    document.querySelectorAll('[data-solar-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => setSolarSubtab(btn.dataset.solarSubtab));
    });

    // AR Kamera kontrolleri
    document.getElementById('solarArCameraBtn')?.addEventListener('click', () => startLiveCamera({ auto: false }));
    document.getElementById('solarArSensorBtn')?.addEventListener('click', enableSensorOnGesture);
    document.getElementById('solarArGpsBtn')?.addEventListener('click', () => requestGPS({ silent: false }));
    document.getElementById('solarArCalibrateBtn')?.addEventListener('click', calibrateToRealSun);
    document.getElementById('solarArCaptureRoofBtn')?.addEventListener('click', captureRoofFromArCrosshair);
    document.getElementById('solarArFullscreenBtn')?.addEventListener('click', () => toggleArFullscreen());
    document.getElementById('solarArToCompassBtn')?.addEventListener('click', () => {
      toggleArFullscreen(false);
      setSolarSubtab('compass');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && live.fullscreen) toggleArFullscreen(false);
    });
    document.getElementById('solarArAimSunBtn')?.addEventListener('click', aimOrGuideToSun);
    document.getElementById('solarObsMeasureArBtn')?.addEventListener('click', () => {
      setSolarSubtab('camera');
      toast('Nişangahı bina çatısına tutup "Çatı Açısı Ölç" butonuna dokunun');
    });

    // Zaman kontrolleri
    const onTimeSlide = (val) => { stopPlayDay(); sState.minute = Number(val); renderSolarTab(); };
    document.getElementById('solarPlayDayBtn')?.addEventListener('click', togglePlayDay);
    document.querySelectorAll('[data-solar-shift]').forEach((b) => {
      b.addEventListener('click', () => {
        stopPlayDay();
        sState.minute = Math.max(240, Math.min(1320, sState.minute + Number(b.dataset.solarShift || 0)));
        if (!isLiveSensorTracking()) aimManualAtSun();
        renderSolarTab();
      });
    });
    ['solarTimeSlider', 'solarArInlineSlider', 'solarArFsSlider'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', (e) => onTimeSlide(e.target.value));
    });

    const resetNow = () => {
      stopPlayDay();
      sState.dateIso = todayIso();
      sState.minute = nowMinutes();
      if (!isLiveSensorTracking()) aimManualAtSun();
      renderSolarTab();
      toast('Şu anki saate dönüldü');
    };
    document.getElementById('solarNowBtn')?.addEventListener('click', resetNow);
    document.getElementById('solarArFsNowBtn')?.addEventListener('click', resetNow);

    // Hızlı tarih düğmeleri
    document.querySelectorAll('[data-solar-date-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = b.dataset.solarDatePreset;
        const yr = new Date().getFullYear();
        const t = todayIso();
        if (p === 'today') sState.dateIso = t;
        else if (p === 'tomorrow') sState.dateIso = addDaysIso(t, 1);
        else if (p === 'week') sState.dateIso = addDaysIso(t, 7);
        else if (p === 'summer') sState.dateIso = `${yr}-06-21`;
        else if (p === 'winter') sState.dateIso = `${yr}-12-21`;
        aimManualAtSun();
        renderSolarTab();
      });
    });

    // Konum & Kayıtlı mekanlar
    document.getElementById('solarCitySelect')?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'gps') { requestGPS(); return; }
      if (val.startsWith('saved:')) { loadSavedLocation(val.slice(6)); return; }
      const c = Solar.TR_CITIES.find((x) => x.id === val);
      if (c) {
        sState.cityId = c.id;
        sState.locationSource = 'city';
        sState.locationName = c.name;
        sState.lat = c.lat;
        sState.lng = c.lng;
        sState.tz = c.tz;
        live.weather = null;
        saveSolarState();
        if (!live.sensorActive || !live.sensorReceived) aimManualAtSun();
        renderSolarTab();
      }
    });
    document.getElementById('solarGpsBtn')?.addEventListener('click', () => requestGPS({ silent: false }));

    const saveLocInp = document.getElementById('solarSaveLocNameInput');
    document.getElementById('solarSaveLocToggleBtn')?.addEventListener('click', () => {
      live.saveDrawerOpen = !live.saveDrawerOpen;
      renderSolarTab();
      if (live.saveDrawerOpen && saveLocInp) {
        saveLocInp.value = sState.cityId === 'gps' ? '' : sState.locationName;
        saveLocInp.focus();
      }
    });
    const doSaveLoc = () => {
      if (saveLocInp && saveLocInp.value.trim()) {
        saveCurrentLocationPreset(saveLocInp.value);
        saveLocInp.value = '';
      }
    };
    document.getElementById('solarSaveLocConfirmBtn')?.addEventListener('click', doSaveLoc);
    saveLocInp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSaveLoc(); } });

    document.getElementById('solarDateInput')?.addEventListener('change', (e) => {
      if (e.target.value) { sState.dateIso = e.target.value; aimManualAtSun(); renderSolarTab(); }
    });

    // Cephe açısı
    document.getElementById('solarFacadeSlider')?.addEventListener('input', (e) => {
      sState.windowFacing = Solar.normalizeDeg(Number(e.target.value));
      saveSolarState();
      renderSolarTab();
    });
    document.getElementById('solarFacadeDegInput')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      if (!Number.isNaN(v)) { sState.windowFacing = Solar.normalizeDeg(v); saveSolarState(); renderSolarTab(); }
    });
    document.getElementById('solarFacadeCaptureBtn')?.addEventListener('click', captureFacadeFromCompass);

    // Bina / Engel Gölgesi
    document.getElementById('solarObstacleToggleBtn')?.addEventListener('click', () => {
      sState.obstacleEnabled = !sState.obstacleEnabled;
      saveSolarState();
      renderSolarTab();
    });
    const hInp = document.getElementById('solarObsHeightInput');
    const dInp = document.getElementById('solarObsDistInput');
    const syncAngleFromHD = () => {
      sState.obstacleEnabled = true;
      sState.obstacleHeight = Math.max(0.5, Number(hInp?.value) || 0.5);
      sState.obstacleDist = Math.max(1, Number(dInp?.value) || 1);
      sState.obstacleAngle = Solar.calcObstructionAngle(sState.obstacleHeight, sState.obstacleDist);
      saveSolarState();
      renderSolarTab();
    };
    hInp?.addEventListener('input', syncAngleFromHD);
    dInp?.addEventListener('input', syncAngleFromHD);
    document.getElementById('solarObsAngleInput')?.addEventListener('input', (e) => {
      const ang = Math.max(0, Math.min(85, Number(e.target.value) || 0));
      sState.obstacleEnabled = ang > 0;
      sState.obstacleAngle = Math.round(ang * 10) / 10;
      sState.obstacleHeight = Math.round(sState.obstacleDist * Math.tan(ang * DEG) * 10) / 10;
      saveSolarState();
      renderSolarTab();
    });
    document.getElementById('solarObsAzInput')?.addEventListener('input', (e) => {
      sState.obstacleAz = Solar.normalizeDeg(Number(e.target.value));
      saveSolarState();
      renderSolarTab();
    });
    document.getElementById('solarObsAlignSunBtn')?.addEventListener('click', () => {
      const { year, month, day } = parseIsoDate(sState.dateIso);
      const curPos = Solar.getSolarPosition(year, month, day, sState.minute, sState.lat, sState.lng, sState.tz);
      sState.obstacleAz = Math.round(curPos.azimuth);
      saveSolarState();
      renderSolarTab();
    });
    document.querySelectorAll('[data-obs-mode]').forEach((b) => {
      b.addEventListener('click', () => { sState.obstacleMode = b.dataset.obsMode; saveSolarState(); renderSolarTab(); });
    });
    document.querySelectorAll('[data-obs-width]').forEach((b) => {
      b.addEventListener('click', () => { sState.obstacleHalfWidth = Number(b.dataset.obsWidth) || 45; saveSolarState(); renderSolarTab(); });
    });

    // Özne yüksekliği
    document.querySelectorAll('[data-subj-height]').forEach((b) => {
      b.addEventListener('click', () => { sState.subjectHeight = Number(b.dataset.subjHeight) || 1.8; saveSolarState(); renderSolarTab(); });
    });

    // Pusula & Hava
    document.getElementById('solarCompassLockBtn')?.addEventListener('click', toggle2DCompass);
    document.getElementById('solarRefreshWeatherBtn')?.addEventListener('click', () => fetchLiveCloudData(false));

    // Kurulum & Paylaşım butonları
    document.getElementById('installAppTopBtn')?.addEventListener('click', triggerInstallApp);
    document.getElementById('installAppArBtn')?.addEventListener('click', triggerInstallApp);
    document.getElementById('shareAppBtn')?.addEventListener('click', shareAppLink);
    document.getElementById('installGuideShareBtn')?.addEventListener('click', shareAppLink);
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      live.deferredInstallPrompt = e;
      updateInstallUI();
    });
    window.addEventListener('appinstalled', () => {
      live.deferredInstallPrompt = null;
      live.isInstalled = true;
      updateInstallUI();
      toast('GüneşYolu uygulama olarak yüklendi');
    });

    // Rapor modalı
    document.getElementById('exportSolarReportBtn')?.addEventListener('click', () => {
      openReportModal('Güneş & Doğal Işık Planı', buildSolarReport());
    });
    document.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', () => document.getElementById(b.dataset.closeModal)?.classList.remove('open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => { if (e.target === bg) bg.classList.remove('open'); });
    });
    document.getElementById('shareWhatsappBtn')?.addEventListener('click', () => {
      const text = document.getElementById('reportPreviewText')?.textContent?.trim();
      if (text) window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    });
    document.getElementById('copyReportBtn')?.addEventListener('click', async () => {
      const text = document.getElementById('reportPreviewText')?.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        toast('Rapor panoya kopyalandı');
      } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        toast('Rapor panoya kopyalandı');
      }
    });
    document.getElementById('printReportBtn')?.addEventListener('click', () => {
      document.body.classList.add('printing-report');
      const cleanup = () => document.body.classList.remove('printing-report');
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
      setTimeout(cleanup, 1500);
    });

    bindArCanvasDrag();
  }

  document.addEventListener('DOMContentLoaded', () => {
    setTheme(sState.theme);
    aimManualAtSun();
    bindAllEvents();
    updateInstallUI();
    toggleArFullscreen(true);
    setSolarSubtab(live.subtab);
    renderSolarTab();

    // Telefon kilitlenip tekrar açıldığında Canlı AR kamerasını ve pusulayı anında yenile
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && live.subtab === 'camera' && !live.userClosedCamera) {
        const tracks = live.cameraStream ? live.cameraStream.getVideoTracks() : [];
        const streamDead = !live.cameraActive || tracks.length === 0 || tracks.every((t) => t.readyState !== 'live');
        if (streamDead) {
          live.cameraActive = false;
          startLiveCamera({ auto: true });
        } else {
          startOrientationSensors({ userGesture: false });
        }
        startArLoop();
      }
    });

    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js?v=35').then((reg) => reg.update()).catch(() => {});
    }
  });
})();
