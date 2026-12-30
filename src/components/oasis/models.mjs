import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
export async function parse(buf) {
  return (await new GLTFLoader().parseAsync(buf, '')).scene
}
export function demon(index = 0, flap = 0) {
  const g = new T.Group()
  function add(geo, col, x, y, z, rot = 0) {
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col }))
    m.position.set(x, y, z)
    m.rotation.z = rot
    g.add(m)
    return m
  }
  const ball = (color, x, y, z, w, h, d, r = 0) =>
    add(new T.SphereGeometry(1, 24, 16), color, x, y, z, r).scale.set(w, h, d)
  const tube = (a, b, c, rad, col) => {
    let line = new T.QuadraticBezierCurve3(
      ...[a, b, c].map((v) => new T.Vector3(...v)),
    )
    let geom = new T.TubeGeometry(line, 14, rad, 10, false),
      p = geom.attributes.position
    for (let i = 0; i < p.count; i++) {
      let t = Math.floor(i / 11) / 14,
        v = line.getPointAt(t),
        u = new T.Vector3()
          .fromBufferAttribute(p, i)
          .sub(v)
          .multiplyScalar(Math.pow(1 - t, 0.7))
          .add(v)
      p.setXYZ(i, u.x, u.y, u.z)
    }
    geom.computeVertexNormals()
    add(geom, col, 0, 0, 0)
  }
  const [body, light, accent, eye] = [
    ['#482971', '#8753bc', '#f67556', '#ffcb54'],
    ['#3e416f', '#6c6ac6', '#6cdfee', '#aefff2'],
    ['#6d2649', '#ae4476', '#ff9149', '#ffed8d'],
  ][index % 3]
  ball(body, 0, 0.55, 0, 0.43, 0.5, 0.39)
  ball(light, 0, 0.55, 0.09, 0.42, 0.45, 0.36)
  ball(body, 0, 1.1, 0, 0.64, 0.56, 0.53)
  ball(light, 0, 1.17, -0.015, 0.657, 0.54, 0.53)
  ball('#281b48', 0, 1.04, 0.168, 0.58, 0.417, 0.42)
  for (const s of [-1, 1]) {
    ball(body, s * 0.29, 0.15, 0.08, 0.18, 0.155, 0.245)
    ball(body, s * 0.45, 0.54, 0.21, 0.16, 0.21, 0.155, s * 0.29)
    ball('#2f214b', s * 0.49, 0.42, 0.255, 0.175, 0.155, 0.16)
    tube(
      [s * 0.36, 1.48, 0],
      [s * 0.74, 1.55, 0],
      [s * 0.67, 2.03, 0.04],
      0.204,
      body,
    )
    tube(
      [s * 0.545, 1.625, 0],
      [s * 0.72, 1.74, 0.014],
      [s * 0.67, 2.03, 0.04],
      0.126,
      accent,
    )
    tube(
      [s * 0.45, 1.22, 0],
      [s * 0.66, 1.15, 0],
      [s * 0.91, 1.4, -0.08],
      0.15,
      light,
    )
    ball(eye, s * 0.24, 1.09, 0.55, 0.15, 0.074, 0.044, s * 0.47)
    ball('#fffcd5', s * 0.222, 1.09, 0.576, 0.104, 0.052, 0.026, s * 0.47)
    add(
      new T.ConeGeometry(0.052, 0.133, 9),
      '#fff2e7',
      s * 0.119,
      0.836,
      0.541,
      Math.PI,
    )
    const wing = new T.Shape()
    wing.moveTo(0, 0)
    wing.quadraticCurveTo(0.44, 0.67, 0.78, 0.48)
    wing.quadraticCurveTo(0.65, 0.32, 0.88, -0.07)
    wing.quadraticCurveTo(0.52, 0.11, 0.56, -0.22)
    wing.quadraticCurveTo(0.28, -0.07, 0.24, -0.32)
    wing.lineTo(0, 0)
    for (let i = 0; i < 2; i++) {
      let w = add(
        new T.ExtrudeGeometry(wing, {
          depth: 0.04,
          bevelSize: 0.025,
          bevelThickness: 0.015,
          bevelSegments: 2,
        }),
        i ? light : body,
        s * (0.35 + i * 0.016),
        0.75,
        -0.2 + i * 0.04,
        s * flap,
      )
      w.scale.set(s * (1 - 0.1 * i), 1 - 0.18 * i, 1)
    }
  }
  add(new T.OctahedronGeometry(0.115), accent, 0, 1.48, 0.409).scale.x = 0.68
  return g
}
// Normalize the original GLB geometry, retaining vertex and material colours.
export function mesh(obj) {
  obj.updateMatrixWorld(true)
  let b = new T.Box3().setFromObject(obj),
    scale = 1 / (b.max.y - b.min.y),
    c = b.getCenter(new T.Vector3())
  // Roster rigs index the original vertex order. Allocate exactly once.
  let vertices = 0, indices = 0
  obj.traverse(o => {
    if (!o.isMesh) return
    const count = o.geometry.attributes.position.count
    vertices += count
    indices += o.geometry.index?.count ?? count
  })
  let cursor = 0, index = 0
  const tint = new T.Color()
  let pos = new Float32Array(vertices * 9),
    tri = new Uint32Array(indices),
    v = new T.Vector3(),
    normal = new T.Vector3(),
    color = new T.Color()
  obj.traverse((o) => {
    if (!o.isMesh) return
    let { position: p, normal: n, color: k } = o.geometry.attributes,
      id = o.geometry.index,
      offset = cursor / 9
    // Bake the embedded base-color map into the existing CPU pose cache.
    // Only the textured primitives need a temporary, bounded pixel buffer.
    const image = o.material.map?.image, uv = o.geometry.attributes.uv
    let pixels, width, height
    if (image && uv) {
      const scale = Math.min(1, 1024 / Math.max(image.width, image.height))
      width = Math.max(1, Math.round(image.width * scale))
      height = Math.max(1, Math.round(image.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0, width, height)
      pixels = ctx.getImageData(0, 0, width, height).data
      canvas.width = canvas.height = 0
    }
    let mat = new T.Matrix3().getNormalMatrix(o.matrixWorld)
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld)
      if (n) normal.fromBufferAttribute(n, j).applyNormalMatrix(mat)
      color.copy(o.material.color)
      if (k) color.multiply(tint.fromBufferAttribute(k, j))
      color.convertLinearToSRGB()
      if (pixels) {
        const u = uv.getX(j), v = uv.getY(j)
        const at = 4 * (Math.floor((v - Math.floor(v)) * height) * width +
          Math.floor((u - Math.floor(u)) * width))
        color.r *= pixels[at] / 255
        color.g *= pixels[at + 1] / 255
        color.b *= pixels[at + 2] / 255
      }
      pos[cursor++] = (v.x - c.x) * scale
      pos[cursor++] = (v.y - b.min.y) * scale
      pos[cursor++] = (v.z - c.z) * scale
      pos[cursor++] = normal.x
      pos[cursor++] = normal.y
      pos[cursor++] = normal.z
      pos[cursor++] = color.r * 255
      pos[cursor++] = color.g * 255
      pos[cursor++] = color.b * 255
    }
    for (let j = 0; j < (id ? id.count : p.count); j++)
      tri[index++] = (offset + (id ? id.getX(j) : j)) * 6
  })
  return { p: pos, t: tri }
}
export { render } from './raster.mjs'
