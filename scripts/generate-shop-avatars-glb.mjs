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
    ...(opts.emissive
      ? {
          emissive: new THREE.Color(opts.emissive),
          emissiveIntensity: opts.emissiveIntensity ?? 0.9,
        }
      : {}),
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

function loftRings(rings, { capStart = false, capEnd = false, closedLoop = true } = {}) {
  const positions = [];
  const pushTri = (a, b, c) => positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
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
  pleatAmp = 0,
}) {
  const pts = [];
  const count = closed ? segments : segments + 1;
  for (let i = 0; i < count; i++) {
    const t = i / segments;
    const angle = startAngle + t * (endAngle - startAngle) + phase;
    const pleat = pleatAmp ? (i % 2 === 0 ? 1 + pleatAmp : 1 - pleatAmp * 0.65) : 1;
    const lx = Math.cos(angle) * rx * pleat;
    const lz = -Math.sin(angle) * rz * pleat;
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

/** Smooth faceless planar head (ZERO eyes, NO eyebrows, NO nose, NO mouth). */
function addFacelessHead(root, skinHex = SKIN, shadowHex = SKIN_SHADOW, scale = 1, yOffset = 0) {
  const skinMat = makeMat(skinHex, { roughness: 0.68, metalness: 0.02 });
  const shadowMat = makeMat(shadowHex, { roughness: 0.72, metalness: 0.02 });

  const neckRings = [
    ellipseRing({ y: 1.35 + yOffset, rx: 0.058 * scale, rz: 0.056 * scale, zOffset: -0.006, segments: 7, phase: 0.2 }),
    ellipseRing({ y: 1.44 + yOffset, rx: 0.053 * scale, rz: 0.052 * scale, zOffset: 0.0, segments: 7, phase: 0.2 }),
  ];
  root.add(makeFlatMesh(loftRings(neckRings, { capStart: true, capEnd: true }), shadowMat, "neck"));

  const headRings = [
    [[-0.022, 1.432, 0.058], [0.022, 1.432, 0.058], [0.048, 1.446, 0.015], [0.042, 1.452, -0.045], [0.0, 1.455, -0.068], [-0.042, 1.452, -0.045], [-0.048, 1.446, 0.015]],
    [[-0.055, 1.488, 0.088], [0.055, 1.488, 0.088], [0.092, 1.495, 0.022], [0.082, 1.5, -0.072], [0.0, 1.5, -0.105], [-0.082, 1.5, -0.072], [-0.092, 1.495, 0.022]],
    [[-0.064, 1.555, 0.102], [0.064, 1.555, 0.102], [0.1, 1.555, 0.026], [0.092, 1.555, -0.085], [0.0, 1.555, -0.118], [-0.092, 1.555, -0.085], [-0.1, 1.555, 0.026]],
    [[-0.062, 1.615, 0.095], [0.062, 1.615, 0.095], [0.098, 1.615, 0.022], [0.09, 1.615, -0.082], [0.0, 1.615, -0.115], [-0.09, 1.615, -0.082], [-0.098, 1.615, 0.022]],
    [[-0.05, 1.668, 0.058], [0.05, 1.668, 0.058], [0.082, 1.665, 0.008], [0.076, 1.662, -0.072], [0.0, 1.66, -0.095], [-0.076, 1.662, -0.072], [-0.082, 1.665, 0.008]],
  ].map((ring) => ring.map(([x, y, z]) => [x * scale, 1.55 + (y - 1.55) * scale + yOffset, z * scale]));

  root.add(makeFlatMesh(loftRings(headRings, { capStart: true, capEnd: true }), skinMat, "faceless_head"));
  return { skinMat, shadowMat };
}

function addSpikyHair(root, colors, { accentLockColor = null, yOffset = 0, scale = 1 } = {}) {
  const base = makeMat(colors.base, { roughness: 0.8 });
  const light = makeMat(colors.light, { roughness: 0.76 });
  const dark = makeMat(colors.dark, { roughness: 0.84 });
  const accent = accentLockColor ? makeMat(accentLockColor, { roughness: 0.45, emissive: accentLockColor, emissiveIntensity: 0.35 }) : light;

  const hair = new THREE.Group();
  hair.name = "hair";
  hair.position.y = yOffset;
  hair.scale.setScalar(scale);

  const capRings = [
    [[-0.088, 1.54, 0.025], [0.088, 1.54, 0.025], [0.108, 1.535, -0.04], [0.098, 1.495, -0.105], [0.0, 1.485, -0.132], [-0.098, 1.495, -0.105], [-0.108, 1.535, -0.04]],
    [[-0.085, 1.622, 0.092], [0.085, 1.622, 0.092], [0.118, 1.625, 0.015], [0.108, 1.618, -0.095], [0.0, 1.615, -0.135], [-0.108, 1.618, -0.095], [-0.118, 1.625, 0.015]],
    [[-0.068, 1.695, 0.055], [0.068, 1.695, 0.055], [0.096, 1.692, -0.01], [0.088, 1.682, -0.09], [0.0, 1.678, -0.118], [-0.088, 1.682, -0.09], [-0.096, 1.692, -0.01]],
  ];
  hair.add(makeFlatMesh(loftRings(capRings, { capStart: true, capEnd: true }), base));

  const tufts = [
    { pos: [-0.04, 1.665, 0.082], rot: [2.62, 0.1, 0.48], len: 0.105, w: 0.072, d: 0.048, bend: -0.018, mat: accent },
    { pos: [-0.09, 1.645, 0.068], rot: [2.58, 0.22, 0.72], len: 0.118, w: 0.068, d: 0.046, bend: -0.02, mat: base },
    { pos: [0.045, 1.665, 0.08], rot: [2.62, -0.12, -0.5], len: 0.108, w: 0.07, d: 0.046, bend: -0.018, mat: light },
    { pos: [0.092, 1.642, 0.066], rot: [2.55, -0.26, -0.78], len: 0.115, w: 0.066, d: 0.045, bend: -0.02, mat: dark },
    { pos: [0.015, 1.675, 0.025], rot: [0.65, -0.25, -0.82], len: 0.14, w: 0.09, d: 0.068, bend: 0.03, mat: light },
    { pos: [-0.032, 1.68, 0.005], rot: [0.42, 0.2, 0.65], len: 0.132, w: 0.085, d: 0.065, bend: -0.02, mat: light },
    { pos: [0.04, 1.675, -0.035], rot: [-0.35, -0.25, -0.95], len: 0.132, w: 0.082, d: 0.065, bend: -0.03, mat: base },
    { pos: [-0.055, 1.675, -0.04], rot: [-0.25, 0.3, 0.92], len: 0.13, w: 0.082, d: 0.065, bend: -0.03, mat: base },
    { pos: [-0.108, 1.615, 0.015], rot: [0.15, 0.1, 1.32], len: 0.12, w: 0.068, d: 0.052, bend: -0.02, mat: base },
    { pos: [-0.106, 1.565, 0.018], rot: [0.5, 0.15, 1.65], len: 0.098, w: 0.058, d: 0.045, bend: -0.015, mat: dark },
    { pos: [0.108, 1.615, 0.015], rot: [0.15, -0.1, -1.32], len: 0.12, w: 0.068, d: 0.052, bend: -0.02, mat: base },
    { pos: [0.106, 1.565, 0.018], rot: [0.5, -0.15, -1.65], len: 0.098, w: 0.058, d: 0.045, bend: -0.015, mat: dark },
    { pos: [-0.1, 1.56, 0.048], rot: [2.85, 0.1, 0.18], len: 0.095, w: 0.045, d: 0.038, bend: 0.01, mat: accentLockColor ? accent : dark },
    { pos: [0.1, 1.56, 0.048], rot: [2.85, -0.1, -0.18], len: 0.09, w: 0.045, d: 0.038, bend: 0.01, mat: dark },
    { pos: [0.0, 1.615, -0.11], rot: [-1.85, 0.0, 0.0], len: 0.125, w: 0.088, d: 0.06, bend: -0.02, mat: dark },
    { pos: [-0.06, 1.59, -0.098], rot: [-1.95, -0.3, 0.45], len: 0.115, w: 0.072, d: 0.052, bend: -0.018, mat: base },
    { pos: [0.06, 1.59, -0.098], rot: [-1.95, 0.3, -0.45], len: 0.115, w: 0.072, d: 0.052, bend: -0.018, mat: base },
  ];
  for (const t of tufts) {
    const m = buildHairTuft(t.len, t.w, t.d, t.bend, t.mat);
    m.position.set(t.pos[0], t.pos[1], t.pos[2]);
    m.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
    hair.add(m);
  }
  root.add(hair);
}

function addLowPolySneaker(root, x, z, yaw, mats, stripeMat = null) {
  const shoe = new THREE.Group();
  shoe.position.set(x, 0, z);
  shoe.rotation.y = yaw;
  const soleRings = [
    [[-0.048, 0.0, -0.082], [-0.056, 0.0, 0.04], [-0.04, 0.0, 0.145], [0.04, 0.0, 0.145], [0.056, 0.0, 0.04], [0.048, 0.0, -0.082]],
    [[-0.05, 0.042, -0.084], [-0.058, 0.042, 0.04], [-0.04, 0.036, 0.15], [0.04, 0.036, 0.15], [0.058, 0.042, 0.04], [0.05, 0.042, -0.084]],
  ];
  shoe.add(makeFlatMesh(loftRings(soleRings, { capStart: true, capEnd: true }), mats.sole));

  const upperRings = [
    [[-0.048, 0.04, -0.08], [-0.055, 0.04, 0.038], [-0.036, 0.036, 0.142], [0.036, 0.036, 0.142], [0.055, 0.04, 0.038], [0.048, 0.04, -0.08]],
    [[-0.046, 0.11, -0.068], [-0.05, 0.11, 0.025], [-0.032, 0.082, 0.105], [0.032, 0.082, 0.105], [0.05, 0.11, 0.025], [0.046, 0.11, -0.068]],
    [[-0.05, 0.21, -0.06], [-0.054, 0.21, 0.015], [-0.038, 0.21, 0.058], [0.038, 0.21, 0.058], [0.054, 0.21, 0.015], [0.05, 0.21, -0.06]],
  ];
  shoe.add(makeFlatMesh(loftRings(upperRings, { capEnd: true }), mats.upper));
  if (stripeMat) {
    const s1 = makeFlatMesh(new THREE.BoxGeometry(0.055, 0.022, 0.042), stripeMat);
    s1.position.set(0, 0.088, 0.095);
    shoe.add(s1);
    const s2 = makeFlatMesh(new THREE.BoxGeometry(0.052, 0.02, 0.032), stripeMat);
    s2.position.set(0, 0.145, 0.058);
    shoe.add(s2);
  }
  root.add(shoe);
}

function buildKanaboClub(clubMat, spikeMat) {
  const club = new THREE.Group();
  club.name = "kanabo_club";
  const shaft = makeFlatMesh(new THREE.CylinderGeometry(0.03, 0.028, 0.56, 7), clubMat);
  shaft.position.y = 0.28;
  club.add(shaft);

  const head = makeFlatMesh(new THREE.CylinderGeometry(0.082, 0.045, 1.05, 8), clubMat);
  head.position.y = 1.02;
  club.add(head);

  const tipCap = makeFlatMesh(new THREE.ConeGeometry(0.082, 0.09, 8), clubMat);
  tipCap.position.y = 1.59;
  club.add(tipCap);

  // Studded spikes along the club barrel
  for (let row = 0; row < 5; row++) {
    const y = 0.68 + row * 0.18;
    const r = 0.052 + row * 0.006;
    const count = 4;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + row * 0.4;
      const spike = makeFlatMesh(new THREE.ConeGeometry(0.02, 0.055, 5), spikeMat);
      spike.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
      club.add(spike);
    }
  }
  return club;
}

function finalizeModel(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);
  return root;
}

