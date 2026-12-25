const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const solarSrc = fs.readFileSync(path.join(rootDir, 'js/solar.js'), 'utf8');
const uiSrc = fs.readFileSync(path.join(rootDir, 'js/solar-ui.js'), 'utf8');

const DEG = Math.PI / 180;

// Resmi W3C Orientation Sensor §7.3 Euler -> Quaternion dönüşümü [x, y, z, w]
function w3cEulerToQuat(alphaDeg, betaDeg, gammaDeg) {
  const cZ = Math.cos(0.5 * alphaDeg * DEG), sZ = Math.sin(0.5 * alphaDeg * DEG);
  const cX = Math.cos(0.5 * betaDeg * DEG), sX = Math.sin(0.5 * betaDeg * DEG);
  const cY = Math.cos(0.5 * gammaDeg * DEG), sY = Math.sin(0.5 * gammaDeg * DEG);
  return [
    sX * cY * cZ - cX * sY * sZ,
    cX * sY * cZ + sX * cY * sZ,
    cX * cY * sZ + sX * sY * cZ,
    cX * cY * cZ - sX * sY * sZ
  ];
}

function createMockEnv(opts = {}) {
  const listeners = { window: {}, document: {} };
  const elements = new Map();
  const timers = [];
  const drawnTexts = [];
  const drawnPills = [];
  let nextTimerId = 1;

  function makeEl(id) {
    const classSet = new Set();
    const elListeners = {};
    return {
      id,
      style: {},
      textContent: '',
      innerHTML: '',
      value: '',
      dataset: {},
      width: 390,
      height: 844,
      classList: {
        add: (...c) => c.forEach((x) => classSet.add(x)),
        remove: (...c) => c.forEach((x) => classSet.delete(x)),
        toggle: (c, force) => {
          if (force === undefined) {
            if (classSet.has(c)) classSet.delete(c);
            else classSet.add(c);
          } else if (force) classSet.add(c);
          else classSet.delete(c);
        },
        contains: (c) => classSet.has(c)
      },
      addEventListener: (ev, fn) => {
        if (!elListeners[ev]) elListeners[ev] = [];
        elListeners[ev].push(fn);
      },
      dispatch: (ev, payload = {}) => {
        (elListeners[ev] || []).forEach((fn) => fn({ preventDefault() {}, ...payload }));
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ width: 390, height: 844, left: 0, top: 0 }),
      getContext: () => ({
        save() {}, restore() {}, scale() {}, clearRect() {}, fillRect() {},
        beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
        closePath() {}, roundRect() {}, setLineDash() {}, translate() {}, rotate() {},
        fillText(t, x, y) {
          drawnTexts.push(String(t));
          drawnPills.push({ text: String(t), x, y });
        },
        measureText: (t) => ({ width: String(t).length * 6 }),
        createLinearGradient: () => ({ addColorStop() {} })
      }),
      play: () => Promise.resolve(),
      setPointerCapture() {}
    };
  }

  function getEl(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  }

  const storage = new Map();
  const body = makeEl('body');
  const document = {
    body,
    visibilityState: 'visible',
    activeElement: null,
    getElementById: (id) => getEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => {
      if (!listeners.document[ev]) listeners.document[ev] = [];
      listeners.document[ev].push(fn);
    }
  };

  let absSensorInstance = null;
  class MockAbsoluteOrientationSensor {
    constructor(cfg) {
      this.cfg = cfg;
      this.quaternion = null;
      this._handlers = {};
      absSensorInstance = this;
    }
    addEventListener(ev, fn) {
      if (!this._handlers[ev]) this._handlers[ev] = [];
      this._handlers[ev].push(fn);
    }
    start() { this.started = true; }
    stop() { this.started = false; }
    emitQuat(q) {
      this.quaternion = q;
      (this._handlers.reading || []).forEach((fn) => fn());
    }
  }

  const DeviceOrientationEventMock = function () {};
  if (opts.hasRequestPermission) {
    DeviceOrientationEventMock.requestPermission = opts.requestPermissionImpl
      || (() => Promise.reject(new Error('NotAllowedError')));
  }

  const windowObj = {
    document,
    location: { protocol: 'https:', origin: 'https://example.com', pathname: '/app/' },
    navigator: {
      userAgent: opts.userAgent || 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/136.0 Mobile Safari/537.36',
      platform: opts.platform || 'Linux armv8l',
      maxTouchPoints: opts.maxTouchPoints ?? 5,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() {}, readyState: 'live' }], getVideoTracks: () => [{ stop() {}, readyState: 'live' }] })
      },
      geolocation: null,
      permissions: null
    },
    screen: { orientation: { angle: opts.screenAngle || 0 } },
    devicePixelRatio: 2,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    matchMedia: () => ({ matches: false }),
    DeviceOrientationEvent: DeviceOrientationEventMock,
    addEventListener: (ev, fn) => {
      if (!listeners.window[ev]) listeners.window[ev] = [];
      listeners.window[ev].push(fn);
    },
    removeEventListener: (ev, fn) => {
      if (!listeners.window[ev]) return;
      listeners.window[ev] = listeners.window[ev].filter((f) => f !== fn);
    },
    dispatchWindowEvent: (type, props) => {
      const ev = { type, ...props };
      (listeners.window[type] || []).forEach((fn) => fn(ev));
    },
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      timers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: (fn) => { windowObj._lastRaf = fn; return 1; },
    cancelAnimationFrame: () => {},
    Float32Array,
    fetch: opts.fetchImpl || (() => Promise.reject(new Error('offline'))),
    Math, Date, Number, String, Boolean, Array, Object, Set, Map, Promise, JSON, parseInt, parseFloat, isNaN, encodeURIComponent
  };
  if (opts.hasAbsoluteSensor) {
    windowObj.AbsoluteOrientationSensor = MockAbsoluteOrientationSensor;
  }
  windowObj.window = windowObj;
  windowObj.self = windowObj;

  const ctx = vm.createContext(windowObj);
  vm.runInContext(solarSrc, ctx);
  vm.runInContext(uiSrc, ctx);

  (listeners.document.DOMContentLoaded || []).forEach((fn) => fn());

  return {
    window: windowObj,
    getEl,
    getAbsSensor: () => absSensorInstance,
    flushTimers: () => {
      timers.filter((t) => !t.cleared).forEach((t) => { t.cleared = true; t.fn(); });
    },
    drawFrame: () => {
      drawnTexts.length = 0;
      drawnPills.length = 0;
      if (windowObj._lastRaf) windowObj._lastRaf();
      return { texts: [...drawnTexts], pills: [...drawnPills] };
    }
  };
}

