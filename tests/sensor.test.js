const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const solarSrc = fs.readFileSync(path.join(rootDir, 'js/solar.js'), 'utf8');
const uiSrc = fs.readFileSync(path.join(rootDir, 'js/solar-ui.js'), 'utf8');

function createMockEnv(opts = {}) {
  const listeners = { window: {}, document: {} };
  const elements = new Map();
  const timers = [];
  const drawnTexts = [];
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
        fillText(t) { drawnTexts.push(String(t)); },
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
      this._mat = null;
      this._handlers = {};
      absSensorInstance = this;
    }
    addEventListener(ev, fn) {
      if (!this._handlers[ev]) this._handlers[ev] = [];
      this._handlers[ev].push(fn);
    }
    start() { this.started = true; }
    stop() { this.started = false; }
    populateMatrix(buf) {
      for (let i = 0; i < 16; i++) buf[i] = this._mat[i];
    }
    emitMatrix(mat) {
      this.quaternion = [0, 0, 0, 1];
      this._mat = mat;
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

  // Trigger DOMContentLoaded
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
      if (windowObj._lastRaf) windowObj._lastRaf();
      return [...drawnTexts];
    }
  };
}

// Column-major 4x4 matrix from device ENU right/up/out-of-screen vectors
function colMat(r, u, zOut) {
  return [
    r[0], r[1], r[2], 0,
    u[0], u[1], u[2], 0,
    zOut[0], zOut[1], zOut[2], 0,
    0, 0, 0, 1
  ];
}

