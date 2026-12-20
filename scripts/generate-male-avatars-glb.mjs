import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

// Minimal FileReader shim for GLTFExporter binary export in Node.js
if (typeof globalThis.FileReader === "undefined") {
  globalThis.FileReader = class FileReaderShim {
    constructor() {
      this.result = null;
      this.onloadend = null;
      this.onerror = null;
    }
    readAsArrayBuffer(blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          if (typeof this.onloadend === "function") this.onloadend({ target: this });
        })
        .catch((err) => {
          if (typeof this.onerror === "function") this.onerror(err);
        });
    }
  };
}

const SKIN = "#e3bea0";
const SKIN_SHADOW = "#d4a988";

function makeMat(hex, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    flatShading: true,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.06,
    side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function makeFlatMesh(geometry, material, name = "") {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  if (name) mesh.name = name;
  return mesh;
}

/**
 * Closed or open faceted loft between cross-section rings (CCW looking from +Y).
 */
function loftRings(rings, { capStart = false, capEnd = false, closedLoop = true } = {}) {
  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const n = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const cur = rings[r];
    const next = rings[r + 1];
    const limit = closedLoop ? n : n - 1;
    for (let i = 0; i < limit; i++) {
      const iNext = (i + 1) % n;
      pushTri(cur[i], cur[iNext], next[iNext]);
      pushTri(cur[i], next[iNext], next[i]);
    }
  }
  if (capStart && rings[0].length >= 3) {
    const r0 = rings[0];
    const c = [
      r0.reduce((s, p) => s + p[0], 0) / r0.length,
      r0.reduce((s, p) => s + p[1], 0) / r0.length,
      r0.reduce((s, p) => s + p[2], 0) / r0.length,
    ];
    for (let i = 0; i < n; i++) pushTri(c, r0[(i + 1) % n], r0[i]);
  }
  if (capEnd && rings[rings.length - 1].length >= 3) {
    const rl = rings[rings.length - 1];
    const c = [
      rl.reduce((s, p) => s + p[0], 0) / rl.length,
      rl.reduce((s, p) => s + p[1], 0) / rl.length,
      rl.reduce((s, p) => s + p[2], 0) / rl.length,
    ];
    for (let i = 0; i < n; i++) pushTri(c, rl[i], rl[(i + 1) % n]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Elliptical ring in CCW order looking from +Y (lz = -sin(angle)*rz => angle [0..PI] is back -Z).
 */
function ellipseRing({
  y,
  rx,
  rz,
  xOffset = 0,
  zOffset = 0,
  segments = 8,
  phase = 0,
  tiltX = 0,
  tiltZ = 0,
  startAngle = 0,
  endAngle = Math.PI * 2,
  closed = true,
}) {
  const pts = [];
  const count = closed ? segments : segments + 1;
  for (let i = 0; i < count; i++) {
    const t = i / segments;
    const angle = startAngle + t * (endAngle - startAngle) + phase;
    const lx = Math.cos(angle) * rx;
    const lz = -Math.sin(angle) * rz;
    pts.push([xOffset + lx, y + lx * tiltX + lz * tiltZ, zOffset + lz]);
  }
  return pts;
}

function buildThickGrid(grid, thickness, { flip = false } = {}) {
  const rows = grid.length;
  const cols = grid[0].length;
  const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vCross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const vNorm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };

  const innerGrid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const p = grid[r][c];
      const du = vSub(grid[r][Math.min(cols - 1, c + 1)], grid[r][Math.max(0, c - 1)]);
      const dv = vSub(grid[Math.min(rows - 1, r + 1)][c], grid[Math.max(0, r - 1)][c]);
      let n = vNorm(vCross(dv, du));
      if (flip) n = [-n[0], -n[1], -n[2]];
      row.push([p[0] - n[0] * thickness, p[1] - n[1] * thickness, p[2] - n[2] * thickness]);
    }
    innerGrid.push(row);
  }

  const outerPos = [];
  const innerPos = [];
  const pushTri = (arr, a, b, c) => arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const pushQuad = (arr, a, b, c, d) => {
    pushTri(arr, a, b, c);
    pushTri(arr, a, c, d);
  };

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = grid[r][c];
      const b = grid[r][c + 1];
      const d = grid[r + 1][c];
      const e = grid[r + 1][c + 1];
      if (!flip) pushQuad(outerPos, a, d, e, b);
      else pushQuad(outerPos, a, b, e, d);

      const ia = innerGrid[r][c];
      const ib = innerGrid[r][c + 1];
      const id = innerGrid[r + 1][c];
      const ie = innerGrid[r + 1][c + 1];
      if (!flip) pushQuad(innerPos, ia, ib, ie, id);
      else pushQuad(innerPos, ia, id, ie, ib);
    }
  }
  for (let c = 0; c < cols - 1; c++) {
    pushQuad(outerPos, grid[0][c], grid[0][c + 1], innerGrid[0][c + 1], innerGrid[0][c]);
    const lr = rows - 1;
    pushQuad(outerPos, grid[lr][c + 1], grid[lr][c], innerGrid[lr][c], innerGrid[lr][c + 1]);
  }
  for (let r = 0; r < rows - 1; r++) {
    pushQuad(outerPos, grid[r + 1][0], grid[r][0], innerGrid[r][0], innerGrid[r + 1][0]);
    const lc = cols - 1;
    pushQuad(outerPos, grid[r][lc], grid[r + 1][lc], innerGrid[r + 1][lc], innerGrid[r][lc]);
  }

  const outerGeo = new THREE.BufferGeometry();
  outerGeo.setAttribute("position", new THREE.Float32BufferAttribute(outerPos, 3));
  outerGeo.computeVertexNormals();
  const innerGeo = new THREE.BufferGeometry();
  innerGeo.setAttribute("position", new THREE.Float32BufferAttribute(innerPos, 3));
  innerGeo.computeVertexNormals();
  return { outerGeo, innerGeo };
}

function buildTrimStrip(points, width, thickness, mat, name = "trim") {
  const group = new THREE.Group();
  group.name = name;
  for (let i = 0; i < points.length - 1; i++) {
    const a = new THREE.Vector3(...points[i]);
    const b = new THREE.Vector3(...points[i + 1]);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) continue;
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const mesh = makeFlatMesh(new THREE.BoxGeometry(width, len + width * 0.45, thickness), mat);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(mesh);
  }
  return group;
}

function buildHairTuft(length, baseW, baseD, bendZ, mat) {
  const r0 = [
    [-baseW * 0.5, 0, baseD * 0.4],
    [baseW * 0.5, 0, baseD * 0.4],
    [baseW * 0.42, 0, -baseD * 0.5],
    [-baseW * 0.42, 0, -baseD * 0.5],
  ];
  const r1 = [
    [-baseW * 0.34, length * 0.48, baseD * 0.3 + bendZ * 0.35],
    [baseW * 0.34, length * 0.48, baseD * 0.3 + bendZ * 0.35],
    [baseW * 0.25, length * 0.48, -baseD * 0.26 + bendZ * 0.35],
    [-baseW * 0.25, length * 0.48, -baseD * 0.26 + bendZ * 0.35],
  ];
  const tip = [0, length, bendZ];
  const pos = [];
  const pushTri = (a, b, c) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pushTri(r0[i], r0[j], r1[j]);
    pushTri(r0[i], r1[j], r1[i]);
    pushTri(r1[i], r1[j], tip);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return makeFlatMesh(geo, mat);
}

