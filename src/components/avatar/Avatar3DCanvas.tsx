"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getAvatarById, type AvatarCatalogItem } from "@/lib/avatars";
import { fetchGlbBuffer, hasCachedGlbInMemory } from "@/lib/glb-cache";

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}

interface Avatar3DCanvasProps {
  avatarId: string | null | undefined;
  boost: number;
  lowPowerMode?: boolean;
  paused?: boolean;
  className?: string;
}

type AuraBuildResult = ReturnType<typeof buildBoostAura>;

const MIN_FRAME_INTERVAL_MS = 1000 / 30;

interface PersistentSceneState {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rootGroup: THREE.Group;
  characterAnchor: THREE.Group;
  auraAnchor: THREE.Group;
  rimLight: THREE.DirectionalLight;
  coolFill: THREE.DirectionalLight;
  pedestalTopTrim: THREE.Mesh;
  loader: GLTFLoader;
  activeFloatingProps: THREE.Object3D[];
  spinners: AuraBuildResult["spinners"];
  particles: AuraBuildResult["particles"];
  waveRings: AuraBuildResult["waveRings"];
  boostBook: AuraBuildResult["boostBook"];
  isRotationLocked: boolean;
  userYaw: number;
  isDragging: boolean;
  lastX: number;
  tier: number;
  lowPowerMode: boolean;
  paused: boolean;
  isIntersecting: boolean;
  isDocumentHidden: boolean;
  rafId: number | null;
  lastFrameTime: number;
  lastSimTime: number;
  clock: THREE.Clock;
  renderFrame: () => void;
  syncAnimationLoop: () => void;
}

function makeMat(
  color: string,
  options: {
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
  } = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    flatShading: true,
    roughness: options.roughness ?? 0.65,
    metalness: options.metalness ?? 0.12,
    ...(options.emissive
      ? {
          emissive: new THREE.Color(options.emissive),
          emissiveIntensity: options.emissiveIntensity ?? 0.6,
        }
      : {}),
    ...(options.transparent ? { transparent: true, opacity: options.opacity ?? 0.85 } : {}),
  });
}

function buildLowPolyBook(
  coverColor: string,
  trimColor: string,
  luminous = false
): THREE.Group {
  const book = new THREE.Group();
  const coverMat = makeMat(coverColor, {
    roughness: 0.45,
    metalness: 0.2,
    emissive: luminous ? trimColor : undefined,
    emissiveIntensity: luminous ? 0.45 : 0,
  });
  const pageMat = makeMat(luminous ? "#fef3c7" : "#f1f5f9", {
    roughness: 0.8,
    emissive: luminous ? "#fde68a" : undefined,
    emissiveIntensity: luminous ? 0.7 : 0,
  });
  const spineMat = makeMat(trimColor, {
    roughness: 0.35,
    metalness: 0.5,
    emissive: luminous ? trimColor : undefined,
    emissiveIntensity: luminous ? 0.65 : 0,
  });

  const leftPage = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.24), pageMat);
  leftPage.position.set(-0.08, 0.015, 0);
  leftPage.rotation.z = 0.26;
  const rightPage = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.24), pageMat);
  rightPage.position.set(0.08, 0.015, 0);
  rightPage.rotation.z = -0.26;

  const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.015, 0.26), coverMat);
  leftCover.position.set(-0.082, -0.005, 0);
  leftCover.rotation.z = 0.26;
  const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.015, 0.26), coverMat);
  rightCover.position.set(0.082, -0.005, 0);
  rightCover.rotation.z = -0.26;

  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.265), spineMat);
  spine.position.set(0, -0.018, 0);

  book.add(leftCover, rightCover, leftPage, rightPage, spine);
  return book;
}

