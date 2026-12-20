"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getAvatarById, type AvatarCatalogItem } from "@/lib/avatars";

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
  className?: string;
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

function buildBoostAura(
  boost: number,
  glowColor: string
): {
  auraGroup: THREE.Group;
  spinners: Array<{ obj: THREE.Object3D; speed: number }>;
  particles: Array<{ mesh: THREE.Mesh; baseAngle: number; radius: number; speed: number; offset: number }>;
  waveRings: THREE.Mesh[];
  boostBook: THREE.Object3D | null;
} {
  const auraGroup = new THREE.Group();
  const spinners: Array<{ obj: THREE.Object3D; speed: number }> = [];
  const particles: Array<{
    mesh: THREE.Mesh;
    baseAngle: number;
    radius: number;
    speed: number;
    offset: number;
  }> = [];
  const waveRings: THREE.Mesh[] = [];
  let boostBook: THREE.Object3D | null = null;

  const cyanHex = "#22d3ee";
  const goldHex = "#fbbf24";
  const indigoHex = "#818cf8";

  // Boost 1+: glowing cyan pedestal energy ring + rising sparkles
  if (boost >= 1) {
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.025, 6, 24),
      makeMat(cyanHex, {
        emissive: cyanHex,
        emissiveIntensity: 1.3,
        roughness: 0.2,
      })
    );
    ring1.rotation.x = Math.PI / 2;
    ring1.position.y = 0.02;
    auraGroup.add(ring1);
    spinners.push({ obj: ring1, speed: 0.45 });
  }

  // Boost 2+: dual counter-rotating ring + orbiting low-poly crystal shards
  if (boost >= 2) {
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.018, 6, 12),
      makeMat(boost >= 3 ? goldHex : "#7dd3fc", {
        emissive: boost >= 3 ? goldHex : cyanHex,
        emissiveIntensity: 1.15,
        roughness: 0.25,
      })
    );
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.14;
    auraGroup.add(ring2);
    spinners.push({ obj: ring2, speed: -0.65 });

    const shardPivot = new THREE.Group();
    const shardCount = boost >= 4 ? 6 : 4;
    for (let i = 0; i < shardCount; i += 1) {
      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.068, 0),
        makeMat(i % 2 === 0 ? goldHex : cyanHex, {
          emissive: i % 2 === 0 ? (boost >= 3 ? goldHex : cyanHex) : glowColor,
          emissiveIntensity: 1.25,
          roughness: 0.15,
        })
      );
      const angle = (i / shardCount) * Math.PI * 2;
      shard.position.set(Math.cos(angle) * 0.92, 0.52 + (i % 2) * 0.25, Math.sin(angle) * 0.92);
      shard.scale.set(0.7, 1.45, 0.7);
      shardPivot.add(shard);
    }
    auraGroup.add(shardPivot);
    spinners.push({ obj: shardPivot, speed: 0.55 });
  }

  // Boost 3+: golden-indigo floating luminous open low-poly book
  if (boost >= 3) {
    const auraRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.022, 6, 16),
      makeMat(indigoHex, {
        emissive: indigoHex,
        emissiveIntensity: 1.1,
        roughness: 0.2,
      })
    );
    auraRing.rotation.x = Math.PI / 2.2;
    auraRing.position.y = 0.9;
    auraGroup.add(auraRing);
    spinners.push({ obj: auraRing, speed: 0.35 });

    boostBook = buildLowPolyBook("#312e81", goldHex, true);
    boostBook.position.set(-0.62, 1.28, 0.22);
    boostBook.rotation.set(0.24, 0.45, -0.06);
    boostBook.scale.setScalar(1.1);
    auraGroup.add(boostBook);
  }

  // Boost 4+: multi-ring celestial gold/cyan halo behind the head + pulsing waves
  if (boost >= 4) {
    const haloOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.022, 6, 20),
      makeMat(goldHex, {
        emissive: goldHex,
        emissiveIntensity: 1.5,
        roughness: 0.15,
      })
    );
    haloOuter.position.set(0, 1.38, -0.34);
    auraGroup.add(haloOuter);
    spinners.push({ obj: haloOuter, speed: 0.35 });

    const haloInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.41, 0.015, 6, 8),
      makeMat(cyanHex, {
        emissive: cyanHex,
        emissiveIntensity: 1.4,
        roughness: 0.15,
      })
    );
    haloInner.position.set(0, 1.38, -0.34);
    auraGroup.add(haloInner);
    spinners.push({ obj: haloInner, speed: -0.55 });

    const wave1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.016, 6, 24),
      makeMat(goldHex, {
        emissive: goldHex,
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.55,
      })
    );
    wave1.rotation.x = Math.PI / 2;
    wave1.position.y = 0.01;
    auraGroup.add(wave1);
    waveRings.push(wave1);
  }

  // Rising low-poly sparkles scaled strictly by boost level
  const particleCount =
    boost >= 4 ? 26 : boost === 3 ? 18 : boost === 2 ? 14 : boost === 1 ? 10 : 0;
  for (let i = 0; i < particleCount; i += 1) {
    const color =
      boost >= 3 ? (i % 2 === 0 ? goldHex : cyanHex) : i % 3 === 0 ? "#e0f2fe" : cyanHex;
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(boost >= 3 ? 0.036 : 0.03, 0),
      makeMat(color, {
        emissive: color,
        emissiveIntensity: 1.35,
        transparent: true,
        opacity: 0.9,
      })
    );
    auraGroup.add(mesh);
    particles.push({
      mesh,
      baseAngle: (i / Math.max(1, particleCount)) * Math.PI * 2,
      radius: 0.55 + (i % 4) * 0.13,
      speed: 0.25 + (i % 3) * 0.08,
      offset: i / Math.max(1, particleCount),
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
  className = "",
}: Avatar3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const item = getAvatarById(avatarId);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: lowPowerMode ? "low-power" : "default",
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const width = Math.max(120, container.clientWidth || 220);
    const height = Math.max(120, container.clientHeight || 220);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    camera.position.set(0, 1.22, 3.75);
    camera.lookAt(0, 0.86, 0);

    // Studio three-point lighting
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(2.8, 4.2, 3.5);
    scene.add(keyLight);

    const rimIntensity = boost >= 4 ? 2.1 : boost >= 2 ? 1.55 : 1.1;
    const rimLight = new THREE.DirectionalLight(
      new THREE.Color(boost >= 3 ? "#fbbf24" : item.palette.glow),
      rimIntensity
    );
    rimLight.position.set(-2.6, 2.2, -2.8);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Octagonal dark pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.84, 0.15, 8),
      makeMat("#0f172a", { roughness: 0.45, metalness: 0.4 })
    );
    pedestal.position.y = -0.075;
    pedestal.rotation.y = Math.PI / 8;
    rootGroup.add(pedestal);

    const pedestalTopTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.73, 0.015, 5, 8),
      makeMat(boost > 0 ? "#22d3ee" : "#334155", {
        emissive: boost > 0 ? "#22d3ee" : undefined,
        emissiveIntensity: boost > 0 ? 0.65 : 0,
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

    const { characterGroup, floatingProps } = buildCharacterMesh(item);
    characterAnchor.add(characterGroup);
    let activeFloatingProps: THREE.Object3D[] = floatingProps;

    const { auraGroup, spinners, particles, waveRings, boostBook } =
      buildBoostAura(boost, item.palette.glow);
    rootGroup.add(auraGroup);

    // Interactive drag-to-rotate
    let userYaw = 0.22;
    let isDragging = false;
    let lastX = 0;
    let isDisposed = false;

    const renderFrame = () => {
      rootGroup.rotation.y = userYaw;
      renderer.render(scene, camera);
    };

    // Load external .glb model if provided (falls back seamlessly to procedural mesh while loading or on error)
    if (item.glbUrl) {
      const loader = new GLTFLoader();
      loader.load(
        item.glbUrl,
        (gltf) => {
          if (isDisposed) {
            disposeObject3D(gltf.scene);
            return;
          }
          const rawBox = new THREE.Box3().setFromObject(gltf.scene);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const scale = 1.68 / Math.max(rawSize.y, 0.001);
          gltf.scene.scale.setScalar(scale);
          gltf.scene.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(gltf.scene);
          const center = scaledBox.getCenter(new THREE.Vector3());
          gltf.scene.position.set(-center.x, -scaledBox.min.y + 0.008, -center.z);

          gltf.scene.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              const mats = Array.isArray(child.material)
                ? child.material
                : [child.material];
              for (const mat of mats) {
                if (mat instanceof THREE.MeshStandardMaterial && !mat.normalMap) {
                  mat.flatShading = true;
                  mat.needsUpdate = true;
                }
              }
            }
          });

          characterAnchor.remove(characterGroup);
          disposeObject3D(characterGroup);
          activeFloatingProps = [];
          characterAnchor.add(gltf.scene);
          renderFrame();
        },
        undefined,
        () => {
          // Keep procedural fallback silently if .glb fails to load
        }
      );
    }

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastX = e.clientX;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture issues on synthetic events
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      userYaw += dx * 0.011;
      if (lowPowerMode) {
        renderFrame();
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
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

    // Initial frame
    renderFrame();

    let rafId: number | null = null;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (document.visibilityState === "hidden") return;

      const t = clock.getElapsedTime();
      if (!isDragging) {
        userYaw += 0.0045;
      }
      rootGroup.rotation.y = userYaw;

      // Subtle breathing/floating motion
      characterAnchor.position.y = Math.sin(t * 1.8) * 0.028;

      activeFloatingProps.forEach((prop, idx) => {
        prop.position.y += Math.sin(t * 2.4 + idx) * 0.0009;
        prop.rotation.y += 0.008;
      });

      for (const s of spinners) {
        s.obj.rotation.z += s.speed * 0.014;
        if (s.obj instanceof THREE.Group) {
          s.obj.rotation.z = 0;
          s.obj.rotation.y += s.speed * 0.014;
        }
      }

      if (boostBook) {
        boostBook.position.y = 1.28 + Math.sin(t * 2.1) * 0.06;
        boostBook.rotation.y = 0.45 + Math.sin(t * 1.3) * 0.18;
      }

      for (const w of waveRings) {
        const cycle = (t * 0.45) % 1;
        const scale = 1 + cycle * 0.6;
        w.scale.set(scale, scale, 1);
        const mat = w.material as THREE.MeshStandardMaterial;
        mat.opacity = (1 - cycle) * 0.6;
      }

      for (const p of particles) {
        const progress = (t * p.speed + p.offset) % 1;
        const angle = p.baseAngle + t * 0.35;
        p.mesh.position.set(
          Math.cos(angle) * p.radius,
          0.12 + progress * 1.85,
          Math.sin(angle) * p.radius
        );
        p.mesh.rotation.y += 0.04;
        const s = Math.sin(progress * Math.PI);
        p.mesh.scale.setScalar(Math.max(0.01, s));
      }

      renderer.render(scene, camera);
    };

    if (!lowPowerMode) {
      rafId = requestAnimationFrame(animate);
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(120, Math.floor(entry.contentRect.width));
        const nh = Math.max(120, Math.floor(entry.contentRect.height));
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        if (lowPowerMode) {
          renderFrame();
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);

      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [item, boost, lowPowerMode]);

  if (webglFailed) {
    return (
      <div className={className}>
        <AvatarFallbackSVG item={item} boost={boost} />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full select-none overflow-hidden ${className}`}
    />
  );
}
