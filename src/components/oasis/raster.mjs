// CPU z-buffer allows the same 3D models to run on mobile WebViews without WebGL.
// Poses are rasterized on demand and cached by the scene.
export function render({ p, t, groups, move }, angle, lean = 0, height = 400, pose = 0) {
  let w = Math.ceil(height * 1.65),
    h = Math.ceil(height * 1.1),
    rgb = new Uint8ClampedArray(w * h * 4),
    depth = new Float32Array(w * h).fill(-99)
  let q = new Float32Array((p.length * 2) / 3),
    a = Math.cos(angle),
    s = Math.sin(angle)
  const push = pose / 10
  const blade = move === 'lion' || move === 'sun'
  const staff = move === 'arcane' || move === 'moon'
  const tilt = blade ? 0.28 + 1.22 * push : staff ? -0.36 * push : -0.68 * push
  const ct = Math.cos(tilt), st = Math.sin(tilt)
  const weight = v => Math.max(0, Math.min(1, v))
  for (let i = 0, j = 0; i < p.length; i += 9, j += 6) {
    let x = p[i],
      y = p[i + 1],
      z = p[i + 2],
      nx = p[i + 3],
      ny = p[i + 4],
      nz = p[i + 5]
    const group = groups?.[i / 9]
    if (move === 'arrow') {
      // Mirror the archer for the right-hand platform. Extend the bow arm,
      // turn the bow around its grip and draw the opposite hand to the cheek.
      const amount = weight(0.18 + push)
      if (group === 1) {
        const offset = x - 0.18
        x = 0.18 + offset * ct
        z -= offset * st
      }
      if (group && group <= 3) {
        const f = amount * (group === 3 ? weight((0.72 - y) / 0.2) : 1)
        x += 0.11 * f
        z += 0.17 * f
        y += 0.045 * f
      } else if (group >= 4) {
        const f = amount * (group === 5 ? weight((0.73 - y) / 0.24) : 1)
        x += 0.22 * f
        y += 0.19 * f
        z += 0.09 * f
      }
      x = -x
      nx = -nx
    } else if (group && (blade || staff)) {
      // Rotate the actual merged weapon around the original grip, keeping
      // every vertex of its metal, trim and crystal together.
      const gx = move === 'lion' ? -0.246 : move === 'sun' ? -0.19 : move === 'arcane' ? -0.24 : 0.215
      const gy = move === 'lion' ? 0.52 : move === 'sun' ? 0.46 : move === 'arcane' ? 0.68 : 0.65
      const gz = move === 'lion' ? 0.12 : move === 'sun' ? 0.14 : move === 'arcane' ? 0.2 : 0.08
      const dy = y - gy, dz = z - gz
      y = gy + dy * ct + dz * st + push * (blade ? 0.055 : 0.022)
      z = gz - dy * st + dz * ct + push * (blade ? 0.102 : 0.085)
      x = gx + (x - gx) * (blade ? 1 - push * 0.45 : 1)
      const oldNy = ny
      ny = ny * ct + nz * st
      nz = nz * ct - oldNy * st
    } else if (move === 'falcon' && group && pose > 0) {
      // The bird leaves the gauntlet; its airborne pose is drawn in world space.
      q[j] = q[j + 1] = NaN
      continue
    } else if (pose) {
      const side = move === 'moon' ? x : -x
      const arm = weight((side - 0.075) / 0.105) *
          weight((y - 0.34) / 0.105) * weight((0.84 - y) / 0.16)
      const stride = blade ? weight((0.48 - y) / 0.32) * Math.tanh(x * 14) : 0
      z += (staff ? 0.085 : 0.108) * push * arm + 0.122 * push * stride
      y += (staff ? 0.022 : 0.055) * push * arm + 0.037 * Math.abs(push) * Math.max(stride, 0)
    }
    let bend = lean * Math.max(0, y - 0.26),
      u = angle + lean * y * 0.82,
      C = lean ? Math.cos(u) : a,
      S = lean ? Math.sin(u) : s
    let Z = z * C - x * S,
      X = x * C + z * S + bend
    q[j] = w * 0.5 + X * height
    q[j + 1] = h - height * (0.04 + y * (1 - lean * lean * 0.47) - Z * 0.075)
    q[j + 2] = Z + 0.075 * y
    const fx = nx * C + nz * S,
      fz = nz * C - nx * S
    let key = Math.max(0, fx * 0.5 + ny * 0.68 + fz * 0.55),
      rim = Math.max(0, ny * 0.48 - fx * 0.76 - fz * 0.42) ** 3
    let shade = 0.74 + key * 0.47
    q[j + 3] = p[i + 6] * shade + rim * 65 + 3
    q[j + 4] = p[i + 7] * shade + rim * 44 + 2
    q[j + 5] = p[i + 8] * (0.86 + key * 0.32) + rim * 30 + 6
  }
  for (let i = 0; i < t.length; i += 3) {
    let A = t[i],
      B = t[i + 1],
      D = t[i + 2],
      x = q[A],
      y = q[A + 1],
      bx = q[B] - x,
      by = q[B + 1] - y,
      dx = q[D] - x,
      dy = q[D + 1] - y
    let den = bx * dy - by * dx
    if (!Number.isFinite(den) || Math.abs(den) < 1e-6) continue
    let x0 = Math.max(0, Math.ceil(x + Math.min(0, bx, dx))),
      x1 = Math.min(w - 1, Math.floor(x + Math.max(0, bx, dx)))
    let y0 = Math.max(0, Math.ceil(y + Math.min(0, by, dy))),
      y1 = Math.min(h - 1, Math.floor(y + Math.max(0, by, dy)))
    for (let iy = y0; iy <= y1; iy++)
      for (let ix = x0; ix <= x1; ix++) {
        let b = ((ix - x) * dy - (iy - y) * dx) / den,
          d = ((iy - y) * bx - (ix - x) * by) / den,
          a = 1 - b - d
        if (b < -0.0001 || d < -0.0001 || a < -0.0001) continue
        let z = a * q[A + 2] + b * q[B + 2] + d * q[D + 2],
          k = iy * w + ix
        if (depth[k] > z) continue
        depth[k] = z
        k *= 4
        for (let f = 0; f < 3; f++)
          rgb[k + f] = a * q[A + 3 + f] + b * q[B + 3 + f] + d * q[D + 3 + f]
        rgb[k + 3] = 255
      }
  }
  return { w, h, rgb }
}

export function renderActor(model, pose, melee) {
  const front = pose === 20
  const ranged = model.move && !melee
  const angle = ranged ? -0.65 - 0.014 * pose : front ? -0.22 : -0.75 - 0.045 * pose
  const lean = ranged ? -pose * 0.007 : front ? 0 : -pose * 0.028
  return render(model, angle, lean, 304, front ? 0 : pose)
}
