// Milestone 0 placeholder globe: one sphere with one painted texture, and a
// camera that orbits it. Milestone 2 replaces this with the tiled cube-sphere.
import * as THREE from 'three';
import { toVec } from '../sim/geo.js';
import { paintPlaceholder } from './placeholderTexture.js';

const MIN_DIST = 1.15;
const MAX_DIST = 6;

/** A unit sphere whose vertices and texture coordinates follow geo.js exactly. */
function sphereGeometry(rows = 96, cols = 192) {
  const pos = [];
  const uv = [];
  const index = [];
  for (let r = 0; r <= rows; r++) {
    const lat = 90 - (180 * r) / rows;
    for (let c = 0; c <= cols; c++) {
      const lon = -180 + (360 * c) / cols;
      pos.push(...toVec({ lat, lon }));
      uv.push(c / cols, 1 - r / rows);
    }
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

export function createGlobe(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 20);

  const texture = new THREE.CanvasTexture(paintPlaceholder(4096));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const material = new THREE.MeshPhongMaterial({ map: texture, shininess: 18, specular: 0x3a3020 });
  const globe = new THREE.Mesh(sphereGeometry(), material);
  scene.add(globe);

  // A warm lamp up and to the left, and soft fill so the far limb isn't black.
  scene.add(new THREE.AmbientLight(0xfff6e6, 1.0));
  const lamp = new THREE.DirectionalLight(0xfff0d8, 1.25);
  scene.add(lamp);

  // What the camera looks at: the point under the centre of the screen, and how far away it is.
  const view = { lat: 22, lon: -20, dist: 4.6 };

  function place() {
    const [x, y, z] = toVec(view);
    camera.position.set(x * view.dist, y * view.dist, z * view.dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.near = Math.max(0.001, (view.dist - 1) * 0.5);
    camera.far = view.dist + 2;
    camera.updateProjectionMatrix();
    // Lamp follows the camera, from its upper left.
    const left = new THREE.Vector3().crossVectors(camera.up, camera.position).normalize();
    lamp.position.copy(camera.position).addScaledVector(left, -1.2).addScaledVector(camera.up, 1.4);
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Shift the globe a little below the middle, leaving room for the title.
    camera.setViewOffset(w, h, 0, -Math.round(h * 0.05), w, h);
    camera.updateProjectionMatrix();
  }

  /** Spin by a drag of dx, dy screen pixels. */
  function drag(dx, dy) {
    const perPx = ((view.dist - 1) * 60) / canvas.clientHeight; // degrees per pixel, slower up close
    view.lon -= dx * perPx / Math.max(0.2, Math.cos((view.lat * Math.PI) / 180));
    view.lat = Math.max(-85, Math.min(85, view.lat + dy * perPx));
    view.lon = ((((view.lon + 180) % 360) + 360) % 360) - 180;
  }

  function zoom(factor) {
    view.dist = 1 + Math.max(MIN_DIST - 1, Math.min(MAX_DIST - 1, (view.dist - 1) * factor));
  }

  function render() {
    place();
    renderer.render(scene, camera);
  }

  resize();
  return { view, drag, zoom, resize, render, renderer };
}