// ── 1. Formal Girl (`formal_girl.glb`) — Modest blazer + wide pleated skirt ──
function buildFormalGirl() {
  const root = new THREE.Group();
  root.name = "formal_girl";
  const mats = {
    blazer: makeMat("#252938", { roughness: 0.72, metalness: 0.08 }),
    skirt: makeMat("#1d202e", { roughness: 0.8 }),
    blouse: makeMat("#f1f5f9", { roughness: 0.7 }),
    gold: makeMat("#d4af6a", { roughness: 0.35, metalness: 0.55 }),
    hijab: makeMat("#382c2a", { roughness: 0.8, doubleSided: true }),
    hijabShadow: makeMat("#2a201f", { roughness: 0.84, doubleSided: true }),
    undercap: makeMat("#e5e7eb", { roughness: 0.8, doubleSided: true }),
    skin: makeMat(SKIN, { roughness: 0.68 }),
    shoe: makeMat("#1f1b1d", { roughness: 0.5, metalness: 0.2 }),
  };

  // Formal shoes peeking slightly under skirt
  for (const side of [-1, 1]) {
    addLowPolySneaker(root, side * 0.135, 0.12, side * 0.1, { sole: mats.shoe, upper: mats.shoe });
  }

  // Wide modest pleated A-line formal skirt (zero body contours)
  const skirtRings = [
    ellipseRing({ y: 0.07, rx: 0.33, rz: 0.23, segments: 12, phase: Math.PI / 12, pleatAmp: 0.045 }),
    ellipseRing({ y: 0.36, rx: 0.28, rz: 0.2, segments: 12, phase: Math.PI / 12, pleatAmp: 0.04 }),
    ellipseRing({ y: 0.68, rx: 0.22, rz: 0.155, segments: 12, phase: Math.PI / 12, pleatAmp: 0.025 }),
    ellipseRing({ y: 0.94, rx: 0.185, rz: 0.136, segments: 12, phase: Math.PI / 12 }),
  ];
  root.add(makeFlatMesh(loftRings(skirtRings, { capStart: true, capEnd: true }), mats.skirt, "formal_skirt"));

  // Crisp white blouse + loose blazer torso
  const torsoRings = [
    ellipseRing({ y: 0.92, rx: 0.186, rz: 0.136, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.12, rx: 0.194, rz: 0.135, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.32, rx: 0.165, rz: 0.112, segments: 10, phase: Math.PI / 10 }),
  ];
  root.add(makeFlatMesh(loftRings(torsoRings, { capStart: true, capEnd: true }), mats.blazer, "blazer_torso"));

  // White collared V-front blouse panel
  const blouseGrid = [
    [[-0.07, 1.33, 0.116], [0.0, 1.33, 0.125], [0.07, 1.33, 0.116]],
    [[-0.055, 1.16, 0.142], [0.0, 1.14, 0.15], [0.055, 1.16, 0.142]],
    [[-0.025, 1.0, 0.142], [0.0, 0.98, 0.146], [0.025, 1.0, 0.142]],
  ];
  root.add(makeFlatMesh(buildThickGrid(blouseGrid, 0.015).outerGeo, mats.blouse, "white_blouse"));

  // Subtle gold ribbon/brooch tie
  const tie = makeFlatMesh(new THREE.OctahedronGeometry(0.036, 0), mats.gold, "gold_brooch");
  tie.position.set(0, 1.24, 0.152);
  tie.scale.set(0.85, 1.2, 0.4);
  root.add(tie);

  // Tailored blazer lapels with gold trim accents
  for (const side of [-1, 1]) {
    root.add(
      buildTrimStrip(
        [
          [side * 0.08, 1.32, 0.128],
          [side * 0.092, 1.12, 0.148],
          [side * 0.06, 0.92, 0.152],
        ],
        0.022,
        0.018,
        mats.gold
      )
    );
    const arm = new THREE.Group();
    arm.position.set(side * 0.225, 1.24, 0);
    arm.rotation.z = side * 0.18;
    const sleeveRings = [
      ellipseRing({ y: 0, rx: 0.07, rz: 0.072, segments: 7 }),
      ellipseRing({ y: -0.46, rx: 0.08, rz: 0.08, segments: 7 }),
    ];
    arm.add(makeFlatMesh(loftRings(sleeveRings, { capStart: true, capEnd: true }), mats.blazer));
    const cuff = makeFlatMesh(new THREE.CylinderGeometry(0.065, 0.062, 0.06, 7), mats.blouse);
    cuff.position.y = -0.47;
    arm.add(cuff);
    const hand = makeFlatMesh(new THREE.BoxGeometry(0.05, 0.085, 0.03), mats.skin);
    hand.position.y = -0.54;
    arm.add(hand);
    root.add(arm);
  }

  // Faceless head + crisp white undercap + modest dark espresso hijab
  addFacelessHead(root, SKIN, SKIN_SHADOW, 0.96, 0.02);
  const undercapRings = [
    ellipseRing({ y: 1.615, rx: 0.09, rz: 0.092, zOffset: 0.002, segments: 8, startAngle: Math.PI * 1.15, endAngle: Math.PI * 1.85, closed: false }),
    ellipseRing({ y: 1.652, rx: 0.08, rz: 0.094, zOffset: -0.004, segments: 8, startAngle: Math.PI * 1.18, endAngle: Math.PI * 1.82, closed: false }),
  ];
  root.add(makeFlatMesh(loftRings(undercapRings, { closedLoop: false }), mats.undercap));
  const hijabHoodRings = [
    ellipseRing({ y: 1.43, rx: 0.118, rz: 0.125, zOffset: -0.02, segments: 10, startAngle: -Math.PI * 0.24, endAngle: Math.PI * 1.24, closed: false }),
    ellipseRing({ y: 1.56, rx: 0.136, rz: 0.144, zOffset: -0.022, segments: 10, startAngle: -Math.PI * 0.22, endAngle: Math.PI * 1.22, closed: false }),
    ellipseRing({ y: 1.65, rx: 0.126, rz: 0.14, zOffset: -0.015, segments: 10, startAngle: -Math.PI * 0.34, endAngle: Math.PI * 1.34, closed: false }),
    ellipseRing({ y: 1.72, rx: 0.086, rz: 0.11, zOffset: -0.018, segments: 10, startAngle: -Math.PI * 0.45, endAngle: Math.PI * 1.45, closed: false }),
  ];
  root.add(makeFlatMesh(loftRings(hijabHoodRings, { capEnd: true, closedLoop: false }), mats.hijab, "hijab_hood"));
  const neckCover = [
    ellipseRing({ y: 1.26, rx: 0.2, rz: 0.155, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.44, rx: 0.11, rz: 0.11, zOffset: -0.01, segments: 10, phase: Math.PI / 10 }),
  ];
  root.add(makeFlatMesh(loftRings(neckCover, { capStart: true, capEnd: true }), mats.hijabShadow, "hijab_neck_cover"));

  return finalizeModel(root);
}