/**
 * Shared faceless sculpted low-poly head, neck, ears, and spiky brown hair (ZERO facial features).
 */
function addFacelessHeadAndHair(root, hairColors) {
  const skinMat = makeMat(SKIN, { roughness: 0.68, metalness: 0.02 });
  const skinShadowMat = makeMat(SKIN_SHADOW, { roughness: 0.72, metalness: 0.02 });
  const hairBase = makeMat(hairColors.base, { roughness: 0.8, metalness: 0.04 });
  const hairLight = makeMat(hairColors.light, { roughness: 0.76, metalness: 0.05 });
  const hairDark = makeMat(hairColors.dark, { roughness: 0.84, metalness: 0.04 });

  const neckRings = [
    ellipseRing({ y: 1.35, rx: 0.058, rz: 0.056, zOffset: -0.006, segments: 7, phase: 0.2 }),
    ellipseRing({ y: 1.44, rx: 0.053, rz: 0.052, zOffset: 0.0, segments: 7, phase: 0.2 }),
  ];
  root.add(makeFlatMesh(loftRings(neckRings, { capStart: true, capEnd: true }), skinShadowMat, "neck"));

  // Smooth faceless planar head (ZERO eyes, eyebrows, nose, or mouth)
  const headRings = [
    [
      [-0.022, 1.432, 0.058],
      [0.022, 1.432, 0.058],
      [0.048, 1.446, 0.015],
      [0.042, 1.452, -0.045],
      [0.0, 1.455, -0.068],
      [-0.042, 1.452, -0.045],
      [-0.048, 1.446, 0.015],
    ],
    [
      [-0.055, 1.488, 0.088],
      [0.055, 1.488, 0.088],
      [0.092, 1.495, 0.022],
      [0.082, 1.5, -0.072],
      [0.0, 1.5, -0.105],
      [-0.082, 1.5, -0.072],
      [-0.092, 1.495, 0.022],
    ],
    [
      [-0.064, 1.555, 0.102],
      [0.064, 1.555, 0.102],
      [0.1, 1.555, 0.026],
      [0.092, 1.555, -0.085],
      [0.0, 1.555, -0.118],
      [-0.092, 1.555, -0.085],
      [-0.1, 1.555, 0.026],
    ],
    [
      [-0.062, 1.615, 0.095],
      [0.062, 1.615, 0.095],
      [0.098, 1.615, 0.022],
      [0.09, 1.615, -0.082],
      [0.0, 1.615, -0.115],
      [-0.09, 1.615, -0.082],
      [-0.098, 1.615, 0.022],
    ],
    [
      [-0.05, 1.668, 0.058],
      [0.05, 1.668, 0.058],
      [0.082, 1.665, 0.008],
      [0.076, 1.662, -0.072],
      [0.0, 1.66, -0.095],
      [-0.076, 1.662, -0.072],
      [-0.082, 1.665, 0.008],
    ],
  ];
  root.add(makeFlatMesh(loftRings(headRings, { capStart: true, capEnd: true }), skinMat, "faceless_head"));

  for (const side of [-1, 1]) {
    const ear = makeFlatMesh(new THREE.BoxGeometry(0.022, 0.052, 0.028), skinShadowMat, side < 0 ? "ear_l" : "ear_r");
    ear.position.set(side * 0.102, 1.535, 0.0);
    ear.rotation.z = side * -0.16;
    root.add(ear);
  }

  const hairCap = new THREE.Group();
  hairCap.name = "hair";
  const capRings = [
    [
      [-0.088, 1.54, 0.025],
      [0.088, 1.54, 0.025],
      [0.108, 1.535, -0.04],
      [0.098, 1.495, -0.105],
      [0.0, 1.485, -0.132],
      [-0.098, 1.495, -0.105],
      [-0.108, 1.535, -0.04],
    ],
    [
      [-0.085, 1.622, 0.092],
      [0.085, 1.622, 0.092],
      [0.118, 1.625, 0.015],
      [0.108, 1.618, -0.095],
      [0.0, 1.615, -0.135],
      [-0.108, 1.618, -0.095],
      [-0.118, 1.625, 0.015],
    ],
    [
      [-0.068, 1.695, 0.055],
      [0.068, 1.695, 0.055],
      [0.096, 1.692, -0.01],
      [0.088, 1.682, -0.09],
      [0.0, 1.678, -0.118],
      [-0.088, 1.682, -0.09],
      [-0.096, 1.692, -0.01],
    ],
  ];
  hairCap.add(makeFlatMesh(loftRings(capRings, { capStart: true, capEnd: true }), hairBase));

  const tufts = [
    // Forehead-hugging swept bangs
    { pos: [-0.04, 1.665, 0.082], rot: [2.62, 0.1, 0.48], len: 0.105, w: 0.072, d: 0.048, bend: -0.018, mat: hairLight },
    { pos: [-0.09, 1.645, 0.068], rot: [2.58, 0.22, 0.72], len: 0.112, w: 0.068, d: 0.046, bend: -0.02, mat: hairBase },
    { pos: [0.045, 1.665, 0.08], rot: [2.62, -0.12, -0.5], len: 0.105, w: 0.07, d: 0.046, bend: -0.018, mat: hairLight },
    { pos: [0.092, 1.642, 0.066], rot: [2.55, -0.26, -0.78], len: 0.11, w: 0.066, d: 0.045, bend: -0.02, mat: hairDark },
    // Crown spikes
    { pos: [0.015, 1.675, 0.025], rot: [0.65, -0.25, -0.82], len: 0.135, w: 0.09, d: 0.068, bend: 0.03, mat: hairLight },
    { pos: [-0.032, 1.68, 0.005], rot: [0.42, 0.2, 0.65], len: 0.13, w: 0.085, d: 0.065, bend: -0.02, mat: hairLight },
    { pos: [0.04, 1.675, -0.035], rot: [-0.35, -0.25, -0.95], len: 0.13, w: 0.082, d: 0.065, bend: -0.03, mat: hairBase },
    { pos: [-0.055, 1.675, -0.04], rot: [-0.25, 0.3, 0.92], len: 0.128, w: 0.082, d: 0.065, bend: -0.03, mat: hairBase },
    // Side tufts
    { pos: [-0.108, 1.615, 0.015], rot: [0.15, 0.1, 1.32], len: 0.115, w: 0.068, d: 0.052, bend: -0.02, mat: hairBase },
    { pos: [-0.106, 1.565, 0.018], rot: [0.5, 0.15, 1.65], len: 0.095, w: 0.058, d: 0.045, bend: -0.015, mat: hairDark },
    { pos: [0.108, 1.615, 0.015], rot: [0.15, -0.1, -1.32], len: 0.115, w: 0.068, d: 0.052, bend: -0.02, mat: hairBase },
    { pos: [0.106, 1.565, 0.018], rot: [0.5, -0.15, -1.65], len: 0.095, w: 0.058, d: 0.045, bend: -0.015, mat: hairDark },
    // Sideburns & back
    { pos: [-0.1, 1.56, 0.048], rot: [2.85, 0.1, 0.18], len: 0.09, w: 0.045, d: 0.038, bend: 0.01, mat: hairDark },
    { pos: [0.1, 1.56, 0.048], rot: [2.85, -0.1, -0.18], len: 0.09, w: 0.045, d: 0.038, bend: 0.01, mat: hairDark },
    { pos: [0.0, 1.615, -0.11], rot: [-1.85, 0.0, 0.0], len: 0.125, w: 0.088, d: 0.06, bend: -0.02, mat: hairDark },
    { pos: [-0.06, 1.59, -0.098], rot: [-1.95, -0.3, 0.45], len: 0.115, w: 0.072, d: 0.052, bend: -0.018, mat: hairBase },
    { pos: [0.06, 1.59, -0.098], rot: [-1.95, 0.3, -0.45], len: 0.115, w: 0.072, d: 0.052, bend: -0.018, mat: hairBase },
  ];
  for (const t of tufts) {
    const m = buildHairTuft(t.len, t.w, t.d, t.bend, t.mat);
    m.position.set(t.pos[0], t.pos[1], t.pos[2]);
    m.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
    hairCap.add(m);
  }
  root.add(hairCap);
}

