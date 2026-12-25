// SetAmp — Çevrimdışı Astronomik Güneş Konumu, Bina/Engel Gölge & Cephe Işık Açısı Motoru
// NOAA güneş konumu algoritması (her tarih ve koordinat için < 0.05° doğruluk, sıfır internet gereksinimi)
(function (root) {
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  const TR_CITIES = [
    { id: 'istanbul', name: 'İstanbul', lat: 41.0082, lng: 28.9784, tz: 3 },
    { id: 'istanbul-beykoz', name: 'İstanbul / Beykoz Plato', lat: 41.1325, lng: 29.0942, tz: 3 },
    { id: 'ankara', name: 'Ankara', lat: 39.9334, lng: 32.8597, tz: 3 },
    { id: 'izmir', name: 'İzmir', lat: 38.4237, lng: 27.1428, tz: 3 },
    { id: 'antalya', name: 'Antalya', lat: 36.8969, lng: 30.7133, tz: 3 },
    { id: 'bodrum', name: 'Bodrum / Muğla', lat: 37.0344, lng: 27.4305, tz: 3 },
    { id: 'fethiye', name: 'Fethiye / Göcek', lat: 36.6514, lng: 29.1264, tz: 3 },
    { id: 'marmaris', name: 'Marmaris', lat: 36.8550, lng: 28.2742, tz: 3 },
    { id: 'kapadokya', name: 'Kapadokya / Nevşehir', lat: 38.6431, lng: 34.8289, tz: 3 },
    { id: 'alacati', name: 'Çeşme / Alaçatı', lat: 38.2849, lng: 26.3771, tz: 3 },
    { id: 'ayvalik', name: 'Ayvalık / Balıkesir', lat: 39.3193, lng: 26.6934, tz: 3 },
    { id: 'kas', name: 'Kaş / Kalkan', lat: 36.2018, lng: 29.6377, tz: 3 },
    { id: 'bursa', name: 'Bursa', lat: 40.1885, lng: 29.0610, tz: 3 },
    { id: 'canakkale', name: 'Çanakkale', lat: 40.1553, lng: 26.4142, tz: 3 },
    { id: 'adana', name: 'Adana', lat: 37.0000, lng: 35.3213, tz: 3 },
    { id: 'mersin', name: 'Mersin', lat: 36.8121, lng: 34.6415, tz: 3 },
    { id: 'gaziantep', name: 'Gaziantep', lat: 37.0662, lng: 37.3833, tz: 3 },
    { id: 'mardin', name: 'Mardin', lat: 37.3212, lng: 40.7245, tz: 3 },
    { id: 'sanliurfa', name: 'Şanlıurfa', lat: 37.1674, lng: 38.7955, tz: 3 },
    { id: 'trabzon', name: 'Trabzon', lat: 41.0027, lng: 39.7168, tz: 3 },
    { id: 'rize', name: 'Rize / Artvin', lat: 41.0201, lng: 40.5234, tz: 3 },
    { id: 'eskisehir', name: 'Eskişehir', lat: 39.7767, lng: 30.5206, tz: 3 },
    { id: 'sapanca', name: 'Sapanca / Sakarya', lat: 40.6914, lng: 30.2673, tz: 3 },
    { id: 'bolu', name: 'Bolu / Abant', lat: 40.6050, lng: 31.2775, tz: 3 },
    { id: 'edirne', name: 'Edirne', lat: 41.6772, lng: 26.5557, tz: 3 },
    { id: 'kars', name: 'Kars', lat: 40.6013, lng: 43.0975, tz: 3 }
  ];

  const COMPASS_8 = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
  const COMPASS_FULL = ['Kuzey', 'Kuzeydoğu', 'Doğu', 'Güneydoğu', 'Güney', 'Güneybatı', 'Batı', 'Kuzeybatı'];

  function normalizeDeg(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function signedAngleDiff(fromDeg, toDeg) {
    return ((toDeg - fromDeg + 540) % 360) - 180;
  }

  function azimuthToCompass(deg, full = false) {
    const idx = Math.round(normalizeDeg(deg) / 45) % 8;
    return full ? COMPASS_FULL[idx] : COMPASS_8[idx];
  }

  function formatMinutes(totalMin) {
    if (totalMin === null || totalMin === undefined || Number.isNaN(totalMin)) return '—';
    const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function formatDuration(mins) {
    if (!mins || mins <= 0) return '0 dk';
    const r = Math.round(mins);
    const h = Math.floor(r / 60);
    const m = r % 60;
    if (h === 0) return `${m} dk`;
    if (m === 0) return `${h} sa`;
    return `${h} sa ${m} dk`;
  }

  /**
   * Yıl, Ay (1-12), Gün, Yerel Dakika (0-1440) ve Saat Dilimi (UTC+3 = 3) için Julian Günü
   */
  function toJulianDay(year, month, day, localMinutes, tzHours = 3) {
    const utcHours = localMinutes / 60 - tzHours;
    let y = year;
    let m = month;
    if (m <= 2) {
      y -= 1;
      m += 12;
    }
    const A = Math.floor(y / 100);
    const B = 2 - A + Math.floor(A / 4);
    const jd0 = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5;
    return jd0 + utcHours / 24;
  }

  /**
   * NOAA Solar Position: belirli tarih + dakika + koordinat için Azimut (°), Yükseklik (°), Gölge ve Işık Karakteri
   */
  function getSolarPosition(year, month, day, localMinutes, lat, lng, tzHours = 3) {
    const jd = toJulianDay(year, month, day, localMinutes, tzHours);
    const jc = (jd - 2451545.0) / 36525.0;

    const geomMeanLongSun = normalizeDeg(280.46646 + jc * (36000.76983 + jc * 0.0003032));
    const geomMeanAnomSun = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
    const eccentEarthOrbit = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);

    const sinM = Math.sin(geomMeanAnomSun * DEG2RAD);
    const sin2M = Math.sin(2 * geomMeanAnomSun * DEG2RAD);
    const sin3M = Math.sin(3 * geomMeanAnomSun * DEG2RAD);

    const sunEqOfCtr = sinM * (1.914602 - jc * (0.004817 + 0.000014 * jc))
      + sin2M * (0.019993 - 0.000101 * jc)
      + sin3M * 0.000289;

    const sunTrueLong = geomMeanLongSun + sunEqOfCtr;
    const sunAppLong = sunTrueLong - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * jc) * DEG2RAD);

    const meanObliqEcliptic = 23 + (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
    const obliqCorr = meanObliqEcliptic + 0.00256 * Math.cos((125.04 - 1934.136 * jc) * DEG2RAD);

    const sunDeclin = Math.asin(Math.sin(obliqCorr * DEG2RAD) * Math.sin(sunAppLong * DEG2RAD)) * RAD2DEG;

    const varY = Math.pow(Math.tan((obliqCorr / 2) * DEG2RAD), 2);
    const eqOfTime = 4 * RAD2DEG * (
      varY * Math.sin(2 * geomMeanLongSun * DEG2RAD)
      - 2 * eccentEarthOrbit * sinM
      + 4 * eccentEarthOrbit * varY * sinM * Math.cos(2 * geomMeanLongSun * DEG2RAD)
      - 0.5 * varY * varY * Math.sin(4 * geomMeanLongSun * DEG2RAD)
      - 1.25 * eccentEarthOrbit * eccentEarthOrbit * sin2M
    );

    const trueSolarTime = ((localMinutes + eqOfTime + 4 * lng - 60 * tzHours) % 1440 + 1440) % 1440;
    const hourAngle = trueSolarTime / 4 < 0 ? trueSolarTime / 4 + 180 : trueSolarTime / 4 - 180;

    const latRad = lat * DEG2RAD;
    const decRad = sunDeclin * DEG2RAD;
    const haRad = hourAngle * DEG2RAD;

    const cosZenith = Math.min(1, Math.max(-1,
      Math.sin(latRad) * Math.sin(decRad) + Math.cos(latRad) * Math.cos(decRad) * Math.cos(haRad)
    ));
    const zenith = Math.acos(cosZenith) * RAD2DEG;
    const rawElevation = 90 - zenith;

    let refraction = 0;
    if (rawElevation > 85) {
      refraction = 0;
    } else if (rawElevation > 5) {
      const te = Math.tan(rawElevation * DEG2RAD);
      refraction = (58.1 / te - 0.07 / Math.pow(te, 3) + 0.000086 / Math.pow(te, 5)) / 3600;
    } else if (rawElevation > -0.575) {
      refraction = (1735 + rawElevation * (-518.2 + rawElevation * (103.4 + rawElevation * (-12.79 + rawElevation * 0.711)))) / 3600;
    } else {
      refraction = -20.772 / Math.tan(rawElevation * DEG2RAD) / 3600;
    }
    const elevation = rawElevation + refraction;

    let azimuth = 180;
    const denom = Math.cos(latRad) * Math.sin(zenith * DEG2RAD);
    if (Math.abs(denom) > 1e-6) {
      const cosAz = Math.min(1, Math.max(-1, (Math.sin(latRad) * cosZenith - Math.sin(decRad)) / denom));
      const azAngle = Math.acos(cosAz) * RAD2DEG;
      azimuth = hourAngle > 0 ? normalizeDeg(azAngle + 180) : normalizeDeg(540 - azAngle);
    }

    const shadowAzimuth = normalizeDeg(azimuth + 180);
    const shadowRatio = elevation > 1.5 ? 1 / Math.tan(elevation * DEG2RAD) : null;

    let phaseLabel = 'Gece';
    let phaseKey = 'NIGHT';
    let estKelvin = '—';
    let setTip = 'Doğal gün ışığı yok; yapay ışık kurulumu gerekir.';

    if (elevation < -6) {
      phaseLabel = 'Gece';
      phaseKey = 'NIGHT';
      estKelvin = '—';
      setTip = 'Gökyüzü tamamen karanlık. Gece ışık planına geçin.';
    } else if (elevation < 0) {
      phaseLabel = 'Mavi Saat';
      phaseKey = 'BLUE';
      estKelvin = '8500–11000K';
      setTip = 'Koyu mavi alacakaranlık. Pratik ve sokak ışıklarıyla yüksek kontrast; süre kısadır.';
    } else if (elevation < 6) {
      phaseLabel = 'Altın Saat';
      phaseKey = 'GOLDEN';
      estKelvin = '2900–4000K';
      setTip = 'Sıcak, yatay ve uzun gölgeli ışık. Pencerelere derin açıdan girer.';
    } else if (elevation < 22) {
      phaseLabel = 'Eğik Gün Işığı';
      phaseKey = 'LOW_DAY';
      estKelvin = '4600–5300K';
      setTip = 'Belirgin yan/arka modelleme verir. Pencerelerde difüzyon veya neg fill hazır bulundurun.';
    } else if (elevation < 55) {
      phaseLabel = 'Gün Işığı';
      phaseKey = 'DAY';
      estKelvin = '5500–5800K';
      setTip = 'Dengeli gün ışığı. Dış çekimde bounce veya 8x8/12x12 difüzyon ile kontrast kontrol edilir.';
    } else {
      phaseLabel = 'Tepe Güneşi';
      phaseKey = 'HIGH_NOON';
      estKelvin = '5800–6000K';
      setTip = 'Güneş tepede; göz altlarında sert gölge oluşur. Overhead silk veya gölge çadırı gerekir.';
    }

    return {
      azimuth: Math.round(azimuth * 10) / 10,
      elevation: Math.round(elevation * 10) / 10,
      rawElevation: Math.round(rawElevation * 10) / 10,
      compass: azimuthToCompass(azimuth, false),
      compassFull: azimuthToCompass(azimuth, true),
      shadowAzimuth: Math.round(shadowAzimuth * 10) / 10,
      shadowCompass: azimuthToCompass(shadowAzimuth, false),
      shadowRatio: shadowRatio !== null ? Math.round(shadowRatio * 100) / 100 : null,
      phaseLabel,
      phaseKey,
      estKelvin,
      setTip,
      isDaylight: elevation >= 0
    };
  }

  /**
   * Belirli bir güneş yüksekliği eşiğinden geçiş dakikasını ikili arama ile bulur (< 0.5 dk hassasiyet)
   */
  function findCrossingMinute(year, month, day, lat, lng, tzHours, targetElev, startMin, endMin, rising) {
    const f = (m) => getSolarPosition(year, month, day, m, lat, lng, tzHours).elevation - targetElev;
    let lo = startMin;
    let hi = endMin;
    const flo = f(lo);
    const fhi = f(hi);
    if (rising && !(flo <= 0 && fhi >= 0)) return null;
    if (!rising && !(flo >= 0 && fhi <= 0)) return null;

    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      const fmid = f(mid);
      if ((rising && fmid < 0) || (!rising && fmid > 0)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return (lo + hi) / 2;
  }

  /**
   * Seçilen günün tüm set ışık takvimini ve saatlik yayını hesaplar
   */
  function getDaySolarSummary(year, month, day, lat, lng, tzHours = 3) {
    let noonMin = 720;
    let maxElev = -90;
    for (let m = 0; m <= 1440; m += 10) {
      const pos = getSolarPosition(year, month, day, m, lat, lng, tzHours);
      if (pos.elevation > maxElev) {
        maxElev = pos.elevation;
        noonMin = m;
      }
    }
    let bestNoon = noonMin;
    for (let m = Math.max(0, noonMin - 12); m <= Math.min(1440, noonMin + 12); m += 1) {
      const pos = getSolarPosition(year, month, day, m, lat, lng, tzHours);
      if (pos.elevation > maxElev) {
        maxElev = pos.elevation;
        bestNoon = m;
      }
    }
    noonMin = bestNoon;
    const noonPos = getSolarPosition(year, month, day, noonMin, lat, lng, tzHours);

    const blueStartAM = findCrossingMinute(year, month, day, lat, lng, tzHours, -6, 0, noonMin, true);
    const sunriseMin = findCrossingMinute(year, month, day, lat, lng, tzHours, -0.3, 0, noonMin, true);
    const goldenEndAM = findCrossingMinute(year, month, day, lat, lng, tzHours, 6, 0, noonMin, true);

    const goldenStartPM = findCrossingMinute(year, month, day, lat, lng, tzHours, 6, noonMin, 1440, false);
    const sunsetMin = findCrossingMinute(year, month, day, lat, lng, tzHours, -0.3, noonMin, 1440, false);
    const blueEndPM = findCrossingMinute(year, month, day, lat, lng, tzHours, -6, noonMin, 1440, false);

    const sunrisePos = sunriseMin !== null ? getSolarPosition(year, month, day, sunriseMin, lat, lng, tzHours) : null;
    const sunsetPos = sunsetMin !== null ? getSolarPosition(year, month, day, sunsetMin, lat, lng, tzHours) : null;

    const arcPoints = [];
    const arcStart = sunriseMin !== null ? Math.floor(sunriseMin) : 360;
    const arcEnd = sunsetMin !== null ? Math.ceil(sunsetMin) : 1080;
    for (let m = arcStart; m <= arcEnd; m += 15) {
      const p = getSolarPosition(year, month, day, m, lat, lng, tzHours);
      arcPoints.push({ minute: m, azimuth: p.azimuth, elevation: p.elevation, phaseKey: p.phaseKey });
    }
    if (sunsetMin !== null) {
      const pEnd = getSolarPosition(year, month, day, sunsetMin, lat, lng, tzHours);
      arcPoints.push({ minute: sunsetMin, azimuth: pEnd.azimuth, elevation: Math.max(0, pEnd.elevation), phaseKey: 'GOLDEN' });
    }

    const hourMarks = [];
    for (let h = 5; h <= 21; h++) {
      const p = getSolarPosition(year, month, day, h * 60, lat, lng, tzHours);
      if (p.elevation >= 0) {
        hourMarks.push({ hour: h, minute: h * 60, label: String(h).padStart(2, '0'), azimuth: p.azimuth, elevation: p.elevation });
      }
    }

    return {
      blueStartAM,
      sunriseMin,
      goldenEndAM,
      noonMin,
      goldenStartPM,
      sunsetMin,
      blueEndPM,
      daylightMinutes: (sunriseMin !== null && sunsetMin !== null) ? (sunsetMin - sunriseMin) : 0,
      sunriseAzimuth: sunrisePos ? sunrisePos.azimuth : null,
      sunriseCompass: sunrisePos ? sunrisePos.compass : '—',
      sunsetAzimuth: sunsetPos ? sunsetPos.azimuth : null,
      sunsetCompass: sunsetPos ? sunsetPos.compass : '—',
      noonElevation: noonPos.elevation,
      noonAzimuth: noonPos.azimuth,
      arcPoints,
      hourMarks
    };
  }

  /**
   * Cephe / Pencere / Kamera Bakış Açısına Göre Işık İlişkisi (Ön / 3/4 / Yan / Kontr)
   * axisDeg: Cephenin baktığı yön (0=K, 90=D, 180=G, 270=B)
   */
  function getSunSubjectRelation(sunAz, sunEl, axisDeg) {
    if (sunEl < 0) {
      return {
        relDeg: 0,
        absDeg: 0,
        side: '',
        key: 'BELOW',
        label: 'Ufuk Altında',
        shortLabel: 'Gece',
        directIntoFacade: false
      };
    }
    const rel = Math.round(signedAngleDiff(axisDeg, sunAz));
    const abs = Math.abs(rel);
    const side = rel > 8 ? 'Sağ' : rel < -8 ? 'Sol' : '';
    const directIntoFacade = sunEl >= 2 && abs <= 75;

    if (abs <= 25) {
      return { relDeg: rel, absDeg: abs, side, key: 'FRONT', label: 'Tam Ön (Direkt Cephe)', shortLabel: 'Ön', directIntoFacade };
    }
    if (abs <= 65) {
      return { relDeg: rel, absDeg: abs, side, key: 'THREE_QUARTER', label: `3/4 Çapraz ${side}`.trim(), shortLabel: `3/4 ${side}`.trim(), directIntoFacade };
    }
    if (abs <= 115) {
      return { relDeg: rel, absDeg: abs, side, key: 'SIDE', label: `Yan Işık (${side || '90°'})`, shortLabel: `Yan ${side}`.trim(), directIntoFacade };
    }
    if (abs <= 150) {
      return { relDeg: rel, absDeg: abs, side, key: 'BACK_THREE_QUARTER', label: `Arka Çapraz (${side})`, shortLabel: `Arka ${side}`.trim(), directIntoFacade: false };
    }
    return { relDeg: rel, absDeg: abs, side, key: 'BACK', label: 'Tam Kontr (Cephe Arkası)', shortLabel: 'Kontr', directIntoFacade: false };
  }

  /**
   * Mekan / Pencere Cephesi Hesabı (0-359° hassas cephe desteği)
   */
  function getWindowSunWindow(year, month, day, lat, lng, tzHours, facingDeg, selectedMinute) {
    const face = normalizeDeg(facingDeg);
    const halfFov = 75;
    let startMin = null;
    let endMin = null;

    function isHitting(pos) {
      if (pos.elevation < 2) return false;
      const diff = Math.abs(signedAngleDiff(face, pos.azimuth));
      return diff <= halfFov;
    }

    for (let m = 240; m <= 1320; m += 5) {
      const pos = getSolarPosition(year, month, day, m, lat, lng, tzHours);
      if (isHitting(pos)) {
        if (startMin === null) startMin = m;
        endMin = m;
      }
    }

    const curPos = getSolarPosition(year, month, day, selectedMinute, lat, lng, tzHours);
    const hittingNow = isHitting(curPos);
    const relation = getSunSubjectRelation(curPos.azimuth, curPos.elevation, face);

    return {
      facingDeg: Math.round(face),
      facingCompass: azimuthToCompass(face, false),
      facingFull: azimuthToCompass(face, true),
      hasDirectSun: startMin !== null,
      startMin,
      endMin,
      durationMin: startMin !== null && endMin !== null ? (endMin - startMin) : 0,
      hittingNow,
      relation,
      rangeText: startMin !== null ? `${formatMinutes(startMin)} – ${formatMinutes(endMin)}` : 'Direkt güneş almaz (gölge cephe)'
    };
  }

  /**
   * Bina yüksekliği (m) ve mesafeden (m) engel yükseliş açısını (derece) hesaplar
   */
  function calcObstructionAngle(heightMeters, distanceMeters) {
    const h = Math.max(0, Number(heightMeters) || 0);
    const d = Math.max(0.5, Number(distanceMeters) || 1);
    const deg = Math.atan2(h, d) * RAD2DEG;
    return Math.round(Math.min(89, Math.max(0, deg)) * 10) / 10;
  }

  /**
   * Bina / Tepe / Sokak Engel Gölge Hesabı:
   * - obstacleMode: 'all' (tüm çevre ufuk engeli, ör. dar sokak) veya 'sector' (belirli yönde bina)
   * - obstacleAngleDeg: engelin ufuktan açısal yüksekliği (derece)
   * - obstacleAzDeg: engelin merkez yönü (0-359°, sadece sector modunda)
   * - obstacleHalfWidthDeg: engelin sağ/sol açısal genişliği (varsayılan 45°, toplam 90° blok)
   */
  function getObstructionAnalysis(year, month, day, lat, lng, tzHours, options = {}) {
    const angleDeg = Math.max(0, Math.min(89, Number(options.obstacleAngleDeg) || 0));
    const mode = options.obstacleMode === 'all' ? 'all' : 'sector';
    const centerAz = normalizeDeg(Number(options.obstacleAzDeg) || 225);
    const halfWidth = Math.max(10, Math.min(180, Number(options.obstacleHalfWidthDeg) || 45));
    const selectedMinute = Number.isFinite(Number(options.selectedMinute)) ? Number(options.selectedMinute) : 720;

    const summary = getDaySolarSummary(year, month, day, lat, lng, tzHours);

    if (angleDeg <= 0.5 || summary.sunriseMin === null || summary.sunsetMin === null) {
      return {
        active: false,
        angleDeg,
        mode,
        centerAz,
        halfWidth,
        blockedNow: false,
        blockedWindows: [],
        firstDirectMin: summary.sunriseMin,
        lastDirectMin: summary.sunsetMin,
        directMinutes: summary.daylightMinutes,
        nextDropMin: summary.sunsetMin,
        nextClearMin: null,
        minClearanceDeg: null,
        summaryText: 'Engel kapalı — açık ufuk hesabı.'
      };
    }

    function isInAzimuthSector(az) {
      if (mode === 'all' || halfWidth >= 179) return true;
      return Math.abs(signedAngleDiff(centerAz, az)) <= halfWidth;
    }

    function isBlockedPos(pos) {
      if (pos.elevation < 0) return false; // Gece zaten ufuk altında
      return isInAzimuthSector(pos.azimuth) && pos.elevation <= angleDeg;
    }

    const startScan = Math.max(0, Math.floor(summary.sunriseMin));
    const endScan = Math.min(1440, Math.ceil(summary.sunsetMin));
    const step = 2;

    const blockedWindows = [];
    let curWin = null;
    let firstDirectMin = null;
    let lastDirectMin = null;
    let directCount = 0;
    let minClearanceDeg = null;

    for (let m = startScan; m <= endScan; m += step) {
      const pos = getSolarPosition(year, month, day, m, lat, lng, tzHours);
      if (pos.elevation < 0) continue;

      const inSector = isInAzimuthSector(pos.azimuth);
      if (inSector) {
        const clearance = pos.elevation - angleDeg;
        if (minClearanceDeg === null || clearance < minClearanceDeg) {
          minClearanceDeg = Math.round(clearance * 10) / 10;
        }
      }

      const blocked = inSector && pos.elevation <= angleDeg;
      if (blocked) {
        if (!curWin) {
          // Giriş anını 0.5 dk hassasiyetine rafine et
          let refinedStart = m;
          if (m > startScan) {
            for (let r = m - step; r <= m; r += 0.5) {
              const rp = getSolarPosition(year, month, day, r, lat, lng, tzHours);
              if (isBlockedPos(rp)) { refinedStart = r; break; }
            }
          }
          curWin = { startMin: refinedStart, endMin: m, startAz: pos.azimuth, endAz: pos.azimuth };
        } else {
          curWin.endMin = m;
          curWin.endAz = pos.azimuth;
        }
      } else {
        if (curWin) {
          let refinedEnd = m;
          for (let r = m - step; r <= m; r += 0.5) {
            const rp = getSolarPosition(year, month, day, r, lat, lng, tzHours);
            if (!isBlockedPos(rp)) { refinedEnd = r; break; }
          }
          curWin.endMin = refinedEnd;
          blockedWindows.push(curWin);
          curWin = null;
        }
        if (firstDirectMin === null) firstDirectMin = m;
        lastDirectMin = m;
        directCount += step;
      }
    }
    if (curWin) {
      curWin.endMin = summary.sunsetMin;
      blockedWindows.push(curWin);
    }

    const selPos = getSolarPosition(year, month, day, selectedMinute, lat, lng, tzHours);
    const blockedNow = isBlockedPos(selPos);

    // Seçili dakikadan sonraki ilk düşüş / ilk çıkış anı
    let nextDropMin = null;
    let nextClearMin = null;
    for (const w of blockedWindows) {
      if (w.startMin > selectedMinute && nextDropMin === null) {
        nextDropMin = w.startMin;
      }
      if (selectedMinute >= w.startMin && selectedMinute <= w.endMin) {
        // Eğer günbatımına kadar engelli kalmıyorsa çıkış saatini ver
        if (summary.sunsetMin - w.endMin > 4) {
          nextClearMin = w.endMin;
        }
      }
    }

    let summaryText = '';
    if (blockedWindows.length === 0) {
      summaryText = minClearanceDeg !== null
        ? `Güneş gün boyu engelin üstünden geçer (en yakın +${minClearanceDeg}° boşluk).`
        : 'Güneş bu yöndeki engelden geçmiyor.';
    } else if (blockedNow) {
      summaryText = nextClearMin !== null
        ? `Şu an gölgede — ${formatMinutes(nextClearMin)}'de engelden çıkar (${formatDuration(nextClearMin - selectedMinute)}).`
        : `Şu an engelin arkasında — gün sonuna kadar direkt güneş yok.`;
    } else if (nextDropMin !== null) {
      const rem = nextDropMin - selectedMinute;
      summaryText = `${formatMinutes(nextDropMin)}'de engelin arkasına düşer (${formatDuration(rem)} kaldı).`;
    } else if (lastDirectMin !== null && selectedMinute < startScan) {
      summaryText = `Direkt güneş: ${formatMinutes(firstDirectMin)} – ${formatMinutes(lastDirectMin)} (${formatDuration(directCount)}).`;
    } else {
      summaryText = `Engel aralığı: ${blockedWindows.map((w) => `${formatMinutes(w.startMin)}–${formatMinutes(w.endMin)}`).join(', ')}`;
    }

    return {
      active: true,
      angleDeg,
      mode,
      centerAz,
      halfWidth,
      blockedNow,
      blockedWindows,
      firstDirectMin,
      lastDirectMin,
      directMinutes: directCount,
      nextDropMin,
      nextClearMin,
      minClearanceDeg,
      summaryText
    };
  }

  /**
   * Saatlik Güneş Çizelgesi (Set planlama ve mekan keşfi için)
   */
  function getHourlySchedule(year, month, day, lat, lng, tzHours = 3, options = {}) {
    const facingDeg = Number.isFinite(Number(options.facingDeg)) ? Number(options.facingDeg) : 180;
    const subjectHeight = Math.max(0.5, Number(options.subjectHeight) || 1.8);
    const obstacleAngle = Math.max(0, Number(options.obstacleAngleDeg) || 0);
    const obstacleMode = options.obstacleMode === 'all' ? 'all' : 'sector';
    const obstacleAz = normalizeDeg(Number(options.obstacleAzDeg) || 225);
    const obstacleHalfWidth = Math.max(10, Math.min(180, Number(options.obstacleHalfWidthDeg) || 45));

    const summary = getDaySolarSummary(year, month, day, lat, lng, tzHours);
    const startH = Math.max(4, Math.floor((summary.blueStartAM ?? 360) / 60));
    const endH = Math.min(22, Math.ceil((summary.blueEndPM ?? 1140) / 60));

    const rows = [];
    for (let h = startH; h <= endH; h++) {
      const minute = h * 60;
      const pos = getSolarPosition(year, month, day, minute, lat, lng, tzHours);
      const rel = getSunSubjectRelation(pos.azimuth, pos.elevation, facingDeg);
      const inSector = obstacleMode === 'all' || obstacleHalfWidth >= 179 || Math.abs(signedAngleDiff(obstacleAz, pos.azimuth)) <= obstacleHalfWidth;
      const blockedByObstacle = obstacleAngle > 0.5 && pos.elevation >= 0 && inSector && pos.elevation <= obstacleAngle;
      const shadowMeters = pos.shadowRatio !== null ? Math.round(subjectHeight * pos.shadowRatio * 10) / 10 : null;

      rows.push({
        hour: h,
        minute,
        timeText: `${String(h).padStart(2, '0')}:00`,
        azimuth: pos.azimuth,
        compass: pos.compass,
        elevation: pos.elevation,
        shadowMeters,
        shadowCompass: pos.shadowCompass,
        relation: rel,
        blockedByObstacle,
        phaseKey: pos.phaseKey,
        phaseLabel: pos.phaseLabel,
        estKelvin: pos.estKelvin
      });
    }
    return rows;
  }

  const api = {
    TR_CITIES,
    normalizeDeg,
    signedAngleDiff,
    azimuthToCompass,
    formatMinutes,
    formatDuration,
    getSolarPosition,
    getDaySolarSummary,
    getSunSubjectRelation,
    getWindowSunWindow,
    calcObstructionAngle,
    getObstructionAnalysis,
    getHourlySchedule
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SetSolar = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