// ── 2. Cyber Runner (`cyber_runner.glb`) — Neon-green hoodie + cargo pants ───
function buildCyberRunner() {
  const root = new THREE.Group();
  root.name = "cyber_runner";
  const mats = {
    jacket: makeMat("#1f2026", { roughness: 0.72, metalness: 0.12 }),
    neon: makeMat("#39ff14", { roughness: 0.3, emissive: "#39ff14", emissiveIntensity: 1.1 }),
    cargo: makeMat("#5c5e66", { roughness: 0.82 }),
    cargoDark: makeMat("#45474f", { roughness: 0.85 }),
    sole: makeMat("#f1f5f9", { roughness: 0.55 }),
    upper: makeMat("#1c1d22", { roughness: 0.65 }),
    skin: makeMat(SKIN, { roughness: 0.68 }),
    glove: makeMat("#18191f", { roughness: 0.78 }),
  };

  // Cyber sneakers with neon-green accents
  for (const side of [-1, 1]) {
    addLowPolySneaker(root, side * 0.165, 0.015, side * 0.12, { sole: mats.sole, upper: mats.upper }, mats.neon);
    // Baggy cargo pants + side pocket
    const legRings = [
      ellipseRing({ y: 0.2, xOffset: side * 0.165, rx: 0.062, rz: 0.062, segments: 7 }),
      ellipseRing({ y: 0.42, xOffset: side * 0.155, rx: 0.11, rz: 0.105, segments: 7 }),
      ellipseRing({ y: 0.72, xOffset: side * 0.118, rx: 0.118, rz: 0.112, segments: 7 }),
      ellipseRing({ y: 0.9, xOffset: side * 0.09, rx: 0.112, rz: 0.11, segments: 7 }),
    ];
    root.add(makeFlatMesh(loftRings(legRings, { capStart: true, capEnd: true }), mats.cargo));
    const pocket = makeFlatMesh(new THREE.BoxGeometry(0.055, 0.18, 0.12), mats.cargoDark);
    pocket.position.set(side * 0.228, 0.58, 0.0);
    root.add(pocket);
  }
  root.add(makeFlatMesh(loftRings([ellipseRing({ y: 0.8, rx: 0.185, rz: 0.12, segments: 8 }), ellipseRing({ y: 0.92, rx: 0.18, rz: 0.12, segments: 8 })], { capStart: true, capEnd: true }), mats.cargo));

  // Matte-black cropped cyberpunk hoodie + high neon collar + glowing chest chevrons
  const torsoRings = [
    ellipseRing({ y: 0.9, rx: 0.185, rz: 0.132, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.12, rx: 0.205, rz: 0.142, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.32, rx: 0.182, rz: 0.124, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(torsoRings, { capStart: true, capEnd: true }), mats.jacket, "cyber_jacket"));

  // High stand-up neon-rimmed collar
  const collarRings = [
    ellipseRing({ y: 1.32, rx: 0.12, rz: 0.112, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.43, rx: 0.138, rz: 0.128, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(collarRings), mats.jacket, "high_collar"));
  root.add(makeFlatMesh(new THREE.TorusGeometry(0.134, 0.014, 5, 8), mats.neon).translateY(1.425).rotateX(Math.PI / 2));

  // Neon green front vertical stripes & chest V chevrons
  for (const side of [-1, 1]) {
    root.add(buildTrimStrip([[side * 0.088, 1.34, 0.128], [side * 0.095, 0.92, 0.138]], 0.02, 0.016, mats.neon));
    root.add(buildTrimStrip([[side * 0.12, 1.07, 0.14], [side * 0.175, 0.96, 0.125]], 0.018, 0.016, mats.neon));
  }
  for (const cy of [1.22, 1.16]) {
    root.add(buildTrimStrip([[-0.055, cy + 0.03, 0.146], [0, cy, 0.152], [0.055, cy + 0.03, 0.146]], 0.015, 0.014, mats.neon));
  }

  // Puffy sleeves with neon accents + fingerless gloves
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.24, 1.24, 0);
    arm.rotation.z = side * 0.26;
    const sRings = [
      ellipseRing({ y: 0, rx: 0.08, rz: 0.082, segments: 7 }),
      ellipseRing({ y: -0.25, rx: 0.095, rz: 0.095, segments: 7 }),
      ellipseRing({ y: -0.46, rx: 0.075, rz: 0.075, segments: 7 }),
    ];
    arm.add(makeFlatMesh(loftRings(sRings, { capStart: true, capEnd: true }), mats.jacket));
    const nStripe = makeFlatMesh(new THREE.BoxGeometry(0.022, 0.18, 0.038), mats.neon);
    nStripe.position.set(side * 0.088, -0.28, 0.02);
    arm.add(nStripe);
    const glove = makeFlatMesh(new THREE.BoxGeometry(0.062, 0.06, 0.038), mats.glove);
    glove.position.y = -0.5;
    arm.add(glove);
    const hand = makeFlatMesh(new THREE.BoxGeometry(0.056, 0.052, 0.028), mats.skin);
    hand.position.y = -0.545;
    arm.add(hand);
    root.add(arm);
  }

  addFacelessHead(root, SKIN, SKIN_SHADOW, 1.0, 0.02);
  addSpikyHair(root, { base: "#262442", light: "#383566", dark: "#17162b" }, { accentLockColor: "#22d3ee", yOffset: 0.02 });

  return finalizeModel(root);
}