/**
 * Shared CCW low-poly boot builder (flat sole resting on y = 0).
 */
function addBoots(root, mats, { strapMat = null } = {}) {
  for (const side of [-1, 1]) {
    const boot = new THREE.Group();
    boot.name = side < 0 ? "boot_left" : "boot_right";
    boot.position.set(side * 0.165, 0, 0.01);
    boot.rotation.y = side * 0.18;

    const soleRings = [
      [
        [-0.044, 0.0, -0.072],
        [-0.052, 0.0, 0.045],
        [-0.036, 0.0, 0.145],
        [0.036, 0.0, 0.145],
        [0.052, 0.0, 0.045],
        [0.044, 0.0, -0.072],
      ],
      [
        [-0.045, 0.022, -0.072],
        [-0.053, 0.022, 0.045],
        [-0.035, 0.022, 0.148],
        [0.035, 0.022, 0.148],
        [0.053, 0.022, 0.045],
        [0.045, 0.022, -0.072],
      ],
    ];
    boot.add(makeFlatMesh(loftRings(soleRings, { capStart: true, capEnd: true }), mats.bootSole));

    const footRings = [
      [
        [-0.044, 0.02, -0.068],
        [-0.052, 0.02, 0.042],
        [-0.033, 0.02, 0.145],
        [0.033, 0.02, 0.145],
        [0.052, 0.02, 0.042],
        [0.044, 0.02, -0.068],
      ],
      [
        [-0.042, 0.068, -0.062],
        [-0.048, 0.068, 0.038],
        [-0.028, 0.052, 0.132],
        [0.028, 0.052, 0.132],
        [0.048, 0.068, 0.038],
        [0.042, 0.068, -0.062],
      ],
      [
        [-0.044, 0.115, -0.052],
        [-0.046, 0.115, 0.026],
        [-0.03, 0.115, 0.052],
        [0.03, 0.115, 0.052],
        [0.046, 0.115, 0.026],
        [0.044, 0.115, -0.052],
      ],
      [
        [-0.054, 0.285, -0.06],
        [-0.06, 0.285, 0.015],
        [-0.042, 0.285, 0.06],
        [0.042, 0.285, 0.06],
        [0.06, 0.285, 0.015],
        [0.054, 0.285, -0.06],
      ],
    ];
    boot.add(makeFlatMesh(loftRings(footRings, { capEnd: true }), mats.bootBody));

    const cuffRings = [
      ellipseRing({ y: 0.268, rx: 0.068, rz: 0.068, segments: 7, phase: 0.2 }),
      ellipseRing({ y: 0.335, rx: 0.075, rz: 0.075, segments: 7, phase: 0.2, tiltZ: -0.08 }),
    ];
    boot.add(makeFlatMesh(loftRings(cuffRings, { capStart: true, capEnd: true }), mats.bootCuff));

    if (strapMat) {
      const strap = makeFlatMesh(new THREE.BoxGeometry(0.095, 0.024, 0.08), strapMat);
      strap.position.set(0, 0.092, 0.02);
      boot.add(strap);
      const cuffRim = makeFlatMesh(
        loftRings([
          ellipseRing({ y: 0.32, rx: 0.076, rz: 0.076, segments: 7, phase: 0.2, tiltZ: -0.08 }),
          ellipseRing({ y: 0.34, rx: 0.078, rz: 0.078, segments: 7, phase: 0.2, tiltZ: -0.08 }),
        ]),
        strapMat
      );
      boot.add(cuffRim);
    }

    root.add(boot);
  }
}

