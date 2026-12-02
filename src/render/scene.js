// Three.js presentation layer: renderer, camera, lights, sky and materials.
// Nothing here changes game state; it only draws what the core reports.

import * as THREE from 'three';
import { getMap } from '../core/maps/index.js';
import { MATCH, WEAPONS } from '../core/config.js';
import { SURFACE, LANE } from '../ui/palette.js';

export const QUALITY = {
  low: { pixelRatio: 0.75, shadows: false, antialias: false, fog: 0.014, far: 130 },
  medium: { pixelRatio: 1, shadows: false, antialias: true, fog: 0.009, far: 190 },
  high: { pixelRatio: 1.5, shadows: true, antialias: true, fog: 0.007, far: 260 },
};

// Surface albedos.
//
// These were roughly half as bright as they needed to be, which is why the
// scene measured as almost black: measured in a live frame, the 50th
// percentile luminance across the whole viewport was 21/255 and the brightest
// pixel in the entire frame was 47/255. That is not a colour-management
// artifact — it is geometry that is nearly unable to return light. The old
// wall albedo (0x35474f) multiplied by a fully lit surface peaks at about
// 0.08 linear, which is 21/255 after tone mapping.
//
// The values below keep the same cool industrial identity (blue-grey steel,
// warm timber crates) but give each surface enough albedo to show its own
// shading, so lighting reads as lighting instead of as a black wall.
// Pantone referanslı yüzeyler. Yukarıdaki uyarı hâlâ geçerli ve bu değerler
// onu gözeterek üretildi: her yüzey bir Pantone tonunun taşıyıcısıdır ama
// parlaklığı eski değerde sabitlenmiştir (sapma <= 1/255), böylece albedo
// düzeltmesi korunur. `node tools/palette-check.mjs` bunu doğrular.
const PALETTE = SURFACE;

/**
 * Shared map-material cache, one `MeshLambertMaterial` per box `kind`.
 *
 * Keyed by kind rather than colour so a palette change in one place cannot
 * leave two kinds sharing a material that only matches one of them.
 */
const boxMaterials = new Map();
export function boxMaterialFor(kind) {
  const key = kind in PALETTE ? kind : 'wall';
  let mat = boxMaterials.get(key);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({ color: PALETTE[key] });
    boxMaterials.set(key, mat);
  }
  return mat;
}

/**
 * Field of view used to draw the first-person weapon, in degrees.
 *
 * Measured at 66/70/74/78 with tools/viewmodel-audit.mjs. Hip-fire occlusion is
 * flat across that range (5.6-6.0% of the screen), so the choice is made on the
 * aimed case, where it matters:
 *
 *   fov  rfile ADS centre   pistol ADS centre
 *    66        35.5%              48.2%
 *    70        32.7%              36.4%
 *    74        32.7%              36.4%
 *    78        29.1%              36.4%
 *
 * 78 wins on both counts: least occlusion with the sights up, and at hip fire it
 * is the same FOV the world camera uses, so the weapon looks exactly as it did
 * before the viewmodel got its own pass. It is a constant on purpose — the
 * player's world FOV slider (65-100) must not resize the gun, which with a
 * single camera it did: fov 65 grew the weapon 22% and fov 100 shrank it 40%.
 */
const VM_FOV = 78;

/** Exported for the audit tool and the tests; see the comment above. */
export const VIEWMODEL_FOV = VM_FOV;

