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

// ── Color Palette (exact tones from reference image) ─────────────────────────
const COLORS = {
  skin: "#e3bea0",
  skinShadow: "#d4a988",
  hairBase: "#6b4c35",
  hairLight: "#805b3e",
  hairDark: "#523926",
  coatOuter: "#3e3f63",
  coatInner: "#252640",
  capeOuter: "#4d4f78",
  hoodInner: "#5f6194",
  sleeveOuter: "#43446b",
  sleeveInner: "#222338",
  trimCyan: "#6aa0bd",
  claspCyan: "#7ec0d8",
  tunicBlue: "#3b5073",
  tunicTrim: "#5d5886",
  sashPlum: "#4a3c5c",
  sashDark: "#3b2f4b",
  pantsDark: "#282830",
  bootLeather: "#423732",
  bootCuff: "#52453f",
  bootSole: "#2b2320",
};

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
 * Builds a closed or open faceted loft between cross-section rings.
 * Each ring is an array of [x, y, z] vertices of equal length.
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
      const a = cur[i];
      const b = cur[iNext];
      const c = next[iNext];
      const d = next[i];
      // Outward winding assuming counter-clockwise rings around +Y when going bottom->top
      pushTri(a, b, c);
      pushTri(a, c, d);
    }
  }

  if (capStart && rings[0].length >= 3) {
    const r0 = rings[0];
    const cx = r0.reduce((s, p) => s + p[0], 0) / r0.length;
    const cy = r0.reduce((s, p) => s + p[1], 0) / r0.length;
    const cz = r0.reduce((s, p) => s + p[2], 0) / r0.length;
    const center = [cx, cy, cz];
    for (let i = 0; i < n; i++) {
      pushTri(center, r0[(i + 1) % n], r0[i]);
    }
  }

  if (capEnd && rings[rings.length - 1].length >= 3) {
    const rl = rings[rings.length - 1];
    const cx = rl.reduce((s, p) => s + p[0], 0) / rl.length;
    const cy = rl.reduce((s, p) => s + p[1], 0) / rl.length;
    const cz = rl.reduce((s, p) => s + p[2], 0) / rl.length;
    const center = [cx, cy, cz];
    for (let i = 0; i < n; i++) {
      pushTri(center, rl[i], rl[(i + 1) % n]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an elliptical ring of points in counter-clockwise order (looking from +Y down).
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
    const t = closed ? i / segments : i / segments;
    const angle = startAngle + t * (endAngle - startAngle) + phase;
    const lx = Math.cos(angle) * rx;
    // Negative sin so increasing angle runs CCW looking from +Y (front is +Z)
    const lz = -Math.sin(angle) * rz;
    const ly = y + lx * tiltX + lz * tiltZ;
    pts.push([xOffset + lx, ly, zOffset + lz]);
  }
  return pts;
}

/**
 * Builds a thick faceted ribbon/panel along a grid of 3D points (rows x cols)
 * with outward normal offset for thickness, producing crisp outer, inner, and rim faces.
 */
function buildThickGrid(grid, thickness, { flip = false } = {}) {
  const rows = grid.length;
  const cols = grid[0].length;

  // Estimate vertex normals from grid neighbors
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
      const pRight = grid[r][Math.min(cols - 1, c + 1)];
      const pLeft = grid[r][Math.max(0, c - 1)];
      const pDown = grid[Math.min(rows - 1, r + 1)][c];
      const pUp = grid[Math.max(0, r - 1)][c];
      const du = vSub(pRight, pLeft);
      const dv = vSub(pDown, pUp);
      let n = vNorm(vCross(dv, du));
      if (flip) n = [-n[0], -n[1], -n[2]];
      row.push([p[0] - n[0] * thickness, p[1] - n[1] * thickness, p[2] - n[2] * thickness]);
    }
    innerGrid.push(row);
  }

  const outerPos = [];
  const innerPos = [];
  const pushTri = (arr, a, b, c) => {
    arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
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

  // Rim faces on outerPos for clean closed edges
  for (let c = 0; c < cols - 1; c++) {
    // top edge
    pushQuad(outerPos, grid[0][c], grid[0][c + 1], innerGrid[0][c + 1], innerGrid[0][c]);
    // bottom edge
    const lr = rows - 1;
    pushQuad(outerPos, grid[lr][c + 1], grid[lr][c], innerGrid[lr][c], innerGrid[lr][c + 1]);
  }
  for (let r = 0; r < rows - 1; r++) {
    // left edge
    pushQuad(outerPos, grid[r + 1][0], grid[r][0], innerGrid[r][0], innerGrid[r + 1][0]);
    // right edge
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

/**
 * Builds a trim strip along a 3D polyline with configurable width and thickness.
 */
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
    const box = new THREE.BoxGeometry(width, len + width * 0.45, thickness);
    const mesh = makeFlatMesh(box, mat);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(mesh);
  }
  return group;
}

