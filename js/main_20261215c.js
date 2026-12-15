// 호텔 디 아르떼(문래) A1 객실 + 복도 1인칭 걷기 — main_20261215c.js (사실감 개정: 베이크 라이트맵 GI · 박스 투영 반사 · AgX)
// 이전 버전 main_20261215.js / main_20261215b.js 는 그대로 보존
// 좌표: 객실 평면 mm. X 0=서측 구조벽면 → 3,325 동측 / Y 0=현관벽(복도측 벽 안쪽면) → 5,400 창벽 / Z 0=객실 FL±0.
// 치수 출처: VR/scripts/build_a_r15.py (2026.12.14 도면 A1A2 평입면도) · furn/bathA1_fix.py (욕실 V1) · corridor/3d/build_cor.py (복도, DXF) — README 참고
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const $ = (id) => document.getElementById(id);
const isMobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const params = new URLSearchParams(location.search);
let QUALITY = params.get('q') || (isMobile ? 'low' : 'high');
let TOD = params.get('t') || 'day';
const CFG = await (await fetch('./materials_20261215c.json')).json();
// 비교용 URL 옵션: tm=ACES|AgX, exp=노출, lmg=라이트맵 배율
if (params.get('tm')) CFG.lighting.toneMapping = params.get('tm');
if (params.get('exp')) CFG.lighting.exposure = +params.get('exp');
if (params.get('lmg')) { const g = +params.get('lmg'); CFG.lighting.lmGain = { day: (CFG.lighting.lmGain?.day ?? 1) * g, night: (CFG.lighting.lmGain?.night ?? 1) * g }; }

// ---------------- 치수 (mm) ----------------
const CH = 2400;            // 평천장 CH 2,400 (커튼박스 제외)
const STEP = 100;           // 현관 FL -100 / 객실 FL ±0
const W = 3325, L = 5400;   // A1 내부 3,325 × 5,400
const PN = 50, HB = 60, HX = W - PN - HB;
const SH1 = 800;            // 현관 구역 Y0–800
const BW0 = 1910, BW1 = 2030, BY1 = 2380;   // 욕실 벽
const CP = 150;             // 커튼박스 150
const WX0 = 650, WX1 = 2650; // 창 2,000
const X0 = PN;              // 서측 가구 기준면
const COR_Y1 = -150, COR_W = 1325, COR_Y0 = COR_Y1 - COR_W;  // 복도 순폭 1,325
const COR_FL = -STEP, COR_CH = COR_FL + 2400;                // 복도 FL = 현관 FL (가정), 복도 CH 2,400 (복도 모델값)
const COR_XW = -6800, COR_XE = 2100;                         // 표현 범위 (동측 끝 = 발코니문)
const DH = 2100;            // 문 높이 (객실 FL 기준 2,100, build_a_r15)

// ---------------- 렌더러 ----------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = CFG.lighting.toneMapping === 'ACES' ? THREE.ACESFilmicToneMapping : THREE.AgXToneMapping;
renderer.toneMappingExposure = CFG.lighting.exposure;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('app').appendChild(renderer.domElement);
RectAreaLightUniformsLib.init();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(isMobile ? 75 : 70, innerWidth / innerHeight, 0.03, 80);
camera.rotation.order = 'YXZ';
const pmrem = new THREE.PMREMGenerator(renderer);

// ---------------- 텍스처 · 재질 ----------------
const texReady = new Promise((r) => { THREE.DefaultLoadingManager.onLoad = r; });
const texLoader = new THREE.TextureLoader();
const texCache = {};
function tex(name, kind) {
  const k = name + '_' + kind;
  if (!texCache[k]) {
    const t = texLoader.load('./tex/' + k + '.jpg');
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (kind === 'a') t.colorSpace = THREE.SRGBColorSpace;
    texCache[k] = t;
  }
  return texCache[k];
}
const matCache = new Map();   // key|zone -> material
function makeMat(key, zone) {
  const d = CFG.materials[key];
  if (!d) throw new Error('재질 없음 ' + key);
  const o = { color: new THREE.Color(d.color), roughness: d.rough ?? 0.6, metalness: d.metal ?? 0 };
  let m;
  if (d.transparent) { m = new THREE.MeshPhysicalMaterial({ ...o, transparent: true, opacity: d.opacity ?? 0.2, depthWrite: false, side: d.double ? THREE.DoubleSide : THREE.FrontSide }); }
  else m = new THREE.MeshStandardMaterial(o);
  if (d.tex) {
    const s = 1 / (d.scale || 1);
    const set = (t) => { const c = t.clone(); c.repeat.set(s, s); c.needsUpdate = true; return c; };
    if (d.albedoTex !== false) m.map = set(tex(d.tex, 'a'));
    m.normalMap = set(tex(d.tex, 'n')); m.normalScale.set(d.normalScale ?? 0.5, d.normalScale ?? 0.5);
    m.roughnessMap = set(tex(d.tex, 'r'));
  }
  if (d.emissive) { m.emissive = new THREE.Color(d.emissive); m.emissiveIntensity = d.emissiveI ?? 1; }
  m.envMapIntensity = d.envI ?? 1;
  m.userData = { key, zone, baseEmissive: d.emissiveI ?? 0 };
  return m;
}
function mat(key, zone) {
  const k = key + '|' + zone;
  if (!matCache.has(k)) matCache.set(k, makeMat(key, zone));
  return matCache.get(k);
}

// ---------------- 지오메트리 빌더 ----------------
const W2 = (X, Y, Z) => new THREE.Vector3(X / 1000, Z / 1000, -Y / 1000);
let ZONE = 'room';
const pending = [];   // {geo, key, zone, cast}
const staticMeshes = [];
const colliders = []; // {x0,y0,x1,y1, wall}
const NOSOLID = new Set(['floor', 'entTile', 'tileBath', 'tileShower', 'deco', 'stepLight', 'corDown', 'carpet', 'joint', 'gold', 'led', 'ledDim', 'glass', 'ceil', 'corCeil', 'runner', 'linen', 'pillow', 'garment']);
function push(geo, key, o = {}) {
  pending.push({ geo, key, zone: o.zone || ZONE, cast: o.cast !== false && !CFG.materials[key].transparent && !CFG.materials[key].emissive });
}
function addCollider(x0, y0, x1, y1, wall) { colliders.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), wall: !!wall }); }
function B(x0, y0, z0, x1, y1, z1, key, o = {}) {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1), az = Math.min(z0, z1), bz = Math.max(z0, z1);
  const w = (bx - ax) / 1000, h = (bz - az) / 1000, d = (by - ay) / 1000;
  if (w <= 0 || h <= 0 || d <= 0) return;
  const r = o.round ? Math.min(o.round / 1000, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4) : 0;
  const g = r > 0.0005 ? new RoundedBoxGeometry(w, h, d, o.seg || 2, r) : new THREE.BoxGeometry(w, h, d);
  const c = W2((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  if (o.group) { g.translate(...c.toArray()); return g; }
  g.translate(c.x, c.y, c.z);
  const solid = o.solid ?? (!NOSOLID.has(key) && az < 600 && bz > 250);
  if (solid) addCollider(ax, ay, bx, by, o.wall ?? (bz - az > 1800));
  push(g, key, o);
}
function CYL(cx, cy, z0, z1, r, key, o = {}) {
  const g = new THREE.CylinderGeometry((o.r2 ?? r) / 1000, r / 1000, (z1 - z0) / 1000, o.seg || 40);
  const c = W2(cx, cy, (z0 + z1) / 2); g.translate(c.x, c.y, c.z);
  if (o.solid ?? (z0 < 600 && z1 > 250)) addCollider(cx - r, cy - r, cx + r, cy + r);
  push(g, key, o);
}
function LATHE(cx, cy, z0, profile, key, o = {}) {   // profile: [[r mm, z mm], ...]
  const g = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r / 1000, z / 1000)), o.seg || 48);
  if (o.sx || o.sy) g.scale(o.sx || 1, 1, o.sy || 1);
  const c = W2(cx, cy, z0); g.translate(c.x, c.y, c.z);
  if (o.solid) addCollider(...o.solid);
  push(g, key, o);
}
// 박스 투영 UV (월드 m 단위) — 텍스처 실척 반복
function worldUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function flush() {
  const groups = new Map();
  for (const it of pending) {
    let g = it.geo.index ? it.geo.toNonIndexed() : it.geo;
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal'].includes(a)) g.deleteAttribute(a);
    worldUV(g);
    const k = it.key + '|' + it.zone + '|' + it.cast;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(g);
  }
  for (const [k, list] of groups) {
    const [key, zone, cast] = k.split('|');
    const m = new THREE.Mesh(mergeGeometries(list), mat(key, zone));
    m.name = k; m.userData.static = { key, zone }; staticMeshes.push(m);
    m.castShadow = cast === 'true'; m.receiveShadow = !CFG.materials[key].emissive;
    m.matrixAutoUpdate = false; m.updateMatrix();
    if (CFG.materials[key].transparent) m.renderOrder = 2;
    scene.add(m);
  }
  pending.length = 0;
}
function groupMesh(geos, key, zone) {   // 이동체(문) 용
  const list = geos.map((g) => { let x = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(x.attributes)) if (!['position', 'normal'].includes(a)) x.deleteAttribute(a); return worldUV(x); });
  const m = new THREE.Mesh(mergeGeometries(list), mat(key, zone)); m.castShadow = true; m.receiveShadow = true; return m;
}