function buildCharacterMesh(item: AvatarCatalogItem): {
  characterGroup: THREE.Group;
  floatingProps: THREE.Object3D[];
} {
  const { palette, gender, archetype } = item;
  const characterGroup = new THREE.Group();
  const floatingProps: THREE.Object3D[] = [];

  const cloakMat = makeMat(palette.cloak, { roughness: 0.72, metalness: 0.08 });
  const innerMat = makeMat(palette.cloakInner, { roughness: 0.8 });
  const trimMat = makeMat(palette.trim, {
    roughness: 0.35,
    metalness: 0.55,
    emissive: palette.trim,
    emissiveIntensity: 0.22,
  });
  const accentMat = makeMat(palette.accent, {
    roughness: 0.4,
    metalness: 0.4,
    emissive: palette.accent,
    emissiveIntensity: 0.35,
  });
  // Completely smooth, faceted faceless head (NO eyes, NO eyebrows, NO nose, NO mouth)
  const headMat = makeMat(palette.head, { roughness: 0.55, metalness: 0.05 });

  const isFemale = gender === "female";

  // 1. Body Silhouette (strictly loose A-line flowing robe/abaya for female — zero body contours)
  const robeTopR = isFemale ? 0.24 : 0.26;
  const robeBotR = isFemale ? 0.58 : 0.5;
  const robeH = isFemale ? 1.2 : 1.16;
  const robe = new THREE.Mesh(
    new THREE.CylinderGeometry(robeTopR, robeBotR, robeH, 8, 1),
    cloakMat
  );
  robe.position.y = robeH / 2 + 0.02;
  robe.rotation.y = Math.PI / 8;
  characterGroup.add(robe);

  // Subtle geometric hem trim band near the floor
  const hem = new THREE.Mesh(
    new THREE.CylinderGeometry(robeBotR * 0.96, robeBotR * 1.01, 0.06, 8),
    trimMat
  );
  hem.position.y = 0.05;
  hem.rotation.y = Math.PI / 8;
  characterGroup.add(hem);

  // Clean wide vertical front stole/panel (flat & non-contoured)
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(isFemale ? 0.14 : 0.13, robeH - 0.14, 0.05),
    innerMat
  );
  panel.position.set(0, robeH / 2 + 0.04, isFemale ? 0.32 : 0.31);
  panel.rotation.x = -0.22;
  characterGroup.add(panel);

  const panelTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, robeH - 0.18, 0.06),
    trimMat
  );
  panelTrim.position.set(0, robeH / 2 + 0.04, isFemale ? 0.325 : 0.315);
  panelTrim.rotation.x = -0.22;
  characterGroup.add(panelTrim);

  // Wide loose shoulder cape / mantle (hides torso completely)
  const cape = new THREE.Mesh(
    new THREE.CylinderGeometry(
      isFemale ? 0.2 : 0.22,
      isFemale ? 0.44 : 0.41,
      isFemale ? 0.48 : 0.42,
      8
    ),
    archetype === "guardian" ? trimMat : innerMat
  );
  cape.position.y = isFemale ? 1.0 : 0.99;
  cape.rotation.y = Math.PI / 8;
  characterGroup.add(cape);

  // Draped back cloak panel for depth & Monument Valley silhouette
  const backCloak = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.98, 0.08),
    cloakMat
  );
  backCloak.position.set(0, 0.68, -0.29);
  backCloak.rotation.x = 0.2;
  characterGroup.add(backCloak);

  // 2. Faceless Head (ZERO facial features)
  const headY = isFemale ? 1.44 : 1.42;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 1), headMat);
  head.position.set(0, headY, 0.02);
  head.scale.set(0.94, 1.06, 0.94);
  characterGroup.add(head);

  if (isFemale) {
    // Full modest hijab: dome wrap covering all hair + flared neck/shoulder drape
    const hijabMat = makeMat(palette.hijab ?? palette.cloakInner, {
      roughness: 0.72,
      metalness: 0.06,
    });
    const hijabWrap = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.255, 1),
      hijabMat
    );
    hijabWrap.position.set(0, headY + 0.02, -0.055);
    hijabWrap.scale.set(1.06, 1.12, 1.08);
    characterGroup.add(hijabWrap);

    const hijabDrape = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.37, 0.44, 8),
      hijabMat
    );
    hijabDrape.position.set(0, headY - 0.24, -0.01);
    hijabDrape.rotation.y = Math.PI / 8;
    characterGroup.add(hijabDrape);

    // Subtle geometric trim ribbon around hijab edge
    const hijabEdge = new THREE.Mesh(
      new THREE.TorusGeometry(0.205, 0.016, 5, 10),
      trimMat
    );
    hijabEdge.position.set(0, headY, 0.075);
    hijabEdge.rotation.y = 0;
    characterGroup.add(hijabEdge);
  } else if (archetype === "scholar") {
    // Male Scholar: hood draped softly behind the neck
    const hoodBack = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.38, 7),
      cloakMat
    );
    hoodBack.position.set(0, headY - 0.14, -0.2);
    hoodBack.rotation.x = -2.25;
    characterGroup.add(hoodBack);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.032, 5, 8),
      trimMat
    );
    collar.position.set(0, 1.21, 0);
    collar.rotation.x = Math.PI / 2;
    characterGroup.add(collar);
  } else if (archetype === "sage") {
    // Male Sage: high-collar scholarly mantle
    const highCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.29, 0.22, 8, 1, true),
      trimMat
    );
    highCollar.position.set(0, 1.28, -0.03);
    characterGroup.add(highCollar);
  } else {
    // Male Guardian: crisp neck armor collar
    const neckRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.27, 0.13, 8),
      trimMat
    );
    neckRing.position.set(0, 1.22, 0);
    neckRing.rotation.y = Math.PI / 8;
    characterGroup.add(neckRing);
  }

  // 3. Archetype-specific geometric accents & props
  if (archetype === "guardian") {
    const pauldronGeo = new THREE.BoxGeometry(0.22, 0.13, 0.24);
    const leftPauldron = new THREE.Mesh(pauldronGeo, trimMat);
    leftPauldron.position.set(-0.34, 1.12, 0.01);
    leftPauldron.rotation.z = 0.38;
    const rightPauldron = new THREE.Mesh(pauldronGeo, trimMat);
    rightPauldron.position.set(0.34, 1.12, 0.01);
    rightPauldron.rotation.z = -0.38;
    characterGroup.add(leftPauldron, rightPauldron);

    const emblem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.065, 0),
      accentMat
    );
    emblem.position.set(0, 1.03, isFemale ? 0.35 : 0.33);
    emblem.scale.set(0.85, 1.2, 0.5);
    characterGroup.add(emblem);
  }

  if (archetype === "scholar") {
    // Rolled low-poly scroll held loosely at the side
    const scrollGroup = new THREE.Group();
    const scrollPaper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.34, 7),
      makeMat(palette.prop, {
        roughness: 0.6,
        emissive: isFemale ? palette.glow : undefined,
        emissiveIntensity: isFemale ? 0.45 : 0,
      })
    );
    scrollPaper.rotation.z = 0.32;
    scrollPaper.rotation.x = 0.45;
    const bandA = new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.01, 5, 8),
      trimMat
    );
    bandA.position.set(-0.02, 0.05, 0.02);
    bandA.rotation.x = Math.PI / 2 + 0.45;
    bandA.rotation.y = -0.32;
    scrollGroup.add(scrollPaper, bandA);
    scrollGroup.position.set(0.42, 0.78, 0.24);
    characterGroup.add(scrollGroup);
    floatingProps.push(scrollGroup);
  }

  if (archetype === "sage") {
    // Small floating low-poly open book beside the character
    const book = buildLowPolyBook(palette.cloakInner, palette.trim, true);
    book.position.set(0.56, 1.12, 0.2);
    book.rotation.set(0.2, -0.5, 0.08);
    book.scale.setScalar(0.95);
    characterGroup.add(book);
    floatingProps.push(book);
  }

  return { characterGroup, floatingProps };
}