function addTrousers(root, pantsMat) {
  for (const side of [-1, 1]) {
    const legRings = [
      ellipseRing({ y: 0.3, xOffset: side * 0.16, zOffset: 0.005, rx: 0.058, rz: 0.058, segments: 7, phase: 0.3 }),
      ellipseRing({ y: 0.43, xOffset: side * 0.148, zOffset: 0.012, rx: 0.095, rz: 0.092, segments: 7, phase: 0.35 }),
      ellipseRing({ y: 0.57, xOffset: side * 0.125, zOffset: 0.018, rx: 0.096, rz: 0.095, segments: 7, phase: 0.25 }),
      ellipseRing({ y: 0.74, xOffset: side * 0.105, zOffset: 0.008, rx: 0.105, rz: 0.102, segments: 7, phase: 0.3 }),
      ellipseRing({ y: 0.89, xOffset: side * 0.082, zOffset: 0.0, rx: 0.106, rz: 0.104, segments: 7, phase: 0.2 }),
    ];
    root.add(makeFlatMesh(loftRings(legRings, { capStart: true, capEnd: true }), pantsMat, side < 0 ? "trouser_left" : "trouser_right"));
  }
  const pelvisRings = [
    ellipseRing({ y: 0.77, rx: 0.175, rz: 0.115, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 0.9, rx: 0.165, rz: 0.115, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(pelvisRings, { capStart: true, capEnd: true }), pantsMat, "pelvis"));
}

function addDrapedHood(root, outerMat, innerMat) {
  // Back hood behind neck (-Z: angle [0..PI])
  const hoodOuterRings = [
    ellipseRing({ y: 1.29, rx: 0.21, rz: 0.145, zOffset: -0.055, segments: 8, startAngle: -Math.PI * 0.08, endAngle: Math.PI * 1.08, closed: false }),
    ellipseRing({ y: 1.39, rx: 0.22, rz: 0.16, zOffset: -0.05, segments: 8, startAngle: -Math.PI * 0.12, endAngle: Math.PI * 1.12, closed: false }),
    ellipseRing({ y: 1.435, rx: 0.165, rz: 0.13, zOffset: -0.065, segments: 8, startAngle: -Math.PI * 0.05, endAngle: Math.PI * 1.05, closed: false }),
  ];
  root.add(makeFlatMesh(loftRings(hoodOuterRings, { closedLoop: false }), outerMat, "hood_outer"));

  const hoodFoldRings = [
    ellipseRing({ y: 1.32, rx: 0.172, rz: 0.118, zOffset: -0.032, segments: 7, startAngle: -Math.PI * 0.06, endAngle: Math.PI * 1.06, closed: false }),
    ellipseRing({ y: 1.405, rx: 0.18, rz: 0.128, zOffset: -0.04, segments: 7, startAngle: -Math.PI * 0.1, endAngle: Math.PI * 1.1, closed: false }),
  ];
  root.add(makeFlatMesh(loftRings(hoodFoldRings, { closedLoop: false }), innerMat, "hood_inner_fold"));
}

// ── 1. Focus Knight (`male_guardian.glb`) ────────────────────────────────────
function buildMaleGuardian() {
  const root = new THREE.Group();
  root.name = "male_guardian";

  const mats = {
    navyCoat: makeMat("#303752", { roughness: 0.78, metalness: 0.08 }),
    navyDark: makeMat("#22283d", { roughness: 0.85, metalness: 0.06, doubleSided: true }),
    mantle: makeMat("#353d5c", { roughness: 0.74, metalness: 0.1, doubleSided: true }),
    armorDark: makeMat("#2d334a", { roughness: 0.55, metalness: 0.25 }),
    tunicTeal: makeMat("#2a465c", { roughness: 0.76, metalness: 0.06 }),
    tunicTrim: makeMat("#56608a", { roughness: 0.72, metalness: 0.1 }),
    tealAccent: makeMat("#438591", { roughness: 0.48, metalness: 0.24, doubleSided: true }),
    silver: makeMat("#a0aab8", { roughness: 0.34, metalness: 0.58 }),
    beltDark: makeMat("#363a4c", { roughness: 0.72, metalness: 0.12 }),
    pantsDark: makeMat("#232c38", { roughness: 0.84, metalness: 0.04 }),
    bootBody: makeMat("#323547", { roughness: 0.6, metalness: 0.18 }),
    bootCuff: makeMat("#3e4359", { roughness: 0.65, metalness: 0.16 }),
    bootSole: makeMat("#222430", { roughness: 0.9, metalness: 0.04 }),
    gloveDark: makeMat("#323545", { roughness: 0.76, metalness: 0.1 }),
    skin: makeMat(SKIN, { roughness: 0.68, metalness: 0.02 }),
    skinShadow: makeMat(SKIN_SHADOW, { roughness: 0.72, metalness: 0.02 }),
  };

  addBoots(root, mats, { strapMat: mats.silver });
  addTrousers(root, mats.pantsDark);

  // Under-tunic torso
  const torsoRings = [
    ellipseRing({ y: 0.86, rx: 0.155, rz: 0.114, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.03, rx: 0.17, rz: 0.122, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.19, rx: 0.194, rz: 0.128, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.32, rx: 0.152, rz: 0.104, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(torsoRings, { capStart: true, capEnd: true }), mats.tunicTeal, "inner_tunic"));

  // Standing armored collar
  const collarRings = [
    ellipseRing({ y: 1.315, rx: 0.09, rz: 0.09, zOffset: -0.004, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.392, rx: 0.084, rz: 0.086, zOffset: -0.006, segments: 8, phase: Math.PI / 8, tiltZ: -0.12 }),
  ];
  root.add(makeFlatMesh(loftRings(collarRings), mats.tunicTeal, "collar"));
  root.add(
    buildTrimStrip(
      [
        [-0.082, 1.385, 0.01],
        [-0.055, 1.375, 0.072],
        [0.0, 1.365, 0.088],
        [0.055, 1.375, 0.072],
        [0.082, 1.385, 0.01],
      ],
      0.015,
      0.014,
      mats.silver,
      "collar_trim"
    )
  );

  // Layered faceted breastplate + silver V-border + diamond crest
  const plateGrid = [
    [
      [-0.12, 1.24, 0.118],
      [0.0, 1.22, 0.145],
      [0.12, 1.24, 0.118],
    ],
    [
      [-0.135, 1.09, 0.122],
      [0.0, 1.06, 0.155],
      [0.135, 1.09, 0.122],
    ],
    [
      [-0.11, 0.99, 0.115],
      [0.0, 0.955, 0.142],
      [0.11, 0.99, 0.115],
    ],
  ];
  root.add(makeFlatMesh(buildThickGrid(plateGrid, 0.022).outerGeo, mats.armorDark, "breastplate"));
  root.add(
    buildTrimStrip(
      [
        [-0.118, 1.09, 0.134],
        [0.0, 0.96, 0.156],
        [0.118, 1.09, 0.134],
      ],
      0.02,
      0.018,
      mats.silver,
      "breastplate_v_trim"
    )
  );
  const crest = makeFlatMesh(new THREE.OctahedronGeometry(0.044, 0), mats.silver, "chest_crest");
  crest.position.set(0, 1.155, 0.156);
  crest.scale.set(0.9, 1.2, 0.35);
  root.add(crest);

  // Utility belt + silver buckle + diagonal cross-strap + 2 hip pouches
  const beltRings = [
    ellipseRing({ y: 0.875, rx: 0.172, rz: 0.126, segments: 9, phase: 0.1 }),
    ellipseRing({ y: 0.95, rx: 0.175, rz: 0.128, segments: 9, phase: 0.1 }),
  ];
  root.add(makeFlatMesh(loftRings(beltRings, { capStart: true, capEnd: true }), mats.beltDark, "utility_belt"));
  const buckle = makeFlatMesh(new THREE.BoxGeometry(0.068, 0.062, 0.028), mats.silver, "belt_buckle");
  buckle.position.set(0, 0.912, 0.136);
  root.add(buckle);
  const buckleInner = makeFlatMesh(new THREE.BoxGeometry(0.036, 0.032, 0.032), mats.beltDark);
  buckleInner.position.set(0, 0.912, 0.138);
  root.add(buckleInner);

  // Diagonal cross-strap
  root.add(
    buildTrimStrip(
      [
        [-0.165, 0.905, 0.095],
        [-0.01, 0.865, 0.138],
        [0.165, 0.825, 0.098],
      ],
      0.026,
      0.016,
      mats.beltDark,
      "belt_cross_strap"
    )
  );

  // 2 faceted hip pouches
  for (const side of [-1, 1]) {
    const pouch = makeFlatMesh(
      new THREE.BoxGeometry(0.065, 0.088, 0.056),
      mats.beltDark,
      side < 0 ? "pouch_l" : "pouch_r"
    );
    pouch.position.set(side * 0.178, 0.905, 0.065);
    pouch.rotation.y = side * -0.4;
    pouch.rotation.z = side * 0.08;
    root.add(pouch);

    const flap = makeFlatMesh(new THREE.BoxGeometry(0.07, 0.032, 0.062), mats.navyCoat);
    flap.position.set(side * 0.179, 0.938, 0.068);
    flap.rotation.y = side * -0.4;
    root.add(flap);
  }

  // Split inner tunic tails + angular teal hip tassets with silver trim
  for (const side of [-1, 1]) {
    const flip = side < 0;
    const tailGrid = [
      [
        [side * 0.008, 0.865, 0.118],
        [side * 0.075, 0.865, 0.11],
        [side * 0.145, 0.855, 0.075],
      ],
      [
        [side * 0.032, 0.705, 0.122],
        [side * 0.105, 0.705, 0.108],
        [side * 0.175, 0.695, 0.068],
      ],
      [
        [side * 0.088, 0.545, 0.12],
        [side * 0.145, 0.505, 0.102],
        [side * 0.195, 0.545, 0.062],
      ],
    ];
    root.add(makeFlatMesh(buildThickGrid(tailGrid, 0.014, { flip }).outerGeo, mats.tunicTeal));
    root.add(
      buildTrimStrip(
        [
          [side * 0.01, 0.86, 0.126],
          [side * 0.034, 0.705, 0.13],
          [side * 0.09, 0.545, 0.127],
          [side * 0.146, 0.506, 0.109],
        ],
        0.02,
        0.014,
        mats.tunicTrim
      )
    );

    // Angular teal hip tasset plate
    const tassetGrid = [
      [
        [side * 0.13, 0.86, 0.105],
        [side * 0.215, 0.855, 0.04],
      ],
      [
        [side * 0.155, 0.68, 0.125],
        [side * 0.255, 0.71, 0.045],
      ],
    ];
    root.add(makeFlatMesh(buildThickGrid(tassetGrid, 0.018, { flip }).outerGeo, mats.tealAccent, side < 0 ? "tasset_l" : "tasset_r"));
    root.add(
      buildTrimStrip(
        [
          [side * 0.132, 0.86, 0.114],
          [side * 0.157, 0.68, 0.134],
          [side * 0.257, 0.71, 0.055],
        ],
        0.018,
        0.016,
        mats.silver
      )
    );
  }

  // Open flared knight coat + long dark back cape + silver trim
  for (const side of [-1, 1]) {
    const flip = side < 0;
    const coatRows = [
      [
        [side * 0.11, 1.27, 0.115],
        [side * 0.205, 1.26, 0.095],
        [side * 0.25, 1.25, -0.02],
        [side * 0.165, 1.26, -0.132],
        [0.0, 1.26, -0.145],
      ],
      [
        [side * 0.135, 0.94, 0.126],
        [side * 0.23, 0.94, 0.108],
        [side * 0.285, 0.93, -0.02],
        [side * 0.225, 0.93, -0.16],
        [0.0, 0.93, -0.175],
      ],
      [
        [side * 0.185, 0.6, 0.14],
        [side * 0.305, 0.59, 0.098],
        [side * 0.4, 0.54, -0.05],
        [side * 0.33, 0.56, -0.225],
        [0.0, 0.57, -0.245],
      ],
      [
        [side * 0.235, 0.25, 0.125],
        [side * 0.36, 0.21, 0.068],
        [side * 0.455, 0.3, -0.08],
        [side * 0.34, 0.25, -0.26],
        [0.0, 0.26, -0.278],
      ],
    ];
    const { outerGeo, innerGeo } = buildThickGrid(coatRows, 0.016, { flip });
    root.add(makeFlatMesh(outerGeo, mats.navyCoat, side < 0 ? "coat_outer_l" : "coat_outer_r"));
    root.add(makeFlatMesh(innerGeo, mats.navyDark));

    root.add(
      buildTrimStrip(
        [
          [side * 0.112, 1.265, 0.122],
          [side * 0.138, 0.94, 0.134],
          [side * 0.188, 0.6, 0.148],
          [side * 0.238, 0.25, 0.134],
          [side * 0.362, 0.212, 0.077],
          [side * 0.458, 0.302, -0.072],
        ],
        0.025,
        0.018,
        mats.silver,
        side < 0 ? "coat_trim_l" : "coat_trim_r"
      )
    );
  }

  // Flowing dark-navy back knight cape
  const backCapeGrid = [
    [
      [-0.22, 1.26, -0.14],
      [0.0, 1.26, -0.165],
      [0.22, 1.26, -0.14],
    ],
    [
      [-0.36, 0.78, -0.2],
      [0.0, 0.78, -0.24],
      [0.36, 0.78, -0.2],
    ],
    [
      [-0.48, 0.34, -0.22],
      [0.0, 0.3, -0.29],
      [0.48, 0.34, -0.22],
    ],
  ];
  root.add(makeFlatMesh(buildThickGrid(backCapeGrid, 0.014, { flip: true }).outerGeo, mats.navyDark, "back_cape"));

  // Shoulder mantle + draped hood + dual diamond silver clasps
  for (const side of [-1, 1]) {
    const flip = side < 0;
    const capeRows = [
      [
        [side * 0.088, 1.325, 0.12],
        [side * 0.145, 1.35, 0.082],
        [side * 0.175, 1.35, -0.025],
        [side * 0.12, 1.345, -0.118],
        [0.0, 1.342, -0.128],
      ],
      [
        [side * 0.118, 1.225, 0.155],
        [side * 0.245, 1.25, 0.115],
        [side * 0.305, 1.23, -0.015],
        [side * 0.24, 1.225, -0.148],
        [0.0, 1.215, -0.168],
      ],
      [
        [side * 0.148, 1.14, 0.168],
        [side * 0.305, 1.17, 0.118],
        [side * 0.372, 1.14, -0.02],
        [side * 0.295, 1.135, -0.178],
        [0.0, 1.125, -0.198],
      ],
    ];
    root.add(makeFlatMesh(buildThickGrid(capeRows, 0.018, { flip }).outerGeo, mats.mantle, side < 0 ? "mantle_l" : "mantle_r"));
    root.add(
      buildTrimStrip(
        [
          [side * 0.09, 1.322, 0.129],
          [side * 0.12, 1.225, 0.163],
          [side * 0.15, 1.14, 0.176],
          [side * 0.308, 1.17, 0.127],
          [side * 0.375, 1.14, -0.012],
        ],
        0.021,
        0.016,
        mats.silver
      )
    );

    // Dual-tier geometric shoulder pauldron (navy upper + teal lower, silver rims)
    const pauldron = new THREE.Group();
    pauldron.name = side < 0 ? "pauldron_l" : "pauldron_r";
    pauldron.position.set(side * 0.285, 1.265, 0.0);
    pauldron.rotation.z = side * -0.42;

    const tier1 = makeFlatMesh(new THREE.CylinderGeometry(0.088, 0.128, 0.09, 6), mats.armorDark);
    pauldron.add(tier1);
    const rim1 = makeFlatMesh(new THREE.CylinderGeometry(0.132, 0.138, 0.022, 6), mats.silver);
    rim1.position.y = -0.045;
    pauldron.add(rim1);

    const tier2 = makeFlatMesh(new THREE.CylinderGeometry(0.105, 0.142, 0.072, 6), mats.tealAccent);
    tier2.position.set(side * 0.018, -0.085, 0);
    pauldron.add(tier2);
    const rim2 = makeFlatMesh(new THREE.CylinderGeometry(0.145, 0.15, 0.018, 6), mats.silver);
    rim2.position.set(side * 0.022, -0.122, 0);
    pauldron.add(rim2);

    root.add(pauldron);
  }

  addDrapedHood(root, mats.mantle, mats.tunicTrim);

  // Dual silver diamond clasps + teal cord
  for (const side of [-1, 1]) {
    const clasp = makeFlatMesh(new THREE.OctahedronGeometry(0.026, 0), mats.silver, side < 0 ? "clasp_l" : "clasp_r");
    clasp.position.set(side * 0.098, 1.28, 0.148);
    clasp.scale.set(0.95, 0.95, 0.55);
    root.add(clasp);
  }
  root.add(
    buildTrimStrip(
      [
        [-0.09, 1.28, 0.148],
        [-0.036, 1.26, 0.158],
        [0.036, 1.26, 0.158],
        [0.09, 1.28, 0.148],
      ],
      0.018,
      0.015,
      mats.tealAccent,
      "clasp_cord"
    )
  );

  // Fitted sleeves, armored forearm vambraces & fingerless gloves (wider knight stance)
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.name = side < 0 ? "arm_left" : "arm_right";
    arm.position.set(side * 0.235, 1.23, 0.0);
    arm.rotation.z = side * 0.36;
    arm.rotation.x = -0.05;

    const upperSleeve = [
      ellipseRing({ y: 0.0, rx: 0.068, rz: 0.07, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.24, rx: 0.062, rz: 0.064, segments: 7, phase: 0.3 }),
    ];
    arm.add(makeFlatMesh(loftRings(upperSleeve, { capStart: true, capEnd: true }), mats.tunicTeal));

    // Armored forearm vambrace + teal outer accent + silver trim bands
    const vambrace = [
      ellipseRing({ y: -0.22, rx: 0.074, rz: 0.074, segments: 6, phase: 0.2 }),
      ellipseRing({ y: -0.45, rx: 0.058, rz: 0.058, segments: 6, phase: 0.2 }),
    ];
    arm.add(makeFlatMesh(loftRings(vambrace, { capStart: true, capEnd: true }), mats.armorDark));

    const vPlate = makeFlatMesh(new THREE.BoxGeometry(0.038, 0.17, 0.062), mats.tealAccent);
    vPlate.position.set(side * 0.056, -0.31, 0.008);
    arm.add(vPlate);
    const vTrimTop = makeFlatMesh(new THREE.CylinderGeometry(0.077, 0.075, 0.022, 6), mats.silver);
    vTrimTop.position.y = -0.225;
    arm.add(vTrimTop);
    const vTrimBot = makeFlatMesh(new THREE.CylinderGeometry(0.062, 0.06, 0.02, 6), mats.silver);
    vTrimBot.position.y = -0.445;
    arm.add(vTrimBot);

    // Fingerless glove + faceted warm-peach fingers & thumb
    const hand = new THREE.Group();
    hand.position.set(side * -0.006, -0.505, 0.02);
    hand.rotation.z = side * -0.14;
    hand.rotation.x = 0.1;

    hand.add(makeFlatMesh(new THREE.BoxGeometry(0.058, 0.068, 0.036), mats.gloveDark));
    const fingers = makeFlatMesh(new THREE.BoxGeometry(0.054, 0.058, 0.024), mats.skin);
    fingers.position.set(0, -0.052, 0.01);
    fingers.rotation.x = -0.32;
    hand.add(fingers);
    const thumb = makeFlatMesh(new THREE.BoxGeometry(0.022, 0.048, 0.022), mats.skinShadow);
    thumb.position.set(side * -0.032, -0.014, 0.018);
    thumb.rotation.z = side * -0.44;
    thumb.rotation.x = -0.2;
    hand.add(thumb);

    arm.add(hand);
    root.add(arm);
  }

  addFacelessHeadAndHair(root, { base: "#5a4230", light: "#70533c", dark: "#423022" });

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);
  return root;
}