// =============== 객실 A1 ===============
ZONE = 'room';
// 바닥: 현관 FL-100 타일 (X0–1,910 · Y0–800), 객실 마루 FL±0
B(0, SH1, -STEP - 20, BW0, BY1, 0, 'floor');
B(0, BY1, -STEP - 20, W, L, 0, 'floor');
B(BW0, 0, -STEP - 20, BW1, SH1, 0, 'wall', { solid: false });   // 욕실벽 하부 (현관 FL-100 구간)
B(0, 0, -STEP - 20, BW0, SH1, -STEP, 'entTile');
B(0, SH1 - 7, -4, BW0, SH1, 0.5, 'gold');                    // 단차 모서리 T몰딩
// 천장 CH 2,400 평천장 (현관 순높이 2,500) · 커튼박스 Y5,250–5,400 은 CH+150
B(-150, -150, CH, W + 150, L - CP, CH + 20, 'ceil');
B(0, L - CP, CH, PN + 500, L, CH + 20, 'ceil');               // A1 창측 옷장 위 (천장 밀착)
B(PN + 500, L - CP, CH + CP, W, L, CH + CP + 20, 'ceil');
B(PN + 500, L - CP, CH, W, L - CP + 15, CH + CP, 'ceil');
B(PN + 500, L - 130, CH + CP - 25, W, L - 110, CH + CP - 15, 'led', { cast: false });   // 커튼박스 간접 LED
// 벽
B(-150, -150, -STEP - 20, 0, L + 150, CH + 200, 'wall', { wall: true });
B(W, -150, -STEP - 20, W + 150, L + 150, CH + 200, 'wall', { wall: true });
B(0, 0, -STEP, PN, L, CH, 'wall', { wall: true });             // 서측 판넬마감 50
B(W - PN, BY1, 0, W, L, CH, 'panelE', { wall: true });          // 동측 판넬마감 50
// 현관벽 (복도와 공유) Y-150–0, 문 개구 X810–1,910
B(-150, -150, -STEP - 20, 810, 0, CH + 200, 'wall', { wall: true });
B(1910, -150, -STEP - 20, W + 150, 0, CH + 200, 'wall', { wall: true });
B(810, -150, DH, 1910, 0, CH + 200, 'wall');
// 문틀 (객실측·복도측 케이싱)
for (const [ya, yb] of [[0, 16], [-166, -150]]) {
  const fk = ya < 0 ? 'corOak' : 'doorFrame';
  B(760, ya, -STEP, 810, yb, DH + 30, fk, { solid: false });
  B(1910, ya, -STEP, 1960, yb, DH + 30, fk, { solid: false });
  B(760, ya, DH, 1960, yb, DH + 50, fk, { solid: false });
}
B(810, -150, DH - 2, 1910, 0, DH, 'doorFrame', { solid: false });   // 문틀 상부 안쪽면
B(760, -170, -STEP - 20, 1960, 0, -STEP, 'top', { solid: false });   // 현관 문턱 (복도 FL = 현관 FL, 단차 없음 · 가정)
// 창 (X650–2,650 · H900–2,200)
B(-150, L, -STEP, WX0, L + 150, CH + 200, 'wall', { wall: true });
B(WX1, L, -STEP, W + 150, L + 150, CH + 200, 'wall', { wall: true });
B(WX0, L, -STEP, WX1, L + 150, 900, 'wall', { wall: true });
B(WX0, L, 2200, WX1, L + 150, CH + 200, 'wall');
B(WX0 - 10, L - 10, 880, WX1 + 10, L + 40, 900, 'top');                    // 창대 (가정)
B(WX0, L + 60, 900, WX1, L + 80, 2200, 'glass');
for (const x of [WX0, (WX0 + WX1) / 2, WX1]) B(x - 35, L + 30, 900, x + 35, L + 100, 2200, 'winFrame', { solid: false });
B(WX0 - 35, L + 30, 900, WX1 + 35, L + 100, 950, 'winFrame', { solid: false });
B(WX0 - 35, L + 30, 2150, WX1 + 35, L + 100, 2200, 'winFrame', { solid: false });
// 커튼 (쉬어 + 양측 암막, 주름) — 가정
function curtain(x0, x1, y, key, amp) {
  const w = (x1 - x0) / 1000, h = (CH + CP - 60) / 1000;
  const g = new THREE.PlaneGeometry(w, h, Math.max(8, Math.round(w / 0.012)), 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin((x / 0.11) * Math.PI * 2) * amp); }
  g.computeVertexNormals();
  g.translate((x0 + x1) / 2000, (20 + (CH + CP - 40)) / 2000, -y / 1000);
  push(g, key, { cast: key !== 'sheer' });
}
curtain(WX0 - 120, WX0 + 900, L - 55, 'sheer', 0.014);   // 쉬어 반쯤 친 상태 (가정)
curtain(PN + 520, WX0 + 260, L - 105, 'curtain', 0.03);
curtain(WX1 - 260, W - 60, L - 105, 'curtain', 0.03);
addCollider(PN + 500, L - 150, W, L);
B(PN + 500, L - 140, CH + CP - 30, W, L - 30, CH + CP - 20, 'steel', { solid: false });   // 커튼레일

// ---- 욕실 블록 X1,910–3,325 · Y0–2,380 · 문 700 Y922–1,622
B(BW0, 0, 0, BW1, 922, CH, 'wall', { wall: true });
B(BW0, 1622, 0, BW1, 2260, CH, 'wall', { wall: true });
B(BW0, 2260, 0, W, BY1, CH, 'wall', { wall: true });
B(BW0, 922, DH, BW1, 1622, CH, 'wall');
B(1880, 892, 0, 1910, 922, DH + 30, 'bathDoor', { solid: false }); B(1880, 1622, 0, 1910, 1652, DH + 30, 'bathDoor', { solid: false });
B(1880, 892, DH, 1910, 1652, DH + 30, 'bathDoor', { solid: false });
// 욕실 내부 마감
B(BW1, 0, -20, W, 2260, 0, 'tileBath');
B(BW1, 0, 0.5, W, 785, 2, 'tileShower');
B(BW1, -1, 0, W, 4, CH, 'tileWall', { solid: false });           // 남측 벽 타일
B(BW1, 2256, 0, W, 2260, CH, 'tileWall', { solid: false });       // 북측
B(BW1, 0, 0, BW1 + 4, 922, CH, 'tileWall', { solid: false }); B(BW1, 1622, 0, BW1 + 4, 2260, CH, 'tileWall', { solid: false }); B(BW1, 922, DH, BW1 + 4, 1622, CH, 'tileWall', { solid: false });
B(W - 4, 0, 0, W, 2260, CH, 'tileWall', { solid: false });       // 동측 구조벽
B(BW1, 922, 0, BW0 + 120, 1622, 6, 'top', { solid: false });      // 문턱 (가정)
// 반벽 100 H1,050 + 고정유리 10T (X2,630–3,325 · Y785–885)
B(2630, 785, 0, W, 885, 1050, 'tileWall', { wall: true });
B(2625, 780, 1050, W, 890, 1070, 'top', { solid: false });
B(2630, 825, 1070, W, 845, CH, 'glassShower', { solid: false });
B(2628, 822, 1070, 2636, 848, CH, 'chrome', { solid: false });
// 덧댐벽 150 (X3,175–3,325 · Y885–1,700) + 니치 + 플러시 거울장
B(3175, 885, 0, W, 1700, CH, 'tileWall', { wall: true });
B(3176, 900, 1150, 3180, 1685, 1300, 'black', { solid: false });              // 니치 그림자
B(3180, 900, 1150, 3240, 1685, 1153, 'tileWall', { solid: false });
B(3170, 885, 1350, 3176, 1700, 2050, 'mirror', { solid: false });              // 거울장 W815 × H600 (예시)
B(3168, 885, 1338, 3175, 1700, 1350, 'led', { solid: false });
// 세면기 W500 × D420 상단 H850 (X2,755–3,175 · Y1,100–1,600)
B(2755, 1100, 700, 3175, 1600, 850, 'porcelain', { round: 25, seg: 3, solid: true });
B(2795, 1140, 820, 3115, 1560, 852, 'steel', { solid: false });     // 볼 (단순화)
B(2800, 1145, 836, 3110, 1555, 853, 'porcelain', { round: 30, seg: 3, solid: false });
CYL(3130, 1350, 850, 1060, 14, 'chrome', { solid: false });          // 수전
B(3000, 1340, 1040, 3130, 1360, 1060, 'chrome', { solid: false, round: 8 });
CYL(2955, 1350, 852, 856, 18, 'chrome', { solid: false });
CYL(3060, 1350, 540, 700, 16, 'chrome', { solid: false });           // 노출 P트랩
// 양변기 일체형 W380 × D680 (탱크 X3,125–3,325 · Y1,760–2,140)
B(3125, 1760, 0, W - 5, 2140, 720, 'porcelain', { round: 40, seg: 3, solid: true });
LATHE(2900, 1950, 0, [[0, 0], [150, 0], [170, 120], [215, 300], [235, 390], [240, 420], [0, 420]], 'porcelain', { sx: 1.06, sy: 0.75, solid: [2645, 1770, 3125, 2130] });
B(2650, 1775, 420, 3120, 2125, 440, 'porcelain', { round: 10, solid: false });
B(3260, 2160, 700, 3320, 2240, 800, 'chrome', { solid: false, round: 6 });      // 휴지걸이
// 샤워: 레인 컬럼 Y440 · 헤드 Ø250 H2,150 · 배수구 150
CYL(3300, 440, 1000, 2150, 14, 'chrome', { solid: false });
B(3060, 425, 2140, 3300, 455, 2160, 'chrome', { solid: false });
CYL(3060, 440, 2120, 2140, 125, 'chrome', { solid: false, seg: 48 });
B(3285, 400, 980, 3320, 480, 1060, 'chrome', { solid: false, round: 8 });
B(2625, 365, 2.5, 2775, 515, 4, 'steel', { solid: false });
B(BW1, 0, CH - 50, W, 60, CH, 'led', { solid: false });                    // 샤워 천장 LED 코브
B(3100, 1500, CH - 3, 3240, 1640, CH, 'joint', { solid: false });          // 환기구
B(2250, 1700, CH - 2, 2700, 2150, CH - 1, 'top', { solid: false });         // 점검구 450