export function createScene(canvas, quality = 'medium', map = getMap('facility')) {
  const q = QUALITY[quality] || QUALITY.medium;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: q.antialias,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  // Sky and fog share a colour on purpose. With a flat near-black background
  // and no ceiling (walls top out at 3.5 m) roughly the upper third of every
  // frame was empty background — measured at 21/255, indistinguishable from a
  // wall in shadow. A vertical gradient dome gives that area a horizon, and
  // matching the fog to the horizon colour makes distant geometry dissolve
  // into sky instead of into a black band. Both are cheap: one unlit dome.
  const HORIZON = 0x243a4c;
  scene.background = new THREE.Color(HORIZON);
  scene.fog = new THREE.FogExp2(HORIZON, q.fog);
  scene.add(makeSkyDome(q.far));

  const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.06, q.far);
  camera.rotation.order = 'YXZ';

  // Lights: soft hemisphere fill + one directional key with optional shadows.
  //
  // The intensities look high because they are in three.js's physically-based
  // units, not the old arbitrary 0-1 ones. Since r155 the Lambert/Standard
  // BRDF divides irradiance by pi and light intensity is candela-like, so the
  // legacy values (1.15 / 1.5 / 0.35) produced roughly a third of the light
  // they used to. Measured on a live frame, tripling them moved the median
  // luminance from 25/255 to 66/255 and nothing clipped — the scene was simply
  // under-exposed. Tone mapping was never the problem.
  const hemi = new THREE.HemisphereLight(0xbcd8e0, 0x2b3a44, 3.0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe9c9, 3.1);
  sun.position.set(26, 42, 18);
  sun.castShadow = q.shadows;
  if (q.shadows) {
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -40;
    sun.shadow.camera.right = 40;
    sun.shadow.camera.top = 32;
    sun.shadow.camera.bottom = -32;
    sun.shadow.camera.far = 120;
    sun.shadow.bias = -0.0006;
  }
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0x32becc, 0.9);
  rim.position.set(-22, 16, -20);
  scene.add(rim);

  // The camera lives in *this* scene only. The viewmodel gets its own scene and
  // its own camera (see VM_FOV below); keeping the world camera here means the
  // gun is not drawn twice.
  scene.add(camera);

  const world = buildWorld(scene, q, map);
  const dynamic = new THREE.Group();
  scene.add(dynamic);

  // --- viewmodel pass -------------------------------------------------------
  // A separate scene for the first-person weapon, rendered after the world with
  // the depth buffer cleared. Two reasons, both measured:
  //
  // 1. **Occlusion.** The gun is 30 cm from the camera. In the shared scene, any
  //    wall closer than that clipped straight through the receiver.
  // 2. **Scale.** Narrowing the world FOV for ADS magnifies everything drawn
  //    with that camera, including the gun: tan(78/2)/tan(48/2) = 1.82x. Measured
  //    with tools/viewmodel-audit.mjs, ADS put the rifle over 35.5% of the area
  //    around the reticle and the pistol over 65.5%. Real-time engines solve
  //    this by drawing the viewmodel at its own FOV (UE's native first-person
  //    rendering; CS2's `viewmodel_fov`, 54-68). Same idea here.
  //
  // VM_FOV is deliberately independent of the player's world FOV: with one
  // camera, raising the FOV setting from 78 to 100 shrank the gun by 40%, and
  // lowering it to 65 grew the gun by 22%. The weapon should look the same at
  // every world FOV.
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(VM_FOV, window.innerWidth / window.innerHeight, 0.01, 5);
  vmCamera.rotation.order = 'YXZ';
  vmScene.add(vmCamera);

  // The viewmodel needs its own copy of the world's fill light: a scene's lights
  // do not reach objects in another scene, and the weapon is Lambert-shaded. The
  // first cut shipped with only the two small point lights parented to the
  // camera, and the gun rendered as a black silhouette — the same failure the
  // viewmodel file already documents for its own albedo. Same colours and
  // intensities as the world so the gun still reads as being in the room.
  vmScene.add(new THREE.HemisphereLight(0xbcd8e0, 0x2b3a44, 3.0));
  const vmKey = new THREE.DirectionalLight(0xffe9c9, 3.1);
  vmKey.position.set(26, 42, 18);
  vmScene.add(vmKey);
  const vmRim = new THREE.DirectionalLight(0x7fb2d8, 1.2);
  vmRim.position.set(-18, 14, -22);
  vmScene.add(vmRim);

  renderer.autoClear = false;

  return { renderer, scene, camera, vmScene, vmCamera, sun, hemi, world, dynamic, quality, q };
}

/**
 * Swap the playable world to another map without rebuilding the renderer.
 *
 * Rebuilding the whole renderer for a map change would throw away the WebGL
 * context, the camera and every material, which is a visible hitch for no gain.
 * The map is one `THREE.Group`, so it is removed and the new one built in its
 * place; cameras, lights and the dynamic actor group are untouched.
 *
 * The old group's geometries are disposed explicitly. They are not shared with
 * anything else (each box size gets its own BoxGeometry from a per-build cache),
 * so leaving them would leak a few hundred kilobytes on every map change.
 */
export function setWorldMap(ctx, map) {
  const old = ctx.world;
  ctx.scene.remove(old.group);
  // Geometries are per-box and exclusive to this map, so they are disposed.
  // Materials are now shared across every box of the same kind (and across map
  // changes), so disposing them here would throw away materials the new map is
  // about to reuse.
  for (const mesh of old.boxMeshes) mesh.geometry.dispose();
  const world = buildWorld(ctx.scene, ctx.q, map);
  ctx.world = world;
  return world;
}