// ── 2. Knowledge Sage (`male_sage.glb`) ──────────────────────────────────────
function buildMaleSage() {
  const root = new THREE.Group();
  root.name = "male_sage";

  const mats = {
    coatOuter: makeMat("#424146", { roughness: 0.8, metalness: 0.06 }),
    coatInner: makeMat("#242328", { roughness: 0.88, metalness: 0.04, doubleSided: true }),
    capeOuter: makeMat("#4d4c52", { roughness: 0.78, metalness: 0.06, doubleSided: true }),
    sleeveOuter: makeMat("#45444a", { roughness: 0.78, metalness: 0.06 }),
    sleeveInner: makeMat("#222126", { roughness: 0.9, metalness: 0.02, doubleSided: true }),
    tunicGrey: makeMat("#4e535c", { roughness: 0.78, metalness: 0.06 }),
    tunicTrim: makeMat("#6d727c", { roughness: 0.72, metalness: 0.1 }),
    sashBrown: makeMat("#473e3c", { roughness: 0.82, metalness: 0.05 }),
    sashDark: makeMat("#38302e", { roughness: 0.86, metalness: 0.04 }),
    gold: makeMat("#b89f64", { roughness: 0.42, metalness: 0.38 }),
    goldBright: makeMat("#cfb574", { roughness: 0.34, metalness: 0.45 }),
    pantsDark: makeMat("#282524", { roughness: 0.86, metalness: 0.04 }),
    bootBody: makeMat("#3d342f", { roughness: 0.68, metalness: 0.08 }),
    bootCuff: makeMat("#4d423b", { roughness: 0.72, metalness: 0.06 }),
    bootSole: makeMat("#26201d", { roughness: 0.9, metalness: 0.04 }),
    skin: makeMat(SKIN, { roughness: 0.68, metalness: 0.02 }),
    skinShadow: makeMat(SKIN_SHADOW, { roughness: 0.72, metalness: 0.02 }),
  };

  addBoots(root, mats);
  addTrousers(root, mats.pantsDark);

  // Cross-wrapped slate-grey inner tunic + high gold-edged collar + split tails
  const torsoRings = [
    ellipseRing({ y: 0.86, rx: 0.152, rz: 0.112, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.03, rx: 0.164, rz: 0.118, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.19, rx: 0.188, rz: 0.122, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.32, rx: 0.15, rz: 0.102, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(torsoRings, { capStart: true, capEnd: true }), mats.tunicGrey, "inner_tunic"));

  const collarRings = [
    ellipseRing({ y: 1.315, rx: 0.088, rz: 0.088, zOffset: -0.004, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.398, rx: 0.082, rz: 0.085, zOffset: -0.006, segments: 8, phase: Math.PI / 8, tiltZ: -0.14 }),
  ];
  root.add(makeFlatMesh(loftRings(collarRings), mats.tunicGrey, "tunic_collar"));
  root.add(
    buildTrimStrip(
      [
        [-0.082, 1.395, 0.012],
        [-0.055, 1.382, 0.072],
        [0.0, 1.372, 0.088],
        [0.055, 1.382, 0.072],
        [0.082, 1.395, 0.012],
      ],
      0.014,
      0.014,
      mats.gold,
      "collar_gold_trim"
    )
  );

  root.add(
    buildTrimStrip(
      [
        [-0.072, 1.34, 0.095],
        [-0.01, 1.19, 0.126],
        [0.088, 1.01, 0.118],
      ],
      0.042,
      0.018,
      mats.tunicTrim
    )
  );
  root.add(
    buildTrimStrip(
      [
        [0.072, 1.34, 0.095],
        [0.006, 1.2, 0.122],
        [-0.088, 1.0, 0.116],
      ],
      0.042,
      0.016,
      mats.tunicTrim
    )
  );

  for (const side of [-1, 1]) {
    const tailGrid = [
      [
        [side * 0.006, 0.87, 0.112],
        [side * 0.072, 0.87, 0.106],
        [side * 0.145, 0.86, 0.072],
      ],
      [
        [side * 0.032, 0.71, 0.12],
        [side * 0.105, 0.71, 0.105],
        [side * 0.175, 0.7, 0.068],
      ],
      [
        [side * 0.088, 0.54, 0.118],
        [side * 0.145, 0.5, 0.098],
        [side * 0.198, 0.54, 0.062],
      ],
    ];
    root.add(makeFlatMesh(buildThickGrid(tailGrid, 0.014, { flip: side < 0 }).outerGeo, mats.tunicGrey));
    root.add(
      buildTrimStrip(
        [
          [side * 0.008, 0.86, 0.122],
          [side * 0.034, 0.71, 0.128],
          [side * 0.092, 0.54, 0.124],
          [side * 0.146, 0.502, 0.105],
          [side * 0.196, 0.542, 0.07],
        ],
        0.024,
        0.014,
        mats.tunicTrim
      )
    );
  }

  // Layered espresso-charcoal waist sash
  const sashSpecs = [
    { y0: 0.84, y1: 0.895, rx: 0.172, rz: 0.125, tiltX: -0.14, tiltZ: 0.06, mat: mats.sashDark },
    { y0: 0.885, y1: 0.94, rx: 0.178, rz: 0.129, tiltX: 0.11, tiltZ: -0.05, mat: mats.sashBrown },
    { y0: 0.93, y1: 0.985, rx: 0.17, rz: 0.124, tiltX: -0.07, tiltZ: 0.03, mat: mats.sashDark },
  ];
  sashSpecs.forEach((s, idx) => {
    const rings = [
      ellipseRing({ y: s.y0, rx: s.rx, rz: s.rz, segments: 9, phase: idx * 0.15, tiltX: s.tiltX, tiltZ: s.tiltZ }),
      ellipseRing({ y: s.y1, rx: s.rx * 0.97, rz: s.rz * 0.97, segments: 9, phase: idx * 0.15, tiltX: s.tiltX, tiltZ: s.tiltZ }),
    ];
    root.add(makeFlatMesh(loftRings(rings, { capStart: true, capEnd: true }), s.mat, `waist_sash_${idx}`));
  });

  // Long open charcoal coat with side wings + double gold trim & diamond filigree
  for (const side of [-1, 1]) {
    const flip = side < 0;
    const rows = [
      [
        [side * 0.095, 1.29, 0.118],
        [side * 0.195, 1.28, 0.098],
        [side * 0.245, 1.26, -0.02],
        [side * 0.16, 1.27, -0.128],
        [0.0, 1.27, -0.14],
      ],
      [
        [side * 0.125, 0.96, 0.132],
        [side * 0.22, 0.96, 0.112],
        [side * 0.285, 0.95, -0.02],
        [side * 0.22, 0.95, -0.158],
        [0.0, 0.95, -0.172],
      ],
      [
        [side * 0.18, 0.62, 0.146],
        [side * 0.31, 0.61, 0.105],
        [side * 0.42, 0.56, -0.04],
        [side * 0.34, 0.59, -0.22],
        [0.0, 0.6, -0.24],
      ],
      [
        [side * 0.23, 0.23, 0.132],
        [side * 0.37, 0.19, 0.075],
        [side * 0.48, 0.29, -0.08],
        [side * 0.35, 0.24, -0.255],
        [0.0, 0.26, -0.275],
      ],
    ];
    const { outerGeo, innerGeo } = buildThickGrid(rows, 0.016, { flip });
    root.add(makeFlatMesh(outerGeo, mats.coatOuter, side < 0 ? "coat_outer_l" : "coat_outer_r"));
    root.add(makeFlatMesh(innerGeo, mats.coatInner));

    const wingGrid = [
      [
        [side * 0.26, 0.9, -0.06],
        [side * 0.31, 0.85, -0.14],
      ],
      [
        [side * 0.41, 0.58, -0.08],
        [side * 0.49, 0.52, -0.19],
      ],
      [
        [side * 0.48, 0.29, -0.08],
        [side * 0.56, 0.34, -0.21],
      ],
    ];
    const wing = buildThickGrid(wingGrid, 0.014, { flip });
    root.add(makeFlatMesh(wing.outerGeo, mats.coatOuter));
    root.add(makeFlatMesh(wing.innerGeo, mats.coatInner));

    // Outer primary gold border trim
    root.add(
      buildTrimStrip(
        [
          [side * 0.098, 1.28, 0.125],
          [side * 0.128, 0.96, 0.139],
          [side * 0.184, 0.62, 0.153],
          [side * 0.234, 0.23, 0.139],
          [side * 0.372, 0.192, 0.083],
          [side * 0.482, 0.292, -0.072],
        ],
        0.022,
        0.018,
        mats.gold,
        side < 0 ? "coat_trim_l" : "coat_trim_r"
      )
    );

    // Inner parallel gold accent stripe & lower geometric diamond filigree
    root.add(
      buildTrimStrip(
        [
          [side * 0.155, 1.13, 0.122],
          [side * 0.175, 0.96, 0.131],
          [side * 0.235, 0.62, 0.137],
          [side * 0.285, 0.23, 0.118],
        ],
        0.012,
        0.016,
        mats.gold
      )
    );
    root.add(
      buildTrimStrip(
        [
          [side * 0.195, 0.66, 0.15],
          [side * 0.262, 0.56, 0.132],
          [side * 0.232, 0.44, 0.14],
          [side * 0.19, 0.55, 0.152],
          [side * 0.195, 0.66, 0.15],
        ],
        0.011,
        0.016,
        mats.goldBright,
        side < 0 ? "coat_filigree_l" : "coat_filigree_r"
      )
    );
  }

  // Charcoal shoulder capelet + geometric gold shoulder lines + hood + gold hex clasps
  for (const side of [-1, 1]) {
    const flip = side < 0;
    const capeRows = [
      [
        [side * 0.088, 1.32, 0.118],
        [side * 0.14, 1.345, 0.082],
        [side * 0.17, 1.348, -0.025],
        [side * 0.115, 1.342, -0.115],
        [0.0, 1.34, -0.125],
      ],
      [
        [side * 0.115, 1.22, 0.152],
        [side * 0.235, 1.245, 0.115],
        [side * 0.295, 1.225, -0.015],
        [side * 0.235, 1.22, -0.145],
        [0.0, 1.21, -0.165],
      ],
      [
        [side * 0.145, 1.135, 0.165],
        [side * 0.295, 1.168, 0.118],
        [side * 0.365, 1.135, -0.02],
        [side * 0.29, 1.13, -0.175],
        [0.0, 1.12, -0.195],
      ],
    ];
    root.add(makeFlatMesh(buildThickGrid(capeRows, 0.018, { flip }).outerGeo, mats.capeOuter, side < 0 ? "cape_l" : "cape_r"));
    root.add(
      buildTrimStrip(
        [
          [side * 0.09, 1.318, 0.128],
          [side * 0.118, 1.22, 0.161],
          [side * 0.148, 1.135, 0.174],
          [side * 0.298, 1.168, 0.127],
          [side * 0.368, 1.135, -0.012],
        ],
        0.021,
        0.016,
        mats.gold
      )
    );
    // Geometric diagonal gold accent line across shoulder capelet
    root.add(
      buildTrimStrip(
        [
          [side * 0.12, 1.255, 0.148],
          [side * 0.25, 1.23, 0.118],
          [side * 0.32, 1.18, 0.072],
        ],
        0.012,
        0.016,
        mats.goldBright
      )
    );
  }

  addDrapedHood(root, mats.capeOuter, mats.coatInner);

  for (const side of [-1, 1]) {
    const hex = new THREE.CylinderGeometry(0.026, 0.026, 0.018, 6);
    hex.rotateX(Math.PI / 2);
    const clasp = makeFlatMesh(hex, mats.goldBright, side < 0 ? "clasp_l" : "clasp_r");
    clasp.position.set(side * 0.095, 1.28, 0.145);
    clasp.rotation.y = side * 0.25;
    root.add(clasp);
  }
  root.add(
    buildTrimStrip(
      [
        [-0.088, 1.28, 0.146],
        [-0.036, 1.262, 0.156],
        [0.036, 1.262, 0.156],
        [0.088, 1.28, 0.146],
      ],
      0.016,
      0.014,
      mats.goldBright,
      "clasp_cord"
    )
  );

  // Wide bell sleeves with double gold bands & chevron zig-zag accents
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.name = side < 0 ? "arm_left" : "arm_right";
    arm.position.set(side * 0.225, 1.24, 0.0);
    arm.rotation.z = side * 0.23;
    arm.rotation.x = -0.06;

    const sleeveRings = [
      ellipseRing({ y: 0.0, rx: 0.072, rz: 0.074, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.18, rx: 0.088, rz: 0.09, zOffset: 0.01, segments: 7, phase: 0.35 }),
      ellipseRing({ y: -0.35, rx: 0.106, rz: 0.105, zOffset: 0.02, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.505, rx: 0.125, rz: 0.118, zOffset: 0.028, segments: 7, phase: 0.3 }),
    ];
    arm.add(makeFlatMesh(loftRings(sleeveRings, { capStart: true, capEnd: false }), mats.sleeveOuter));

    const innerRecess = makeFlatMesh(new THREE.CylinderGeometry(0.115, 0.065, 0.07, 7), mats.sleeveInner);
    innerRecess.position.set(0, -0.47, 0.026);
    arm.add(innerRecess);

    // Lower & upper gold cuff bands
    arm.add(
      makeFlatMesh(
        loftRings([
          ellipseRing({ y: -0.495, rx: 0.126, rz: 0.12, zOffset: 0.028, segments: 7, phase: 0.3 }),
          ellipseRing({ y: -0.514, rx: 0.13, rz: 0.124, zOffset: 0.029, segments: 7, phase: 0.3 }),
        ]),
        mats.gold
      )
    );
    arm.add(
      makeFlatMesh(
        loftRings([
          ellipseRing({ y: -0.415, rx: 0.12, rz: 0.114, zOffset: 0.024, segments: 7, phase: 0.3 }),
          ellipseRing({ y: -0.435, rx: 0.123, rz: 0.116, zOffset: 0.025, segments: 7, phase: 0.3 }),
        ]),
        mats.gold
      )
    );

    // Diagonal gold chevron bars between the two cuff bands
    arm.add(
      buildTrimStrip(
        [
          [-0.085, -0.425, 0.105],
          [0.0, -0.5, 0.145],
          [0.085, -0.425, 0.105],
        ],
        0.013,
        0.014,
        mats.goldBright
      )
    );

    const wristSleeve = makeFlatMesh(new THREE.CylinderGeometry(0.052, 0.05, 0.09, 6), mats.pantsDark);
    wristSleeve.position.set(0, -0.505, 0.024);
    arm.add(wristSleeve);

    const hand = new THREE.Group();
    hand.position.set(side * -0.01, -0.565, 0.032);
    hand.rotation.z = side * -0.14;
    hand.rotation.x = 0.12;
    hand.add(makeFlatMesh(new THREE.BoxGeometry(0.058, 0.072, 0.034), mats.skin));
    const fingers = makeFlatMesh(new THREE.BoxGeometry(0.054, 0.058, 0.024), mats.skin);
    fingers.position.set(0, -0.052, 0.012);
    fingers.rotation.x = -0.35;
    hand.add(fingers);
    const thumb = makeFlatMesh(new THREE.BoxGeometry(0.022, 0.048, 0.022), mats.skinShadow);
    thumb.position.set(side * -0.032, -0.012, 0.018);
    thumb.rotation.z = side * -0.42;
    thumb.rotation.x = -0.2;
    hand.add(thumb);

    arm.add(hand);
    root.add(arm);
  }

  addFacelessHeadAndHair(root, { base: "#6b4c35", light: "#805b3e", dark: "#523926" });

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);
  return root;
}