const TARGET_CHAR_HEIGHT = 1.8;

function normalizeCharacterToPedestal(obj: THREE.Object3D) {
  obj.scale.setScalar(1);
  obj.position.set(0, 0, 0);
  obj.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(obj);
  if (rawBox.isEmpty()) return;
  const rawSize = rawBox.getSize(new THREE.Vector3());
  if (
    !Number.isFinite(rawSize.x) ||
    !Number.isFinite(rawSize.y) ||
    !Number.isFinite(rawSize.z) ||
    rawSize.y <= 0.0001
  ) {
    return;
  }
  const scale = TARGET_CHAR_HEIGHT / rawSize.y;
  if (!Number.isFinite(scale) || scale <= 0) return;
  obj.scale.setScalar(scale);
  obj.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(obj);
  if (scaledBox.isEmpty()) return;
  const center = scaledBox.getCenter(new THREE.Vector3());
  if (
    Number.isFinite(center.x) &&
    Number.isFinite(scaledBox.min.y) &&
    Number.isFinite(center.z)
  ) {
    obj.position.set(-center.x, -scaledBox.min.y, -center.z);
  }
  obj.updateMatrixWorld(true);
}

function frameCameraToShowcase(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  tier: number
) {
  const aspect = Math.max(0.4, width / Math.max(1, height));
  camera.aspect = aspect;
  // Tight yet generous vertical & horizontal bounds covering pedestal + character + upper halo
  const yMin = -0.22;
  const yMax = tier >= 9 ? 2.28 : tier >= 6 ? 2.18 : 2.08;
  const centerY = (yMin + yMax) / 2;
  const halfH = (yMax - yMin) / 2;
  const halfW = tier >= 7 ? 1.18 : 1.05;

  const vFovRad = THREE.MathUtils.degToRad(camera.fov);
  const tanHalfV = Math.tan(vFovRad / 2);
  const tanHalfH = tanHalfV * aspect;

  const distV = halfH / tanHalfV;
  const distH = halfW / tanHalfH;
  const dist = Math.max(distV, distH) * 1.12;

  camera.position.set(0, centerY + 0.16, dist);
  camera.lookAt(0, centerY, 0);
  camera.updateProjectionMatrix();
}