// ---- 서측 가구 (판넬면 X50 기준)
const K0 = 800, KS = 1400, K1 = 2000;
// 주방 1,200: 싱크 600 + 세탁건조 600 (문짝 없음, 드럼 노출), 상판 H900
B(X0, K0, 0, X0 + 600, KS, 870, 'furn');
B(X0 + 600, K0 + 3, 90, X0 + 618, KS - 3, 870, 'furnH', { round: 2, solid: false });
B(X0 + 600, K0 + 3, 478, X0 + 619, KS - 3, 482, 'joint', { solid: false });
B(X0 + 10, K0, 0, X0 + 560, KS, 90, 'black', { solid: false });   // 걸레받이 (가정)
B(X0, KS, 0, X0 + 600, K1, 870, 'furn');
B(X0 + 590, KS + 10, 90, X0 + 604, K1 - 10, 860, 'washer', { round: 8, seg: 3, solid: false });
B(X0 + 600, KS + 20, 740, X0 + 606, K1 - 20, 840, 'washer', { solid: false });
B(X0 + 603, KS + 380, 775, X0 + 607, KS + 520, 810, 'glassDark', { solid: false });   // 표시창
{ const g = new THREE.TorusGeometry(0.17, 0.022, 16, 64); g.rotateY(Math.PI / 2); const c = W2(X0 + 610, (KS + K1) / 2, 470); g.translate(c.x, c.y, c.z); push(g, 'chrome'); }
{ const g = new THREE.SphereGeometry(0.16, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 0.25, 1); g.rotateZ(-Math.PI / 2); const c = W2(X0 + 604, (KS + K1) / 2, 470); g.translate(c.x, c.y, c.z); push(g, 'glassDark'); }
B(X0, K0, 870, X0 + 600, K1, 900, 'top');
B(X0 + 100, K0 + 75, 885, X0 + 500, K0 + 525, 901, 'steel', { solid: false });     // 싱크볼 450×400 (가정)
B(X0 + 115, K0 + 90, 880, X0 + 485, K0 + 510, 902, 'black', { solid: false });
CYL(X0 + 45, (K0 + KS) / 2, 900, 1100, 13, 'chrome', { solid: false });
{ const curve = new THREE.CatmullRomCurve3([W2(X0 + 45, (K0 + KS) / 2, 1100), W2(X0 + 45, (K0 + KS) / 2, 1190), W2(X0 + 110, (K0 + KS) / 2, 1220), W2(X0 + 200, (K0 + KS) / 2, 1150)]); push(new THREE.TubeGeometry(curve, 24, 0.012, 12), 'chrome'); }
B(X0 + 50, 1610, 900, X0 + 570, 1910, 906, 'induction', { solid: false, round: 3 });   // 인덕션 300×520 (세탁기 위)
for (const yy of [1700, 1830]) { const g = new THREE.TorusGeometry(0.07, 0.003, 6, 48); g.rotateX(Math.PI / 2); const c = W2(X0 + 330, yy, 907); g.translate(c.x, c.y, c.z); push(g, 'joint'); }
// 싱크 상부장 2단 H1,600–2,400 · 선반 H2,000 (제안) · D350 · 문 없음
const UD = 350;
B(X0, K0, 1600, X0 + UD, K0 + 18, CH, 'furn', { solid: false }); B(X0, KS - 18, 1600, X0 + UD, KS, CH, 'furn', { solid: false });
for (const z of [1600, 1991, CH - 18]) B(X0, K0 + 18, z, X0 + UD, KS - 18, z + 18, 'furn', { solid: false });
B(X0, K0 + 18, 1618, X0 + 4, KS - 18, CH - 18, 'top', { solid: false });
B(X0, K0, 900, X0 + 3, K1, 1600, 'top', { solid: false });    // 주방 벽 (상판과 같은 라이트 스톤, 가정)
// 후드장 600 (H1,620–2,400, 문짝) + 후드 스트립
B(X0, KS, 1620, X0 + UD, K1, CH, 'furn', { solid: false });
B(X0 + UD, KS + 3, 1625, X0 + UD + 18, K1 - 3, CH - 5, 'furnH', { solid: false, round: 2 });
B(X0, KS, 1590, X0 + UD + 30, K1, 1620, 'steel', { solid: false });
B(X0 + 40, KS + 40, 1588, X0 + UD + 10, K1 - 40, 1591, 'led', { solid: false });
// 소품: 그릇·컵 (가정)
for (let i = 0; i < 3; i++) LATHE(X0 + 170, K0 + 140 + i * 110, 2009, [[0, 0], [30, 0], [42, 80], [44, 95], [0, 95]], 'porcelain', { seg: 24 });
for (let i = 0; i < 2; i++) LATHE(X0 + 170, K0 + 420, 1618 + i * 22, [[0, 0], [70, 0], [110, 40], [120, 22], [0, 22]], 'porcelain', { seg: 32 });
// 냉장고장 600 D600 H2,400: 언더카운터 냉장+냉동 · 포트 니치 H850–1,250 · 상부 수납
{
  const F0 = 2000, F1 = 2600;
  B(X0, F0, 0, X0 + 600, F1, 850, 'furn'); B(X0, F0, 1250, X0 + 600, F1, CH, 'furn', { solid: false });
  B(X0, F0, 850, X0 + 600, F0 + 18, 1250, 'furn', { solid: false }); B(X0, F1 - 18, 850, X0 + 600, F1, 1250, 'furn', { solid: false });
  B(X0 + 600, F0 + 4, 90, X0 + 618, F1 - 4, 840, 'furnH', { round: 2, solid: false });
  B(X0 + 600, F0 + 4, 1260, X0 + 618, F1 - 4, CH - 5, 'furnH', { round: 2, solid: false });
  B(X0 + 150, F0 + 18, 850, X0 + 160, F1 - 18, 1250, 'wall', { solid: false });
  B(X0 + 150, F0 + 18, 850, X0 + 600, F1 - 18, 862, 'top', { solid: false });
  B(X0 + 160, F0 + 18, 1236, X0 + 600, F1 - 18, 1240, 'led', { solid: false });
  CYL(X0 + 375, (F0 + F1) / 2, 862, 872, 85, 'black', { solid: false });
  LATHE(X0 + 375, (F0 + F1) / 2, 872, [[0, 0], [75, 0], [78, 30], [74, 200], [60, 240], [0, 245]], 'kettle', { seg: 40 });
  B(X0 + 600, F0 + 290, 300, X0 + 625, F0 + 310, 700, 'chrome', { solid: false, round: 5 });
}
// 화장대 600 D500 (Y2,600–3,200): 상판 H700–730, 서랍 H600–700, 거울 450×980 H920–1,900, 조명 H2,100–2,250
let VC;
{
  const V0 = 2600, V1 = 3200; VC = (V0 + V1) / 2;
  B(X0, V0, 700, X0 + 500, V1, 730, 'furnH', { round: 3, solid: true });
  B(X0, V0, 600, X0 + 500, V1, 700, 'furn', { solid: false });
  B(X0 + 500, V0 + 3, 603, X0 + 512, V1 - 3, 697, 'furnH', { round: 2, solid: false });
  B(X0, VC - 225, 920, X0 + 12, VC + 225, 1900, 'mirror', { round: 6, solid: false });
  B(X0, VC - 225, 2100, X0 + 120, VC + 225, 2250, 'top', { solid: false, round: 4 });
  B(X0 + 5, VC - 215, 2097, X0 + 115, VC + 215, 2101, 'led', { solid: false });
  LATHE(X0 + 250, VC + 60, 0, [[0, 0], [150, 0], [150, 20], [40, 30], [40, 400], [195, 405], [195, 440], [180, 450], [0, 452]], 'stool', { solid: [X0 + 55, VC - 135, X0 + 445, VC + 255] });
  B(X0 + 330, VC - 120, 730, X0 + 420, VC + 10, 800, 'black', { round: 12, solid: false });    // 헤어드라이어 (제안, 단순화)
}
// 원탁 Ø600 + 의자 Ø350 ×2 (가정) · TV 55" 1,230 벽걸이 H1,020–1,730
{
  const cy = 4000, cx = X0 + 300;
  LATHE(cx, cy, 0, [[0, 0], [200, 0], [200, 15], [40, 25], [35, 690], [300, 700], [300, 730], [0, 730]], 'furnH', { seg: 64, solid: [cx - 300, cy - 300, cx + 300, cy + 300] });
  for (const yy of [cy - 475, cy + 475]) LATHE(cx, yy, 0, [[0, 0], [150, 0], [150, 15], [25, 25], [25, 420], [175, 425], [178, 450], [165, 462], [0, 464]], 'stool', { seg: 48, solid: [cx - 175, yy - 175, cx + 175, yy + 175] });
  B(X0, 3385, 1020, X0 + 40, 4615, 1730, 'black', { round: 4, solid: false });
  B(X0 + 40, 3392, 1027, X0 + 41, 4608, 1723, 'screen', { solid: false });
  LATHE(cx - 40, cy + 120, 730, [[0, 0], [45, 0], [48, 100], [40, 160], [0, 165]], 'porcelain', { seg: 32 });   // 꽃병 소품 (가정)
}
// 오픈 옷장 600 D500 (Y4,800–5,400): 상부 선반 H2,100 · 행거봉 H2,000 · 하부 서랍 H80–600 · 상단 H2,400
{
  const R0 = 4800, R1 = L, a = R0 + 18, b = R1;
  B(X0, R0, 0, X0 + 500, R0 + 18, CH, 'furn');
  B(X0, R0, CH - 18, X0 + 500, R1, CH, 'furn', { solid: false });
  B(X0, a, 2100, X0 + 500, b, 2118, 'furn', { solid: false });
  B(X0, a, 0, X0 + 500, b, 80, 'furn'); B(X0, a, 80, X0 + 500, b, 600, 'furn');
  B(X0 + 500, a + 4, 85, X0 + 512, b - 4, 595, 'furnH', { round: 2, solid: false });
  B(X0 + 500, a + 4, 338, X0 + 513, b - 4, 342, 'joint', { solid: false });
  { const g = new THREE.CylinderGeometry(0.0125, 0.0125, (b - a - 20) / 1000, 24); g.rotateX(Math.PI / 2); const c = W2(X0 + 250, (a + b) / 2, 2000); g.translate(c.x, c.y, c.z); push(g, 'chrome'); }
  for (const yy of [a + 140, a + 260]) { B(X0 + 70, yy - 40, 1150, X0 + 430, yy + 40, 1960, 'garment', { round: 35, seg: 3, solid: false }); }
  B(X0 + 80, a + 330, 2118, X0 + 420, a + 520, 2240, 'linen', { round: 15, solid: false });   // 접힌 담요 (가정)
  B(X0 + 2, a + 40, 2125, X0 + 470, a + 44, 2128, 'led', { solid: false });
}
// 침대벽: 헤드보드 전폭 H1,200 · 60T + 상단 LED
B(HX, BY1, 0, HX + HB, L, 1200, 'headboard', { round: 3 });
B(HX - 8, BY1, 1196, HX, L, 1203, 'led', { solid: false });
for (const y of [3000, 4000, 5000]) B(W - PN - 2, y - 1.5, 1200, W - PN, y + 1.5, CH, 'joint', { solid: false });
// 퀸 침대 1,500 × 2,000 (Y3,140–4,640)
const BYS = 3140, BYE = 4640;
B(HX - 1900, BYS + 100, 0, HX - 100, BYE - 100, 100, 'black', { solid: false });
B(HX - 2000, BYS, 100, HX, BYE, 300, 'bedbase', { round: 8, seg: 3 });
B(HX - 1990, BYS + 10, 300, HX - 10, BYE - 10, 540, 'linen', { round: 60, seg: 4 });
B(HX - 2030, BYS - 25, 490, HX - 5, BYE + 25, 585, 'linen', { round: 45, seg: 4 });
B(HX - 1780, BYS - 30, 570, HX - 1340, BYE + 30, 600, 'runner', { round: 12, seg: 3 });
for (const yy of [BYS + 375, BYE - 375]) {
  B(HX - 400, yy - 335, 585, HX - 30, yy + 335, 770, 'pillow', { round: 80, seg: 5 });
  B(HX - 560, yy - 310, 585, HX - 300, yy + 310, 720, 'pillow', { round: 60, seg: 5 });
}
// 협탁 400 ×2
{
  const NB0 = BYS - 400, NB1 = BYS, NX0 = HX - 400;
  B(NX0, NB0, 470, HX, NB1, 500, 'furnH', { round: 2 });
  B(NX0 + 5, NB0 + 5, 350, HX, NB1 - 5, 470, 'furn', { solid: false });
  for (const [lx, ly] of [[NX0 + 7, NB0 + 7], [NX0 + 7, NB1 - 37], [HX - 37, NB0 + 7], [HX - 37, NB1 - 37]]) B(lx, ly, 0, lx + 30, ly + 30, 350, 'furn');
  B(NX0 - 6, NB0 + 6, 353, NX0 + 5, NB1 - 6, 467, 'furnH', { round: 2, solid: false });
  B(NX0 + 130, (NB0 + NB1) / 2 - 125, 0, NX0 + 380, (NB0 + NB1) / 2 + 125, 300, 'bin', { round: 8 });
  addCollider(NX0, NB0, HX, NB1);
  const NW0 = BYE, NW1 = BYE + 400;
  B(NX0 + 20, NW0 + 20, 0, HX, NW1 - 20, 60, 'black', { solid: false });
  B(NX0, NW0, 60, HX, NW1, 500, 'furn', { round: 2 });
  B(NX0 - 13, NW0 + 4, 64, NX0, NW1 - 4, 262, 'furnH', { round: 2, solid: false });
  B(NX0 - 13, NW0 + 4, 268, NX0, NW1 - 4, 466, 'furnH', { round: 2, solid: false });
  B(NX0 + 150, NW0 + 120, 500, NX0 + 260, NW0 + 200, 560, 'black', { round: 10, solid: false });   // 탁상시계 (가정)
  for (const yy of [(NB0 + NB1) / 2, (NW0 + NW1) / 2]) {   // 벽부등
    B(HX - 20, yy - 60, 990, HX, yy + 60, 1110, 'brass', { solid: false, round: 4 });
    LATHE(HX - 90, yy, 1000, [[0, 0], [55, 0], [70, 110], [0, 110]], 'led', { seg: 32, cast: false });
  }
}
// 다운라이트 (X900 · Y675/2,025/3,375/4,725)
const DLS = [675, 2025, 3375, 4725].map((y) => [900, y]);
for (const [x, y] of DLS) { CYL(x, y, CH - 6, CH, 48, 'steel', { solid: false }); CYL(x, y, CH - 8, CH - 6, 38, 'ledDim', { solid: false }); }
// 욕실 다운라이트 Ø75
for (const [x, y] of [[2600, 1250], [2450, 420]]) { CYL(x, y, CH - 6, CH, 38, 'steel', { solid: false }); CYL(x, y, CH - 8, CH - 6, 15, 'ledDim', { solid: false }); }