export function applyQuality(ctx, quality) {
  const q = QUALITY[quality] || QUALITY.medium;
  ctx.quality = quality;
  ctx.q = q;
  ctx.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
  ctx.renderer.shadowMap.enabled = q.shadows;
  ctx.sun.castShadow = q.shadows;
  ctx.scene.fog.density = q.fog;
  ctx.camera.far = q.far;
  ctx.camera.updateProjectionMatrix();
  ctx.renderer.shadowMap.needsUpdate = true;
}

/**
 * A vertical gradient sky: deep blue-grey overhead, warmer haze at the horizon.
 *
 * Built from a shader rather than a texture so it costs nothing to ship (no
 * asset, no download) and stays crisp at any resolution. `fog: false` is
 * essential — the dome must *set* the horizon colour, not be dissolved by it.
 */
function makeSkyDome(far) {
  // The dome has to sit *inside* the camera's far plane. At radius 190 with
  // quality "medium" (far = 190) the sphere was exactly on the clip plane, so
  // most of it was discarded and the sky stayed black — which is precisely the
  // failure this dome exists to fix.
  const geo = new THREE.SphereGeometry(Math.max(40, far * 0.85), 24, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x152430) },
      horizon: { value: new THREE.Color(0x3a505c) },
      bottom: { value: new THREE.Color(0x1d2a31) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 bottom;
      varying vec3 vPos;
      void main() {
        // 0 at the horizon, 1 at the zenith, -1 looking straight down.
        float h = normalize(vPos).y;
        // pow() pushes the transition down towards the horizon so the sky does
        // not read as a smooth sphere.
        vec3 col = h > 0.0
          ? mix(horizon, top, pow(h, 0.65))
          : mix(horizon, bottom, pow(-h, 0.5));
        gl_FragColor = vec4(col, 1.0);
        // three.js only injects tone mapping and the output colour-space
        // conversion into *its own* material shaders. A hand-written
        // ShaderMaterial gets neither, so the linear values above were written
        // straight to an sRGB framebuffer — and linear 0.05 reaches the screen
        // as 0.05 instead of sRGB 0.24, i.e. five times too dark. That single
        // omission is why the upper half of every frame measured 7/255 even
        // though the same colours looked correct everywhere else.
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
}

function buildWorld(scene, q, map) {
  const group = new THREE.Group();
  const { x: sizeX, z: sizeZ } = map.size;

  // Floor: dark deck with a subtle grid so movement reads clearly.
  const floorGeo = new THREE.PlaneGeometry(sizeX, sizeZ, 1, 1);
  // Lighter deck as well: the floor is what silhouettes actors, and at the old
  // value a player standing on it was invisible against it.
  const floorMat = new THREE.MeshLambertMaterial({ color: 0x2c3d46 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = q.shadows;
  group.add(floor);

  const grid = new THREE.GridHelper(sizeX, sizeX / 2, 0x527880, 0x3d5a63);
  grid.position.y = 0.005;
  grid.material.opacity = 0.55;
  grid.material.transparent = true;
  group.add(grid);

  // Team-tinted spawn pads make the two sides instantly readable.
  //
  // Sized and placed from the spawn row, not from constants: the pad used to be
  // a fixed 11x20 plane at x = +-26, which on the arena (spawns at +-23.5, floor
  // to +-29) hung 3.5 m over the edge and bled onto the boundary wall, while on
  // the facility (spawns at +-27.5) it stopped short of the row it represents.
  for (const team of ['A', 'B']) {
    const row = map.spawns[team];
    const cx = row.reduce((sum, s) => sum + s.x, 0) / row.length;
    const zs = row.map((s) => s.z);
    const zSpan = Math.max(...zs) - Math.min(...zs);
    const color = MATCH.teamColors[team];
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(9, zSpan + 9),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1 }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(cx, 0.012, (Math.max(...zs) + Math.min(...zs)) / 2);
    group.add(pad);
  }

  // ── Lane colour coding ────────────────────────────────────────────────
  // The map is three long lanes (north / mid / south). From inside one of them
  // they look identical, so the only way to know where you are is to remember
  // the layout. These floor strips fix that with colour instead of memory:
  // warm for north, cool for south, neutral brass for mid. They are drawn on
  // the floor at y=0.014 — under the grid and under the actors — because the
  // point is orientation, not decoration, and they must never hide a player.
  //
  // The colours are deliberately low-chroma and low-contrast against the deck.
  // A bright stripe would become the most interesting thing on screen and pull
  // the eye away from the crosshair, which is the opposite of the goal.
  // Lane positions come from each map's own routes. The z values used to be
  // constants tuned on the facility (-13.5 / 0 / +13.5); the arena's north and
  // south runs are at +-18, so its stripes sat in empty floor between the lanes
  // they were meant to mark.
  const laneZ = (lane) => {
    const pts = map.routes.A[lane];
    return pts.reduce((sum, p) => sum + p.z, 0) / pts.length;
  };
  const LANE_STRIPS = [
    { z: laneZ('north'), color: LANE.north }, // north — warm
    { z: laneZ('mid'), color: LANE.mid }, // mid — brass/olive
    { z: laneZ('south'), color: LANE.south }, // south — cool
  ];
  for (const strip of LANE_STRIPS) {
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(sizeX, 4.2),
      new THREE.MeshBasicMaterial({ color: strip.color, transparent: true, opacity: 0.16 }),
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.014, strip.z);
    group.add(lane);
  }
  // Thin bright edge on each strip. Two parallel lines read as a "lane" rather
  // than a "patch", and the edge survives the fog that the fill does not.
  for (const strip of LANE_STRIPS) {
    for (const dz of [-2.06, 2.06]) {
      const edge = new THREE.Mesh(
        new THREE.PlaneGeometry(sizeX, 0.09),
        new THREE.MeshBasicMaterial({ color: strip.color, transparent: true, opacity: 0.5 }),
      );
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(0, 0.015, strip.z + dz);
      group.add(edge);
    }
  }

  // Map boxes, one InstancedMesh-compatible merged list. We keep separate
  // geometry per box because sizes differ; box count is small (~40).
  const boxMeshes = [];
  const geoCache = new Map();
  const skirtMaterial = new THREE.MeshLambertMaterial({ color: 0x1b2a33 });
  for (const b of map.boxes) {
    const key = `${b.w}|${b.h}|${b.d}`;
    let geo = geoCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(b.w, b.h, b.d);
      geoCache.set(key, geo);
    }
    // One material per `kind`, not one per box. There are seven kinds and up to
    // 56 boxes, so this used to allocate 56 identical-shaded materials, upload
    // 56 uniform blocks and dispose 56 objects on every map change. The colour
    // is a pure function of `kind`, so a shared instance is indistinguishable.
    const mat = boxMaterialFor(b.kind);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, b.y, b.z);
    mesh.castShadow = q.shadows;
    mesh.receiveShadow = q.shadows;
    mesh.userData.kind = b.kind;
    group.add(mesh);
    boxMeshes.push(mesh);

    // A darker skirt at the base of every box.
    //
    // Every surface is lit by the same hemisphere fill and the same key, so two
    // boxes of the same kind are indistinguishable from two boxes of different
    // kinds except by outline, and a box that meets the floor does so with no
    // contact shadow at all (shadows are off at medium). The measured result was
    // a frame where cover read as flat cut-outs pasted on the deck. The skirt is
    // the same geometry, scaled and shifted, so it costs no memory; it gives
    // every piece of cover a base, which is what makes its height legible.
    const skirt = new THREE.Mesh(geo, skirtMaterial);
    skirt.scale.set(1.06, Math.min(0.3 / b.h, 0.5), 1.06);
    skirt.position.set(b.x, b.y - b.h / 2 + (b.h * skirt.scale.y) / 2, b.z);
    skirt.receiveShadow = q.shadows;
    group.add(skirt);
    boxMeshes.push(skirt);
  }

  // ── Accent lighting ───────────────────────────────────────────────────
  // Up to here the whole map was lit by one hemisphere fill and two directional
  // lights, which flattens everything: measured with the sun disabled, the
  // frame's median luminance barely moved (21 -> 15), so every surface was
  // "lit" equally and no surface had a reason to read as 3D.
  //
  // These four point lights do not raise the overall brightness — that is the
  // palette's job. They add *variance*: a warm pool under the centre tower, a
  // cool counter-light on the far side, and two low lane markers so the floor
  // has depth cues. Kept few and dim on purpose (decay 2, 18 m range) so the
  // cost stays negligible on integrated GPUs.
  const accents = [
    { pos: [0, 7.6, 0], color: 0xffc48a, intensity: 55, distance: 26 },
    { pos: [0, 3.2, 0], color: 0x58c8d8, intensity: 22, distance: 16 },
    { pos: [-19, 4.2, -13.5], color: 0xffb070, intensity: 26, distance: 18 },
    { pos: [19, 4.2, 13.5], color: 0x58c8d8, intensity: 26, distance: 18 },
  ];
  for (const a of accents) {
    const lamp = new THREE.PointLight(a.color, a.intensity, a.distance, 2);
    lamp.position.set(a.pos[0], a.pos[1], a.pos[2]);
    group.add(lamp);
  }

  // Bright edging on the centre landmark for orientation.
  //
  // Only if the map actually has a tower. This used to be unconditional at
  // y = 9.25, which is the facility's tower height -- on the arena, whose centre
  // landmark is 1.8 m tall and has no tower at all, a cyan ring floated in empty
  // sky 7.5 m above nothing.
  const trimMat = new THREE.MeshBasicMaterial({ color: 0x32becc, transparent: true, opacity: 0.55 });
  const tower = map.boxes.find((b) => b.kind === 'tower');
  const trim = tower
    ? new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.3), trimMat)
    : new THREE.Object3D();
  if (tower) trim.position.set(tower.x, tower.y + tower.h / 2 + 0.05, tower.z);
  group.add(trim);
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 1.9, 0.06, 12),
    new THREE.MeshBasicMaterial({ color: 0x32becc, transparent: true, opacity: 0.18 }),
  );
  beacon.position.set(0, 0.02, 0);
  group.add(beacon);

  buildLaneMarks(group, map, q);

  scene.add(group);
  return { group, floor, boxMeshes, trim };
}

