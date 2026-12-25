const assert = require('assert');
const solar = require('../js/solar.js');

console.log('Güneş astronomi testleri başlatılıyor...');

// İstanbul (41.0082, 28.9784, UTC+3)
const IST = { lat: 41.0082, lng: 28.9784, tz: 3 };

// 1. 21 Haziran (Yaz Gündönümü): Gündoğumu ~05:32 (KD ~58°), Tepe ~13:06 (~72.4°), Günbatımı ~20:40 (KB ~302°)
{
  const jun = solar.getDaySolarSummary(2026, 6, 21, IST.lat, IST.lng, IST.tz);
  console.log('İstanbul 21 Haz:', {
    sunrise: solar.formatMinutes(jun.sunriseMin),
    sunriseAz: jun.sunriseAzimuth,
    noon: solar.formatMinutes(jun.noonMin),
    noonElev: jun.noonElevation,
    sunset: solar.formatMinutes(jun.sunsetMin),
    sunsetAz: jun.sunsetAzimuth
  });
  assert.ok(jun.sunriseMin >= 325 && jun.sunriseMin <= 340, '21 Haz gündoğumu ~05:32 olmalı');
  assert.ok(jun.sunriseAzimuth >= 54 && jun.sunriseAzimuth <= 63, '21 Haz gündoğumu ~58° KD olmalı');
  assert.ok(jun.noonElevation >= 71.5 && jun.noonElevation <= 73.5, '21 Haz tepe yüksekliği ~72.4° olmalı');
  assert.ok(jun.sunsetMin >= 1234 && jun.sunsetMin <= 1250, '21 Haz günbatımı ~20:40 olmalı');
  assert.ok(jun.sunsetAzimuth >= 297 && jun.sunsetAzimuth <= 306, '21 Haz günbatımı ~302° KB olmalı');
}

// 2. 21 Aralık (Kış Gündönümü): Gündoğumu ~08:25 (GD ~121°), Tepe ~13:02 (~25.6°), Günbatımı ~17:39 (GB ~239°)
{
  const dec = solar.getDaySolarSummary(2026, 12, 21, IST.lat, IST.lng, IST.tz);
  console.log('İstanbul 21 Ara:', {
    sunrise: solar.formatMinutes(dec.sunriseMin),
    sunriseAz: dec.sunriseAzimuth,
    noon: solar.formatMinutes(dec.noonMin),
    noonElev: dec.noonElevation,
    sunset: solar.formatMinutes(dec.sunsetMin),
    sunsetAz: dec.sunsetAzimuth
  });
  assert.ok(dec.sunriseMin >= 498 && dec.sunriseMin <= 512, '21 Ara gündoğumu ~08:25 olmalı');
  assert.ok(dec.sunriseAzimuth >= 117 && dec.sunriseAzimuth <= 125, '21 Ara gündoğumu ~121° GD olmalı');
  assert.ok(dec.noonElevation >= 24.8 && dec.noonElevation <= 26.5, '21 Ara tepe yüksekliği ~25.6° olmalı');
  assert.ok(dec.sunsetMin >= 1052 && dec.sunsetMin <= 1066, '21 Ara günbatımı ~17:39 olmalı');
  assert.ok(dec.sunsetAzimuth >= 234 && dec.sunsetAzimuth <= 243, '21 Ara günbatımı ~239° GB olmalı');
}