/**
 * Builds a sleek angled low-poly hair spike (4-sided curved pyramid/wedge).
 */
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
  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pushTri(r0[i], r0[j], r1[j]);
    pushTri(r0[i], r1[j], r1[i]);
    pushTri(r1[i], r1[j], tip);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return makeFlatMesh(geo, mat);
}

// ── Build Male Scholar Character ─────────────────────────────────────────────
function buildMaleScholar() {
  const root = new THREE.Group();
  root.name = "male_scholar";

  const mats = {
    skin: makeMat(COLORS.skin, { roughness: 0.68, metalness: 0.02 }),
    skinShadow: makeMat(COLORS.skinShadow, { roughness: 0.72, metalness: 0.02 }),
    hairBase: makeMat(COLORS.hairBase, { roughness: 0.8, metalness: 0.04 }),
    hairLight: makeMat(COLORS.hairLight, { roughness: 0.76, metalness: 0.05 }),
    hairDark: makeMat(COLORS.hairDark, { roughness: 0.84, metalness: 0.04 }),
    coatOuter: makeMat(COLORS.coatOuter, { roughness: 0.8, metalness: 0.05 }),
    coatInner: makeMat(COLORS.coatInner, { roughness: 0.88, metalness: 0.03, doubleSided: true }),
    capeOuter: makeMat(COLORS.capeOuter, { roughness: 0.78, metalness: 0.05, doubleSided: true }),
    hoodInner: makeMat(COLORS.hoodInner, { roughness: 0.82, metalness: 0.04, doubleSided: true }),
    sleeveOuter: makeMat(COLORS.sleeveOuter, { roughness: 0.78, metalness: 0.05 }),
    sleeveInner: makeMat(COLORS.sleeveInner, { roughness: 0.9, metalness: 0.02, doubleSided: true }),
    trimCyan: makeMat(COLORS.trimCyan, { roughness: 0.52, metalness: 0.16 }),
    claspCyan: makeMat(COLORS.claspCyan, { roughness: 0.35, metalness: 0.35 }),
    tunicBlue: makeMat(COLORS.tunicBlue, { roughness: 0.78, metalness: 0.05 }),
    tunicTrim: makeMat(COLORS.tunicTrim, { roughness: 0.72, metalness: 0.08 }),
    sashPlum: makeMat(COLORS.sashPlum, { roughness: 0.8, metalness: 0.05 }),
    sashDark: makeMat(COLORS.sashDark, { roughness: 0.85, metalness: 0.04 }),
    pantsDark: makeMat(COLORS.pantsDark, { roughness: 0.85, metalness: 0.04 }),
    bootLeather: makeMat(COLORS.bootLeather, { roughness: 0.68, metalness: 0.08 }),
    bootCuff: makeMat(COLORS.bootCuff, { roughness: 0.72, metalness: 0.06 }),
    bootSole: makeMat(COLORS.bootSole, { roughness: 0.9, metalness: 0.04 }),
  };

  // ── 1. Boots (Left & Right) ───────────────────────────────────────────────
  for (const side of [-1, 1]) {
    const boot = new THREE.Group();
    boot.name = side < 0 ? "boot_left" : "boot_right";
    boot.position.set(side * 0.165, 0, 0.01);
    boot.rotation.y = side * 0.18;

    // Flat sole base resting on y = 0 (CCW winding from +Y for outward normals)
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

    // Foot upper + ankle + shin shaft (CCW winding from +Y for outward normals)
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
    boot.add(makeFlatMesh(loftRings(footRings, { capEnd: true }), mats.bootLeather));

    // Folded boot top cuff
    const cuffRings = [
      ellipseRing({ y: 0.268, rx: 0.066, rz: 0.066, segments: 7, phase: 0.2 }),
      ellipseRing({ y: 0.328, rx: 0.072, rz: 0.072, segments: 7, phase: 0.2, tiltZ: -0.08 }),
    ];
    boot.add(makeFlatMesh(loftRings(cuffRings, { capStart: true, capEnd: true }), mats.bootCuff));

    root.add(boot);
  }

  // ── 2. Baggy Charcoal Trousers ────────────────────────────────────────────
  for (const side of [-1, 1]) {
    const legRings = [
      ellipseRing({ y: 0.3, xOffset: side * 0.16, zOffset: 0.005, rx: 0.058, rz: 0.058, segments: 7, phase: 0.3 }),
      ellipseRing({ y: 0.43, xOffset: side * 0.148, zOffset: 0.012, rx: 0.095, rz: 0.092, segments: 7, phase: 0.35 }),
      ellipseRing({ y: 0.57, xOffset: side * 0.125, zOffset: 0.018, rx: 0.096, rz: 0.095, segments: 7, phase: 0.25 }),
      ellipseRing({ y: 0.74, xOffset: side * 0.105, zOffset: 0.008, rx: 0.105, rz: 0.102, segments: 7, phase: 0.3 }),
      ellipseRing({ y: 0.89, xOffset: side * 0.082, zOffset: 0.0, rx: 0.106, rz: 0.104, segments: 7, phase: 0.2 }),
    ];
    root.add(
      makeFlatMesh(
        loftRings(legRings, { capStart: true, capEnd: true }),
        mats.pantsDark,
        side < 0 ? "trouser_left" : "trouser_right"
      )
    );
  }

  // Pelvis / upper hip bridge
  const pelvisRings = [
    ellipseRing({ y: 0.77, rx: 0.175, rz: 0.115, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 0.9, rx: 0.165, rz: 0.115, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(pelvisRings, { capStart: true, capEnd: true }), mats.pantsDark, "pelvis"));

  // ── 3. Cross-Wrapped Inner Tunic & Split Front Tails ──────────────────────
  const torsoRings = [
    ellipseRing({ y: 0.86, rx: 0.152, rz: 0.112, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.03, rx: 0.164, rz: 0.118, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.19, rx: 0.188, rz: 0.122, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.32, rx: 0.15, rz: 0.102, segments: 8, phase: Math.PI / 8 }),
  ];
  root.add(makeFlatMesh(loftRings(torsoRings, { capStart: true, capEnd: true }), mats.tunicBlue, "inner_tunic"));

  // Standing collar around neck
  const collarRings = [
    ellipseRing({ y: 1.315, rx: 0.088, rz: 0.088, zOffset: -0.004, segments: 8, phase: Math.PI / 8 }),
    ellipseRing({ y: 1.388, rx: 0.082, rz: 0.084, zOffset: -0.006, segments: 8, phase: Math.PI / 8, tiltZ: -0.14 }),
  ];
  root.add(makeFlatMesh(loftRings(collarRings, { capEnd: false }), mats.tunicBlue, "tunic_collar"));

  // Diagonal cross-wrap V-neck lapel strips (matching reference cross-over)
  root.add(
    buildTrimStrip(
      [
        [-0.072, 1.34, 0.095],
        [-0.01, 1.19, 0.126],
        [0.088, 1.01, 0.118],
      ],
      0.042,
      0.018,
      mats.tunicTrim,
      "tunic_lapel_left"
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
      mats.tunicTrim,
      "tunic_lapel_right"
    )
  );

  // Split front tunic tails below the waist sash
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
    const { outerGeo } = buildThickGrid(tailGrid, 0.014, { flip: side < 0 });
    root.add(makeFlatMesh(outerGeo, mats.tunicBlue, side < 0 ? "tunic_tail_l" : "tunic_tail_r"));

    // Inner/bottom lavender trim on tunic tail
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
        mats.tunicTrim,
        side < 0 ? "tunic_tail_trim_l" : "tunic_tail_trim_r"
      )
    );
  }

  // ── 4. Layered Plum Waist Sash ────────────────────────────────────────────
  const sashSpecs = [
    { y0: 0.84, y1: 0.895, rx: 0.172, rz: 0.125, tiltX: -0.14, tiltZ: 0.06, mat: mats.sashDark },
    { y0: 0.885, y1: 0.94, rx: 0.178, rz: 0.129, tiltX: 0.11, tiltZ: -0.05, mat: mats.sashPlum },
    { y0: 0.93, y1: 0.985, rx: 0.17, rz: 0.124, tiltX: -0.07, tiltZ: 0.03, mat: mats.sashDark },
  ];
  sashSpecs.forEach((s, idx) => {
    const rings = [
      ellipseRing({ y: s.y0, rx: s.rx, rz: s.rz, segments: 9, phase: idx * 0.15, tiltX: s.tiltX, tiltZ: s.tiltZ }),
      ellipseRing({ y: s.y1, rx: s.rx * 0.97, rz: s.rz * 0.97, segments: 9, phase: idx * 0.15, tiltX: s.tiltX, tiltZ: s.tiltZ }),
    ];
    root.add(makeFlatMesh(loftRings(rings, { capStart: true, capEnd: true }), s.mat, `waist_sash_${idx}`));
  });

  // ── 5. Open Flared Outer Coat (front panels + sweeping back/side wings) ──
  const buildCoatSide = (side) => {
    const flip = side < 0;
    const rows = [
      // Shoulder/collar start (under capelet)
      [
        [side * 0.095, 1.29, 0.118],
        [side * 0.195, 1.28, 0.098],
        [side * 0.245, 1.26, -0.02],
        [side * 0.16, 1.27, -0.128],
        [0.0, 1.27, -0.14],
      ],
      // Chest/waist level
      [
        [side * 0.125, 0.96, 0.132],
        [side * 0.22, 0.96, 0.112],
        [side * 0.285, 0.95, -0.02],
        [side * 0.22, 0.95, -0.158],
        [0.0, 0.95, -0.172],
      ],
      // Mid-thigh flare
      [
        [side * 0.18, 0.62, 0.146],
        [side * 0.31, 0.61, 0.105],
        [side * 0.42, 0.56, -0.04],
        [side * 0.34, 0.59, -0.22],
        [0.0, 0.6, -0.24],
      ],
      // Lower calf hem (dynamic silhouette flaring out behind & to sides)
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
    root.add(makeFlatMesh(innerGeo, mats.coatInner, side < 0 ? "coat_inner_l" : "coat_inner_r"));

    // Side pointed flare wing coat tail (characteristic dramatic low-poly silhouette)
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
    root.add(makeFlatMesh(wing.outerGeo, mats.coatOuter, side < 0 ? "coat_wing_l" : "coat_wing_r"));
    root.add(makeFlatMesh(wing.innerGeo, mats.coatInner));

    // Continuous ice-cyan front vertical + bottom hem trim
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
        0.025,
        0.018,
        mats.trimCyan,
        side < 0 ? "coat_trim_l" : "coat_trim_r"
      )
    );
  };
  buildCoatSide(-1);
  buildCoatSide(1);

  // ── 6. Shoulder Capelet, Draped Hood & Dual Hexagonal Cyan Clasp ─────────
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
    const { outerGeo, innerGeo } = buildThickGrid(capeRows, 0.018, { flip });
    root.add(makeFlatMesh(outerGeo, mats.capeOuter, side < 0 ? "cape_l" : "cape_r"));
    root.add(makeFlatMesh(innerGeo, mats.coatInner));

    // Cyan trim along capelet lower edge & front split
    root.add(
      buildTrimStrip(
        [
          [side * 0.09, 1.318, 0.128],
          [side * 0.118, 1.22, 0.161],
          [side * 0.148, 1.135, 0.174],
          [side * 0.298, 1.168, 0.127],
          [side * 0.368, 1.135, -0.012],
          [side * 0.292, 1.13, -0.168],
          [0.0, 1.12, -0.192],
        ],
        0.022,
        0.016,
        mats.trimCyan,
        side < 0 ? "cape_trim_l" : "cape_trim_r"
      )
    );
  }

  // Draped hood gathered behind neck (-Z) with visible inner lavender-indigo folds
  // Note: ellipseRing uses lz = -sin(angle)*rz, so angle [0..PI] sits at the back (-Z)
  const hoodOuterRings = [
    ellipseRing({
      y: 1.29,
      rx: 0.21,
      rz: 0.145,
      zOffset: -0.055,
      segments: 8,
      startAngle: -Math.PI * 0.08,
      endAngle: Math.PI * 1.08,
      closed: false,
    }),
    ellipseRing({
      y: 1.39,
      rx: 0.22,
      rz: 0.16,
      zOffset: -0.05,
      segments: 8,
      startAngle: -Math.PI * 0.12,
      endAngle: Math.PI * 1.12,
      closed: false,
    }),
    ellipseRing({
      y: 1.435,
      rx: 0.165,
      rz: 0.13,
      zOffset: -0.065,
      segments: 8,
      startAngle: -Math.PI * 0.05,
      endAngle: Math.PI * 1.05,
      closed: false,
    }),
  ];
  root.add(makeFlatMesh(loftRings(hoodOuterRings, { closedLoop: false }), mats.capeOuter, "hood_outer"));

  const hoodFoldRings = [
    ellipseRing({
      y: 1.32,
      rx: 0.172,
      rz: 0.118,
      zOffset: -0.032,
      segments: 7,
      startAngle: -Math.PI * 0.06,
      endAngle: Math.PI * 1.06,
      closed: false,
    }),
    ellipseRing({
      y: 1.405,
      rx: 0.18,
      rz: 0.128,
      zOffset: -0.04,
      segments: 7,
      startAngle: -Math.PI * 0.1,
      endAngle: Math.PI * 1.1,
      closed: false,
    }),
  ];
  root.add(makeFlatMesh(loftRings(hoodFoldRings, { closedLoop: false }), mats.hoodInner, "hood_inner_fold"));

  // Dual hexagonal cyan clasps + connecting cord across collarbone
  for (const side of [-1, 1]) {
    const hex = new THREE.CylinderGeometry(0.026, 0.026, 0.018, 6);
    hex.rotateX(Math.PI / 2);
    const clasp = makeFlatMesh(hex, mats.claspCyan, side < 0 ? "clasp_l" : "clasp_r");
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
      mats.claspCyan,
      "clasp_cord"
    )
  );

  // ── 7. Wide Flared Sleeves & Faceted Low-Poly Hands ──────────────────────
  for (const side of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.name = side < 0 ? "arm_left" : "arm_right";
    // Pivot from shoulder
    armGroup.position.set(side * 0.225, 1.24, 0.0);
    armGroup.rotation.z = side * 0.23;
    armGroup.rotation.x = -0.06;

    // Flared outer sleeve (local y = 0 at shoulder -> -0.52 at wide cuff)
    const sleeveRings = [
      ellipseRing({ y: 0.0, rx: 0.072, rz: 0.074, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.18, rx: 0.088, rz: 0.09, zOffset: 0.01, segments: 7, phase: 0.35 }),
      ellipseRing({ y: -0.35, rx: 0.106, rz: 0.105, zOffset: 0.02, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.505, rx: 0.125, rz: 0.118, zOffset: 0.028, segments: 7, phase: 0.3 }),
    ];
    armGroup.add(makeFlatMesh(loftRings(sleeveRings, { capStart: true, capEnd: false }), mats.sleeveOuter));

    // Dark inner cuff cavity disc
    const innerRecess = makeFlatMesh(
      new THREE.CylinderGeometry(0.115, 0.065, 0.07, 7),
      mats.sleeveInner
    );
    innerRecess.position.set(0, -0.47, 0.026);
    armGroup.add(innerRecess);

    // Lavender wide cuff band near sleeve bottom
    const lavBandRings = [
      ellipseRing({ y: -0.445, rx: 0.122, rz: 0.116, zOffset: 0.025, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.51, rx: 0.129, rz: 0.122, zOffset: 0.029, segments: 7, phase: 0.3 }),
    ];
    armGroup.add(makeFlatMesh(loftRings(lavBandRings), mats.tunicTrim));

    // Ice-cyan accent stripe above cuff band
    const cyanBandRings = [
      ellipseRing({ y: -0.422, rx: 0.121, rz: 0.114, zOffset: 0.024, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.448, rx: 0.125, rz: 0.118, zOffset: 0.025, segments: 7, phase: 0.3 }),
    ];
    armGroup.add(makeFlatMesh(loftRings(cyanBandRings), mats.trimCyan));

    // Inner dark sleeve peeking around wrist
    const wristSleeve = makeFlatMesh(new THREE.CylinderGeometry(0.052, 0.05, 0.09, 6), mats.pantsDark);
    wristSleeve.position.set(0, -0.505, 0.024);
    armGroup.add(wristSleeve);

    // Faceted low-poly hand (palm + thumb + curved fingers)
    const hand = new THREE.Group();
    hand.position.set(side * -0.01, -0.565, 0.032);
    hand.rotation.z = side * -0.14;
    hand.rotation.x = 0.12;

    const palm = makeFlatMesh(new THREE.BoxGeometry(0.058, 0.072, 0.034), mats.skin);
    hand.add(palm);

    const fingerCluster = makeFlatMesh(new THREE.BoxGeometry(0.054, 0.058, 0.024), mats.skin);
    fingerCluster.position.set(0, -0.052, 0.012);
    fingerCluster.rotation.x = -0.35;
    hand.add(fingerCluster);

    const thumb = makeFlatMesh(new THREE.BoxGeometry(0.022, 0.048, 0.022), mats.skinShadow);
    thumb.position.set(side * -0.032, -0.012, 0.018);
    thumb.rotation.z = side * -0.42;
    thumb.rotation.x = -0.2;
    hand.add(thumb);

    armGroup.add(hand);
    root.add(armGroup);
  }

  // ── 8. Neck, Faceless Planar Head, Ears & Spiky Brown Hair ────────────────
  // Neck
  const neckRings = [
    ellipseRing({ y: 1.35, rx: 0.058, rz: 0.056, zOffset: -0.006, segments: 7, phase: 0.2 }),
    ellipseRing({ y: 1.44, rx: 0.053, rz: 0.052, zOffset: 0.0, segments: 7, phase: 0.2 }),
  ];
  root.add(makeFlatMesh(loftRings(neckRings, { capStart: true, capEnd: true }), mats.skinShadow, "neck"));

  // Faceless sculpted planar low-poly head (ZERO eyes, eyebrows, nose, or mouth)
  const headRings = [
    // Chin base
    [
      [-0.022, 1.432, 0.058],
      [0.022, 1.432, 0.058],
      [0.048, 1.446, 0.015],
      [0.042, 1.452, -0.045],
      [0.0, 1.455, -0.068],
      [-0.042, 1.452, -0.045],
      [-0.048, 1.446, 0.015],
    ],
    // Lower jaw / cheek plane
    [
      [-0.055, 1.488, 0.088],
      [0.055, 1.488, 0.088],
      [0.092, 1.495, 0.022],
      [0.082, 1.5, -0.072],
      [0.0, 1.5, -0.105],
      [-0.082, 1.5, -0.072],
      [-0.092, 1.495, 0.022],
    ],
    // Mid-face flat plane (smooth faceless front plane)
    [
      [-0.064, 1.555, 0.102],
      [0.064, 1.555, 0.102],
      [0.1, 1.555, 0.026],
      [0.092, 1.555, -0.085],
      [0.0, 1.555, -0.118],
      [-0.092, 1.555, -0.085],
      [-0.1, 1.555, 0.026],
    ],
    // Forehead / brow plane (clean crisp angle like reference)
    [
      [-0.062, 1.615, 0.095],
      [0.062, 1.615, 0.095],
      [0.098, 1.615, 0.022],
      [0.09, 1.615, -0.082],
      [0.0, 1.615, -0.115],
      [-0.09, 1.615, -0.082],
      [-0.098, 1.615, 0.022],
    ],
    // Upper cranium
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
  root.add(
    makeFlatMesh(
      loftRings(headRings, { capStart: true, capEnd: true }),
      mats.skin,
      "faceless_head"
    )
  );

  // Subtle low-poly ears
  for (const side of [-1, 1]) {
    const ear = makeFlatMesh(new THREE.BoxGeometry(0.022, 0.052, 0.028), mats.skinShadow, side < 0 ? "ear_l" : "ear_r");
    ear.position.set(side * 0.102, 1.535, 0.0);
    ear.rotation.z = side * -0.16;
    root.add(ear);
  }

  // Hair base volume cap covering crown, back, and temples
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
  hairCap.add(makeFlatMesh(loftRings(capRings, { capStart: true, capEnd: true }), mats.hairBase));

  // Spiky messy low-poly hair tufts matching the swept anime silhouette in reference
  const tufts = [
    // Swept front bangs parting slightly right of center (hugging forehead cleanly)
    { pos: [-0.04, 1.665, 0.082], rot: [2.62, 0.1, 0.48], len: 0.105, w: 0.072, d: 0.048, bend: -0.018, mat: mats.hairLight },
    { pos: [-0.09, 1.645, 0.068], rot: [2.58, 0.22, 0.72], len: 0.112, w: 0.068, d: 0.046, bend: -0.02, mat: mats.hairBase },
    { pos: [0.045, 1.665, 0.08], rot: [2.62, -0.12, -0.5], len: 0.105, w: 0.07, d: 0.046, bend: -0.018, mat: mats.hairLight },
    { pos: [0.092, 1.642, 0.066], rot: [2.55, -0.26, -0.78], len: 0.11, w: 0.066, d: 0.045, bend: -0.02, mat: mats.hairDark },
    // Crown swept spikes (signature top volume)
    { pos: [0.015, 1.675, 0.025], rot: [0.65, -0.25, -0.82], len: 0.135, w: 0.09, d: 0.068, bend: 0.03, mat: mats.hairLight },
    { pos: [-0.032, 1.68, 0.005], rot: [0.42, 0.2, 0.65], len: 0.13, w: 0.085, d: 0.065, bend: -0.02, mat: mats.hairLight },
    { pos: [0.04, 1.675, -0.035], rot: [-0.35, -0.25, -0.95], len: 0.13, w: 0.082, d: 0.065, bend: -0.03, mat: mats.hairBase },
    { pos: [-0.055, 1.675, -0.04], rot: [-0.25, 0.3, 0.92], len: 0.128, w: 0.082, d: 0.065, bend: -0.03, mat: mats.hairBase },
    // Side flaring tufts (left & right silhouette spikes)
    { pos: [-0.108, 1.615, 0.015], rot: [0.15, 0.1, 1.32], len: 0.115, w: 0.068, d: 0.052, bend: -0.02, mat: mats.hairBase },
    { pos: [-0.106, 1.565, 0.018], rot: [0.5, 0.15, 1.65], len: 0.095, w: 0.058, d: 0.045, bend: -0.015, mat: mats.hairDark },
    { pos: [0.108, 1.615, 0.015], rot: [0.15, -0.1, -1.32], len: 0.115, w: 0.068, d: 0.052, bend: -0.02, mat: mats.hairBase },
    { pos: [0.106, 1.565, 0.018], rot: [0.5, -0.15, -1.65], len: 0.095, w: 0.058, d: 0.045, bend: -0.015, mat: mats.hairDark },
    // Sideburns framing jaw slightly
    { pos: [-0.1, 1.56, 0.048], rot: [2.85, 0.1, 0.18], len: 0.09, w: 0.045, d: 0.038, bend: 0.01, mat: mats.hairDark },
    { pos: [0.1, 1.56, 0.048], rot: [2.85, -0.1, -0.18], len: 0.09, w: 0.045, d: 0.038, bend: 0.01, mat: mats.hairDark },
    // Back layered spikes
    { pos: [0.0, 1.615, -0.11], rot: [-1.85, 0.0, 0.0], len: 0.125, w: 0.088, d: 0.06, bend: -0.02, mat: mats.hairDark },
    { pos: [-0.06, 1.59, -0.098], rot: [-1.95, -0.3, 0.45], len: 0.115, w: 0.072, d: 0.052, bend: -0.018, mat: mats.hairBase },
    { pos: [0.06, 1.59, -0.098], rot: [-1.95, 0.3, -0.45], len: 0.115, w: 0.072, d: 0.052, bend: -0.018, mat: mats.hairBase },
  ];

  for (const t of tufts) {
    const mesh = buildHairTuft(t.len, t.w, t.d, t.bend, t.mat);
    mesh.position.set(t.pos[0], t.pos[1], t.pos[2]);
    mesh.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
    hairCap.add(mesh);
  }
  root.add(hairCap);

  // Center X/Z and snap lowest point flush to y = 0.0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);

  return root;
}

async function main() {
  const scene = new THREE.Scene();
  const model = buildMaleScholar();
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

  const outDir = path.resolve(process.cwd(), "public", "models");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "male_scholar.glb");
  fs.writeFileSync(outPath, buffer);

  const magic = buffer.subarray(0, 4).toString("ascii");
  const version = buffer.readUInt32LE(4);
  const byteLength = buffer.readUInt32LE(8);
  console.log(
    `Generated ${outPath}: ${buffer.length} bytes (${(buffer.length / 1024).toFixed(1)} KB), magic="${magic}", glTF v${version}, declared=${byteLength}, meshes=${meshCount}, tris=${triCount}`
  );
  if (magic !== "glTF") {
    throw new Error(`Invalid GLB magic header: ${magic}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