/**
 * Decor, not geometry: thin painted bars across each lane at a few points along
 * it, so a corridor has a sense of distance instead of reading as a solid fill.
 *
 * Every bar comes from the map's own route waypoints and is placed on the lane's
 * *centre line*, so the pattern is identical for both teams by construction --
 * a hand-placed set would break the 180 degree symmetry the balance tests guard,
 * and asymmetric decoration is how a map starts to feel unfair without measuring
 * unfair. Worth the draw call only at high quality; they never collide and are
 * drawn under the actors.
 */
function buildLaneMarks(group, map, quality) {
  if (!quality || quality.pixelRatio < 1) return;
  const mat = new THREE.MeshBasicMaterial({ color: 0x32becc, transparent: true, opacity: 0.3 });
  for (const lane of ['north', 'mid', 'south']) {
    const pts = map.routes.A[lane];
    // Skip the first two waypoints: they sit inside the spawn approach, where a
    // painted bar reads as a wall decal rather than as lane progress.
    for (let i = 2; i < pts.length; i += 2) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 3.4), mat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(pts[i].x, 0.016, pts[i].z);
      group.add(bar);
      // The rotated twin, so the marks are symmetric even at odd indices.
      const twin = bar.clone();
      twin.position.set(-pts[i].x, 0.016, -pts[i].z);
      group.add(twin);
    }
  }
}

