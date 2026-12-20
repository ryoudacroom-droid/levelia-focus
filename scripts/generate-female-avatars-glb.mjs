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

// ── Shared Skin & Undercap Tones ─────────────────────────────────────────────
const COMMON = {
  skin: "#e3bea0",
  skinShadow: "#d4a988",
  undercap: "#e4e7ec",
  pantsDark: "#24242e",
};

// ── Three Exact Reference Palettes ───────────────────────────────────────────
const FEMALE_AVATARS = [
  {
    id: "female_scholar",
    colors: {
      hijab: "#655e8a",
      hijabShadow: "#504973",
      coatOuter: "#45476e",
      coatInner: "#272842",
      capeOuter: "#535580",
      sleeveOuter: "#4b4c75",
      sleeveInner: "#22233a",
      skirt: "#363a5c",
      tabard: "#4a4870",
      sash: "#54466e",
      sashDark: "#423659",
      trim: "#bfa673",
      shoe: "#382b24",
      shoeSole: "#261d18",
    },
  },
  {
    id: "female_guardian",
    colors: {
      hijab: "#3d6370",
      hijabShadow: "#2d4d59",
      coatOuter: "#2f4f5e",
      coatInner: "#1c303b",
      capeOuter: "#385d6e",
      sleeveOuter: "#345666",
      sleeveInner: "#192a34",
      skirt: "#253c4a",
      tabard: "#325463",
      sash: "#3c465c",
      sashDark: "#2e364a",
      trim: "#9ab8c2",
      shoe: "#3d2f28",
      shoeSole: "#261d19",
    },
  },
  {
    id: "female_sage",
    colors: {
      hijab: "#705b7d",
      hijabShadow: "#594666",
      coatOuter: "#4d4066",
      coatInner: "#2c2340",
      capeOuter: "#5b4c78",
      sleeveOuter: "#52446e",
      sleeveInner: "#251d36",
      skirt: "#3b3252",
      tabard: "#52436b",
      sash: "#5c466b",
      sashDark: "#473554",
      trim: "#bfa673",
      shoe: "#382b24",
      shoeSole: "#261d18",
    },
  },
];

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
 * Builds a closed or open faceted loft between cross-section rings (CCW from +Y).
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
 * Generates an elliptical ring in CCW order looking from +Y.
 * Note: lz = -sin(angle) * rz => angle 0 = +X, PI/2 = -Z (back), PI = -X, 3*PI/2 = +Z (front).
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
    const ly = y + lx * tiltX + lz * tiltZ;
    pts.push([xOffset + lx, ly, zOffset + lz]);
  }
  return pts;
}

/**
 * Builds a thick faceted ribbon/panel along a grid of 3D points (rows x cols).
 */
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

/**
 * Builds a trim strip along a 3D polyline.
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
 * Builds a single modest faceless low-poly female avatar (full hijab + wide A-line abaya, zero body contours).
 */
