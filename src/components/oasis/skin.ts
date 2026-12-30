import { avatarPoster } from "@/lib/avatars";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { AvatarCatalogItem } from "@/lib/avatars";
import { fetchGlbBuffer } from "@/lib/glb-cache";

// A separate transparent pass keeps the showcase camera and its WebGL context untouched.
export async function renderSkin(item: AvatarCatalogItem, signal: AbortSignal) {
  const portrait = document.createElement("canvas");
  portrait.width = 510;
  portrait.height = 340;
  const ctx = portrait.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  try {
    if (!item.glbUrl?.startsWith("/models/")) throw Error("No local mesh");
    const bytes = await fetchGlbBuffer(item.glbUrl, signal);
    const {scene: model} = await new GLTFLoader().parseAsync(bytes, "");
    let renderer: THREE.WebGLRenderer | undefined;
    try {
      signal.throwIfAborted();
      renderer = new THREE.WebGLRenderer({alpha:true, antialias:true});
      renderer.setSize(510, 340);
      const scene = new THREE.Scene();
      const light = new THREE.DirectionalLight(0xffffff, 1.38);
      light.position.set(2.8, 4.4, 3.8);
      const rim = new THREE.DirectionalLight(0x22d3ee, 1.15);
      rim.position.set(-2.6, 2.3, -2.8);
      scene.add(model, light, rim, new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 1));
      if (!item.lockRotation) model.rotation.y = -0.55;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const scale = Math.min(1 / size.y, 1.55 / size.x);
      const center = bounds.getCenter(new THREE.Vector3());
      model.scale.multiplyScalar(scale);
      model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z).multiplyScalar(scale));
      const camera = new THREE.OrthographicCamera(-0.825, 0.825, 1.06, -0.04, 0.01, 20);
      camera.position.z = 5;
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, 0, 0);
    } finally {
      model.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry.dispose();
        for (const mat of [node.material].flat()) {
          for (const value of Object.values(mat)) if (value instanceof THREE.Texture) {
            if (typeof ImageBitmap !== "undefined" && value.image instanceof ImageBitmap) value.image.close();
            value.dispose();
          }
          mat.dispose();
        }
      });
      renderer?.dispose();
      renderer?.forceContextLoss();
    }
  } catch {
    signal.throwIfAborted();
    const image = new Image();
    image.src = avatarPoster(item.id);
    await image.decode();
    ctx.drawImage(image, 90, 0, 330, 330);
  }
  return portrait;
}