function buildBoostAura(
  boost: number,
  glowColor: string
): {
  auraGroup: THREE.Group;
  spinners: Array<{ obj: THREE.Object3D; speed: number; axis?: "x" | "y" | "z" }>;
  particles: Array<{ mesh: THREE.Mesh; baseAngle: number; radius: number; speed: number; offset: number; height?: number }>;
  waveRings: THREE.Mesh[];
  boostBook: THREE.Object3D | null;
} {
  const tier = Math.min(10, Math.max(0, Math.floor(boost)));
  const auraGroup = new THREE.Group();
  const spinners: Array<{ obj: THREE.Object3D; speed: number; axis?: "x" | "y" | "z" }> = [];
  const particles: Array<{
    mesh: THREE.Mesh;
    baseAngle: number;
    radius: number;
    speed: number;
    offset: number;
    height?: number;
  }> = [];
  const waveRings: THREE.Mesh[] = [];
  let boostBook: THREE.Object3D | null = null;

  if (tier === 0) {
    return { auraGroup, spinners, particles, waveRings, boostBook };
  }

  const cyanHex = "#22d3ee";
  const blueHex = "#3b82f6";
  const electricHex = "#38bdf8";
  const indigoHex = "#818cf8";
  const goldHex = "#fbbf24";
  const amberHex = "#f59e0b";
  const violetHex = "#a855f7";
  const magentaHex = "#e879f9";
  const frostHex = "#e0f2fe";
  const crimsonHex = "#f43f5e";
  const mythicGold = "#fde047";

  const addFlatRing = (
    radius: number,
    tube: number,
    y: number,
    color: string,
    speed: number,
    segs = 28,
    emissiveInt = 1.25
  ) => {
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(radius, tube, 6, segs),
      makeMat(color, { emissive: color, emissiveIntensity: emissiveInt, roughness: 0.2 })
    );
    r.rotation.x = Math.PI / 2;
    r.position.y = y;
    auraGroup.add(r);
    spinners.push({ obj: r, speed, axis: "z" });
    return r;
  };

  const addWave = (radius: number, color: string, opacity = 0.55) => {
    const w = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.018, 6, 28),
      makeMat(color, { emissive: color, emissiveIntensity: 1.3, transparent: true, opacity })
    );
    w.rotation.x = Math.PI / 2;
    w.position.y = 0.015;
    auraGroup.add(w);
    waveRings.push(w);
  };

  // Tier-specific signature base ring
  const primaryRingColor =
    tier === 10
      ? mythicGold
      : tier === 9
      ? crimsonHex
      : tier === 8
      ? frostHex
      : tier === 7
      ? violetHex
      : tier === 6
      ? amberHex
      : tier === 5
      ? electricHex
      : tier === 4
      ? goldHex
      : tier === 3
      ? indigoHex
      : tier === 2
      ? blueHex
      : cyanHex;

  // Boost 1+: Crisp glowing pedestal ring
  addFlatRing(0.84, 0.024, 0.02, primaryRingColor, 0.45, 24, 1.3);

  // Boost 2+: Dual counter-rotating ring + orbiting crystal shards
  if (tier >= 2) {
    addFlatRing(0.96, 0.018, 0.12, tier >= 7 ? magentaHex : tier >= 6 ? goldHex : cyanHex, -0.65, 16, 1.15);
    const shardPivot = new THREE.Group();
    const shardCount = tier >= 10 ? 8 : tier >= 7 ? 6 : 4;
    for (let i = 0; i < shardCount; i += 1) {
      const col =
        tier === 10
          ? i % 3 === 0 ? mythicGold : i % 3 === 1 ? cyanHex : violetHex
          : tier === 9
          ? i % 2 === 0 ? crimsonHex : goldHex
          : tier === 8
          ? i % 2 === 0 ? frostHex : cyanHex
          : tier === 7
          ? i % 2 === 0 ? violetHex : magentaHex
          : tier === 6
          ? amberHex
          : i % 2 === 0 ? primaryRingColor : glowColor;
      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(tier >= 8 ? 0.078 : 0.062, 0),
        makeMat(col, { emissive: col, emissiveIntensity: 1.3, roughness: 0.15 })
      );
      const a = (i / shardCount) * Math.PI * 2;
      shard.position.set(Math.cos(a) * 0.94, 0.56 + (i % 2) * 0.34, Math.sin(a) * 0.94);
      shard.scale.set(0.65, 1.48, 0.65);
      shardPivot.add(shard);
    }
    auraGroup.add(shardPivot);
    spinners.push({ obj: shardPivot, speed: tier >= 5 ? 0.85 : 0.55, axis: "y" });
  }

  // Boost 3+: Translucent vertical prestige light column + ground rune glow
  if (tier >= 3 && tier !== 7) {
    const colColor = tier === 9 ? crimsonHex : tier === 8 ? frostHex : tier >= 6 ? goldHex : indigoHex;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.82, 2.2, 12, 1, true),
      makeMat(colColor, {
        emissive: colColor,
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: tier >= 9 ? 0.14 : 0.09,
        roughness: 0.9,
      })
    );
    beam.position.y = 1.05;
    beam.material.side = THREE.DoubleSide;
    auraGroup.add(beam);
  }

  // Boost 4+: Luminous orbiting open low-poly tome
  if (tier === 4 || tier === 10) {
    boostBook = buildLowPolyBook("#312e81", goldHex, true);
    boostBook.position.set(-0.68, 1.3, 0.22);
    boostBook.rotation.set(0.24, 0.45, -0.06);
    boostBook.scale.setScalar(1.05);
    auraGroup.add(boostBook);
  }

  // Boost 5+: Tilted high-energy orbital arcs & pulsing ripple
  if (tier >= 5) {
    const arcA = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.017, 6, 28),
      makeMat(tier === 9 ? crimsonHex : tier === 8 ? frostHex : tier === 7 ? magentaHex : electricHex, {
        emissive: tier === 9 ? crimsonHex : tier === 8 ? frostHex : tier === 7 ? magentaHex : electricHex,
        emissiveIntensity: 1.35,
      })
    );
    arcA.position.y = 0.96;
    arcA.rotation.set(1.15, 0.45, 0);
    auraGroup.add(arcA);
    spinners.push({ obj: arcA, speed: 0.95, axis: "z" });

    addWave(0.76, primaryRingColor, 0.55);
  }

  // Boost 6+: Sacred-geometry / lotus halo ring behind character
  if (tier >= 6) {
    const haloColor =
      tier === 10 ? mythicGold : tier === 9 ? crimsonHex : tier === 8 ? frostHex : tier === 7 ? violetHex : amberHex;
    const haloOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.022, 6, tier === 6 ? 12 : 24),
      makeMat(haloColor, { emissive: haloColor, emissiveIntensity: 1.5, roughness: 0.15 })
    );
    haloOuter.position.set(0, 1.46, -0.34);
    auraGroup.add(haloOuter);
    spinners.push({ obj: haloOuter, speed: 0.4, axis: "z" });

    const innerGeo = tier === 6 || tier === 9 ? 6 : 8;
    const haloInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.015, 6, innerGeo),
      makeMat(tier === 10 ? cyanHex : tier === 9 ? goldHex : tier === 7 ? magentaHex : frostHex, {
        emissive: tier === 10 ? cyanHex : tier === 9 ? goldHex : tier === 7 ? magentaHex : frostHex,
        emissiveIntensity: 1.45,
        roughness: 0.15,
      })
    );
    haloInner.position.set(0, 1.46, -0.34);
    auraGroup.add(haloInner);
    spinners.push({ obj: haloInner, speed: -0.65, axis: "z" });
  }

  // Boost 7: Galactic cross-swirl ring
  if (tier === 7 || tier === 10) {
    const swirl = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.015, 6, 32),
      makeMat(tier === 10 ? violetHex : magentaHex, {
        emissive: tier === 10 ? violetHex : magentaHex,
        emissiveIntensity: 1.35,
      })
    );
    swirl.position.y = 0.92;
    swirl.rotation.set(1.28, -0.65, 0.25);
    auraGroup.add(swirl);
    spinners.push({ obj: swirl, speed: -0.8, axis: "z" });
  }

  // Boost 8+: Floating crystalline prisms around shoulders
  if (tier === 8 || tier === 10) {
    const prismPivot = new THREE.Group();
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      const prism = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, 0.22, 4),
        makeMat(tier === 10 ? cyanHex : frostHex, {
          emissive: tier === 10 ? cyanHex : frostHex,
          emissiveIntensity: 1.45,
          transparent: true,
          opacity: 0.85,
        })
      );
      prism.position.set(Math.cos(a) * 0.68, 1.34 + (i % 2) * 0.18, Math.sin(a) * 0.68);
      prism.rotation.z = Math.PI;
      prismPivot.add(prism);
    }
    auraGroup.add(prismPivot);
    spinners.push({ obj: prismPivot, speed: 0.55, axis: "y" });
  }

  // Boost 9+: Molten gold & crimson crown spikes behind head + second shockwave
  if (tier >= 9) {
    const crown = new THREE.Group();
    crown.position.set(0, 1.46, -0.34);
    const spikeCount = tier === 10 ? 12 : 8;
    for (let i = 0; i < spikeCount; i += 1) {
      const a = (i / spikeCount) * Math.PI * 2;
      const col = tier === 10 ? (i % 2 === 0 ? mythicGold : cyanHex) : i % 2 === 0 ? goldHex : crimsonHex;
      const sp = new THREE.Mesh(
        new THREE.ConeGeometry(0.036, 0.18, 4),
        makeMat(col, { emissive: col, emissiveIntensity: 1.55 })
      );
      sp.position.set(Math.cos(a) * 0.69, Math.sin(a) * 0.69, 0);
      sp.rotation.z = a - Math.PI / 2;
      crown.add(sp);
    }
    auraGroup.add(crown);
    spinners.push({ obj: crown, speed: 0.3, axis: "z" });
    addWave(0.95, tier === 10 ? violetHex : goldHex, 0.45);
  }

  // Rising low-poly sparkles/embers/stardust scaled by tier
  const particleCount = Math.min(38, 8 + tier * 3);
  for (let i = 0; i < particleCount; i += 1) {
    const color =
      tier === 10
        ? i % 3 === 0 ? mythicGold : i % 3 === 1 ? cyanHex : violetHex
        : tier === 9
        ? i % 2 === 0 ? crimsonHex : goldHex
        : tier === 8
        ? i % 2 === 0 ? frostHex : cyanHex
        : tier === 7
        ? i % 2 === 0 ? violetHex : magentaHex
        : tier === 6
        ? i % 2 === 0 ? amberHex : mythicGold
        : tier >= 3
        ? i % 2 === 0 ? goldHex : primaryRingColor
        : i % 3 === 0 ? frostHex : primaryRingColor;
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(tier >= 7 ? 0.038 : 0.03, 0),
      makeMat(color, {
        emissive: color,
        emissiveIntensity: 1.4,
        transparent: true,
        opacity: 0.9,
      })
    );
    auraGroup.add(mesh);
    particles.push({
      mesh,
      baseAngle: (i / Math.max(1, particleCount)) * Math.PI * 2,
      radius: 0.56 + (i % 4) * 0.14,
      speed: (tier >= 5 ? 0.34 : 0.24) + (i % 3) * 0.08,
      offset: i / Math.max(1, particleCount),
      height: tier >= 9 ? 2.15 : 1.95,
    });
  }

  return { auraGroup, spinners, particles, waveRings, boostBook };
}