// 3. 20 Kasım: Gündoğumu ~07:56, Günbatımı ~17:44, Güney pencere gün ortası direkt güneş almalı, Kuzey pencere kışın almamalı
{
  const nov = solar.getDaySolarSummary(2026, 11, 20, IST.lat, IST.lng, IST.tz);
  console.log('İstanbul 20 Kas:', {
    blueAM: solar.formatMinutes(nov.blueStartAM),
    sunrise: solar.formatMinutes(nov.sunriseMin),
    goldenAM: solar.formatMinutes(nov.goldenEndAM),
    noon: solar.formatMinutes(nov.noonMin),
    goldenPM: solar.formatMinutes(nov.goldenStartPM),
    sunset: solar.formatMinutes(nov.sunsetMin),
    bluePM: solar.formatMinutes(nov.blueEndPM)
  });
  assert.ok(nov.blueStartAM < nov.sunriseMin && nov.sunriseMin < nov.goldenEndAM);
  assert.ok(nov.goldenStartPM < nov.sunsetMin && nov.sunsetMin < nov.blueEndPM);

  const southWin = solar.getWindowSunWindow(2026, 11, 20, IST.lat, IST.lng, IST.tz, 180, 780);
  const northWin = solar.getWindowSunWindow(2026, 11, 20, IST.lat, IST.lng, IST.tz, 0, 780);
  assert.strictEqual(southWin.hasDirectSun, true, 'Güney pencere güneş almalı');
  assert.strictEqual(southWin.hittingNow, true, 'Saat 13:00 te Güney pencereye direkt güneş vurmalı');
  assert.strictEqual(northWin.hasDirectSun, false, 'Kasım ayında Kuzey cephe direkt güneş almamalı');
}

// 4. Bina / Engel açısı ve gölgeye düşüş saati testleri
{
  // 20m yükseklik, 20m mesafe = 45° engel
  assert.strictEqual(solar.calcObstructionAngle(20, 20), 45);
  assert.ok(Math.abs(solar.calcObstructionAngle(18, 25) - 35.8) < 0.2);

  // 21 Aralık İstanbul'da max güneş ~25.6°; 20°'lik tüm çevre engeli günün başını ve sonunu kesmeli
  const obsAll = solar.getObstructionAnalysis(2026, 12, 21, IST.lat, IST.lng, IST.tz, {
    obstacleAngleDeg: 20,
    obstacleMode: 'all',
    selectedMinute: 780 // 13:00 (güneş ~25.6° -> açık)
  });
  assert.strictEqual(obsAll.active, true);
  assert.strictEqual(obsAll.blockedNow, false, '13:00 te güneş 25.6° > 20° engel olduğundan açık olmalı');
  assert.ok(obsAll.nextDropMin > 780 && obsAll.nextDropMin < 1050, 'Güneş öğleden sonra 20° engelin arkasına düşmeli');
  assert.ok(obsAll.blockedWindows.length >= 2, 'Sabah ve akşam iki engel gölgesi aralığı olmalı');

  // 21 Haziran İstanbul'da öğlen 72° -> 25° güney binanın üstünden geçmeli
  const obsSummer = solar.getObstructionAnalysis(2026, 6, 21, IST.lat, IST.lng, IST.tz, {
    obstacleAngleDeg: 25,
    obstacleMode: 'sector',
    obstacleAzDeg: 180,
    obstacleHalfWidthDeg: 35,
    selectedMinute: 780
  });
  assert.strictEqual(obsSummer.blockedWindows.length, 0, 'Yazın öğlen güneşi 25° güney binanın üstünden geçmeli');
  assert.ok(obsSummer.minClearanceDeg > 20);
}

// 5. Cephe / Kamera ışık ilişkisi & Saatlik çizelge testleri
{
  const front = solar.getSunSubjectRelation(185, 35, 180);
  assert.strictEqual(front.key, 'FRONT');
  const sideR = solar.getSunSubjectRelation(270, 30, 180);
  assert.strictEqual(sideR.key, 'SIDE');
  assert.strictEqual(sideR.side, 'Sağ');
  const back = solar.getSunSubjectRelation(0, 20, 180);
  assert.strictEqual(back.key, 'BACK');

  const schedule = solar.getHourlySchedule(2026, 6, 21, IST.lat, IST.lng, IST.tz, {
    facingDeg: 180,
    subjectHeight: 1.8,
    obstacleAngleDeg: 0
  });
  assert.ok(schedule.length >= 14, 'Yaz günü en az 14 saatlik çizelge satırı olmalı');
  assert.ok(schedule.some((r) => r.hour === 13 && r.elevation > 70));
}

console.log('✅ Tüm astronomik güneş, engel gölgesi, ışık açısı ve saatlik çizelge testleri başarıyla geçti!');