async function runTests() {
  console.log('AR pusula, 3D yönelim matrisi ve platform izin testleri başlatılıyor...');

  // 1. Android Samsung + AbsoluteOrientationSensor (even when requestPermission exists & rejects without gesture!)
  {
    const env = createMockEnv({ hasAbsoluteSensor: true, hasRequestPermission: true });
    const sensor = env.getAbsSensor();
    assert.ok(sensor && sensor.started, 'Android cihazda AbsoluteOrientationSensor dokunuşsuz başlamalı');

    // Pose A: Upright portrait facing East (90°), tilted up +30°
    // Forward f = (cos30, 0, sin30) => zOut = -f = (-cos30, 0, -sin30)
    // Right r = (0, -1, 0) (South)
    // Up u = (-sin30, 0, cos30)
    const c30 = Math.cos(Math.PI / 6), s30 = Math.sin(Math.PI / 6);
    sensor.emitMatrix(colMat([0, -1, 0], [-s30, 0, c30], [-c30, 0, -s30]));
    env.flushTimers();
    env.drawFrame();

    const aimTxt = env.getEl('solarArAimReadout').textContent;
    assert.ok(aimTxt.startsWith('PUSULA · 90° D (30°)'), `Doğu +30° okunmalı, gelen: ${aimTxt}`);
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'none', 'Android sensör akarken Pusula İzni gizli olmalı');
    assert.strictEqual(env.getEl('solarArAimSunBtn').textContent, 'Güneşi Bul', 'Canlı pusulada buton Güneşi Bul olmalı');

    // Pose B: Lying flat face-up on desk (top pointing North) => rear camera looks straight down (-90°)
    sensor.emitMatrix(colMat([1, 0, 0], [0, 1, 0], [0, 0, 1]));
    const flatLabels = env.drawFrame();
    const flatTxt = env.getEl('solarArAimReadout').textContent;
    assert.ok(flatTxt.includes('(-90°)'), `Masa düz yatışta bakış -90° olmalı, gelen: ${flatTxt}`);
    // Verify Sun Finder guide pill prompts lifting phone (or horizon-below if night)
    const hasGuide = flatLabels.some((t) => t.includes('TELEFONU KALDIR') || t.includes('UFUK ALTI'));
    assert.ok(hasGuide, `Masa bakışında yönlendirme etiketi çizilmeli, çizilenler: ${flatLabels.join(' | ')}`);
    console.log('✅ Senaryo 1 (Android AbsoluteOrientationSensor + 3D ENU matris + masa yönlendirmesi) geçti:', aimTxt);
  }

  // 2. Android browser WITHOUT AbsoluteOrientationSensor (deviceorientationabsolute + requestPermission present!)
  {
    const env = createMockEnv({ hasAbsoluteSensor: false, hasRequestPermission: true });
    // Upright facing South (alpha=180), tilted up +30° (beta=120), gamma=0
    env.window.dispatchWindowEvent('deviceorientationabsolute', { alpha: 180, beta: 120, gamma: 0, absolute: true });
    // Follow-up relative event with bogus alpha=10 must NOT overwrite absolute north!
    env.window.dispatchWindowEvent('deviceorientation', { alpha: 10, beta: 90, gamma: 0, absolute: false });
    env.flushTimers();
    env.drawFrame();

    const aimTxt = env.getEl('solarArAimReadout').textContent;
    assert.ok(aimTxt.startsWith('PUSULA · 180° G (30°)'), `Güney +30° okunmalı, gelen: ${aimTxt}`);
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'none', 'deviceorientationabsolute geldiğinde Pusula İzni gizli kalmalı');
    console.log('✅ Senaryo 2 (Android deviceorientationabsolute + göreceli koruma) geçti:', aimTxt);
  }

  // 3. True iOS Safari: no events before tap -> shows Pusula İzni after grace timeout -> canvas tap unlocks!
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
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'inline-flex', 'iOS dokunuş öncesinde Pusula İzni görünmeli');

    // User taps anywhere on AR canvas -> grants permission
    allowGrant = true;
    env.getEl('solarArCanvas').dispatch('pointerdown', { clientX: 195, clientY: 400, pointerId: 1 });
    await new Promise((r) => setTimeout(r, 10));
    env.window.dispatchWindowEvent('deviceorientation', { alpha: 0, beta: 90, gamma: 0, webkitCompassHeading: 210 });
    env.drawFrame();

    const iosAim = env.getEl('solarArAimReadout').textContent;
    assert.ok(iosAim.startsWith('PUSULA · 210° GB (0°)'), `iOS webkitCompassHeading 210° GB olmalı, gelen: ${iosAim}`);
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'none', 'iOS izin sonrası Pusula İzni gizlenmeli');
    console.log('✅ Senaryo 3 (iOS Safari dokunuşla kilit açma + webkitCompassHeading) geçti:', iosAim);
  }

  // 4. Desktop browser (no sensors, no touch) -> never shows Pusula İzni!
  {
    const env = createMockEnv({
      hasAbsoluteSensor: false,
      hasRequestPermission: true,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/136.0.0.0 Safari/537.36',
      platform: 'Win32',
      maxTouchPoints: 0
    });
    env.flushTimers();
    env.drawFrame();
    assert.strictEqual(env.getEl('solarArSensorBtn').style.display, 'none', 'Masaüstünde Pusula İzni asla görünmemeli');
    assert.ok(env.getEl('solarArAimReadout').textContent.startsWith('MANUEL ·'), 'Masaüstünde MANUEL modu görünmeli');
    console.log('✅ Senaryo 4 (Masaüstü tarayıcı temiz manuel mod) geçti.');
  }

  // 5. Relative-only gyro phone -> labels JİRO · Hizala
  {
    const env = createMockEnv({ hasAbsoluteSensor: false, hasRequestPermission: false });
    env.window.dispatchWindowEvent('deviceorientation', { alpha: 90, beta: 90, gamma: 0, absolute: false });
    env.drawFrame();
    const relTxt = env.getEl('solarArAimReadout').textContent;
    assert.ok(relTxt.startsWith('JİRO ·') && relTxt.includes('Hizala'), `Yalnızca göreceli sensörde JİRO etiketi görünmeli, gelen: ${relTxt}`);
    console.log('✅ Senaryo 5 (Yalnızca jiroskop cihaz uyarısı) geçti:', relTxt);
  }

  console.log('✅ Tüm 5 gerçek cihaz AR pusula ve yönelim testi başarıyla geçti!');
}

runTests().catch((err) => {
  console.error('❌ Test başarısız:', err);
  process.exit(1);
});
