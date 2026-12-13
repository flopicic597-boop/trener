// Слика тијела за мјесечни извјештај: 3Д анатомски модел (напријед и позади) снимљен у слику,
// мишићне групе осјенчене нијансама сиве према удјелу серија (тамније = више серија),
// уз положај ознака за сваку партију. Црно-бијело, погодно за штампу без боје.
import * as THREE from 'three';
import { loadZA, buildZABody } from './za.js';
import { shadeFor } from './shade.js';

export { FIG_CATS, shadeFor } from './shade.js';
// гдје се ознака групе поставља: поглед и страна тијела (x > 0 / x < 0)
const ANCHOR = {
  front: { 'Груди': 1, 'Предње раме': -1, 'Бицепс': 1, 'Подлактице': -1, 'Кор': -1, 'Предња ложа': 1, 'Адуктори': -1 },
  back: { 'Трапез': -1, 'Средње раме': -1, 'Задње раме': 1, 'Леђа': 1, 'Трицепс': -1, 'Глутеус': 1, 'Задња ложа': -1, 'Листови': 1 },
  // профил (камера са бока): ближа страна тијела
  side: { 'Средње раме': 0, 'Кор': 0, 'Глутеус': 0, 'Предња ложа': 0, 'Задња ложа': 0, 'Листови': 0 },
};

// зона 3Д модела (и дио делтоида) → мишићна група
const ZONE_GROUP = { traps: 'Трапез', rotator: 'Задње раме', pecs: 'Груди', biceps: 'Бицепс', triceps: 'Трицепс', forearm: 'Подлактице',
  abs: 'Кор', obliques: 'Кор', lats: 'Леђа', upperback: 'Леђа', erectors: 'Леђа', glutemax: 'Глутеус', glutemed: 'Глутеус',
  quads: 'Предња ложа', hams: 'Задња ложа', adductors: 'Адуктори', calves: 'Листови', tibialis: 'Листови' };
const DELT = { deltant: 'Предње раме', deltmid: 'Средње раме', deltpost: 'Задње раме' };
const catOf = (zone, muscleId) => (zone === 'delts' ? DELT[muscleId] || 'Средње раме' : ZONE_GROUP[zone] || null);


/**
 * pct: { 'Груди': 12.5, ... } (null = нема података). Враћа
 * { front: { url, anchors: [{ cat, x, y }] }, back: {...}, w, h } — x, y у пикселима слике.
 */
export async function renderProgressFigure(pct, { w = 300, h = 560, sets = {}, views = ['front', 'back'], colorFor = null } = {}) {
  const za = await loadZA();
  const body = buildZABody(za, { muscle: '#bbbbbb', bone: '#f3f3f3', fascia: '#ffffff' });
  body.setLayer('muscle');
  const max = Math.max(1, ...Object.values(pct).filter((v) => v !== null && v > 0));
  const byCat = new Map();
  for (const m of body.pickables.muscle) {
    const cat = catOf(m.userData.zone, m.userData.muscleId);
    const col = new THREE.Color(colorFor ? colorFor(cat) : cat ? (pct[cat] === null && sets[cat] ? shadeFor(0, max) : shadeFor(pct[cat] ?? null, max)) : '#ececec');
    m.material.color.copy(col); m.material.emissive.set('#000000'); m.material.emissiveIntensity = 0;
    m.material.roughness = 0.7;
    if (cat) { (byCat.get(cat) || byCat.set(cat, []).get(cat)).push(m); }
  }
  for (const m of body.pickables.skeleton) { m.material.color.set('#f4f4f4'); m.material.emissive.set('#000000'); }

  const scene = new THREE.Scene();
  scene.add(body.root);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x999999, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.3); scene.add(key);

  const box = new THREE.Box3().setFromObject(body.root);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const halfH = (size.y * 1.03) / 2, halfW = halfH * (w / h);
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.01, 20);

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
  renderer.setPixelRatio(2); renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0xffffff, 1);

  const shot = (dir) => {
    const s = dir === 'back' ? -1 : 1, sideV = dir === 'side';
    // профил: камера са бока, ширина слике = дубина тијела (иста размјера као спреда)
    if (sideV) { cam.position.set(center.x + 5, center.y, center.z); key.position.set(center.x + 3, center.y + 2.5, center.z + 1.5); }
    else { cam.position.set(center.x, center.y, center.z + s * 5); key.position.set(center.x + 1.5 * s, center.y + 2.5, center.z + 3 * s); }
    cam.lookAt(center); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    const anchors = [];
    for (const [cat, side] of Object.entries(ANCHOR[dir])) {
      // дијелови групе на изабраној страни тијела; од њих онај дио који је ближи камери
      // (руке и рамена су често иза средишта трупа, па се поређење ради унутар саме групе)
      const onSide = (byCat.get(cat) || []).map((m) => ({ m, c: new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()) }))
        .filter(({ c }) => side === 0 || Math.sign(c.x - center.x) === side);
      if (!onSide.length) continue;
      const depth = (c) => (sideV ? c.x : s * c.z);
      const zs = onSide.map(({ c }) => depth(c)), mid = (Math.min(...zs) + Math.max(...zs)) / 2;
      const ms = onSide.filter(({ c }) => depth(c) >= mid - 1e-6).map(({ m }) => m);
      const bb = new THREE.Box3(); ms.forEach((m) => bb.expandByObject(m));
      const p = bb.getCenter(new THREE.Vector3()).project(cam);
      anchors.push({ cat, x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h });
    }
    return { url, anchors };
  };
  try {
    return { ...Object.fromEntries(views.map((v) => [v, shot(v)])), w, h };
  } finally {
    renderer.dispose(); renderer.forceContextLoss?.();
    body.root.traverse((o) => { if (o.isMesh) o.material?.dispose?.(); });
  }
}
