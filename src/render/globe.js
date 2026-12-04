// The globe (plan section 10, "Drawing the globe"): a sphere made of cube-face patches in a
// quadtree, each carrying a tile painted by painter.js. Closer views split patches into
// finer tiles; until a finer tile is painted, its nearest painted ancestor shows, and the
// whole-world tiles (level 1) are always underneath, so there is never a hole.
//
// Views (plan section 9): 'chart', straight down with north up (the plotting view), and
// 'follow', tilted behind the ship's heading with the globe curving away to a horizon.
import * as THREE from 'three';
import { toVec, fromVec, destination, EARTH_RADIUS_NM, wrapLon } from '../sim/geo.js';
import { fromFace, TILE_PX, MAX_LEVEL } from './cube.js';
import { createTileSource } from './tiles.js';
import { STYLES, DEFAULT_STYLE } from './style.js';

const FOV = 35; // degrees, vertical
const MAX_DIST = 6; // camera distance from the globe's centre, in globe radii
const CLOSEST_NM = 400; // the closest view: this many nautical miles across the screen
const D2R = Math.PI / 180;

/** A unit sphere whose vertices follow geo.js (for the plain paper under the tiles). */
function sphereGeometry(rows = 64, cols = 128) {
  const pos = [];
  const index = [];
  for (let r = 0; r <= rows; r++) {
    const lat = 90 - (180 * r) / rows;
    for (let c = 0; c <= cols; c++) pos.push(...toVec({ lat, lon: -180 + (360 * c) / cols }));
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + cols + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

/** The curved patch of sphere under one tile, with texture coordinates 0..1 across the picture. */
function patchGeometry(face, level, tx, ty) {
  const S = level <= 1 ? 24 : level === 2 ? 16 : 8;
  const n = 2 ** level;
  const pos = [];
  const uv = [];
  const index = [];
  for (let j = 0; j <= S; j++) {
    for (let i = 0; i <= S; i++) {
      const a = ((tx + i / S) / n) * 2 - 1;
      const b = 1 - ((ty + j / S) / n) * 2;
      pos.push(...fromFace(face, a, b));
      uv.push(i / S, j / S); // ImageBitmap textures are not flipped: v = 0 is the picture's top row
    }
  }
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const p = j * (S + 1) + i;
      const q = p + S + 1;
      index.push(p, q, p + 1, q, q + 1, p + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

const tileInfoCache = new Map();
/** Centre, corners and angular radius of a tile (cached). */
function tileInfo(face, level, tx, ty) {
  const key = `${face}/${level}/${tx}/${ty}`;
  let t = tileInfoCache.get(key);
  if (t) return t;
  const n = 2 ** level;
  const ab = (i, j) => [((tx + i) / n) * 2 - 1, 1 - ((ty + j) / n) * 2];
  const centre = fromFace(face, ...ab(0.5, 0.5));
  const corners = [ab(0, 0), ab(1, 0), ab(0, 1), ab(1, 1)].map(([a, b]) => fromFace(face, a, b));
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const radius = Math.max(...corners.map((c) => Math.acos(Math.min(1, dot(c, centre)))));
  const side = (u, v) => Math.acos(Math.min(1, dot(u, v)));
  t = { key, face, level, tx, ty, centre, radius, edge: Math.max(side(corners[0], corners[1]), side(corners[0], corners[2]), side(corners[3], corners[1]), side(corners[3], corners[2])) };
  tileInfoCache.set(key, t);
  return t;
}

const LIGHT_BYTES = 90e6;

export function createGlobe(canvas, options = {}) {
  const styleKey = options.styleKey || DEFAULT_STYLE;
  const style = STYLES[styleKey] || STYLES[DEFAULT_STYLE];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  // Light mode (the PSG1, plan section 12): fewer screen pixels to fill and plainer tiles, for
  // 30 frames a second on a handheld. options.tilePx 256 halves the tiles too (?tiles=256).
  let light = !!options.light;
  const fullDpr = Math.min(window.devicePixelRatio || 1, 2);
  let dpr = light ? Math.min(fullDpr, 1.25) : fullDpr;
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 20);

  // Plain paper under everything, in case the first tiles are still being painted.
  const paper = new THREE.Mesh(sphereGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(style.sea), depthTest: false, depthWrite: false }));
  paper.renderOrder = 0;
  scene.add(paper);

  // The map keeps its true colours; over it, the globe as an object: the edge falls into
  // shadow, and the varnish catches a soft highlight from a lamp up and to the left.
  const lamp = { position: new THREE.Vector3() };
  const shade = new THREE.Mesh(sphereGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { lampDir: { value: new THREE.Vector3(0, 1, 0) }, strength: { value: 1 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(position);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 lampDir; uniform float strength;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float facing = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float edge = pow(1.0 - facing, 2.4) * 0.62 * strength;
        float lit = clamp(dot(normalize(vN), lampDir), 0.0, 1.0);
        float side = (1.0 - lit) * 0.16 * strength;
        vec3 h = normalize(lampDir + normalize(vV));
        float spec = pow(clamp(dot(normalize(vN), h), 0.0, 1.0), 60.0) * 0.22 * strength;
        float a = clamp(edge + side, 0.0, 0.85);
        // dark varnish-brown shadow, plus a warm highlight
        gl_FragColor = vec4(mix(vec3(0.10, 0.07, 0.04), vec3(1.0, 0.96, 0.86), spec / max(a + spec, 1e-4)), a + spec);
      }`,
  }));
  shade.renderOrder = 100;
  scene.add(shade);

  let dirty = true;
  const tiles = createTileSource({
    worldBase: options.worldBase,
    styleKey,
    maxBytes: options.maxBytes ?? (light ? LIGHT_BYTES : Math.min(window.innerWidth, window.innerHeight) < 600 ? 120e6 : 200e6),
    anisotropy: renderer.capabilities.getMaxAnisotropy(),
    noWorkers: options.noWorkers,
    onTile: () => { dirty = true; },
  });

  // Patches: one mesh per tile, made when its picture first arrives.
  const patches = new Map(); // key → { mesh, texture, used }
  const group = new THREE.Group();
  scene.add(group);
  function patch(info, texture) {
    let p = patches.get(info.key);
    if (!p) {
      const mat = new THREE.MeshBasicMaterial({ map: texture, depthTest: false, depthWrite: false });
      const mesh = new THREE.Mesh(patchGeometry(info.face, info.level, info.tx, info.ty), mat);
      mesh.renderOrder = info.level + 1; // finer tiles are drawn over coarser ones
      mesh.frustumCulled = false;
      group.add(mesh);
      p = { mesh, texture, used: 0 };
      patches.set(info.key, p);
    }
    if (p.texture !== texture) {
      p.mesh.material.map = texture;
      p.mesh.material.needsUpdate = true;
      p.texture = texture;
    }
    return p;
  }

  // ---------------------------------------------------------------- the view
  // What the camera looks at (the point under the middle of the screen), how far the camera
  // is from the globe's centre, the heading the Follow view looks along, and the view kind.
  const view = { lat: 22, lon: -20, dist: 4.6, heading: 0, mode: 'chart' };
  let cssW = 1;
  let cssH = 1;

  const minAlt = () => {
    // the closest zoom shows CLOSEST_NM across the screen's narrower side
    const t = Math.tan((FOV / 2) * D2R) * Math.min(1, cssW / cssH);
    return CLOSEST_NM / EARTH_RADIUS_NM / (2 * t);
  };
  const clampView = () => {
    view.dist = 1 + Math.max(minAlt(), Math.min(MAX_DIST - 1, view.dist - 1));
    view.lat = Math.max(-89.5, Math.min(89.5, view.lat));
    view.lon = wrapLon(view.lon);
    view.heading = ((view.heading % 360) + 360) % 360;
  };

  const localFrame = () => {
    const la = view.lat * D2R;
    const lo = view.lon * D2R;
    const P = new THREE.Vector3(...toVec(view));
    const N = new THREE.Vector3(-Math.sin(la) * Math.sin(lo), Math.cos(la), -Math.sin(la) * Math.cos(lo));
    const E = new THREE.Vector3(Math.cos(lo), 0, -Math.sin(lo));
    const h = view.heading * D2R;
    const F = N.clone().multiplyScalar(Math.cos(h)).addScaledVector(E, Math.sin(h)); // forward along the heading
    return { P, N, E, F };
  };

  function place() {
    clampView();
    const alt = view.dist - 1;
    const { P, N, F } = localFrame();
    if (view.mode === 'follow') {
      // behind and above the point, looking ahead over it towards the horizon
      const pos = P.clone().multiplyScalar(1 + alt * 0.62).addScaledVector(F, -alt * 0.85);
      camera.position.copy(pos);
      camera.up.copy(P);
      camera.lookAt(P.clone().addScaledVector(F, alt * 0.35));
      camera.near = Math.max(0.0005, alt * 0.05);
      camera.clearViewOffset();
    } else {
      camera.position.copy(P).multiplyScalar(view.dist);
      camera.up.copy(N);
      camera.lookAt(0, 0, 0);
      camera.near = Math.max(0.0005, alt * 0.5);
      // Whole-globe views sit a little below the middle, under the title.
      const shift = Math.round(cssH * 0.05 * Math.min(1, Math.max(0, (alt - 0.6) / 1.4)));
      camera.setViewOffset(cssW, cssH, 0, -shift, cssW, cssH);
    }
    camera.far = camera.position.length() + 1.5;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const left = new THREE.Vector3().crossVectors(camera.up, camera.position).normalize();
    lamp.position.copy(camera.position).addScaledVector(left, -1.2).addScaledVector(camera.up, 1.4);
    shade.material.uniforms.lampDir.value.copy(lamp.position).normalize();
    // close in, the map is a flat sheet under the lamp: the shading fades out
    shade.material.uniforms.strength.value = view.mode === 'follow' ? 0.8 : Math.min(1, Math.max(0.1, (alt - 0.15) / 0.8));
  }

  function resize() {
    cssW = canvas.clientWidth || 1;
    cssH = canvas.clientHeight || 1;
    renderer.setSize(cssW, cssH, false);
    camera.aspect = cssW / cssH;
    dirty = true;
  }

  // ---------------------------------------------------------------- choosing tiles
  const frustum = new THREE.Frustum();
  const m4 = new THREE.Matrix4();
  const sph = new THREE.Sphere();
  let last = { wanted: 0, drawn: 0, holes: 0, maxLevel: 0, frameMs: 0 };
  const frameMs = [];

  function choose() {
    m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(m4);
    const C = camera.position;
    const D = C.length();
    const Cn = C.clone().normalize();
    const horizon = Math.acos(Math.min(1, 1 / D));
    const focal = cssH / (2 * Math.tan((FOV / 2) * D2R)); // CSS pixels per radian at the screen's middle
    const centreDir = new THREE.Vector3(...toVec(view));
    const texScale = light ? (options.tilePx === 256 ? 0.5 : 1) : dpr >= 1.5 ? 2 : 1;
    const leaves = [];
    const visit = (face, level, tx, ty) => {
      const t = tileInfo(face, level, tx, ty);
      const c = new THREE.Vector3(...t.centre);
      if (Math.acos(Math.max(-1, Math.min(1, c.dot(Cn)))) > horizon + t.radius) return;
      sph.center.copy(c);
      sph.radius = 2 * Math.sin(t.radius / 2) * 1.05;
      if (!frustum.intersectsSphere(sph)) return;
      // measured from the tile's nearest point, not its centre: a big tile under the camera
      // is close even when its centre is far away
      const toCam = C.clone().sub(c);
      const d = Math.max(D - 1, toCam.length() - sph.radius);
      const under = Math.acos(Math.max(-1, Math.min(1, c.dot(Cn)))) < t.radius;
      const facing = under ? 1 : Math.max(0.3, c.dot(toCam.normalize()));
      const px = (t.edge / d) * focal * Math.sqrt(facing);
      // split when a tile would show at more than 1.15 × its size: tiles then show at 0.58 to 1.15 ×,
      // keeping lettering readable without stretching the ink much
      if (level < MAX_LEVEL && px > TILE_PX * 1.15) {
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) visit(face, level + 1, tx * 2 + i, ty * 2 + j);
      } else {
        leaves.push({ t, off: Math.acos(Math.max(-1, Math.min(1, c.dot(centreDir)))) });
      }
    };
    for (let f = 0; f < 6; f++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) visit(f, 1, i, j);

    for (const p of patches.values()) p.mesh.visible = false;
    const wanted = new Set();
    let holes = 0;
    let maxLevel = 1;
    // the whole-world base: always asked for first, always drawn
    for (let f = 0; f < 6; f++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const t = tileInfo(f, 1, i, j);
      wanted.add(t.key);
      tiles.request(f, 1, i, j, 0, 1);
      const tex = tiles.get(t.key);
      if (tex) { const p = patch(t, tex); p.mesh.visible = true; p.used = frameNo; }
    }
    for (const { t, off } of leaves) {
      maxLevel = Math.max(maxLevel, t.level);
      wanted.add(t.key);
      const scale = texScale < 1 || t.level >= 3 ? texScale : 1;
      tiles.request(t.face, t.level, t.tx, t.ty, t.level * 100 + off * 10, scale);
      let tex = tiles.get(t.key);
      let show = t;
      if (!tex) {
        holes++;
        // the nearest painted ancestor stands in (level 1 is already drawn)
        let { level, tx, ty } = t;
        while (level > 2 && !tex) {
          level--; tx >>= 1; ty >>= 1;
          show = tileInfo(t.face, level, tx, ty);
          tex = tiles.get(show.key);
        }
        if (level >= 2 && !tex) {
          // make sure the parent is on its way too, so zooming in shows something sooner
          tiles.request(t.face, t.level - 1, t.tx >> 1, t.ty >> 1, (t.level - 1) * 100 + off * 10, 1);
          wanted.add(`${t.face}/${t.level - 1}/${t.tx >> 1}/${t.ty >> 1}`);
        }
      }
      if (tex && show.level > 1) { const p = patch(show, tex); p.mesh.visible = true; p.used = frameNo; }
    }
    tiles.keepOnly(wanted);
    tiles.endFrame();
    // forget patches unused for a long while (their textures may be gone)
    if (patches.size > 300) {
      for (const [k, p] of patches) {
        if (frameNo - p.used > 300 && !tiles.has(k)) {
          group.remove(p.mesh);
          p.mesh.geometry.dispose();
          p.mesh.material.dispose();
          patches.delete(k);
        }
      }
    }
    // a texture that was dropped from the cache cannot be drawn
    for (const [k, p] of patches) if (p.mesh.visible && !tiles.has(k)) p.mesh.visible = false;
    last = { ...last, wanted: leaves.length, drawn: [...patches.values()].filter((p) => p.mesh.visible).length, holes, maxLevel };
  }

  let frameNo = 0;
  function render() {
    const t0 = performance.now();
    place();
    choose();
    renderer.render(scene, camera);
    frameNo++;
    dirty = false;
    const ms = performance.now() - t0;
    frameMs.push(ms);
    if (frameMs.length > 120) frameMs.shift();
    last.frameMs = ms;
  }

  // ---------------------------------------------------------------- moving the view
  /** Pixels on screen per nautical mile at the middle of the view. */
  const pxPerNm = () => {
    const alt = view.mode === 'follow' ? (view.dist - 1) * 1.05 : view.dist - 1;
    return cssH / (2 * Math.tan((FOV / 2) * D2R) * alt * EARTH_RADIUS_NM);
  };

  /** Spin by a drag of dx, dy screen pixels (the map follows the pointer). */
  function drag(dx, dy) {
    const nm = 1 / pxPerNm();
    const right = -dx * nm;
    const up = dy * nm;
    const h = view.heading * D2R;
    const north = up * Math.cos(h) - right * Math.sin(h);
    const east = up * Math.sin(h) + right * Math.cos(h);
    const dist = Math.hypot(north, east);
    if (!dist) return;
    const p = destination(view, ((Math.atan2(east, north) / D2R) + 360) % 360, dist);
    view.lat = p.lat;
    view.lon = p.lon;
    clampView();
    dirty = true;
  }

  /** Zoom by a factor (below 1 = closer), keeping the point under (x, y) where it is, if given. */
  function zoom(factor, x, y) {
    const before = x !== undefined ? pick(x, y) : null;
    view.dist = 1 + (view.dist - 1) * factor;
    clampView();
    if (before) {
      place();
      const after = pick(x, y);
      if (after) {
        view.lat += before.lat - after.lat;
        view.lon += wrapLon(before.lon - after.lon);
        clampView();
      }
    }
    dirty = true;
  }

  /** Turn the Follow view's heading by some degrees. */
  function turn(deg) {
    view.heading += deg;
    clampView();
    dirty = true;
  }

  /** Where on the globe the screen point (x, y) (CSS pixels on the canvas) is, or null for empty sky. */
  function pick(x, y) {
    place();
    const ndc = new THREE.Vector2((x / cssW) * 2 - 1, -(y / cssH) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin;
    const d = ray.ray.direction;
    const b = o.dot(d);
    const c = o.lengthSq() - 1;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t < 0) return null;
    const v = o.clone().addScaledVector(d, t);
    return fromVec([v.x, v.y, v.z]);
  }

  /** Centre the view on a position (optionally at a new zoom). */
  function centreOn(p, dist) {
    view.lat = p.lat;
    view.lon = p.lon;
    if (dist) view.dist = dist;
    clampView();
    dirty = true;
  }

  function setMode(mode) {
    view.mode = mode === 'follow' ? 'follow' : 'chart';
    if (view.mode === 'chart') view.heading = 0;
    dirty = true;
  }

  /**
   * Where a position shows on screen (CSS pixels), and whether it can be seen (on the near side
   * of the globe and in front of the camera). Uses the camera as last placed by render().
   */
  const pv = new THREE.Vector3();
  function project(p) {
    const [x, y, z] = toVec(p);
    pv.set(x, y, z);
    const front = pv.dot(camera.position) > 1;
    pv.project(camera);
    return { x: ((pv.x + 1) / 2) * cssW, y: ((1 - pv.y) / 2) * cssH, front: front && pv.z < 1 };
  }

  /** Nautical miles across the screen's narrower side, now. */
  const nmAcross = () => Math.min(cssW, cssH) / pxPerNm();

  resize();
  return {
    view, drag, zoom, turn, pick, project, centreOn, setMode, resize, render, renderer, nmAcross, pxPerNm,
    get light() { return light; },
    /** Switch light mode on (PSG1 mode turns it on when the PSG1's pad is first used). */
    setLight(on) {
      if (light === !!on) return;
      light = !!on;
      dpr = light ? Math.min(fullDpr, 1.25) : fullDpr;
      renderer.setPixelRatio(dpr);
      tiles.setMaxBytes(light ? LIGHT_BYTES : 200e6);
      resize();
    },
    get width() { return cssW; },
    get height() { return cssH; },
    get dirty() { return dirty; },
    set dirty(v) { dirty = v; },
    stats() {
      const ms = [...frameMs].sort((a, b) => a - b);
      return {
        ...last, ...tiles.stats(), patches: patches.size, nmAcross: Math.round(nmAcross()),
        frameMsMedian: ms.length ? +ms[ms.length >> 1].toFixed(1) : 0,
        frameMsP95: ms.length ? +ms[Math.floor(ms.length * 0.95)].toFixed(1) : 0,
        gpuTextures: renderer.info.memory.textures,
      };
    },
  };
}