function AvatarFallbackSVG({
  item,
  boost,
}: {
  item: AvatarCatalogItem;
  boost: number;
}) {
  const { palette, gender } = item;
  const isFemale = gender === "female";
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-slate-900/90 via-slate-950/95 to-[#060913] p-4"
      style={{
        boxShadow:
          boost > 0 ? `inset 0 0 36px ${palette.glow}33` : undefined,
      }}
    >
      <svg
        viewBox="0 0 120 148"
        className="h-full max-h-44 w-auto drop-shadow-[0_8px_18px_rgba(0,0,0,0.65)]"
        aria-hidden="true"
      >
        {/* Pedestal */}
        <ellipse
          cx="60"
          cy="132"
          rx="40"
          ry="9"
          fill="#0f172a"
          stroke={boost > 0 ? "#22d3ee" : "#334155"}
          strokeWidth={boost > 0 ? "2" : "1.5"}
        />
        {/* Boost halo */}
        {boost >= 4 && (
          <circle
            cx="60"
            cy="34"
            r="26"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2"
            opacity="0.85"
          />
        )}
        {/* Flowing A-line cloak / modest abaya */}
        <polygon
          points={isFemale ? "46,48 74,48 92,130 28,130" : "44,48 76,48 88,130 32,130"}
          fill={palette.cloak}
          stroke={palette.trim}
          strokeWidth="1.5"
        />
        <polygon
          points="56,50 64,50 66,128 54,128"
          fill={palette.cloakInner}
        />
        {/* Hijab wrap (female) */}
        {isFemale && (
          <path
            d="M40 34 C40 16, 80 16, 80 34 L82 64 L38 64 Z"
            fill={palette.hijab ?? palette.cloakInner}
          />
        )}
        {/* Faceless smooth head */}
        <ellipse cx="60" cy="34" rx="12.5" ry="14" fill={palette.head} />
      </svg>
    </div>
  );
}