// =============== 복도 (v20261215b: 참고 이미지 느낌 · 다운라이트 + 스텝등만 · 회색 데코타일) ===============
ZONE = 'corr';
B(COR_XW - 200, COR_Y0 - 500, COR_FL - 20, COR_XE + 200, COR_Y1, COR_FL, 'deco');
B(COR_XW - 200, COR_Y0 - 500, COR_CH, COR_XE + 200, COR_Y1, COR_CH + 30, 'corCeil');
// 문 개구: 북측 403(-6,300~-5,200) · 402(-2,800~-1,700) · A1(810~1,910) / 남측 EV · 계단 · 객실
const N_OPEN = [[-6300, -5200], [-2800, -1700], [810, 1910]];
const S_OPEN = [[-6150, -3550, 'ev'], [-3250, -2150, 'stair'], [55, 1155, 'room']];
// 벽 직물 마감 + 라이트 오크 걸레받이 H80 (가정). LED 라인 없음
function corWall(side, gaps) {
  const y0 = side === 'N' ? COR_Y1 - 4 : COR_Y0 - 150, y1 = side === 'N' ? COR_Y1 : COR_Y0;
  const xs = [COR_XW]; for (const g of gaps) xs.push(g[0], g[1]); xs.push(COR_XE);
  for (let i = 0; i < xs.length; i += 2) if (xs[i + 1] > xs[i]) B(xs[i], y0, COR_FL, xs[i + 1], y1, COR_CH, 'corWall', { wall: true });
  for (const g of gaps) if (g[2] !== 'ev') B(g[0], y0, DH, g[1], y1, COR_CH, 'corWall');
  const ys = side === 'N' ? [COR_Y1 - 18, COR_Y1 - 4] : [COR_Y0, COR_Y0 + 18];
  for (let i = 0; i < xs.length; i += 2) if (xs[i + 1] > xs[i]) B(xs[i], ys[0], COR_FL, xs[i + 1], ys[1], COR_FL + 80, 'skirting', { solid: false });
}
corWall('N', N_OPEN.map((g) => [...g, 'room']));
corWall('S', S_OPEN);
for (const [a, b] of [[COR_XW, -6300], [-5200, -2800], [-1700, -150]]) B(a, -150, COR_FL, b, 0, COR_CH, 'corWall', { wall: true });
for (const [a, b] of [[-6300, -5200], [-2800, -1700]]) B(a, -150, DH, b, 0, COR_CH, 'corWall');
// 객실문 포털: 라이트 오크 깊은 문틀(벽에서 25 돌출, 폭 70) + 옆 세로 루버 판넬(폭 300, 깊이 18) + 조명 번호판 (참고 이미지 기준, 치수 가정)
const corSigns = [];
function doorPortal(xa, xb, side, num, slatSide, leaf = true) {
  const yIn = side === 'N' ? COR_Y1 : COR_Y0, sg = side === 'N' ? 1 : -1;   // sg: 벽 안쪽 방향
  const Y = (d0, d1) => { const a = yIn + sg * d0, b = yIn + sg * d1; return [Math.min(a, b), Math.max(a, b)]; };  // d: 벽 속 깊이(음수 = 복도로 돌출)
  // 문짝 (벽 속 40~80) — A1은 열리는 문짝이 따로 있으므로 생략
  if (leaf) { const [a, b] = Y(40, 80); B(xa, a, COR_FL, xb, b, DH, 'corDoor', { wall: true, solid: true }); }
  // 문틀 안쪽 면 (문설주·상부)
  { const [a, b] = Y(0, 80); B(xa, a, COR_FL, xa + 2, b, DH, 'corOak', { solid: false }); B(xb - 2, a, COR_FL, xb, b, DH, 'corOak', { solid: false }); }
  { const [a, b] = Y(0, 80); B(xa, a, DH - 2, xb, b, DH, 'corOak', { solid: false }); }
  // 포털 케이싱: 좌우 70 + 상부 70, 돌출 25
  { const [a, b] = Y(-25, 2);
    B(xa - 70, a, COR_FL, xa, b, DH + 70, 'corOak', { solid: false });
    B(xb, a, COR_FL, xb + 70, b, DH + 70, 'corOak', { solid: false });
    B(xa - 70, a, DH, xb + 70, b, DH + 70, 'corOak', { solid: false }); }
  // 문턱
  { const [a, b] = Y(0, 150); B(xa - 70, a, COR_FL - 20, xb + 70, b, COR_FL, 'top', { solid: false }); }
  // 레버 손잡이 (복도측)
  { const lx = xa + 60, [a, b] = Y(-32, 0); B(lx, a, 960, lx + 160, b, 1000, 'chrome', { solid: false, round: 6 }); }
  // 루버 판넬
  const sw = 300, gap = 12;
  const s0 = slatSide === 'L' ? xa - 70 - gap - sw : xb + 70 + gap, s1 = s0 + sw;
  { const [a, b] = Y(-18, 0); B(s0, a, COR_FL, s1, b, COR_CH, 'corOak', { solid: false }); }
  { const [a, b] = Y(-19, -18); for (let x = s0 + 22; x < s1 - 10; x += 30) B(x, a, COR_FL + 80, x + 12, b, COR_CH, 'slatGap', { solid: false }); }
  corSigns.push({ x: (s0 + s1) / 2, y: yIn - sg * 20, text: num });
}
doorPortal(-6300, -5200, 'N', '403', 'L');
doorPortal(-2800, -1700, 'N', '402', 'L');
doorPortal(810, 1910, 'N', 'A1', 'L', false);
doorPortal(55, 1155, 'S', '408', 'R');
// 조명 번호판: 밝은 아크릴 글자 (백라이트 느낌, 가정)
for (const s of corSigns) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
  c.clearRect(0, 0, 256, 128); c.fillStyle = '#fffaf0'; c.font = 'bold 92px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.text, 128, 68);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshStandardMaterial({ map: tx, transparent: true, emissiveMap: tx, emissive: new THREE.Color('#fff4e2'), emissiveIntensity: 1.6, roughness: 0.5, depthWrite: false }));
  m.position.copy(W2(s.x, s.y, 1640)); if (s.y < COR_Y0 + 100) m.rotation.y = Math.PI; scene.add(m);
}
// 엘리베이터 홀 (깊이 300 리세스) + 스테인리스 문
{
  const [ea, eb] = [-6150, -3550], [da, db] = [-5356, -4023];
  B(ea - 150, COR_Y0 - 300, COR_FL, ea, COR_Y0, COR_CH, 'corWall', { wall: true }); B(eb, COR_Y0 - 300, COR_FL, eb + 150, COR_Y0, COR_CH, 'corWall', { wall: true });
  B(ea, COR_Y0 - 450, COR_FL, da, COR_Y0 - 300, COR_CH, 'corWall', { wall: true }); B(db, COR_Y0 - 450, COR_FL, eb, COR_Y0 - 300, COR_CH, 'corWall', { wall: true });
  B(da, COR_Y0 - 450, COR_FL + 2100, db, COR_Y0 - 300, COR_CH, 'corWall');
  B(ea, COR_Y0 - 300, COR_FL - 20, eb, COR_Y0, COR_FL, 'deco');
  B(da - 60, COR_Y0 - 305, COR_FL, db + 60, COR_Y0 - 298, COR_FL + 2160, 'evSteel', { solid: false });
  B(da, COR_Y0 - 312, COR_FL, (da + db) / 2 - 3, COR_Y0 - 305, COR_FL + 2100, 'evSteel', { wall: true, solid: true });
  B((da + db) / 2 + 3, COR_Y0 - 312, COR_FL, db, COR_Y0 - 305, COR_FL + 2100, 'evSteel', { wall: true, solid: true });
  B(ea, COR_Y0 - 300, COR_FL, eb, COR_Y0 - 290, COR_FL + 80, 'skirting', { solid: false });
  addCollider(ea, COR_Y0 - 450, eb, COR_Y0 - 290);
}
// 계단 방화문 1,000 (닫힘) + 라이트 오크 문틀
B(-3250, COR_Y0 - 80, COR_FL, -2150, COR_Y0 - 40, COR_FL + DH, 'fireDoor', { wall: true, solid: true });
B(-3250, COR_Y0 - 150, COR_FL - 20, -2150, COR_Y0, COR_FL, 'top', { solid: false });
B(-3100, COR_Y0 - 40, COR_FL + 1000, -2550, COR_Y0 - 20, COR_FL + 1040, 'steel', { solid: false, round: 8 });
B(-3300, COR_Y0, COR_FL, -3250, COR_Y0 + 25, COR_FL + DH + 50, 'corOak', { solid: false }); B(-2150, COR_Y0, COR_FL, -2100, COR_Y0 + 25, COR_FL + DH + 50, 'corOak', { solid: false }); B(-3300, COR_Y0, COR_FL + DH, -2100, COR_Y0 + 25, COR_FL + DH + 50, 'corOak', { solid: false });
addCollider(-3250, COR_Y0 - 150, -2150, COR_Y0);
// 동측 끝 벽 + 발코니문 800 (Y-1,325~-525) · 서측 끝 (표현 범위 끝, 가정)
{
  const ya = COR_Y0 + 150, yb = COR_Y0 + 950;
  B(COR_XE, COR_Y0 - 150, COR_FL, COR_XE + 150, ya, COR_CH, 'corWall', { wall: true });
  B(COR_XE, yb, COR_FL, COR_XE + 150, COR_Y1, COR_CH, 'corWall', { wall: true });
  B(COR_XE, ya, COR_FL + DH, COR_XE + 150, yb, COR_CH, 'corWall');
  B(COR_XE + 40, ya, COR_FL, COR_XE + 70, yb, COR_FL + DH, 'fireDoor', { wall: true, solid: true });
  B(COR_XE + 35, ya + 100, COR_FL + 900, COR_XE + 75, yb - 100, COR_FL + 1900, 'glass', { solid: false });
  B(COR_XW - 150, COR_Y0 - 150, COR_FL, COR_XW, COR_Y1, COR_CH, 'corWall', { wall: true });
  B(COR_XE, COR_Y0, COR_FL, COR_XE + 4, COR_Y1, COR_FL + 80, 'skirting', { solid: false });
  B(COR_XW, COR_Y0, COR_FL, COR_XW + 18, COR_Y1, COR_FL + 80, 'skirting', { solid: false });
}
// 천장 매입 다운라이트 (복도 중앙선, 간격 약 1,600 가정) — 복도 조명은 이것과 스텝등뿐
const COR_MID = (COR_Y0 + COR_Y1) / 2;
const COR_DL = []; for (let x = -6500; x <= 1900; x += 1600) COR_DL.push([x, COR_MID]);
for (const [x, y] of COR_DL) { CYL(x, y, COR_CH - 6, COR_CH, 45, 'steel', { solid: false }); CYL(x, y, COR_CH - 8, COR_CH - 6, 35, 'corDown', { solid: false }); }
// 스텝등: 벽 하부 매입 (바닥 위 250, 폭 110 × 높이 60, 가정) — 북측 문 사이 / 남측 번갈아
const STEP_L = [[-6650, 'N'], [-4650, 'N'], [-3700, 'N'], [-1150, 'N'], [-150, 'N'], [2020, 'N'], [-6450, 'S'], [-1800, 'S'], [1500, 'S']];
for (const [x, side] of STEP_L) {
  const yf = side === 'N' ? COR_Y1 - 4 : COR_Y0, sg = side === 'N' ? -1 : 1;
  const yy = (d0, d1) => [Math.min(yf + sg * d0, yf + sg * d1), Math.max(yf + sg * d0, yf + sg * d1)];
  let [a, b] = yy(0, 6); B(x - 60, a, COR_FL + 220, x + 60, b, COR_FL + 290, 'corOak', { solid: false, round: 3 });
  [a, b] = yy(6, 8); B(x - 45, a, COR_FL + 224, x + 45, b, COR_FL + 236, 'stepLight', { solid: false });
}
ZONE = 'room';
flush();