// ── 3. Sung Jinwoo (`sung_jinwoo.glb`) — Billowing coat + venom dagger ───────
function buildSungJinwoo() {
  const root = new THREE.Group();
  root.name = "sung_jinwoo";
  const mats = {
    coat: makeMat("#1f2940", { roughness: 0.72, metalness: 0.1 }),
    coatDark: makeMat("#131a2b", { roughness: 0.85, doubleSided: true }),
    tee: makeMat("#f1f5f9", { roughness: 0.7 }),
    pants: makeMat("#161b29", { roughness: 0.8 }),
    sneakerBlue: makeMat("#294a6e", { roughness: 0.6 }),
    sole: makeMat("#f1f5f9", { roughness: 0.5 }),
    skin: makeMat(SKIN, { roughness: 0.68 }),
    flame: makeMat("#22d3ee", { roughness: 0.25, emissive: "#0ea5e9", emissiveIntensity: 1.4 }),
    bladeRed: makeMat("#dc2626", { roughness: 0.28, metalness: 0.4, emissive: "#991b1b", emissiveIntensity: 0.5 }),
    bladeDark: makeMat("#1e1b2e", { roughness: 0.35, metalness: 0.65 }),
    gold: makeMat("#eab308", { roughness: 0.3, metalness: 0.6 }),
  };

  for (const side of [-1, 1]) {
    addLowPolySneaker(root, side * 0.14, side < 0 ? 0.03 : -0.02, side * 0.12, { sole: mats.sole, upper: mats.sneakerBlue });
    const legRings = [
      ellipseRing({ y: 0.2, xOffset: side * 0.135, rx: 0.056, rz: 0.056, segments: 7 }),
      ellipseRing({ y: 0.56, xOffset: side * 0.11, rx: 0.078, rz: 0.078, segments: 7 }),
      ellipseRing({ y: 0.9, xOffset: side * 0.082, rx: 0.086, rz: 0.086, segments: 7 }),
    ];
    root.add(makeFlatMesh(loftRings(legRings, { capStart: true, capEnd: true }), mats.pants));
  }
  root.add(makeFlatMesh(loftRings([ellipseRing({ y: 0.8, rx: 0.158, rz: 0.105, segments: 8 }), ellipseRing({ y: 0.93, rx: 0.154, rz: 0.105, segments: 8 })], { capStart: true, capEnd: true }), mats.pants));

  // Crisp white t-shirt torso
  const torso = [
    ellipseRing({ y: 0.92, rx: 0.156, rz: 0.108, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.15, rx: 0.172, rz: 0.115, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.34, rx: 0.152, rz: 0.098, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(torso, { capStart: true, capEnd: true }), mats.tee, "white_tee"));

  // Dramatic billowing open dark-navy coat swept dramatically to the right (+X)
  for (const side of [-1, 1]) {
    const flip = side < 0;
    const sweep = side > 0 ? 0.26 : -0.02;
    const coatGrid = [
      [[side * 0.09, 1.32, 0.11], [side * 0.19, 1.31, 0.07], [side * 0.18, 1.31, -0.11], [0.0, 1.31, -0.125]],
      [[side * 0.12, 0.95, 0.118], [side * 0.24, 0.94, 0.04], [side * 0.26, 0.94, -0.16], [0.0, 0.94, -0.18]],
      [[side * 0.22 + sweep * 0.45, 0.56, 0.08], [side * 0.36 + sweep * 0.75, 0.52, -0.06], [side * 0.3 + sweep * 0.6, 0.54, -0.22], [0.0, 0.56, -0.24]],
      [[side * 0.34 + sweep, 0.2, 0.02], [side * 0.52 + sweep * 1.15, 0.32, -0.12], [side * 0.36 + sweep * 0.7, 0.24, -0.26], [0.0, 0.26, -0.26]],
    ];
    const { outerGeo, innerGeo } = buildThickGrid(coatGrid, 0.015, { flip });
    root.add(makeFlatMesh(outerGeo, mats.coat, side < 0 ? "coat_l" : "coat_r"));
    root.add(makeFlatMesh(innerGeo, mats.coatDark));
  }
  // Hood behind neck
  const hoodRings = [
    ellipseRing({ y: 1.31, rx: 0.185, rz: 0.135, zOffset: -0.055, segments: 8, startAngle: -0.1, endAngle: Math.PI * 1.1, closed: false }),
    ellipseRing({ y: 1.43, rx: 0.175, rz: 0.145, zOffset: -0.06, segments: 8, startAngle: -0.08, endAngle: Math.PI * 1.08, closed: false }),
  ];
  root.add(makeFlatMesh(loftRings(hoodRings, { closedLoop: false }), mats.coat, "hood"));

  // Left arm (relaxed in coat pocket vibe)
  const armL = new THREE.Group();
  armL.position.set(0.205, 1.26, 0);
  armL.rotation.z = 0.2;
  armL.add(makeFlatMesh(loftRings([ellipseRing({ y: 0, rx: 0.065, rz: 0.065, segments: 7 }), ellipseRing({ y: -0.44, rx: 0.056, rz: 0.056, segments: 7 })], { capStart: true, capEnd: true }), mats.coat));
  root.add(armL);

  // Right arm holding Kasaka's Venom Fang jagged crimson dagger
  const armR = new THREE.Group();
  armR.position.set(-0.21, 1.26, 0.02);
  armR.rotation.z = -0.35;
  armR.rotation.x = -0.32;
  armR.add(makeFlatMesh(loftRings([ellipseRing({ y: 0, rx: 0.065, rz: 0.065, segments: 7 }), ellipseRing({ y: -0.42, rx: 0.056, rz: 0.056, segments: 7 })], { capStart: true, capEnd: true }), mats.coat));
  const handR = makeFlatMesh(new THREE.BoxGeometry(0.056, 0.068, 0.042), mats.skin);
  handR.position.y = -0.46;
  armR.add(handR);

  // Dagger
  const dagger = new THREE.Group();
  dagger.name = "kasaka_dagger";
  dagger.position.set(-0.02, -0.47, 0.06);
  dagger.rotation.x = Math.PI / 2 + 0.2;
  dagger.add(makeFlatMesh(new THREE.CylinderGeometry(0.018, 0.016, 0.16, 6), mats.bladeDark));
  const pommel = makeFlatMesh(new THREE.ConeGeometry(0.026, 0.05, 6), mats.gold);
  pommel.position.y = -0.1;
  pommel.rotation.x = Math.PI;
  dagger.add(pommel);
  const guard = makeFlatMesh(new THREE.BoxGeometry(0.11, 0.026, 0.032), mats.gold);
  guard.position.y = 0.08;
  dagger.add(guard);
  const bladeCore = makeFlatMesh(new THREE.ConeGeometry(0.048, 0.42, 4), mats.bladeDark);
  bladeCore.position.set(0, 0.3, 0);
  bladeCore.scale.set(1.0, 1.0, 0.32);
  dagger.add(bladeCore);
  const bladeEdge = makeFlatMesh(new THREE.ConeGeometry(0.056, 0.44, 4), mats.bladeRed);
  bladeEdge.position.set(-0.012, 0.31, 0);
  bladeEdge.scale.set(0.95, 1.0, 0.24);
  dagger.add(bladeEdge);
  armR.add(dagger);
  root.add(armR);

  addFacelessHead(root, SKIN, SKIN_SHADOW, 1.0, 0.02);
  addSpikyHair(root, { base: "#181a24", light: "#282c3d", dark: "#0f1118" }, { yOffset: 0.02 });

  // Floating glowing cyan shadow-flame wisps beside right temple
  const wisp1 = makeFlatMesh(new THREE.ConeGeometry(0.032, 0.18, 5), mats.flame, "shadow_flame_1");
  wisp1.position.set(-0.145, 1.59, 0.08);
  wisp1.rotation.z = 1.05;
  wisp1.rotation.x = -0.3;
  root.add(wisp1);
  const wisp2 = makeFlatMesh(new THREE.ConeGeometry(0.022, 0.12, 5), mats.flame, "shadow_flame_2");
  wisp2.position.set(-0.2, 1.63, 0.06);
  wisp2.rotation.z = 0.72;
  root.add(wisp2);

  return finalizeModel(root);
}

// ── 4. Yamato Hybrid (`yamato_hybrid.glb`) — Modest crimson hakama + flame ring
function buildYamatoHybrid() {
  const root = new THREE.Group();
  root.name = "yamato_hybrid";
  const mats = {
    furWhite: makeMat("#f1f5f9", { roughness: 0.78 }),
    furShade: makeMat("#cbd5e1", { roughness: 0.82 }),
    crimson: makeMat("#c81e2f", { roughness: 0.75 }),
    hakama: makeMat("#d4202a", { roughness: 0.78 }),
    purple: makeMat("#a855f7", { roughness: 0.72 }),
    ropeWhite: makeMat("#f8fafc", { roughness: 0.8 }),
    gold: makeMat("#eab308", { roughness: 0.35, metalness: 0.5 }),
    cyanFlame: makeMat("#38bdf8", { roughness: 0.3, emissive: "#06b6d4", emissiveIntensity: 1.05 }),
    clubBlack: makeMat("#1e2028", { roughness: 0.45, metalness: 0.45 }),
  };

  // White wolf feet slightly apart under wide hakama
  for (const side of [-1, 1]) {
    addLowPolySneaker(root, side * 0.22, 0.06, side * 0.25, { sole: mats.furShade, upper: mats.furWhite });
  }

  // Wide flowing modest crimson pleated hakama skirt
  const hakamaRings = [
    ellipseRing({ y: 0.08, rx: 0.42, rz: 0.29, segments: 12, phase: Math.PI / 12, pleatAmp: 0.055 }),
    ellipseRing({ y: 0.42, rx: 0.34, rz: 0.24, segments: 12, phase: Math.PI / 12, pleatAmp: 0.045 }),
    ellipseRing({ y: 0.78, rx: 0.24, rz: 0.175, segments: 12, phase: Math.PI / 12, pleatAmp: 0.03 }),
    ellipseRing({ y: 0.96, rx: 0.2, rz: 0.145, segments: 12, phase: Math.PI / 12 }),
  ];
  root.add(makeFlatMesh(loftRings(hakamaRings, { capStart: true, capEnd: true }), mats.hakama, "crimson_hakama"));

  // Modest white kimono upper torso with crimson collar trim
  const torso = [
    ellipseRing({ y: 0.94, rx: 0.195, rz: 0.142, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.18, rx: 0.202, rz: 0.14, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.34, rx: 0.165, rz: 0.115, segments: 10, phase: Math.PI / 10 }),
  ];
  root.add(makeFlatMesh(loftRings(torso, { capStart: true, capEnd: true }), mats.furWhite, "kimono_top"));
  root.add(buildTrimStrip([[-0.085, 1.34, 0.118], [0, 1.15, 0.152], [0.085, 1.34, 0.118]], 0.032, 0.02, mats.crimson));

  // Thick braided purple-and-white Shimenawa waist rope belt
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const knot = makeFlatMesh(new THREE.OctahedronGeometry(0.068, 1), i % 2 === 0 ? mats.purple : mats.ropeWhite);
    knot.position.set(Math.cos(a) * 0.23, 0.95, Math.sin(a) * 0.18);
    root.add(knot);
  }
  // Giant purple-white rope loops behind shoulders
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const seg = makeFlatMesh(new THREE.OctahedronGeometry(0.072, 1), i % 2 === 0 ? mats.ropeWhite : mats.purple);
      seg.position.set(side * (0.24 + Math.sin(t * Math.PI) * 0.14), 1.0 + t * 0.26, -0.14 - Math.sin(t * Math.PI) * 0.06);
      root.add(seg);
    }
  }

  // Huge fluffy white/cyan tail curving behind
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const tuft = makeFlatMesh(new THREE.IcosahedronGeometry(0.14 + Math.sin(t * Math.PI) * 0.08, 0), i >= 4 ? mats.cyanFlame : mats.furWhite);
    tuft.position.set(-0.22 - t * 0.24, 0.55 + t * 0.36, -0.22 - Math.sin(t * Math.PI) * 0.12);
    root.add(tuft);
  }

  // Glowing cyan-ice Hagoromo flame cloud ring behind head & shoulders
  const ring = makeFlatMesh(new THREE.TorusGeometry(0.42, 0.036, 6, 18), mats.cyanFlame, "hagoromo_ring");
  ring.position.set(0, 1.56, -0.14);
  root.add(ring);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const flame = makeFlatMesh(new THREE.ConeGeometry(0.048, 0.14, 5), mats.cyanFlame);
    flame.position.set(Math.cos(a) * 0.45, 1.56 + Math.sin(a) * 0.45, -0.14);
    flame.rotation.z = a - Math.PI / 2;
    root.add(flame);
  }

  // White arms holding spiked black Kanabo war club diagonally across front
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.21, 1.24, 0.04);
    arm.rotation.x = -0.95;
    arm.rotation.z = side * -0.2;
    arm.add(makeFlatMesh(loftRings([ellipseRing({ y: 0, rx: 0.062, rz: 0.062, segments: 7 }), ellipseRing({ y: -0.38, rx: 0.052, rz: 0.052, segments: 7 })], { capStart: true, capEnd: true }), mats.furWhite));
    root.add(arm);
  }
  const club = buildKanaboClub(mats.clubBlack, mats.clubBlack);
  club.scale.setScalar(0.82);
  club.position.set(-0.55, 1.0, 0.36);
  club.rotation.z = -1.42;
  club.rotation.x = 0.08;
  root.add(club);

  // Faceless snow-white wolf-deity head + crimson horns + gold-ringed ears + white mane
  addFacelessHead(root, "#f8fafc", "#cbd5e1", 1.0, 0.02);
  addSpikyHair(root, { base: "#f1f5f9", light: "#ffffff", dark: "#cbd5e1" }, { yOffset: 0.02, scale: 1.15 });
  for (const side of [-1, 1]) {
    const horn = makeFlatMesh(new THREE.ConeGeometry(0.032, 0.24, 6), mats.crimson, side < 0 ? "horn_l" : "horn_r");
    horn.position.set(side * 0.085, 1.75, 0.06);
    horn.rotation.z = side * -0.28;
    horn.rotation.x = 0.18;
    root.add(horn);

    const ear = makeFlatMesh(new THREE.ConeGeometry(0.045, 0.18, 5), mats.furWhite);
    ear.position.set(side * 0.145, 1.62, 0.0);
    ear.rotation.z = side * -1.15;
    root.add(ear);

    const ornament = makeFlatMesh(new THREE.CylinderGeometry(0.015, 0.015, 0.08, 6), mats.gold);
    ornament.position.set(side * 0.11, 1.67, 0.04);
    ornament.rotation.z = side * -0.9;
    root.add(ornament);
  }

  return finalizeModel(root);
}