export default function Avatar3DCanvas({
  avatarId,
  boost,
  lowPowerMode = false,
  paused = false,
  className = "",
}: Avatar3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PersistentSceneState | null>(null);
  const loadTokenRef = useRef(0);
  const initialBoostRef = useRef(boost);
  const initialLowPowerRef = useRef(lowPowerMode);
  const initialPausedRef = useRef(paused);

  const [webglFailed, setWebglFailed] = useState(false);
  const [loadedGlbKey, setLoadedGlbKey] = useState<string | null>(null);
  const [failedGlbKey, setFailedGlbKey] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const item = getAvatarById(avatarId);
  const glbKey = item.glbUrl ? `${item.glbUrl}#${retryNonce}` : null;
  const glbLoadFailed = Boolean(glbKey && failedGlbKey === glbKey);
  const isGlbLoading = Boolean(
    item.glbUrl &&
      glbKey &&
      loadedGlbKey !== glbKey &&
      failedGlbKey !== glbKey &&
      !hasCachedGlbInMemory(item.glbUrl)
  );

  // Effect 1: Initialize persistent WebGLRenderer, Scene, Camera, Lights & Pedestal ONCE per mounted canvas
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "default",
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const width = Math.max(120, container.clientWidth || 220);
    const height = Math.max(120, container.clientHeight || 220);
    const isMobile =
      typeof window !== "undefined" &&
      (window.innerWidth < 768 ||
        /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));

    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.5)
    );
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    const initialTier = Math.min(
      10,
      Math.max(0, Math.floor(initialBoostRef.current))
    );
    frameCameraToShowcase(camera, width, height, initialTier);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 1.0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.38);
    keyLight.position.set(2.8, 4.4, 3.8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      new THREE.Color("#22d3ee"),
      1.15
    );
    rimLight.position.set(-2.6, 2.3, -2.8);
    scene.add(rimLight);

    const coolFill = new THREE.DirectionalLight(
      new THREE.Color("#22d3ee"),
      1.35
    );
    coolFill.position.set(2.6, 1.8, -2.6);
    coolFill.visible = false;
    scene.add(coolFill);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Octagonal dark pedestal (persistent)
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.84, 0.15, 8),
      makeMat("#0f172a", { roughness: 0.45, metalness: 0.4 })
    );
    pedestal.position.y = -0.075;
    pedestal.rotation.y = Math.PI / 8;
    rootGroup.add(pedestal);

    const pedestalTopTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.73, 0.015, 5, 8),
      makeMat("#334155", {
        roughness: 0.3,
        metalness: 0.6,
      })
    );
    pedestalTopTrim.rotation.x = Math.PI / 2;
    pedestalTopTrim.rotation.z = Math.PI / 8;
    pedestalTopTrim.position.y = 0.005;
    rootGroup.add(pedestalTopTrim);

    const characterAnchor = new THREE.Group();
    rootGroup.add(characterAnchor);

    const auraAnchor = new THREE.Group();
    rootGroup.add(auraAnchor);

    let isDisposed = false;

    const st: PersistentSceneState = {
      renderer,
      scene,
      camera,
      rootGroup,
      characterAnchor,
      auraAnchor,
      rimLight,
      coolFill,
      pedestalTopTrim,
      loader: new GLTFLoader(),
      activeFloatingProps: [],
      spinners: [],
      particles: [],
      waveRings: [],
      boostBook: null,
      isRotationLocked: false,
      userYaw: 0.22,
      isDragging: false,
      lastX: 0,
      tier: initialTier,
      lowPowerMode: initialLowPowerRef.current,
      paused: initialPausedRef.current,
      isIntersecting: true,
      isDocumentHidden:
        typeof document !== "undefined" ? document.hidden : false,
      rafId: null,
      lastFrameTime: 0,
      lastSimTime: 0,
      clock: new THREE.Clock(),
      renderFrame: () => {
        if (isDisposed) return;
        st.rootGroup.rotation.y = st.isRotationLocked ? 0 : st.userYaw;
        st.renderer.render(st.scene, st.camera);
      },
      syncAnimationLoop: () => {
        if (isDisposed) return;
        const shouldRun =
          !st.lowPowerMode &&
          !st.paused &&
          st.isIntersecting &&
          !st.isDocumentHidden;
        if (shouldRun && st.rafId === null) {
          st.lastFrameTime = 0;
          st.lastSimTime = 0;
          st.rafId = requestAnimationFrame(animate);
        } else if (!shouldRun && st.rafId !== null) {
          cancelAnimationFrame(st.rafId);
          st.rafId = null;
        }
      },
    };

    const animate = (now: number) => {
      if (
        isDisposed ||
        st.lowPowerMode ||
        st.paused ||
        !st.isIntersecting ||
        st.isDocumentHidden
      ) {
        st.rafId = null;
        return;
      }

      st.rafId = requestAnimationFrame(animate);

      // Throttle to 30 FPS max to cut GPU drain while keeping smooth motion
      if (st.lastFrameTime > 0 && now - st.lastFrameTime < MIN_FRAME_INTERVAL_MS) {
        return;
      }
      const dt =
        st.lastSimTime > 0
          ? Math.min(0.08, (now - st.lastSimTime) / 1000)
          : 1 / 30;
      st.lastFrameTime = now;
      st.lastSimTime = now;

      const t = st.clock.getElapsedTime();
      if (!st.isRotationLocked && !st.isDragging) {
        st.userYaw += dt * 0.27;
      }
      st.rootGroup.rotation.y = st.isRotationLocked ? 0 : st.userYaw;

      // Subtle breathing/floating motion
      st.characterAnchor.position.y = Math.sin(t * 1.8) * 0.028;

      const stepScale = dt * 60;
      st.activeFloatingProps.forEach((prop, idx) => {
        prop.position.y += Math.sin(t * 2.4 + idx) * 0.0009 * stepScale;
        prop.rotation.y += 0.008 * stepScale;
      });

      for (const s of st.spinners) {
        const delta = s.speed * 0.014 * stepScale;
        if (s.axis === "y" || s.obj instanceof THREE.Group) {
          s.obj.rotation.y += delta;
        } else if (s.axis === "x") {
          s.obj.rotation.x += delta;
        } else {
          s.obj.rotation.z += delta;
        }
      }

      if (st.boostBook) {
        st.boostBook.position.y = 1.28 + Math.sin(t * 2.1) * 0.06;
        st.boostBook.rotation.y = 0.45 + Math.sin(t * 1.3) * 0.18;
      }

      for (const w of st.waveRings) {
        const cycle = (t * 0.45) % 1;
        const scale = 1 + cycle * 0.6;
        w.scale.set(scale, scale, 1);
        const mat = w.material as THREE.MeshStandardMaterial;
        mat.opacity = (1 - cycle) * 0.6;
      }

      for (const p of st.particles) {
        const progress = (t * p.speed + p.offset) % 1;
        const angle = p.baseAngle + t * 0.35;
        p.mesh.position.set(
          Math.cos(angle) * p.radius,
          0.12 + progress * (p.height ?? 1.85),
          Math.sin(angle) * p.radius
        );
        p.mesh.rotation.y += 0.04 * stepScale;
        const s = Math.sin(progress * Math.PI);
        p.mesh.scale.setScalar(Math.max(0.01, s));
      }

      st.renderer.render(st.scene, st.camera);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (st.isRotationLocked) return;
      st.isDragging = true;
      st.lastX = e.clientX;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture issues on synthetic events
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!st.isDragging || st.isRotationLocked) return;
      const dx = e.clientX - st.lastX;
      st.lastX = e.clientX;
      st.userYaw += dx * 0.011;
      if (st.lowPowerMode || st.paused || st.rafId === null) {
        st.renderFrame();
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      st.isDragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    };

    renderer.domElement.style.touchAction = "pan-y";
    renderer.domElement.style.cursor = "grab";
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);

    const onVisibilityChange = () => {
      st.isDocumentHidden = document.hidden;
      st.syncAnimationLoop();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(120, Math.floor(entry.contentRect.width));
        const nh = Math.max(120, Math.floor(entry.contentRect.height));
        frameCameraToShowcase(st.camera, nw, nh, st.tier);
        st.renderer.setSize(nw, nh);
        st.renderFrame();
      }
    });
    resizeObserver.observe(container);

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (entry) {
            st.isIntersecting = entry.isIntersecting;
            st.syncAnimationLoop();
          }
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(container);
    }

    sceneRef.current = st;
    st.renderFrame();
    st.syncAnimationLoop();

    return () => {
      isDisposed = true;
      loadTokenRef.current += 1;
      if (st.rafId !== null) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);

      disposeObject3D(scene);
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        // Ignore if context already lost
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, []);

  // Effect 2: Swap ONLY the Boost Aura (0ms, NEVER reloads .glb or recreates WebGLRenderer)
  useEffect(() => {
    const st = sceneRef.current;
    const container = containerRef.current;
    if (!st || !container) return;

    const tier = Math.min(10, Math.max(0, Math.floor(boost)));
    st.tier = tier;

    while (st.auraAnchor.children.length > 0) {
      const child = st.auraAnchor.children[0];
      st.auraAnchor.remove(child);
      disposeObject3D(child);
    }

    const { auraGroup, spinners, particles, waveRings, boostBook } =
      buildBoostAura(boost, item.palette.glow);
    st.auraAnchor.add(auraGroup);
    st.spinners = spinners;
    st.particles = particles;
    st.waveRings = waveRings;
    st.boostBook = boostBook;

    const rimIntensity =
      tier >= 9 ? 2.4 : tier >= 6 ? 2.0 : tier >= 3 ? 1.65 : 1.15;
    const rimColor =
      tier === 10
        ? "#fde047"
        : tier === 9
        ? "#f43f5e"
        : tier === 8
        ? "#e0f2fe"
        : tier === 7
        ? "#c084fc"
        : tier >= 3
        ? "#fbbf24"
        : item.palette.glow;
    st.rimLight.color.set(rimColor);
    st.rimLight.intensity = rimIntensity;
    st.coolFill.visible = tier >= 10;

    const trimMat = st.pedestalTopTrim.material;
    if (trimMat instanceof THREE.MeshStandardMaterial) {
      if (boost > 0) {
        trimMat.color.set("#22d3ee");
        trimMat.emissive.set("#22d3ee");
        trimMat.emissiveIntensity = 0.65;
      } else {
        trimMat.color.set("#334155");
        trimMat.emissive.set("#000000");
        trimMat.emissiveIntensity = 0;
      }
      trimMat.needsUpdate = true;
    }

    frameCameraToShowcase(
      st.camera,
      container.clientWidth || 220,
      container.clientHeight || 220,
      tier
    );
    st.renderFrame();
  }, [boost, item.palette.glow]);

  // Effect 3: Swap ONLY the character mesh using cached GLB fetch + parse (NEVER recreates WebGLRenderer or aura)
  useEffect(() => {
    const st = sceneRef.current;
    const container = containerRef.current;
    if (!st || !container) return;

    const myToken = (loadTokenRef.current += 1);
    const locked = Boolean(item.lockRotation);
    st.isRotationLocked = locked;
    if (locked) {
      st.userYaw = 0;
      st.isDragging = false;
      st.rootGroup.rotation.y = 0;
    }
    st.renderer.domElement.style.cursor = locked ? "default" : "grab";

    const replaceCharacterMesh = (
      newObj: THREE.Object3D,
      floatingProps: THREE.Object3D[]
    ) => {
      while (st.characterAnchor.children.length > 0) {
        const child = st.characterAnchor.children[0];
        st.characterAnchor.remove(child);
        disposeObject3D(child);
      }
      st.characterAnchor.add(newObj);
      st.activeFloatingProps = floatingProps;
      frameCameraToShowcase(
        st.camera,
        container.clientWidth || 220,
        container.clientHeight || 220,
        st.tier
      );
      st.renderFrame();
    };

    const showProceduralFallback = () => {
      const { characterGroup, floatingProps } = buildCharacterMesh(item);
      normalizeCharacterToPedestal(characterGroup);
      replaceCharacterMesh(characterGroup, floatingProps);
    };

    if (!item.glbUrl) {
      showProceduralFallback();
      return;
    }

    const urlToLoad = item.glbUrl;
    const keyToRecord = glbKey;

    fetchGlbBuffer(urlToLoad)
      .then((buffer) => {
        if (loadTokenRef.current !== myToken || !sceneRef.current) return;
        st.loader.parse(
          buffer.slice(0),
          "",
          (gltf) => {
            if (loadTokenRef.current !== myToken || !sceneRef.current) {
              disposeObject3D(gltf.scene);
              return;
            }
            normalizeCharacterToPedestal(gltf.scene);

            gltf.scene.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                const mats = Array.isArray(child.material)
                  ? child.material
                  : [child.material];
                for (const mat of mats) {
                  if (
                    mat instanceof THREE.MeshStandardMaterial &&
                    !mat.normalMap &&
                    !mat.map
                  ) {
                    mat.flatShading = true;
                    mat.needsUpdate = true;
                  }
                }
              }
            });

            replaceCharacterMesh(gltf.scene, []);
            if (keyToRecord) setLoadedGlbKey(keyToRecord);
          },
          (err) => {
            console.error("[Avatar3DCanvas] Failed to parse GLB:", urlToLoad, err);
            if (loadTokenRef.current === myToken && sceneRef.current) {
              showProceduralFallback();
              if (keyToRecord) setFailedGlbKey(keyToRecord);
            }
          }
        );
      })
      .catch((err) => {
        console.error("[Avatar3DCanvas] Failed to load GLB:", urlToLoad, err);
        if (loadTokenRef.current === myToken && sceneRef.current) {
          showProceduralFallback();
          if (keyToRecord) setFailedGlbKey(keyToRecord);
        }
      });
  }, [item, retryNonce, glbKey]);

  // Effect 4: Pause / LowPower sync without recreating renderer
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    st.lowPowerMode = lowPowerMode;
    st.paused = paused;
    st.syncAnimationLoop();
    if (!paused) {
      st.renderFrame();
    }
  }, [lowPowerMode, paused]);

  if (webglFailed) {
    return (
      <div className={className}>
        <AvatarFallbackSVG item={item} boost={boost} />
      </div>
    );
  }

  return (
    <div className={`relative h-full w-full select-none overflow-hidden ${className}`}>
      <div ref={containerRef} className="h-full w-full" />
      {isGlbLoading && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/30 backdrop-blur-[1px]"
          aria-live="polite"
        >
          <span className="h-6 w-6 animate-spin rounded-full border-2 border-sky-400/30 border-t-sky-300" />
        </div>
      )}
      {glbLoadFailed && item.glbUrl && (
        <button
          type="button"
          onClick={() => setRetryNonce((n) => n + 1)}
          className="absolute bottom-2 right-2 rounded-lg border border-amber-400/50 bg-slate-950/90 px-2.5 py-1 text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/20"
        >
          Retry 3D
        </button>
      )}
    </div>
  );
}