// =============== 베이크 라이트맵 (v20261215c) ===============
// Blender 4.2 Cycles로 낮/밤 확산광(직접+간접, 다중 반사)을 2번째 UV에 굽고, 실시간 조명은 정반사(하이라이트)만 담당.
// lm/lm_20261215c.json = 지오메트리(2번째 UV 포함) + 낮/밤 라이트맵. ?nolm=1 이면 끄고 이전 방식(프로브 GI)으로.
const LM = { ok: false, tex: {}, mats: new Map(), man: null };
const BOX = {
  room: { min: W2(0, L, 0), max: W2(W, 0, CH), pos: W2(1500, 3300, 1300) },
  corr: { min: W2(COR_XW, COR_Y1, COR_FL), max: W2(COR_XE, COR_Y0, COR_CH), pos: W2(-1500, COR_Y0 + 660, 1200) },
};
for (const b of Object.values(BOX)) { const a = b.min.clone().min(b.max), c = b.min.clone().max(b.max); b.min = a; b.max = c; }
function patchLM(m, zone) {
  const box = BOX[zone] || BOX.room;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.bpMin = { value: box.min }; sh.uniforms.bpMax = { value: box.max }; sh.uniforms.bpPos = { value: box.pos };
    sh.vertexShader = 'varying vec3 vBPWorld;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vBPWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBPWorld; uniform vec3 bpMin, bpMax, bpPos;\nvec3 bpProject(vec3 r){ vec3 rr = normalize(r); vec3 f = (bpMax - vBPWorld) / rr; vec3 g = (bpMin - vBPWorld) / rr; vec3 t = max(f, g); float d = min(min(t.x, t.y), t.z); return normalize(vBPWorld + rr * d - bpPos); }')
      .replace('reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n\t\treflectVec = bpProject( reflectVec );')
      .replace('#include <lights_fragment_maps>', '\tirradiance = vec3( 0.0 );\n#include <lights_fragment_maps>\n\tiblIrradiance = vec3( 0.0 );')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directDiffuse = vec3( 0.0 );');
  };
  m.customProgramCacheKey = () => 'lm_' + zone;
}
function lmMat(key, zone) {
  const k = key + '|' + zone;
  if (!LM.mats.has(k)) {
    const m = makeMat(key, zone); m.userData.lm = true;
    patchLM(m, zone);
    LM.mats.set(k, m); matCache.set(k + '|lm', m);
  }
  return LM.mats.get(k);
}
if (!params.get('nolm')) {
  try {
    const man = await (await fetch('./lm/lm_20261215c.json')).json();
    const useLow = params.get('lmlow') && man.low;   // 기본: 폰도 2048 (얇은 루버 번짐 방지)
    const files = useLow ? man.low : man.tex;
    const tl = new THREE.TextureLoader();
    const loadT = (f) => new Promise((res, rej) => tl.load('./lm/' + f, (t) => { t.channel = 1; t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; res(t); }, undefined, rej));
    // 현재 시간대 라이트맵만 먼저 받고, 다른 시간대는 시작 후 백그라운드로 (폰 첫 로딩 용량 절약)
    const other = TOD === 'day' ? 'night' : 'day';
    const [bin, tCur] = await Promise.all([fetch('./lm/' + man.geo).then((r) => r.arrayBuffer()), loadT(files[TOD])]);
    LM.tex = { [TOD]: tCur, [other]: null }; LM.man = man;
    LM.loadOther = () => loadT(files[other]).then((t) => { LM.tex[other] = t; if (TOD === other) applyLighting(); });
    const byName = new Map(staticMeshes.map((m) => [m.name, m]));
    for (const e of man.meshes) {
      const m = byName.get(e.name); if (!m) continue;
      if ((CFG.lighting.lmExclude || []).includes(m.userData.static.key)) continue;   // 커튼 등 얇은 주름 면은 실시간 조명 유지
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, e.pos, e.v * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, e.nrm, e.v * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, e.uv, e.v * 2), 2));
      g.setAttribute('uv1', new THREE.BufferAttribute(new Uint16Array(bin, e.uv1, e.v * 2), 2, true));
      g.setIndex(new THREE.BufferAttribute(e.v > 65535 ? new Uint32Array(bin, e.idx, e.i) : new Uint16Array(bin, e.idx, e.i), 1));
      g.computeBoundingSphere();
      m.geometry.dispose(); m.geometry = g;
      const { key, zone } = m.userData.static;
      m.material = lmMat(key, zone); m.userData.lmApplied = true;
    }
    LM.ok = true;
  } catch (e) { console.warn('라이트맵 없음 → 프로브 GI로', e); }
}

