// Gercek ortu orani: ekrandan isin atip viewmodel'e carpip carpmadigini sayar.
// AABB izdusumu sisebilir; bu sayim gercek pikselleri temsil eder.
import { PerspectiveCamera, Raycaster, Vector2 } from 'three';
import { createViewModel, applyPose, setViewModelWeapon } from '../src/render/viewmodel.js';

const W = 1280, H = 720;
const GRID = 72; // 72x40 ornek ~ 2900 isin

function meshes(root) {
  const out = [];
  const walk = (o) => {
    if (o.isMesh && o.visible) out.push(o);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

function measure({ fov, weapon, blend, speedFactor = 0, kick = 0, sway = 0 }) {
  const cam = new PerspectiveCamera(fov, W / H, 0.06, 200);
  cam.rotation.order = 'YXZ';
  cam.updateMatrixWorld(true);
  const vm = createViewModel(cam);
  setViewModelWeapon(vm, weapon);
  vm.adsBlend = blend;
  if (kick) vm.kick = kick;
  if (sway) vm.sway.set(sway, sway);
  applyPose(vm, { speedFactor, adsBlend: blend, dt: 1 / 60, sprinting: false });
  vm.root.updateMatrixWorld(true);

  const list = meshes(vm.root);
  const ray = new Raycaster();
  ray.near = 0.001;
  ray.far = 5;

  let total = 0, hit = 0, centre = 0, centreHit = 0;
  const cx = W / 2, cy = H / 2;
  for (let gy = 0; gy <= GRID * 9 / 16; gy++) {
    for (let gx = 0; gx <= GRID; gx++) {
      const px = (gx / GRID) * W;
      const py = (gy / (GRID * 9 / 16)) * H;
      const ndc = new Vector2((px / W) * 2 - 1, -(py / H) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const isHit = ray.intersectObjects(list, true).length > 0;
      total++;
      if (isHit) hit++;
      if (Math.abs(px - cx) < 90 && Math.abs(py - cy) < 90) {
        centre++;
        if (isHit) centreHit++;
      }
    }
  }
  return {
    screen: (hit / total) * 100,
    centre: centre ? (centreHit / centre) * 100 : 0,
  };
}

const rows = [
  ['rifle hip        world fov78', { fov: 78, weapon: 'rifle', blend: 0 }],
  ['rifle ADS        world fov48', { fov: 48, weapon: 'rifle', blend: 1 }],
  ['rifle ADS+yurume world fov48', { fov: 48, weapon: 'rifle', blend: 1, speedFactor: 1 }],
  ['rifle ADS+ates   world fov48', { fov: 48, weapon: 'rifle', blend: 1, kick: 1 }],
  ['rifle ADS+sway   world fov48', { fov: 48, weapon: 'rifle', blend: 1, sway: 0.05 }],
  ['pistol ADS       world fov62', { fov: 62, weapon: 'pistol', blend: 1 }],
  ['--- oneri: viewmodel sabit FOV ---', null],
  ['rifle ADS        vm fov78   ', { fov: 78, weapon: 'rifle', blend: 1 }],
  ['rifle ADS+yurume vm fov78   ', { fov: 78, weapon: 'rifle', blend: 1, speedFactor: 1 }],
  ['pistol ADS       vm fov78   ', { fov: 78, weapon: 'pistol', blend: 1 }],
  ['rifle ADS        vm fov70   ', { fov: 70, weapon: 'rifle', blend: 1 }],
  ['pistol ADS       vm fov70   ', { fov: 70, weapon: 'pistol', blend: 1 }],
  ['rifle ADS        vm fov62   ', { fov: 62, weapon: 'rifle', blend: 1 }],
  ['pistol ADS       vm fov62   ', { fov: 62, weapon: 'pistol', blend: 1 }],
];

console.log('ekran ortu %  (merkez = nisangah cevresi 180x180 px)');
for (const [label, cfg] of rows) {
  if (!cfg) { console.log(`\n${label}`); continue; }
  const r = measure(cfg);
  console.log(`${label}  ekran=${r.screen.toFixed(1)}%  merkez=${r.centre.toFixed(1)}%`);
}