async function runTests() {
  console.log('AR pusula, W3C quaternion eksen hizalaması ve platform izin testleri başlatılıyor...');

  // 1. Android Samsung + AbsoluteOrientationSensor: 4 ana yön + dikey/yatay ufuk kontrolü!
  {
    const poses = [
      { label: 'Kuzey 0° (+0°)', a: 0, b: 90, g: 0, expect: 'PUSULA · 0° K (0°)', centerDir: 'K 0°' },
      { label: 'Doğu 90° (+4°)', a: 270, b: 94, g: 0, expect: 'PUSULA · 90° D (4°)', centerDir: 'D 90°' },
      { label: 'Güney 180° (+20°)', a: 180, b: 110, g: 0, expect: 'PUSULA · 180° G (20°)', centerDir: 'G 180°' },
      { label: 'Batı 270° (+0°)', a: 90, b: 90, g: 0, expect: 'PUSULA · 270° B (0°)', centerDir: 'B 270°' }
    ];

    for (const p of poses) {
      const env = createMockEnv({ hasAbsoluteSensor: true, hasRequestPermission: true });
      const sensor = env.getAbsSensor();
      assert.ok(sensor && sensor.started, 'AbsoluteOrientationSensor otomatik başlamalı');
      assert.strictEqual(sensor.cfg.referenceFrame, 'device', 'Tutarlı eksen için referenceFrame device olmalı');

      sensor.emitQuat(w3cEulerToQuat(p.a, p.b, p.g));
      env.flushTimers();
      const { pills } = env.drawFrame();

      const aimTxt = env.getEl('solarArAimReadout').textContent;
      assert.ok(aimTxt.startsWith(p.expect), `${p.label} için beklenen "${p.expect}", gelen "${aimTxt}"`);
      assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'none', 'Android sensör akarken Pusula İzni gizli olmalı');
      assert.strictEqual(env.getEl('solarArAimSunBtn').textContent, 'Güneşi Bul');

      // Ufuk ekseni doğrulaması: bakılan ana yön (K/D/G/B) ekranın yatay ortasında (x ≈ 195), ufuk çizgisinin hafif altında (y > 422) olmalı!
      const dirPill = pills.find((x) => x.text === p.centerDir);
      assert.ok(dirPill, `${p.label} bakışında "${p.centerDir}" ufuk etiketi görünmeli`);
      assert.ok(Math.abs(dirPill.x - 195) < 12, `${p.centerDir} yatay merkezde olmalı (eksen 90° dönük olmamalı!), x=${dirPill.x}`);
      assert.ok(dirPill.y > 422, `${p.centerDir} ufuk çizgisi altında olmalı, y=${dirPill.y}`);
    }

    // Düz masa testi (-90°)
    const envFlat = createMockEnv({ hasAbsoluteSensor: true, hasRequestPermission: true });
    envFlat.getAbsSensor().emitQuat(w3cEulerToQuat(0, 0, 0));
    const { texts: flatLabels } = envFlat.drawFrame();
    assert.ok(envFlat.getEl('solarArAimReadout').textContent.includes('(-90°)'));
    assert.ok(flatLabels.some((t) => t.includes('TELEFONU KALDIR') || t.includes('UFUK ALTI')));
    console.log('✅ Senaryo 1 (Android W3C quaternion 4 yön + yatay ufuk + masa yönlendirmesi) geçti!');
  }

  // 2. Landscape (90° yan tutuş) testi: Doğu 90° bakarken D 90° yine ekran ortasında ve ufuk yatay olmalı!
  {
    const env = createMockEnv({ hasAbsoluteSensor: true, screenAngle: 90 });
    // Telefon 90° sola çevrilip yatay tutulduğunda: alpha=270, beta=0, gamma=-90 => Doğu'ya bakar, üst kenar (-xDev -> screenAngle 90 => +xDev)
    // Daha kesin: normal dikey Doğu (a=270, b=90, g=0) + cihaz Z ekseninde +90° (CCW) döndür
    const qUprightEast = w3cEulerToQuat(270, 90, 0);
    // q_total = qUprightEast * q_z(+90) (screenAngle=90 => device rotated 90° CCW around screen normal +Z)
    const s = Math.SQRT1_2, c = Math.SQRT1_2;
    const [ax, ay, az, aw] = qUprightEast;
    const qLand = [
      aw * 0 + ax * c + ay * s - az * 0,
      aw * 0 - ax * s + ay * c + az * 0,
      aw * s + ax * 0 - ay * 0 + az * c,
      aw * c - ax * 0 - ay * 0 - az * s
    ];
    env.getAbsSensor().emitQuat(qLand);
    const { pills } = env.drawFrame();
    const aimTxt = env.getEl('solarArAimReadout').textContent;
    assert.ok(aimTxt.startsWith('PUSULA · 90° D (0°)'), `Yatay tutuş Doğu 90° olmalı, gelen: ${aimTxt}`);
    const eastPill = pills.find((x) => x.text === 'D 90°');
    assert.ok(eastPill && Math.abs(eastPill.x - 195) < 12 && eastPill.y > 422, 'Yatay tutuşta ufuk yatay ve ortada olmalı');
    console.log('✅ Senaryo 2 (Yatay / Landscape 90° eksen hizalaması) geçti:', aimTxt);
  }

  // 3. Android deviceorientationabsolute fallback + göreceli koruma
  {
    const env = createMockEnv({ hasAbsoluteSensor: false, hasRequestPermission: true });
    env.window.dispatchWindowEvent('deviceorientationabsolute', { alpha: 180, beta: 120, gamma: 0, absolute: true });
    env.window.dispatchWindowEvent('deviceorientation', { alpha: 10, beta: 90, gamma: 0, absolute: false });
    env.flushTimers();
    env.drawFrame();
    const aimTxt = env.getEl('solarArAimReadout').textContent;
    assert.ok(aimTxt.startsWith('PUSULA · 180° G (30°)'), `Güney +30° okunmalı, gelen: ${aimTxt}`);
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'none');
    console.log('✅ Senaryo 3 (Android deviceorientationabsolute + göreceli koruma) geçti:', aimTxt);
  }

  // 4. iOS Safari dokunuşla kilit açma + webkitCompassHeading
  {
    let allowGrant = false;
    const env = createMockEnv({
      hasAbsoluteSensor: false,
      hasRequestPermission: true,
      requestPermissionImpl: () => (allowGrant ? Promise.resolve('granted') : Promise.reject(new Error('NotAllowedError'))),
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5
    });
    env.flushTimers();
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'inline-flex');
    allowGrant = true;
    env.getEl('solarArCanvas').dispatch('pointerdown', { clientX: 195, clientY: 400, pointerId: 1 });
    await new Promise((r) => setTimeout(r, 10));
    env.window.dispatchWindowEvent('deviceorientation', { alpha: 0, beta: 90, gamma: 0, webkitCompassHeading: 210 });
    env.drawFrame();
    assert.ok(env.getEl('solarArAimReadout').textContent.startsWith('PUSULA · 210° GB (0°)'));
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'none');
    console.log('✅ Senaryo 4 (iOS Safari dokunuşla kilit açma + webkitCompassHeading) geçti!');
  }

  // 5. Masaüstü & Göreceli jiroskop
  {
    const envDesk = createMockEnv({
      hasAbsoluteSensor: false,
      hasRequestPermission: true,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/136.0.0.0 Safari/537.36',
      platform: 'Win32',
      maxTouchPoints: 0
    });
    envDesk.flushTimers();
    envDesk.drawFrame();
    assert.strictEqual(envDesk.getEl('solarArSensorBtn').style.display, 'none');
    assert.ok(envDesk.getEl('solarArAimReadout').textContent.startsWith('MANUEL ·'));

    const envRel = createMockEnv({ hasAbsoluteSensor: false, hasRequestPermission: false });
    envRel.window.dispatchWindowEvent('deviceorientation', { alpha: 90, beta: 90, gamma: 0, absolute: false });
    envRel.drawFrame();
    const relTxt = envRel.getEl('solarArAimReadout').textContent;
    assert.ok(relTxt.startsWith('JİRO ·') && relTxt.includes('Hizala'));
    console.log('✅ Senaryo 5 (Masaüstü & yalnızca jiroskop uyarısı) geçti!');
  }

  // 6. Canlı 15dk DNI ışınım + gece ertesi sabah penceresi + ışık karakteri sınıflandırması
  {
    const mockWeatherResp = {
      current: {
        time: '2026-12-25T13:00',
        cloud_cover: 15,
        cloud_cover_low: 10,
        cloud_cover_mid: 5,
        cloud_cover_high: 20,
        wind_speed_10m: 14,
        wind_direction_10m: 180,
        direct_normal_irradiance: 680,
        diffuse_radiation: 110,
        shortwave_radiation: 490
      },
      minutely_15: {
        time: [
          '2026-12-25T13:00', '2026-12-25T13:15', '2026-12-25T13:30', '2026-12-25T13:45',
          '2026-12-25T14:00', '2026-12-25T14:15', '2026-12-25T14:30', '2026-12-25T14:45'
        ],
        direct_normal_irradiance: [680, 640, 520, 310, 120, 480, 590, 610],
        diffuse_radiation: [110, 120, 150, 190, 160, 140, 115, 105],
        shortwave_radiation: [490, 470, 410, 290, 180, 380, 430, 440],
        sunshine_duration: [900, 900, 750, 450, 0, 600, 900, 900]
      },
      hourly: {
        time: [
          '2026-12-25T13:00', '2026-12-25T14:00', '2026-12-25T15:00',
          '2026-12-25T16:00', '2026-12-25T17:00', '2026-12-25T18:00'
        ],
        cloud_cover: [15, 35, 50, 25, 10, 5],
        cloud_cover_low: [10, 30, 45, 20, 5, 0],
        wind_speed_850hPa: [36, 38, 40, 34, 30, 28],
        wind_direction_850hPa: [225, 225, 230, 220, 215, 210],
        direct_normal_irradiance: [680, 420, 280, 190, 40, 0],
        diffuse_radiation: [110, 150, 170, 110, 30, 0]
      }
    };
    const env = createMockEnv({
      fetchImpl: () => Promise.resolve({ ok: true, json: () => Promise.resolve(mockWeatherResp) })
    });
    env.getEl('solarRefreshWeatherBtn').dispatch('click');
    await new Promise((r) => setTimeout(r, 20));
    const html = env.getEl('cloudWeatherBody').innerHTML;
    assert.ok(html.includes('SERT DİREKT GÜNEŞ'), '680 W/m² DNI sert direkt güneş olarak sınıflanmalı');
    assert.ok(html.includes('680 W/m²'), 'Direkt DNI değeri görünmeli');
    assert.ok(html.includes('110 W/m² · %86'), 'Difüze ve direkt oran görünmeli');
    assert.ok(html.includes('13:15') && html.includes('14:45'), '15 dakikalık zaman dilimleri çizilmeli');
    console.log('✅ Senaryo 6 (15dk DNI ışınım, difüze oran ve ışık sertliği sınıflandırması) geçti!');
  }

  console.log('✅ Tüm W3C quaternion, 4-yön yatay ufuk, 15dk DNI ve platform izin testleri başarıyla geçti!');
}

runTests().catch((err) => {
  console.error('❌ Test başarısız:', err);
  process.exit(1);
});