// =============== 문 (열림) ===============
const doors = [];
function makeDoor(id, label, hinge, len, thick, z0, z1, key, zone, maxA, extras) {
  const g = new THREE.Group(); g.position.copy(W2(hinge[0], hinge[1], 0));
  const geos = [];
  const leaf = new THREE.BoxGeometry(len / 1000, (z1 - z0) / 1000, thick / 1000);
  leaf.translate(-len / 2000, (z0 + z1) / 2000, 0); geos.push(leaf);
  const m = groupMesh(geos, key, zone); g.add(m);
  for (const [ex, k] of extras) { const mm = groupMesh([ex], k, zone); g.add(mm); }
  scene.add(g);
  const d = { id, label, g, hinge, len, angle: 0, target: 0, maxA, sign: 1 };
  doors.push(d); return d;
}
// 현관문 1,100 (경첩 동측 X1,910) — 실내 안여닫이 (가정)
{
  const ex = [];
  const lever = (yy) => { const b = new THREE.BoxGeometry(0.14, 0.03, 0.03); b.translate(-0.95 + 0.07, 1.0, yy); return b; };
  ex.push([lever(0.045), 'chrome']); ex.push([lever(-0.045), 'chrome']);
  const rose = new THREE.CylinderGeometry(0.03, 0.03, 0.12, 24); rose.rotateX(Math.PI / 2); rose.translate(-0.95, 1.0, 0); ex.push([rose, 'chrome']);
  const reader = new THREE.BoxGeometry(0.06, 0.18, 0.02); reader.translate(-0.95, 1.22, 0.03); ex.push([reader, 'black']);
  const closer = new THREE.BoxGeometry(0.3, 0.05, 0.05); closer.translate(-0.25, 2.06 + 0.0, -0.045); ex.push([closer, 'steel']);
  // 문 하부 100 (FL-100 시작) — 문짝 Z -92~2,100
  const d = makeDoor('entry', '현관문', [1910, -80], 1100, 40, -STEP + 8, DH - 4, 'doorOak', 'room', 85 * Math.PI / 180, ex);
  // 복도측 문짝 면은 복도 프로브, 실내는 객실 프로브 — 단순화를 위해 복도 프로브 사용
}
// 욕실문 700 (경첩 Y922) — 욕실 안여닫이
{
  const ex = [];
  const lv = (zz) => { const b = new THREE.BoxGeometry(0.12, 0.025, 0.025); b.translate(-0.62 + 0.06, 1.0, zz); return b; };
  ex.push([lv(0.04), 'chrome']); ex.push([lv(-0.04), 'chrome']);
  const d = makeDoor('bath', '욕실문', [1945, 922], 700, 40, 6, DH - 4, 'bathDoor', 'room', 92 * Math.PI / 180, ex);
  // 문짝 방향: 기본 박스는 -X 방향 → 욕실문은 +Y 방향이 닫힘 위치이므로 그룹 기본 회전 -90°
  d.base = -Math.PI / 2; d.sign = 1;
}
for (const d of doors) d.base = d.base ?? 0;
function leafPoints(d) {
  const phi = d.g.rotation.y; const pts = [];
  // 로컬 (-s,0,0) → 월드 (-s cos φ, 0, s sin φ) → 평면 (x, -z)
  for (let s = 0; s <= d.len; s += 120) pts.push([d.hinge[0] - s * Math.cos(phi), d.hinge[1] - s * Math.sin(phi)]);
  return pts;
}
function updateDoors(dt) {
  for (const d of doors) {
    const sp = 2.2 * dt;
    if (Math.abs(d.target - d.angle) > 1e-3) d.angle += Math.sign(d.target - d.angle) * Math.min(sp, Math.abs(d.target - d.angle));
    d.g.rotation.y = d.base - d.angle;
  }
}
for (const d of doors) d.g.rotation.y = d.base;

// =============== 조명 ===============
const L_ = { day: CFG.lighting.day, night: CFG.lighting.night };
const lowAmb = new THREE.AmbientLight(0xfff0e0, 0); lowAmb.visible = false; scene.add(lowAmb);
const lights = { down: [], led: [], corr: [] };
const WC = (WX0 + WX1) / 2;
const sun = new THREE.SpotLight(0xfff1e0, 1, 0, 0.32, 0.35, 0);   // 창 밖 하늘/태양 (가정: 북향 창이지만 시각적 깊이를 위해 약한 직광)
sun.position.copy(W2(WC + 1800, L + 6500, 4800)); sun.target.position.copy(W2(WC - 200, L - 1500, 0));
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02; sun.shadow.camera.near = 3; sun.shadow.camera.far = 16; sun.shadow.radius = 4;
scene.add(sun, sun.target);
const winFill = new THREE.RectAreaLight(0xe8f0ff, 1, 1.95, 1.25); winFill.position.copy(W2(WC, L + 10, 1550)); winFill.lookAt(W2(WC, 0, 1550)); scene.add(winFill);
const hemi = new THREE.HemisphereLight(0xdfe8f5, 0x8a7a66, 0.1); scene.add(hemi);
for (const [x, y] of DLS) {
  const s = new THREE.SpotLight(0xfff0dc, 1, 0, 0.62, 0.75, 2); s.position.copy(W2(x, y, CH - 15)); s.target.position.copy(W2(x + 150, y, 0));
  scene.add(s, s.target); lights.down.push(s);
}
lights.down[1].castShadow = lights.down[2].castShadow = true;
for (const s of lights.down) { s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.02; s.shadow.radius = 3; }
for (const [x, y] of [[2600, 1250], [2450, 420]]) { const s = new THREE.SpotLight(0xfff4e8, 1, 0, 0.7, 0.8, 2); s.position.copy(W2(x, y, CH - 15)); s.target.position.copy(W2(x, y, 0)); scene.add(s, s.target); lights.down.push(s); }
// 간접: 헤드보드 상단 · 커튼박스 · 화장대 · 옷장 LED
function ledRect(w, h, pos, look, color = 0xffc98a) { const r = new THREE.RectAreaLight(color, 1, w, h); r.position.copy(pos); r.lookAt(look); scene.add(r); lights.led.push(r); return r; }
ledRect(0.08, 2.9, W2(HX - 20, (BY1 + L) / 2, 1220), W2(HX - 600, (BY1 + L) / 2, 1700));
ledRect(2.6, 0.06, W2((PN + 500 + W) / 2, L - 120, CH + 100), W2((PN + 500 + W) / 2, L - 120 - 300, 0));
ledRect(0.08, 0.4, W2(X0 + 60, VC, 2090), W2(X0 + 60, VC, 0));
{ const p = new THREE.PointLight(0xffc98a, 1, 3, 2); p.position.copy(W2(HX - 150, (BYS - 200), 1050)); scene.add(p); lights.led.push(p); const p2 = p.clone(); p2.position.copy(W2(HX - 150, BYE + 200, 1050)); scene.add(p2); lights.led.push(p2); }
// 복도 조명 (v20261215b): 천장 매입 다운라이트 + 벽 하부 스텝등만, 3000K (가정)
const CL = CFG.lighting.corridor || { down: 26, step: 1.2, lowBoost: 1.25 };
for (const [x, y] of COR_DL) { const s = new THREE.SpotLight(0xfff1de, 1, 0, 0.78, 0.7, 2); s.position.copy(W2(x, y, COR_CH - 15)); s.target.position.copy(W2(x, y, COR_FL)); scene.add(s, s.target); lights.corr.push([s, CL.down]); }
for (const [x, side] of STEP_L) { const yf = side === 'N' ? COR_Y1 - 20 : COR_Y0 + 20; const p = new THREE.PointLight(0xffe2c0, 1, 2.4, 2); p.position.copy(W2(x, yf, COR_FL + 200)); scene.add(p); lights.corr.push([p, CL.step]); }

// 실시간 거울 반사 (고품질 모드)
const mirrors = [];
function addMirror(w, h, pos, rotY) {
  const r = new Reflector(new THREE.PlaneGeometry(w / 1000, h / 1000), { clipBias: 0.003, textureWidth: QUALITY === 'high' ? 768 : 384, textureHeight: Math.round((QUALITY === 'high' ? 768 : 384) * h / w), color: 0xc9cccc });
  r.position.copy(pos); r.rotation.y = rotY; r.visible = false; scene.add(r); mirrors.push(r);
}
addMirror(450 - 30, 980 - 30, W2(X0 + 13.5, VC, 1410), Math.PI / 2);
addMirror(815 - 20, 700 - 20, W2(3169, 1292.5, 1700), -Math.PI / 2);
const lowHide = [...lights.led.filter((l) => l.isPointLight)];   // 복도 조명은 가벼운 모드에서도 모두 켬
// 하늘 HDRI (Poly Haven potsdamer_platz, CC0)
let skyTex = null;
const hdrName = QUALITY === 'high' ? 'city_2k.hdr' : 'city_1k.hdr';
await new Promise((res) => new RGBELoader().load('./hdr/' + hdrName, (t) => { t.mapping = THREE.EquirectangularReflectionMapping; skyTex = t; res(); }, undefined, () => res()));