// ── 5. Kaido Hybrid (`kaido_hybrid.glb`) — Azure dragon-man + feathered cloak ─
function buildKaidoHybrid() {
  const root = new THREE.Group();
  root.name = "kaido_hybrid";
  const mats = {
    azure: makeMat("#6d88b5", { roughness: 0.65, metalness: 0.14 }),
    azureLight: makeMat("#84a0cf", { roughness: 0.62, metalness: 0.12 }),
    chestPlate: makeMat("#d6c5b3", { roughness: 0.72 }),
    cloak: makeMat("#2a2845", { roughness: 0.85, doubleSided: true }),
    sashPurple: makeMat("#6b4675", { roughness: 0.8 }),
    ropeWhite: makeMat("#e2e8f0", { roughness: 0.8 }),
    gold: makeMat("#eab308", { roughness: 0.3, metalness: 0.65 }),
    pantsGreen: makeMat("#243d32", { roughness: 0.84 }),
    hornBase: makeMat("#c4a8d8", { roughness: 0.55 }),
    hornTip: makeMat("#7e22ce", { roughness: 0.45 }),
    mane: makeMat("#271d24", { roughness: 0.88 }),
    clubBlack: makeMat("#1a1b22", { roughness: 0.42, metalness: 0.5 }),
    claw: makeMat("#18181f", { roughness: 0.4 }),
  };

  // Clawed azure dragon feet + dark-green baggy trousers
  for (const side of [-1, 1]) {
    const foot = makeFlatMesh(new THREE.BoxGeometry(0.14, 0.075, 0.22), mats.azure);
    foot.position.set(side * 0.22, 0.038, 0.04);
    root.add(foot);
    for (let c = -1; c <= 1; c++) {
      const claw = makeFlatMesh(new THREE.ConeGeometry(0.022, 0.07, 4), mats.claw);
      claw.position.set(side * 0.22 + c * 0.045, 0.022, 0.165);
      claw.rotation.x = Math.PI / 2;
      root.add(claw);
    }
    const legRings = [
      ellipseRing({ y: 0.07, xOffset: side * 0.22, rx: 0.072, rz: 0.075, segments: 7 }),
      ellipseRing({ y: 0.32, xOffset: side * 0.22, rx: 0.095, rz: 0.095, segments: 7 }),
    ];
    root.add(makeFlatMesh(loftRings(legRings, { capStart: true, capEnd: true }), mats.azure));

    const pantRings = [
      ellipseRing({ y: 0.3, xOffset: side * 0.22, rx: 0.125, rz: 0.125, segments: 8 }),
      ellipseRing({ y: 0.62, xOffset: side * 0.165, rx: 0.155, rz: 0.145, segments: 8 }),
      ellipseRing({ y: 0.88, xOffset: side * 0.125, rx: 0.148, rz: 0.138, segments: 8 }),
    ];
    root.add(makeFlatMesh(loftRings(pantRings, { capStart: true, capEnd: true }), mats.pantsGreen));
  }

  // Broad imposing dragon-man torso
  const torsoRings = [
    ellipseRing({ y: 0.84, rx: 0.24, rz: 0.175, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.08, rx: 0.31, rz: 0.205, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.36, rx: 0.38, rz: 0.22, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.48, rx: 0.24, rz: 0.16, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(torsoRings, { capStart: true, capEnd: true }), mats.azure, "dragon_torso"));

  // Armored tan front chest panel
  const chestFront = makeFlatMesh(new THREE.BoxGeometry(0.32, 0.44, 0.1), mats.chestPlate, "chest_front");
  chestFront.position.set(0, 1.15, 0.168);
  root.add(chestFront);

  // Draped purple waist sash + thick white rope + gold chains
  const sash = makeFlatMesh(loftRings([ellipseRing({ y: 0.72, rx: 0.295, rz: 0.22, segments: 10 }), ellipseRing({ y: 0.9, rx: 0.275, rz: 0.2, segments: 10 })], { capStart: true, capEnd: true }), mats.sashPurple);
  root.add(sash);
  const rope = makeFlatMesh(new THREE.TorusGeometry(0.24, 0.048, 6, 12), mats.ropeWhite);
  rope.position.set(0, 0.85, 0.03);
  rope.rotation.x = Math.PI / 2;
  root.add(rope);
  for (const side of [-1, 1]) {
    const chain = makeFlatMesh(new THREE.TorusGeometry(0.11, 0.018, 5, 10, Math.PI), mats.gold);
    chain.position.set(side * 0.19, 0.72, 0.18);
    chain.rotation.z = Math.PI;
    root.add(chain);
  }

  // Massive feathered dark-indigo shoulder cloak flaring behind
  const cloakGrid = [
    [[-0.44, 1.46, -0.05], [0.0, 1.5, -0.18], [0.44, 1.46, -0.05]],
    [[-0.64, 1.05, -0.14], [0.0, 1.05, -0.28], [0.64, 1.05, -0.14]],
    [[-0.56, 0.56, -0.18], [0.0, 0.52, -0.32], [0.56, 0.56, -0.18]],
  ];
  root.add(makeFlatMesh(buildThickGrid(cloakGrid, 0.04, { flip: true }).outerGeo, mats.cloak, "feathered_cloak"));
  for (let i = 0; i < 14; i++) {
    const a = (i / 13) * Math.PI - Math.PI / 2;
    const feather = makeFlatMesh(new THREE.ConeGeometry(0.068, 0.28, 5), mats.cloak);
    feather.position.set(Math.sin(a) * 0.52, 1.38 + Math.cos(a) * 0.12, -0.12);
    feather.rotation.z = -a * 1.1;
    root.add(feather);
  }

  // Long curved azure dragon tail with dark mane tuft
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const seg = makeFlatMesh(new THREE.IcosahedronGeometry(0.095 - t * 0.045, 0), mats.azure);
    seg.position.set(-0.18 - t * 0.42, 0.65 - Math.sin(t * Math.PI) * 0.2 + t * 0.25, -0.24 - t * 0.12);
    root.add(seg);
  }
  const tailTuft = makeFlatMesh(new THREE.ConeGeometry(0.095, 0.26, 6), mats.mane);
  tailTuft.position.set(-0.66, 1.04, -0.38);
  tailTuft.rotation.z = 0.2;
  root.add(tailTuft);

  // Muscular azure arms + gold-spiked black wrist bracers + massive Kanabo club
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.42, 1.36, 0.02);
    arm.rotation.z = side * 0.26;
    arm.add(makeFlatMesh(loftRings([ellipseRing({ y: 0, rx: 0.11, rz: 0.11, segments: 7 }), ellipseRing({ y: -0.52, rx: 0.09, rz: 0.09, segments: 7 })], { capStart: true, capEnd: true }), mats.azureLight));

    const bracer = makeFlatMesh(new THREE.CylinderGeometry(0.105, 0.098, 0.11, 8), mats.clubBlack);
    bracer.position.y = -0.44;
    arm.add(bracer);
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      const spike = makeFlatMesh(new THREE.ConeGeometry(0.022, 0.075, 4), mats.gold);
      spike.position.set(Math.cos(a) * 0.118, -0.44, Math.sin(a) * 0.118);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
      arm.add(spike);
    }

    const fist = makeFlatMesh(new THREE.BoxGeometry(0.11, 0.11, 0.095), mats.azure);
    fist.position.y = -0.55;
    arm.add(fist);

    if (side < 0) {
      const club = buildKanaboClub(mats.clubBlack, mats.clubBlack);
      club.scale.setScalar(0.95);
      club.position.set(-0.04, -0.56, 0.12);
      club.rotation.x = Math.PI * 0.58;
      club.rotation.z = 0.22;
      arm.add(club);
    }
    root.add(arm);
  }

  // Faceless azure dragon head + wild dark mane + giant curved purple-tipped horns
  addFacelessHead(root, "#7c96c2", "#5d76a3", 1.05, 0.14);
  addSpikyHair(root, { base: "#271d24", light: "#3b2c36", dark: "#171115" }, { yOffset: 0.14, scale: 1.25 });

  for (const side of [-1, 1]) {
    const hBase = makeFlatMesh(new THREE.CylinderGeometry(0.028, 0.048, 0.28, 6), mats.hornBase);
    hBase.position.set(side * 0.17, 1.72, 0.02);
    hBase.rotation.z = side * -1.1;
    root.add(hBase);

    const hTip = makeFlatMesh(new THREE.ConeGeometry(0.028, 0.34, 6), mats.hornTip);
    hTip.position.set(side * 0.31, 1.9, 0.04);
    hTip.rotation.z = side * -0.18;
    root.add(hTip);
  }

  return finalizeModel(root);
}