async function exportModel(name, builder, outDir) {
  const scene = new THREE.Scene();
  const model = builder();
  scene.add(model);

  let meshCount = 0;
  let triCount = 0;
  scene.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      meshCount += 1;
      const pos = obj.geometry.getAttribute("position");
      if (pos) triCount += Math.floor(pos.count / 3);
    }
  });

  const exporter = new GLTFExporter();
  const arrayBuffer = await exporter.parseAsync(scene, { binary: true });
  const buffer = Buffer.from(arrayBuffer);
  const outPath = path.join(outDir, `${name}.glb`);
  fs.writeFileSync(outPath, buffer);

  const magic = buffer.subarray(0, 4).toString("ascii");
  const version = buffer.readUInt32LE(4);
  if (magic !== "glTF") throw new Error(`Invalid GLB magic header for ${name}: ${magic}`);
  console.log(
    `Generated ${outPath}: ${buffer.length} bytes (${(buffer.length / 1024).toFixed(1)} KB), magic="${magic}", glTF v${version}, meshes=${meshCount}, tris=${triCount}`
  );
}

async function main() {
  const outDir = path.resolve(process.cwd(), "public", "models");
  fs.mkdirSync(outDir, { recursive: true });
  await exportModel("male_guardian", buildMaleGuardian, outDir);
  await exportModel("male_sage", buildMaleSage, outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