function applyLighting() {
  const c = L_[TOD];
  sun.intensity = c.sun; sun.visible = c.sun > 0;
  winFill.intensity = c.windowFill;
  hemi.intensity = c.sky * 0.06;
  lights.down.forEach((s, i) => (s.intensity = c.down * (i >= 4 ? 1.8 : 1)));
  for (const r of lights.led) r.intensity = (r.isRectAreaLight ? 12 : 0.6) * c.led;
  for (const [r, base] of lights.corr) r.intensity = base * c.corridor * (QUALITY === 'high' ? 1 : (CL.lowBoost ?? 1));
  if (skyTex && TOD === 'day') { scene.background = skyTex; scene.backgroundIntensity = c.bgIntensity; scene.backgroundRotation.set(0, 1.2, 0); }
  else { scene.background = new THREE.Color(0x0a0f1c); }
  for (const m of matCache.values()) if (m.userData.baseEmissive) m.emissiveIntensity = m.userData.baseEmissive * (TOD === 'night' ? 1.2 : 0.8);
  if (LM.ok) {
    const lmI = (LM.man.scale?.[TOD] ?? 1) * (CFG.lighting.lmGain?.[TOD] ?? 1);
    if (!LM.tex[TOD]) { LM.pending = LM.pending || LM.loadOther(); }
    for (const m of LM.mats.values()) { if (!LM.tex[TOD]) continue; m.lightMap = LM.tex[TOD]; m.lightMapIntensity = lmI * (CFG.lighting.lmZoneGain?.[m.userData.zone]?.[TOD] ?? 1); }
    // 라이트맵이 확산광을 모두 담당 → 실시간 조명은 정반사용. 가벼운 모드는 실시간 조명 끔(라이트맵 + 반사 프로브만)
    const rt = QUALITY === 'high';
    const all = [sun, winFill, hemi, ...lights.down, ...lights.led, ...lights.corr.map((x) => x[0])];
    for (const l of all) { if (l.userData.v0 === undefined) l.userData.v0 = true; l.visible = rt && l.intensity > 0; }
    if (rt) { const s = CFG.lighting.specScale ?? 1; for (const l of all) l.intensity *= s; }
    // 가벼운 모드: 라이트맵이 없는 이동체(문)·커튼만 받는 앰비언트 (라이트맵 재질은 셰이더에서 제외)
    lowAmb.visible = !rt; lowAmb.intensity = (CFG.lighting.lowAmbient?.[TOD] ?? 1.5);
  }
}

// ---------------- 간접광 프로브 (사전 계산: 큐브 캡처 2회 반사 → PMREM) ----------------
const probes = { room: W2(1500, 3300, 1300), corr: W2(-1500, COR_Y0 + 660, 1200) };
let envTex = {};
function bakeProbes() {
  if (params.get('noenv')) return;
  const bgSave = scene.background, bgI = scene.backgroundIntensity;
  // 캡처 시 하늘은 고정 휘도 색으로 (HDRI 태양 원반이 간접광을 과대하게 만드는 것 방지)
  scene.background = TOD === 'day' ? new THREE.Color(0xbcd0e6).multiplyScalar(L_.day.skyCapture ?? 1.2) : new THREE.Color(0x05070c);
  const res = QUALITY === 'high' ? 256 : 128;
  const mvis = mirrors.map((r) => r.visible); for (const r of mirrors) r.visible = false;
  const emSave = []; for (const mm of matCache.values()) if (mm.emissiveIntensity) { emSave.push([mm, mm.emissiveIntensity]); mm.emissiveIntensity *= 0.15; }
  for (let pass = 0; pass < 2; pass++) {
    const next = {};
    for (const zone of Object.keys(probes)) {
      const rt = new THREE.WebGLCubeRenderTarget(res, { type: THREE.HalfFloatType });
      const cc = new THREE.CubeCamera(0.05, 60, rt); cc.position.copy(probes[zone]);
      const prevSh = renderer.shadowMap.enabled;
      cc.update(renderer, scene);
      next[zone] = pmrem.fromCubemap(rt.texture).texture; rt.dispose();
    }
    const es = CFG.lighting.envScale ?? 1;
    for (const m of matCache.values()) { m.envMap = next[m.userData.zone] || next.room; m.envMapIntensity = (CFG.materials[m.userData.key].envI ?? 1) * es; m.needsUpdate = true; }
    for (const z in envTex) envTex[z].dispose?.();
    envTex = next;
  }
  scene.background = bgSave; scene.backgroundIntensity = bgI;
  for (const [mm, v] of emSave) mm.emissiveIntensity = v;
  mirrors.forEach((r, i) => (r.visible = mvis[i]));
}

// ---------------- 품질 / 후처리 ----------------
let composer, gtao, bloom, fxaa;
function setupQuality() {
  const high = QUALITY === 'high';
  renderer.setPixelRatio(high ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, isMobile ? 1.0 : 1.0));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = !LM.ok;   // 라이트맵에 그림자 포함
  renderer.shadowMap.type = high ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  lights.down[1].castShadow = lights.down[2].castShadow = high;
  if (!LM.ok) for (const l of lowHide) l.visible = high;
  for (const r of mirrors) r.visible = true;   // 거울은 두 모드 모두 실시간 반사 (화면에 보일 때만 렌더)
  for (const m of matCache.values()) m.needsUpdate = true;
  composer?.dispose?.();
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  gtao = bloom = fxaa = null;
  if (high) {
    gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 16, distanceFallOff: 1.0 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    gtao.blendIntensity = LM.ok ? (CFG.lighting.post?.gtaoLM ?? 0.45) : 0.85;
    composer.addPass(gtao);
    const bp = CFG.lighting.post?.bloom || [0.22, 0.55, 0.92];
    bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), bp[0], bp[1], bp[2]);
    if (!params.get('nobloom')) composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.addPass(new SMAAPass(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()));
  } else {
    composer.addPass(new OutputPass());
    fxaa = new ShaderPass(FXAAShader);
    fxaa.material.uniforms.resolution.value.set(1 / (innerWidth * renderer.getPixelRatio()), 1 / (innerHeight * renderer.getPixelRatio()));
    composer.addPass(fxaa);
  }
  $('qBtn').textContent = high ? '품질: 고품질' : '품질: 가벼운 모드';
  $('tBtn').textContent = TOD === 'day' ? '시간: 낮' : '시간: 밤';
}

// ---------------- 플레이어 ----------------
const EYE = 1600, RAD = 210;
const P = { x: 1360, y: -1150, yaw: 0, pitch: 0, z: COR_FL };
function floorAt(x, y) { if (y < 0) return COR_FL; if (y < SH1 && x < BW0) return -STEP; return 0; }
function blocked(x, y) {
  for (const c of colliders) if (x > c.x0 - RAD && x < c.x1 + RAD && y > c.y0 - RAD && y < c.y1 + RAD) return true;
  for (const d of doors) for (const [px, py] of leafPoints(d)) if ((px - x) ** 2 + (py - y) ** 2 < (RAD + 25) ** 2) return true;
  return false;
}
const keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyE') toggleNearestDoor(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
const joy = { x: 0, y: 0 };
function nearestDoor() {
  let best = null, bd = 1e9;
  for (const d of doors) {
    const mx = d.id === 'entry' ? 1360 : 1960, my = d.id === 'entry' ? -80 : 1272;
    const dist = Math.hypot(mx - P.x, my - P.y); if (dist < bd) { bd = dist; best = d; }
  }
  return bd < 1500 ? best : null;
}
function toggleNearestDoor() { const d = nearestDoor(); if (d) d.target = d.target > 0 ? 0 : d.maxA; }
function step(dt) {
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
  f += -joy.y; s += joy.x;
  if (keys.KeyQ) P.yaw -= 1.6 * dt; if (keys.KeyR) P.yaw += 1.6 * dt;
  const len = Math.hypot(f, s);
  if (len > 0) {
    const sp = (keys.ShiftLeft ? 2600 : 1400) * dt / Math.max(1, len);
    const dx = (Math.sin(P.yaw) * f + Math.cos(P.yaw) * s) * sp, dy = (Math.cos(P.yaw) * f - Math.sin(P.yaw) * s) * sp;
    if (!blocked(P.x + dx, P.y)) P.x += dx;
    if (!blocked(P.x, P.y + dy)) P.y += dy;
  }
  const fz = floorAt(P.x, P.y); P.z += (fz - P.z) * Math.min(1, dt * 10);
  camera.position.copy(W2(P.x, P.y, P.z + EYE));
  camera.rotation.set(P.pitch, -P.yaw, 0);
}
// 마우스 / 포인터락
const cv = renderer.domElement;
let dragging = false, lastX = 0, lastY = 0;
function look(dx, dy, k) { P.yaw += dx * k; P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - dy * k)); }
cv.addEventListener('mousedown', (e) => { if (!isMobile && started && document.pointerLockElement !== cv) cv.requestPointerLock?.(); dragging = true; lastX = e.clientX; lastY = e.clientY; });
addEventListener('mouseup', () => (dragging = false));
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === cv) look(e.movementX, e.movementY, 0.0022);
  else if (dragging) { look(e.clientX - lastX, e.clientY - lastY, 0.004); lastX = e.clientX; lastY = e.clientY; }
});
// 터치: 왼쪽 조이스틱, 오른쪽 드래그 시점
const touches = new Map(); const jb = $('joy'), jk = $('joyKnob');
cv.addEventListener('touchstart', (e) => {
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth * 0.42 && t.clientY > innerHeight * 0.35) { touches.set(t.identifier, { type: 'joy', x0: t.clientX, y0: t.clientY }); jb.style.left = (t.clientX - 60) + 'px'; jb.style.top = (t.clientY - 60) + 'px'; jb.style.display = 'block'; }
    else touches.set(t.identifier, { type: 'look', x: t.clientX, y: t.clientY });
  }
  e.preventDefault();
}, { passive: false });
cv.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    const s = touches.get(t.identifier); if (!s) continue;
    if (s.type === 'joy') { let dx = t.clientX - s.x0, dy = t.clientY - s.y0; const l = Math.hypot(dx, dy), m = 50; if (l > m) { dx *= m / l; dy *= m / l; } joy.x = dx / m; joy.y = dy / m; jk.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; }
    else { look(t.clientX - s.x, t.clientY - s.y, 0.006); s.x = t.clientX; s.y = t.clientY; }
  }
  e.preventDefault();
}, { passive: false });
const endT = (e) => { for (const t of e.changedTouches) { const s = touches.get(t.identifier); if (s?.type === 'joy') { joy.x = joy.y = 0; jk.style.transform = ''; jb.style.display = 'none'; } touches.delete(t.identifier); } };
cv.addEventListener('touchend', endT); cv.addEventListener('touchcancel', endT);