const SHOP_AVATARS = [
  { id: "formal_girl", build: buildFormalGirl },
  { id: "cyber_runner", build: buildCyberRunner },
  { id: "sung_jinwoo", build: buildSungJinwoo },
  { id: "yamato_hybrid", build: buildYamatoHybrid },
  { id: "kaido_hybrid", build: buildKaidoHybrid },
];

async function main() {
  const outDir = path.resolve(process.cwd(), "public", "models");
  fs.mkdirSync(outDir, { recursive: true });
  const exporter = new GLTFExporter();

  for (const { id, build } of SHOP_AVATARS) {
    const scene = new THREE.Scene();
    scene.add(build());

    let meshCount = 0;
    let triCount = 0;
    scene.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        meshCount += 1;
        const pos = obj.geometry.getAttribute("position");
        if (pos) triCount += Math.floor(pos.count / 3);
      }
    });

    const buf = Buffer.from(await exporter.parseAsync(scene, { binary: true }));
    const outPath = path.join(outDir, `${id}.glb`);
    fs.writeFileSync(outPath, buf);
    const magic = buf.subarray(0, 4).toString("ascii");
    if (magic !== "glTF") throw new Error(`Invalid GLB header for ${id}: ${magic}`);
    console.log(`Generated ${id}.glb: ${(buf.length / 1024).toFixed(1)} KB, meshes=${meshCount}, tris=${triCount}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