/** Resize handling that also keeps the HUD aspect independent. */
export function resizeScene(ctx, width, height) {
  ctx.renderer.setSize(width, height, false);
  ctx.camera.aspect = width / height;
  ctx.camera.updateProjectionMatrix();
  if (ctx.vmCamera) {
    ctx.vmCamera.aspect = width / height;
    ctx.vmCamera.updateProjectionMatrix();
  }
}

/**
 * World camera FOV for a weapon at a given ADS blend.
 *
 * This is the zoom, and it is the only thing that should change the world
 * projection. The viewmodel has its own fixed FOV (VIEWMODEL_FOV) precisely so
 * this number cannot resize the gun as a side effect.
 *
 * @param {string} weaponId 'rifle' | 'pistol'
 * @param {number} adsBlend 0 = hip fire, 1 = fully aimed
 * @param {number} baseFov the player's hip-fire FOV setting
 */
export function worldFovForWeapon(weaponId, adsBlend, baseFov = 78) {
  const adsFov = WEAPONS[weaponId]?.adsFov ?? baseFov;
  return baseFov + (adsFov - baseFov) * Math.max(0, Math.min(1, adsBlend));
}

/**
 * Draw one frame: the world first, then the viewmodel on top with the depth
 * buffer cleared.
 *
 * `autoClear` is off in this context (see createScene), so the world pass has to
 * clear explicitly. The depth clear between the two passes is what puts the gun
 * in front of everything without letting it be clipped by it.
 */
export function renderFrame(ctx, camera) {
  const r = ctx.renderer;
  r.clear();
  r.render(ctx.scene, camera);
  if (ctx.vmScene && ctx.vmCamera) {
    r.clearDepth();
    // The viewmodel camera sits at the world camera's position with the same
    // orientation, so the weapon is lit and positioned as if it were in hand;
    // only the projection differs.
    ctx.vmCamera.position.copy(camera.position);
    ctx.vmCamera.quaternion.copy(camera.quaternion);
    ctx.vmCamera.updateMatrixWorld(true);
    r.render(ctx.vmScene, ctx.vmCamera);
  }
}