function buildFemaleAvatar({ id, colors }) {
  const root = new THREE.Group();
  root.name = id;

  const mats = {
    skin: makeMat(COMMON.skin, { roughness: 0.68, metalness: 0.02 }),
    skinShadow: makeMat(COMMON.skinShadow, { roughness: 0.72, metalness: 0.02 }),
    undercap: makeMat(COMMON.undercap, { roughness: 0.8, metalness: 0.02, doubleSided: true }),
    hijab: makeMat(colors.hijab, { roughness: 0.8, metalness: 0.04, doubleSided: true }),
    hijabShadow: makeMat(colors.hijabShadow, { roughness: 0.84, metalness: 0.04, doubleSided: true }),
    coatOuter: makeMat(colors.coatOuter, { roughness: 0.8, metalness: 0.05 }),
    coatInner: makeMat(colors.coatInner, { roughness: 0.88, metalness: 0.03, doubleSided: true }),
    capeOuter: makeMat(colors.capeOuter, { roughness: 0.78, metalness: 0.05, doubleSided: true }),
    sleeveOuter: makeMat(colors.sleeveOuter, { roughness: 0.78, metalness: 0.05 }),
    sleeveInner: makeMat(colors.sleeveInner, { roughness: 0.9, metalness: 0.02, doubleSided: true }),
    skirt: makeMat(colors.skirt, { roughness: 0.82, metalness: 0.04 }),
    tabard: makeMat(colors.tabard, { roughness: 0.78, metalness: 0.05, doubleSided: true }),
    sash: makeMat(colors.sash, { roughness: 0.8, metalness: 0.04 }),
    sashDark: makeMat(colors.sashDark, { roughness: 0.85, metalness: 0.04 }),
    trim: makeMat(colors.trim, { roughness: 0.45, metalness: 0.28 }),
    wristDark: makeMat(COMMON.pantsDark, { roughness: 0.85, metalness: 0.04 }),
    shoe: makeMat(colors.shoe, { roughness: 0.68, metalness: 0.08 }),
    shoeSole: makeMat(colors.shoeSole, { roughness: 0.9, metalness: 0.04 }),
  };

  // ── 1. Modest Flat Shoes peeking under floor-length abaya hem (CCW from +Y) ─
  for (const side of [-1, 1]) {
    const shoe = new THREE.Group();
    shoe.name = side < 0 ? "shoe_left" : "shoe_right";
    shoe.position.set(side * 0.145, 0, 0.145);
    shoe.rotation.y = side * 0.14;

    const soleRings = [
      [
        [-0.04, 0.0, -0.075],
        [-0.046, 0.0, 0.03],
        [-0.032, 0.0, 0.118],
        [0.032, 0.0, 0.118],
        [0.046, 0.0, 0.03],
        [0.04, 0.0, -0.075],
      ],
      [
        [-0.041, 0.02, -0.075],
        [-0.047, 0.02, 0.03],
        [-0.032, 0.02, 0.12],
        [0.032, 0.02, 0.12],
        [0.047, 0.02, 0.03],
        [0.041, 0.02, -0.075],
      ],
    ];
    shoe.add(makeFlatMesh(loftRings(soleRings, { capStart: true, capEnd: true }), mats.shoeSole));

    const upperRings = [
      [
        [-0.04, 0.018, -0.072],
        [-0.046, 0.018, 0.028],
        [-0.03, 0.018, 0.116],
        [0.03, 0.018, 0.116],
        [0.046, 0.018, 0.028],
        [0.04, 0.018, -0.072],
      ],
      [
        [-0.038, 0.068, -0.065],
        [-0.042, 0.068, 0.022],
        [-0.025, 0.048, 0.102],
        [0.025, 0.048, 0.102],
        [0.042, 0.068, 0.022],
        [0.038, 0.068, -0.065],
      ],
      [
        [-0.038, 0.11, -0.055],
        [-0.04, 0.11, 0.015],
        [-0.028, 0.11, 0.038],
        [0.028, 0.11, 0.038],
        [0.04, 0.11, 0.015],
        [0.038, 0.11, -0.055],
      ],
    ];
    shoe.add(makeFlatMesh(loftRings(upperRings, { capEnd: true }), mats.shoe));
    root.add(shoe);
  }

  // ── 2. Wide Pleated A-Line Inner Abaya Skirt (unbroken flowing silhouette) ─
  const skirtRings = [
    ellipseRing({ y: 0.065, rx: 0.345, rz: 0.25, zOffset: -0.015, segments: 12, phase: Math.PI / 12, pleatAmp: 0.045 }),
    ellipseRing({ y: 0.3, rx: 0.298, rz: 0.215, zOffset: -0.01, segments: 12, phase: Math.PI / 12, pleatAmp: 0.04 }),
    ellipseRing({ y: 0.56, rx: 0.245, rz: 0.178, zOffset: -0.005, segments: 12, phase: Math.PI / 12, pleatAmp: 0.03 }),
    ellipseRing({ y: 0.8, rx: 0.205, rz: 0.15, zOffset: 0.0, segments: 12, phase: Math.PI / 12, pleatAmp: 0.02 }),
    ellipseRing({ y: 0.94, rx: 0.188, rz: 0.138, zOffset: 0.0, segments: 12, phase: Math.PI / 12, pleatAmp: 0 }),
  ];
  root.add(makeFlatMesh(loftRings(skirtRings, { capStart: true, capEnd: true }), mats.skirt, "abaya_skirt"));

  // ── 3. Loose Non-Contoured Upper Bodice (straight modest silhouette) ──────
  const torsoRings = [
    ellipseRing({ y: 0.92, rx: 0.182, rz: 0.134, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.09, rx: 0.185, rz: 0.132, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.24, rx: 0.196, rz: 0.128, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.32, rx: 0.155, rz: 0.108, segments: 10, phase: Math.PI / 10 }),
  ];
  root.add(makeFlatMesh(loftRings(torsoRings, { capStart: true, capEnd: true }), mats.skirt, "inner_bodice"));

  // Subtle loose straight sash band (zero waist pinch)
  const sashSpecs = [
    { y0: 0.915, y1: 0.955, rx: 0.19, rz: 0.14, tiltX: -0.05, tiltZ: 0.03, mat: mats.sashDark },
    { y0: 0.948, y1: 0.988, rx: 0.194, rz: 0.143, tiltX: 0.04, tiltZ: -0.025, mat: mats.sash },
    { y0: 0.98, y1: 1.015, rx: 0.188, rz: 0.139, tiltX: -0.03, tiltZ: 0.02, mat: mats.sashDark },
  ];
  sashSpecs.forEach((s, idx) => {
    const rings = [
      ellipseRing({ y: s.y0, rx: s.rx, rz: s.rz, segments: 10, phase: idx * 0.1, tiltX: s.tiltX, tiltZ: s.tiltZ }),
      ellipseRing({ y: s.y1, rx: s.rx * 0.995, rz: s.rz * 0.995, segments: 10, phase: idx * 0.1, tiltX: s.tiltX, tiltZ: s.tiltZ }),
    ];
    root.add(makeFlatMesh(loftRings(rings, { capStart: true, capEnd: true }), s.mat, `waist_sash_${idx}`));
  });

  // ── 4. Center Front Chevron Tabard / Stole with V-Tip Trim ───────────────
  const tabardGrid = [
    [
      [-0.072, 0.925, 0.142],
      [0.0, 0.925, 0.148],
      [0.072, 0.925, 0.142],
    ],
    [
      [-0.082, 0.72, 0.172],
      [0.0, 0.72, 0.18],
      [0.082, 0.72, 0.172],
    ],
    [
      [-0.09, 0.495, 0.2],
      [0.0, 0.415, 0.215],
      [0.09, 0.495, 0.2],
    ],
  ];
  const tabard = buildThickGrid(tabardGrid, 0.015, { flip: false });
  root.add(makeFlatMesh(tabard.outerGeo, mats.tabard, "front_tabard"));

  // V-point bottom trim on front tabard
  root.add(
    buildTrimStrip(
      [
        [-0.092, 0.496, 0.208],
        [0.0, 0.412, 0.223],
        [0.092, 0.496, 0.208],
      ],
      0.022,
      0.016,
      mats.trim,
      "tabard_v_trim"
    )
  );

  // Subtle geometric chest chevron overlay matching reference images
  const chestDiamondGeo = new THREE.OctahedronGeometry(0.068, 0);
  const chestDiamond = makeFlatMesh(chestDiamondGeo, mats.tabard, "chest_panel");
  chestDiamond.position.set(0, 1.09, 0.136);
  chestDiamond.scale.set(1.25, 1.0, 0.22);
  root.add(chestDiamond);

  // ── 5. Open Flared Outer Abaya Coat + Pointed Side Wing Tails ────────────
  const buildCoatSide = (side) => {
    const flip = side < 0;
    const rows = [
      // Shoulder/collar start (under capelet)
      [
        [side * 0.088, 1.24, 0.136],
        [side * 0.198, 1.24, 0.105],
        [side * 0.242, 1.22, -0.02],
        [side * 0.165, 1.23, -0.138],
        [0.0, 1.23, -0.15],
      ],
      // Waist (wide straight modest drape, NO inward pinch)
      [
        [side * 0.092, 0.94, 0.148],
        [side * 0.205, 0.94, 0.125],
        [side * 0.26, 0.93, -0.02],
        [side * 0.215, 0.93, -0.16],
        [0.0, 0.93, -0.175],
      ],
      // Mid-thigh flare
      [
        [side * 0.135, 0.58, 0.198],
        [side * 0.275, 0.57, 0.145],
        [side * 0.365, 0.54, -0.03],
        [side * 0.32, 0.56, -0.215],
        [0.0, 0.57, -0.235],
      ],
      // Lower shin angled hem (abaya skirt continues cleanly underneath)
      [
        [side * 0.172, 0.21, 0.232],
        [side * 0.335, 0.25, 0.162],
        [side * 0.42, 0.31, -0.055],
        [side * 0.36, 0.26, -0.245],
        [0.0, 0.27, -0.265],
      ],
    ];
    const { outerGeo, innerGeo } = buildThickGrid(rows, 0.016, { flip });
    root.add(makeFlatMesh(outerGeo, mats.coatOuter, side < 0 ? "coat_outer_l" : "coat_outer_r"));
    root.add(makeFlatMesh(innerGeo, mats.coatInner, side < 0 ? "coat_inner_l" : "coat_inner_r"));

    // Dramatic pointed side-wing cape tail extending behind the hands
    const wingGrid = [
      [
        [side * 0.25, 0.9, -0.06],
        [side * 0.31, 0.86, -0.14],
      ],
      [
        [side * 0.39, 0.56, -0.09],
        [side * 0.47, 0.5, -0.19],
      ],
      [
        [side * 0.46, 0.34, -0.1],
        [side * 0.54, 0.36, -0.22],
      ],
    ];
    const wing = buildThickGrid(wingGrid, 0.014, { flip });
    root.add(makeFlatMesh(wing.outerGeo, mats.coatOuter, side < 0 ? "coat_wing_l" : "coat_wing_r"));
    root.add(makeFlatMesh(wing.innerGeo, mats.coatInner));

    // Continuous front vertical + angled bottom hem trim
    root.add(
      buildTrimStrip(
        [
          [side * 0.09, 1.24, 0.145],
          [side * 0.094, 0.94, 0.157],
          [side * 0.138, 0.58, 0.207],
          [side * 0.175, 0.21, 0.241],
          [side * 0.338, 0.252, 0.172],
          [side * 0.422, 0.312, -0.045],
        ],
        0.023,
        0.017,
        mats.trim,
        side < 0 ? "coat_trim_l" : "coat_trim_r"
      )
    );
  };
  buildCoatSide(-1);
  buildCoatSide(1);

  // ── 6. Layered Modest Shoulder Capelet with Trim Border ───────────────────
  for (const side of [-1, 1]) {
    const flip = side < 0;
    const capeRows = [
      [
        [side * 0.06, 1.33, 0.125],
        [side * 0.155, 1.335, 0.088],
        [side * 0.185, 1.332, -0.025],
        [side * 0.125, 1.33, -0.122],
        [0.0, 1.33, -0.132],
      ],
      [
        [side * 0.095, 1.24, 0.152],
        [side * 0.245, 1.245, 0.112],
        [side * 0.302, 1.22, -0.02],
        [side * 0.238, 1.215, -0.15],
        [0.0, 1.21, -0.168],
      ],
      [
        [side * 0.135, 1.155, 0.162],
        [side * 0.308, 1.168, 0.112],
        [side * 0.372, 1.135, -0.025],
        [side * 0.295, 1.13, -0.175],
        [0.0, 1.125, -0.195],
      ],
    ];
    const { outerGeo, innerGeo } = buildThickGrid(capeRows, 0.016, { flip });
    root.add(makeFlatMesh(outerGeo, mats.capeOuter, side < 0 ? "cape_l" : "cape_r"));
    root.add(makeFlatMesh(innerGeo, mats.coatInner));

    root.add(
      buildTrimStrip(
        [
          [side * 0.09, 1.24, 0.161],
          [side * 0.138, 1.155, 0.171],
          [side * 0.312, 1.168, 0.121],
          [side * 0.375, 1.135, -0.015],
          [side * 0.298, 1.13, -0.168],
          [0.0, 1.125, -0.19],
        ],
        0.021,
        0.016,
        mats.trim,
        side < 0 ? "cape_trim_l" : "cape_trim_r"
      )
    );
  }

  // ── 7. Wide Bell-Flared Modest Sleeves & Faceted Low-Poly Hands ───────────
  for (const side of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.name = side < 0 ? "arm_left" : "arm_right";
    armGroup.position.set(side * 0.228, 1.22, 0.0);
    armGroup.rotation.z = side * 0.22;
    armGroup.rotation.x = -0.05;

    const sleeveRings = [
      ellipseRing({ y: 0.0, rx: 0.074, rz: 0.076, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.18, rx: 0.09, rz: 0.092, zOffset: 0.01, segments: 7, phase: 0.35 }),
      ellipseRing({ y: -0.35, rx: 0.108, rz: 0.108, zOffset: 0.02, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.495, rx: 0.126, rz: 0.12, zOffset: 0.026, segments: 7, phase: 0.3 }),
    ];
    armGroup.add(makeFlatMesh(loftRings(sleeveRings, { capStart: true, capEnd: false }), mats.sleeveOuter));

    // Dark recessed sleeve interior
    const innerRecess = makeFlatMesh(new THREE.CylinderGeometry(0.116, 0.065, 0.07, 7), mats.sleeveInner);
    innerRecess.position.set(0, -0.46, 0.025);
    armGroup.add(innerRecess);

    // Lower darker cuff band
    const lowerCuff = [
      ellipseRing({ y: -0.445, rx: 0.124, rz: 0.118, zOffset: 0.025, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.5, rx: 0.13, rz: 0.123, zOffset: 0.028, segments: 7, phase: 0.3 }),
    ];
    armGroup.add(makeFlatMesh(loftRings(lowerCuff), mats.coatInner));

    // Crisp metallic/accent cuff trim stripe
    const trimBand = [
      ellipseRing({ y: -0.422, rx: 0.123, rz: 0.116, zOffset: 0.024, segments: 7, phase: 0.3 }),
      ellipseRing({ y: -0.448, rx: 0.126, rz: 0.119, zOffset: 0.025, segments: 7, phase: 0.3 }),
    ];
    armGroup.add(makeFlatMesh(loftRings(trimBand), mats.trim));

    // Inner dark wrist sleeve
    const wristSleeve = makeFlatMesh(new THREE.CylinderGeometry(0.052, 0.05, 0.085, 6), mats.wristDark);
    wristSleeve.position.set(0, -0.495, 0.024);
    armGroup.add(wristSleeve);

    // Faceted low-poly hand (palm + thumb + curved finger cluster)
    const hand = new THREE.Group();
    hand.position.set(side * -0.01, -0.555, 0.032);
    hand.rotation.z = side * -0.14;
    hand.rotation.x = 0.12;

    hand.add(makeFlatMesh(new THREE.BoxGeometry(0.054, 0.068, 0.032), mats.skin));

    const fingers = makeFlatMesh(new THREE.BoxGeometry(0.05, 0.054, 0.022), mats.skin);
    fingers.position.set(0, -0.048, 0.011);
    fingers.rotation.x = -0.35;
    hand.add(fingers);

    const thumb = makeFlatMesh(new THREE.BoxGeometry(0.02, 0.044, 0.02), mats.skinShadow);
    thumb.position.set(side * -0.03, -0.011, 0.017);
    thumb.rotation.z = side * -0.42;
    thumb.rotation.x = -0.2;
    hand.add(thumb);

    armGroup.add(hand);
    root.add(armGroup);
  }

  // ── 8. Faceless Planar Head, White Undercap & Full Modest Hijab ───────────
  // Smooth faceless planar head (ZERO eyes, eyebrows, nose, or mouth)
  const headRings = [
    // Chin base
    [
      [-0.02, 1.438, 0.056],
      [0.02, 1.438, 0.056],
      [0.046, 1.45, 0.014],
      [0.04, 1.456, -0.042],
      [0.0, 1.458, -0.065],
      [-0.04, 1.456, -0.042],
      [-0.046, 1.45, 0.014],
    ],
    // Lower jaw / cheek plane
    [
      [-0.052, 1.49, 0.088],
      [0.052, 1.49, 0.088],
      [0.088, 1.496, 0.02],
      [0.078, 1.5, -0.068],
      [0.0, 1.5, -0.1],
      [-0.078, 1.5, -0.068],
      [-0.088, 1.496, 0.02],
    ],
    // Smooth faceless mid-face plane
    [
      [-0.06, 1.555, 0.104],
      [0.06, 1.555, 0.104],
      [0.095, 1.555, 0.024],
      [0.086, 1.555, -0.082],
      [0.0, 1.555, -0.112],
      [-0.086, 1.555, -0.082],
      [-0.095, 1.555, 0.024],
    ],
    // Forehead plane
    [
      [-0.058, 1.615, 0.092],
      [0.058, 1.615, 0.092],
      [0.092, 1.615, 0.02],
      [0.084, 1.615, -0.08],
      [0.0, 1.615, -0.11],
      [-0.084, 1.615, -0.08],
      [-0.092, 1.615, 0.02],
    ],
    // Cranium top
    [
      [-0.045, 1.668, 0.052],
      [0.045, 1.668, 0.052],
      [0.078, 1.665, 0.004],
      [0.072, 1.662, -0.068],
      [0.0, 1.66, -0.092],
      [-0.072, 1.662, -0.068],
      [-0.078, 1.665, 0.004],
    ],
  ];
  root.add(makeFlatMesh(loftRings(headRings, { capStart: true, capEnd: true }), mats.skin, "faceless_head"));

  // Crisp white undercap peeking cleanly across the forehead hairline inside hijab
  const undercapRings = [
    ellipseRing({
      y: 1.608,
      rx: 0.092,
      rz: 0.095,
      zOffset: 0.002,
      segments: 8,
      startAngle: Math.PI * 1.15,
      endAngle: Math.PI * 1.85,
      closed: false,
    }),
    ellipseRing({
      y: 1.646,
      rx: 0.082,
      rz: 0.096,
      zOffset: -0.004,
      segments: 8,
      startAngle: Math.PI * 1.18,
      endAngle: Math.PI * 1.82,
      closed: false,
    }),
  ];
  root.add(makeFlatMesh(loftRings(undercapRings, { closedLoop: false }), mats.undercap, "hijab_undercap"));

  // Full sculpted hijab hood wrapping crown, sides, and back cleanly while framing +Z face
  // Back + sides arc: angle [-0.14*PI .. 1.14*PI] wraps from right cheek (+X) -> back (-Z) -> left cheek (-X)
  const hijabHoodRings = [
    // Chin/neck base opening (tucks into layered neck drape)
    ellipseRing({
      y: 1.418,
      rx: 0.118,
      rz: 0.125,
      zOffset: -0.02,
      segments: 10,
      startAngle: -Math.PI * 0.24,
      endAngle: Math.PI * 1.24,
      closed: false,
    }),
    // Lower cheek framing
    ellipseRing({
      y: 1.49,
      rx: 0.128,
      rz: 0.135,
      zOffset: -0.022,
      segments: 10,
      startAngle: -Math.PI * 0.2,
      endAngle: Math.PI * 1.2,
      closed: false,
    }),
    // Mid-face side wrap (open in front of faceless face plane)
    ellipseRing({
      y: 1.565,
      rx: 0.138,
      rz: 0.145,
      zOffset: -0.022,
      segments: 10,
      startAngle: -Math.PI * 0.22,
      endAngle: Math.PI * 1.22,
      closed: false,
    }),
    // Forehead brow arch (frames white undercap)
    ellipseRing({
      y: 1.648,
      rx: 0.128,
      rz: 0.142,
      zOffset: -0.015,
      segments: 10,
      startAngle: -Math.PI * 0.34,
      endAngle: Math.PI * 1.34,
      closed: false,
    }),
    // Crown dome
    ellipseRing({
      y: 1.718,
      rx: 0.088,
      rz: 0.112,
      zOffset: -0.018,
      segments: 10,
      startAngle: -Math.PI * 0.45,
      endAngle: Math.PI * 1.45,
      closed: false,
    }),
  ];
  root.add(makeFlatMesh(loftRings(hijabHoodRings, { capEnd: true, closedLoop: false }), mats.hijab, "hijab_hood"));

  // Top front hijab rim sealing the arch right above the white undercap
  root.add(
    buildTrimStrip(
      [
        [-0.088, 1.505, 0.072],
        [-0.098, 1.585, 0.078],
        [-0.068, 1.662, 0.082],
        [0.0, 1.682, 0.088],
        [0.068, 1.662, 0.082],
        [0.098, 1.585, 0.078],
        [0.088, 1.505, 0.072],
      ],
      0.032,
      0.03,
      mats.hijab,
      "hijab_face_rim"
    )
  );

  // Full modest closed neck cover + 3 layered V-draped hijab chest folds
  const neckDrapeRings = [
    ellipseRing({ y: 1.24, rx: 0.218, rz: 0.168, zOffset: -0.008, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.335, rx: 0.155, rz: 0.135, zOffset: -0.012, segments: 10, phase: Math.PI / 10 }),
    ellipseRing({ y: 1.435, rx: 0.114, rz: 0.114, zOffset: -0.015, segments: 10, phase: Math.PI / 10 }),
  ];
  root.add(makeFlatMesh(loftRings(neckDrapeRings, { capStart: true, capEnd: true }), mats.hijabShadow, "hijab_neck_cover"));

  // Layered V-draped scarf folds cascading softly across the front upper chest
  const foldSpecs = [
    { yTop: 1.43, yMid: 1.345, rx: 0.135, rz: 0.13, zFront: 0.118, mat: mats.hijab },
    { yTop: 1.375, yMid: 1.28, rx: 0.168, rz: 0.148, zFront: 0.148, mat: mats.hijabShadow },
    { yTop: 1.32, yMid: 1.215, rx: 0.215, rz: 0.165, zFront: 0.172, mat: mats.hijab },
  ];
  foldSpecs.forEach((f, idx) => {
    const foldGrid = [
      [
        [-f.rx * 0.92, f.yTop, 0.01],
        [-f.rx * 0.45, f.yTop - 0.032, f.zFront * 0.78],
        [0.0, f.yTop - 0.048, f.zFront * 0.92],
        [f.rx * 0.45, f.yTop - 0.032, f.zFront * 0.78],
        [f.rx * 0.92, f.yTop, 0.01],
      ],
      [
        [-f.rx, f.yMid + 0.04, 0.0],
        [-f.rx * 0.5, f.yMid + 0.008, f.zFront * 0.88],
        [0.0, f.yMid - 0.022, f.zFront],
        [f.rx * 0.5, f.yMid + 0.008, f.zFront * 0.88],
        [f.rx, f.yMid + 0.04, 0.0],
      ],
    ];
    const { outerGeo } = buildThickGrid(foldGrid, 0.018, { flip: false });
    root.add(makeFlatMesh(outerGeo, f.mat, `hijab_drape_${idx}`));
  });

  // Back hijab veil extending smoothly over upper back
  const backVeilGrid = [
    [
      [-0.125, 1.44, -0.095],
      [0.0, 1.445, -0.135],
      [0.125, 1.44, -0.095],
    ],
    [
      [-0.19, 1.24, -0.135],
      [0.0, 1.22, -0.18],
      [0.19, 1.24, -0.135],
    ],
  ];
  const backVeil = buildThickGrid(backVeilGrid, 0.016, { flip: true });
  root.add(makeFlatMesh(backVeil.outerGeo, mats.hijab, "hijab_back_veil"));

  // Center X/Z and snap lowest point flush to y = 0.0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);

  return root;
}

async function exportAvatar(def, outDir) {
  const scene = new THREE.Scene();
  const model = buildFemaleAvatar(def);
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

  const outPath = path.join(outDir, `${def.id}.glb`);
  fs.writeFileSync(outPath, buffer);

  const magic = buffer.subarray(0, 4).toString("ascii");
  const version = buffer.readUInt32LE(4);
  if (magic !== "glTF") {
    throw new Error(`Invalid GLB magic header for ${def.id}: ${magic}`);
  }
  console.log(
    `Generated ${outPath}: ${buffer.length} bytes (${(buffer.length / 1024).toFixed(1)} KB), magic="${magic}", glTF v${version}, meshes=${meshCount}, tris=${triCount}`
  );
}

async function main() {
  const outDir = path.resolve(process.cwd(), "public", "models");
  fs.mkdirSync(outDir, { recursive: true });
  for (const def of FEMALE_AVATARS) {
    await exportAvatar(def, outDir);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