// ---------------- 미니맵 ----------------
const mm = $('minimap'), mctx = mm.getContext('2d');
const MM = { x0: -1200, x1: 3600, y0: -1700, y1: 5600 };
function drawMinimap() {
  const w = mm.width, h = mm.height, sc = Math.min(w / (MM.x1 - MM.x0), h / (MM.y1 - MM.y0));
  const tx = (x) => (x - MM.x0) * sc, ty = (y) => h - (y - MM.y0) * sc;
  mctx.clearRect(0, 0, w, h); mctx.fillStyle = 'rgba(20,18,16,.55)'; mctx.fillRect(0, 0, w, h);
  mctx.fillStyle = 'rgba(238,235,229,.18)'; mctx.fillRect(tx(0), ty(L), W * sc, L * sc); mctx.fillRect(tx(MM.x0), ty(COR_Y1), (COR_XE - MM.x0) * sc, COR_W * sc);
  for (const c of colliders) { mctx.fillStyle = c.wall ? '#e9e2d6' : 'rgba(201,165,116,.75)'; mctx.fillRect(tx(c.x0), ty(c.y1), (c.x1 - c.x0) * sc, (c.y1 - c.y0) * sc); }
  mctx.strokeStyle = '#ffcf8a'; mctx.lineWidth = 2; for (const d of doors) { const p = leafPoints(d); mctx.beginPath(); mctx.moveTo(tx(p[0][0]), ty(p[0][1])); mctx.lineTo(tx(p.at(-1)[0]), ty(p.at(-1)[1])); mctx.stroke(); }
  const px = tx(P.x), py = ty(P.y);
  mctx.fillStyle = '#ff6b4a'; mctx.beginPath(); mctx.moveTo(px + Math.sin(P.yaw) * 9, py - Math.cos(P.yaw) * 9); mctx.lineTo(px + Math.sin(P.yaw + 2.5) * 6, py - Math.cos(P.yaw + 2.5) * 6); mctx.lineTo(px + Math.sin(P.yaw - 2.5) * 6, py - Math.cos(P.yaw - 2.5) * 6); mctx.fill();
}

// ---------------- 이동 지점 ----------------
const SPOTS = {
  corridor: { x: -1100, y: -1000, yaw: 1.18, pitch: -0.04, label: '복도' },
  front: { x: 1360, y: -1250, yaw: 0, pitch: -0.02, label: '문 앞' },
  door: { x: 1360, y: -420, yaw: 0, pitch: -0.12, open: 'entry', label: '현관' },
  kitchen: { x: 1690, y: 1250, yaw: -Math.PI / 2 - 0.12, pitch: -0.2, label: '주방' },
  bed: { x: 800, y: 2350, yaw: 0.62, pitch: -0.12, label: '침대·창' },
  window: { x: 1500, y: 4750, yaw: 0.05, pitch: -0.02, label: '창가' },
  back: { x: 2350, y: 5000, yaw: Math.PI + 0.45, pitch: -0.12, label: '창→현관' },
  bath: { x: 2160, y: 1200, yaw: 1.15, pitch: -0.32, open: 'bath', label: '욕실' },
  shower: { x: 2350, y: 1450, yaw: 2.75, pitch: -0.3, close: 'bath', label: '샤워' },
};
function go(name) {
  const s = SPOTS[name]; if (!s) return;
  if (s.open) { const d = doors.find((x) => x.id === s.open); d.target = d.angle = d.maxA; d.g.rotation.y = d.base - d.angle; }
  if (s.close) { const d = doors.find((x) => x.id === s.close); d.target = d.angle = 0; d.g.rotation.y = d.base; }
  P.x = s.x; P.y = s.y; P.yaw = s.yaw; P.pitch = s.pitch; P.z = floorAt(s.x, s.y);
}

// ---------------- UI ----------------
let started = false;
$('startBtn').onclick = () => { started = true; $('intro').style.display = 'none'; if (!isMobile) cv.requestPointerLock?.(); };
$('qBtn').onclick = () => { QUALITY = QUALITY === 'high' ? 'low' : 'high'; setupQuality(); applyLighting(); bakeProbes(); };
$('tBtn').onclick = () => { TOD = TOD === 'day' ? 'night' : 'day'; applyLighting(); bakeProbes(); $('tBtn').textContent = TOD === 'day' ? '시간: 낮' : '시간: 밤'; };
$('dBtn').onclick = () => toggleNearestDoor();
const presetSel = $('preset');
for (const name of Object.keys(CFG.presets)) { const o = document.createElement('option'); o.value = o.textContent = name; presetSel.appendChild(o); }
function applyPreset(name) {
  const ov = CFG.presets[name] || {};
  for (const m of matCache.values()) { const k = m.userData.key; m.color.set(ov[k] || CFG.materials[k].color); }
  bakeProbes();
}
presetSel.onchange = () => applyPreset(presetSel.value);
const spotBar = $('spots');
for (const [k, s] of Object.entries(SPOTS)) { const b = document.createElement('button'); b.textContent = s.label; b.onclick = () => go(k); spotBar.appendChild(b); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); setupQuality(); });


// ---------------- 베이크용 내보내기 (도구 전용) ----------------
function b64(arr) { const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function exportStatic() {
  const out = [];
  for (const m of staticMeshes) {
    const { key, zone } = m.userData.static; const d = CFG.materials[key];
    const g = m.geometry;
    out.push({ name: m.name, key, zone, color: d.color, tex: d.tex || null, emissive: d.emissive || null, emissiveI: d.emissiveI || 0, transparent: !!d.transparent, rough: d.rough ?? 0.6,
      pos: b64(g.attributes.position.array), nrm: b64(g.attributes.normal.array), uv: b64(g.attributes.uv.array) });
  }
  return JSON.stringify(out);
}
function exportLights(tod) {
  const save = TOD; TOD = tod; const q = QUALITY; QUALITY = 'high'; applyLighting();
  const v = (o) => o.getWorldPosition(new THREE.Vector3()).toArray();
  const L = [];
  const spot = (s, tag) => L.push({ tag, type: 'spot', pos: v(s), target: v(s.target), color: '#' + s.color.getHexString(), I: s.intensity, angle: s.angle, penumbra: s.penumbra, decay: s.decay, distance: s.distance });
  spot(sun, 'sun');
  for (const s of lights.down) spot(s, 'down');
  for (const r of lights.led) {
    if (r.isRectAreaLight) { const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(r.quaternion); const up = new THREE.Vector3(0, 1, 0).applyQuaternion(r.quaternion); L.push({ tag: 'led', type: 'rect', pos: v(r), dir: dir.toArray(), up: up.toArray(), w: r.width, h: r.height, color: '#' + r.color.getHexString(), I: r.intensity }); }
    else L.push({ tag: 'led', type: 'point', pos: v(r), color: '#' + r.color.getHexString(), I: r.intensity, distance: r.distance });
  }
  for (const [l] of lights.corr) { if (l.isSpotLight) spot(l, 'corr'); else L.push({ tag: 'corr', type: 'point', pos: v(l), color: '#' + l.color.getHexString(), I: l.intensity, distance: l.distance }); }
  const c = L_[tod];
  const res = { tod, lights: L, windowFill: c.windowFill, sky: c.sky, skyColor: '#bcd0e6', win: { min: W2(WX0, L, 0).toArray() } };
  TOD = save; QUALITY = q; applyLighting();
  return JSON.stringify(res);
}

// ---------------- 시작 ----------------
setupQuality();
applyLighting();
go(params.get('spot') || 'corridor');
step(0.016);
await Promise.race([texReady, new Promise((r) => setTimeout(r, 15000))]);
bakeProbes();
$('loading').style.display = 'none';
$('startBtn').disabled = false; $('startBtn').textContent = '시작하기';
if (LM.ok && LM.loadOther) setTimeout(() => { LM.pending = LM.pending || LM.loadOther(); }, 2500);
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsT = 0;
// 자동 해상도: 폰·가벼운 모드에서 2초 이상 26fps 미만이면 렌더 해상도를 단계적으로 낮춤 (최소 0.6배)
let slowN = 0, dprScale = 1;
function adaptRes(f) {
  if (!started || params.get('noadapt')) return;
  if (f < 26) slowN++; else slowN = Math.max(0, slowN - 1);
  if (slowN >= 4 && dprScale > 0.62) {
    slowN = 0; dprScale = Math.max(0.6, dprScale - 0.15);
    const pr = (QUALITY === 'high' ? Math.min(devicePixelRatio, 1.5) : 1.0) * dprScale;
    renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
    fxaa?.material.uniforms.resolution.value.set(1 / (innerWidth * pr), 1 / (innerHeight * pr));
  }
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  updateDoors(dt); step(dt);
  composer.render(dt);
  const nd = nearestDoor();
  $('dBtn').style.display = nd ? 'block' : 'none';
  if (nd) $('dBtn').textContent = (nd.target > 0 ? nd.label + ' 닫기' : nd.label + ' 열기') + (isMobile ? '' : ' (E)');
  fpsAcc += dt; fpsN++; if (now - fpsT > 500) { const f = fpsN / fpsAcc; $('fps').textContent = Math.round(f) + ' fps'; adaptRes(f); fpsAcc = 0; fpsN = 0; fpsT = now; drawMinimap(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// 검증 · 자동화용
window.__walk = { renderer, camera, scene, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures }), go, setQuality: (q) => { QUALITY = q; setupQuality(); applyLighting(); bakeProbes(); }, LM, staticMeshes, exportStatic, exportLights, setTime: (t) => { TOD = t; applyLighting(); bakeProbes(); }, applyPreset, doors, P, colliders, ready: true,
  render: () => { updateDoors(1); step(1); composer.render(0.016); } };
