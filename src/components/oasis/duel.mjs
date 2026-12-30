import { bindParts, combatStyle, attackPhase } from './combat.mjs'
import { autoQuality } from './quality.mjs'
import { battleFrame } from './visual-state.mjs'
import { parse, mesh, demon } from './models.mjs'
import { render, renderActor } from './raster.mjs'
export { battleFrame, roster, bases } from './visual-state.mjs'
const pi = Math.PI,
  sin = Math.sin,
  cos = Math.cos,
  clamp = (x) => Math.max(0, Math.min(1, x))
const create = (w, h) =>
  Object.assign(document.createElement('canvas'), { width: w, height: h })
// A byte buffer is an immutable cache key. Weak keys cannot retain evicted GLBs.
const decoded = new WeakMap()
export function decodeGLB(bytes, id) {
  const hit = decoded.get(bytes)
  if (hit?.id === id) return hit.promise
  const promise = decode(bytes, id).catch(error => {
    decoded.delete(bytes)
    throw error
  })
  decoded.set(bytes, { id, promise })
  return promise
}
async function decode(bytes, id) {
  const scene = await parse(bytes)
  try {
    return bindParts(mesh(scene), id)
  } finally {
    scene.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        o.material.map?.image?.close?.()
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
  }
}
export function painter(
  ctx,
  { surface = create, getModel, onMissing = () => {}, customPortrait } = {},
) {
  let blurScale = 1
  const poses = new Map()
  const keyOf = (id, pose) => id + '/' + pose
  function store(key, { w, h, rgb }) {
    if (poses.has(key)) return poses.get(key)
    const el = surface(w, h)
    const c = el.getContext('2d')
    const image = c.createImageData(w, h)
    image.data.set(rgb)
    c.putImageData(image, 0, 0)
    if (poses.size >= 28) {
      const oldest = poses.keys().next().value
      poses.get(oldest).width = 0
      poses.delete(oldest)
    }
    poses.set(key, el)
    return el
  }
  function sprite(id, pose) {
    const key = keyOf(id, pose)
    if (poses.has(key)) {
      const hit = poses.get(key)
      poses.delete(key)
      poses.set(key, hit)
      return hit
    }
    if (typeof id === 'number' && id < 0) {
      const m = mesh(demon(-id - 1, pose * 0.13))
      return store(key, render(m, 0.42 + pose * 0.05, 0, 212, 0))
    }
    const m = getModel(id)
    if (m) return store(key, renderActor(m, pose, combatStyle(id)?.melee))
    if (combatStyle(id)) onMissing(id)
    return customPortrait?.(id, pose)
  }
  let worker
  function suspend() {
    worker?.terminate()
    worker = undefined
  }
  function warm(id) {
    const model = getModel(id)
    if (worker || !model?.move || typeof Worker === 'undefined') return
    const melee = !!combatStyle(id)?.melee
    const targets = model.move === 'falcon' ? [5] : melee
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, -1, -2]
      : [1, 2, 3, 4, 5, 6, 7, ...(model.move === 'arrow' ? [8] : [])]
    const missing = targets.filter(pose => !poses.has(keyOf(id, pose)))
    if (!missing.length) return
    try {
      const job = new Worker(new URL('./poses.worker.mjs', import.meta.url), { type: 'module' })
      worker = job
      job.onmessage = ({ data }) => {
        if (job !== worker) return
        if (!data) return suspend()
        store(keyOf(id, data.pose), data.frame)
      }
      job.onerror = () => { if (job === worker) suspend() }
      job.postMessage({ model, melee, poses: missing })
    } catch {
      suspend() // Synchronous rendering still handles every pose.
    }
  }
  function circle(x, y, r, color) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, pi * 2)
    ctx.fill()
  }
  function halo(x, y, r, col) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, col)
    g.addColorStop(1, col.slice(0, 7) + '00')
    circle(x, y, r, g)
  }
  function sigil(x, y, h, color, t, active) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(h, h * 0.19)
    ctx.fillStyle = '#4e24485e'
    ctx.beginPath()
    ctx.ellipse(0, 0, 0.34, 0.32, 0, 0, 2 * pi)
    ctx.fill()
    ctx.rotate(t * 0.23)
    ctx.shadowBlur = 7 * blurScale
    ctx.shadowColor = color
    ctx.strokeStyle = color
    ctx.lineWidth = 0.017
    for (let r of [0.43, 0.48]) {
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, 2 * pi)
      ctx.stroke()
    }
    ctx.strokeStyle = '#fffce8'
    ctx.lineWidth = 0.009
    ctx.beginPath()
    ctx.arc(0, 0, 0.455, 0, pi * 2)
    ctx.stroke()
    if (active)
      for (let j = 0; j < 12; j++) {
        ctx.rotate(pi / 6)
        ctx.fillStyle = '#fffdfa'
        ctx.fillRect(0.38, 0, 0.1, 0.024)
      }
    ctx.restore()
  }
  function drawArt(img, x, y, h, reverse = false, alpha = 1) {
    if (!img) return
    ctx.save()
    ctx.translate(x, y)
    if (reverse) ctx.scale(-1, 1)
    ctx.globalAlpha = alpha
    ctx.drawImage(img, -0.9075 * h, -1.06 * h, 1.815 * h, h * 1.1)
    ctx.restore()
  }
  function burst(x, y, h, t, color) {
    if (t < 0 || t > 1) return
    ctx.save()
    ctx.globalAlpha = 1 - t
    halo(x, y, h * (0.45 + t * 0.15), color)
    ctx.strokeStyle = '#fff7de'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(x, y, h * t * 0.54, 0, pi * 2)
    ctx.stroke()
    for (let i = 0; i < 24; i++) {
      let r = (0.18 + t * 0.65) * h * (0.4 + (i % 7) / 10),
        a = i * 2.4
      circle(
        x + r * cos(a),
        y + r * sin(a) + t * t * 12,
        (1 - t) * h * (0.017 + (i % 3) * 0.009),
        i % 2 ? color : '#fffceb',
      )
    }
    ctx.restore()
  }
  function sword(x, y, h, p, t, wind = 0, red = false) {
    ctx.save()
    ctx.translate(x - h * 0.19 - p * h * 0.075, y - h * 0.47)
    ctx.scale(h, h)
    ctx.rotate(-0.69 + wind * 0.92 - p * 1.62 + sin(t) * 0.026)
    ctx.shadowBlur = 7 * blurScale
    ctx.shadowColor = red ? '#ff4f54' : '#7053ff'
    function poly(points, color) {
      ctx.fillStyle = color
      ctx.beginPath()
      points.forEach(([x, y]) => ctx.lineTo(x, y))
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = '#67398c'
    ctx.fillRect(-0.013, -0.1, 0.026, 0.2)
    poly(
      [
        [-0.032, -0.08],
        [0, -0.66],
        [0.032, -0.08],
      ],
      red ? '#ffc170' : '#76cfff',
    )
    poly(
      [
        [-0.029, -0.08],
        [0, -0.65],
        [0, -0.08],
      ],
      '#fff',
    )
    poly(
      [
        [0, -0.52],
        [0.034, -0.16],
        [0, -0.08],
      ],
      red ? '#ee3955' : '#6866f6',
    )
    poly(
      [
        [-0.1, -0.131],
        [0, -0.089],
        [0.1, -0.131],
        [0.06, -0.064],
        [0, -0.042],
        [-0.06, -0.064],
      ],
      '#ffca62',
    )
    circle(0, -0.086, 0.029, '#7157ed')
    circle(0, 0.086, 0.02, '#ffdd86')
    ctx.restore()
  }
  function path(points, color, width, blur = 0) {
    ctx.save()
    ctx.strokeStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = blur * blurScale
    ctx.lineCap = 'round'
    ctx.lineWidth = width
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.stroke()
    ctx.restore()
  }
  function projectile(x0, y0, x1, y1, h, k, color) {
    if (k < 0 || k > 1.33) return
    for (let i = 20; i >= 0; i--) {
      const f = k - i * 0.014
      if (f < 0 || f > 1) continue
      const x = x0 + (x1 - x0) * f,
        y = y0 + (y1 - y0) * f - sin(pi * f) * h * 0.076
      const r = h * (1 - i / 23)
      halo(x, y, 0.14 * r, color + '82')
      circle(x, y, 0.056 * r, color)
      circle(x, y, 0.032 * r, '#fffceb')
      if (i % 4 === 0)
        circle(x, y + sin(f * 8 + i) * h * 0.085, r * 0.012, '#fff6b4')
    }
  }
  function shield(x, y, h, k) {
    if (k < 0 || k > 1) return
    ctx.save()
    ctx.globalAlpha = sin(pi * k)
    ctx.translate(x, y)
    ctx.scale(0.48, 1)
    halo(0, 0, h * 0.53, '#9ff9ffdc')
    for (let n = 0; n < 2; n++) {
      const vs = []
      for (let i = 0; i <= 6; i++) {
        const a = (pi * i) / 3 + k * 0.3
        vs.push([
          cos(a) * h * (0.44 - n * 0.06),
          sin(a) * h * (0.44 - n * 0.06),
        ])
      }
      path(vs, n ? '#fdffff' : '#50ceff', h * 0.016, 9)
    }
    ctx.restore()
  }
  function slash(x, y, h, phase, fin) {
    if (phase < -0.18 || phase > 0.36) return
    ctx.save()
    ctx.globalAlpha = clamp((0.36 - phase) / 0.21)
    const a = clamp((phase + 0.18) / 0.25),
      color = fin ? '#ffb433' : '#9079ff'
    for (let i = 1; i <= 23; i++) {
      const start = a - i * 0.021,
        end = start + 0.024
      if (start < 0) break
      const point = (f) => [
        x - h * (0.8 * sin(f * 2.47) + 0.1),
        y - h * 0.69 * cos(f * 2.47),
      ]
      path([point(start), point(end)], color, h * 0.105 * (1 - i / 24), 8)
      path([point(start), point(end)], '#fffdf5', h * 0.046 * (1 - i / 24))
    }
    ctx.restore()
  }
  // Both sides use the same flight path, mirrored by the source and target.
  function ranged(style, x, y, tx, ty, h, phase, finisher) {
    if (phase === null || phase < -0.6 || phase > 1.7) return
    const { move, color } = style
    const dir = Math.sign(tx - x)
    const k = clamp(phase), dx = tx - x, dy = ty - y
    const px = x + k * dx, py = y + k * dy
    const power = finisher ? 1.26 : 1
    ctx.save()
    if (move === 'arrow' && phase <= 1.08) {
      const lift = h * 0.115
      const tipX = px + dir * h * Math.min(0, phase) * 0.28
      const tipY = py - sin(k * pi) * lift
      const a = Math.atan2(dy - pi * lift * cos(k * pi), dx)
      ctx.translate(tipX, tipY)
      ctx.rotate(a)
      ctx.scale(h * power, h * power)
      path([[-0.62, 0], [-0.12, 0]], '#1c815d', 0.042, 6)
      path([[-0.64, 0], [-0.1, 0]], '#9dffd2', 0.019, 5)
      path([[-0.49, 0], [-0.035, 0]], '#583312', 0.038)
      path([[-0.49, 0], [-0.035, 0]], '#ffe097', 0.014)
      for (const side of [-1, 1]) {
        path([[-0.39, 0], [-0.5, side * 0.043]], '#23b980', 0.034)
        path([[-0.13, side * 0.053], [0, 0], [-0.115, 0]], '#fffee4', 0.027, 3)
      }
    } else if (move === 'falcon' && phase >= 0 && phase < 1.7) {
      const back = phase > 1
      const f = back ? 1 - clamp((phase - 1) / 0.7) : k
      const flap = sin(phase * pi * 6)
      const lift = (back ? 0.31 : 0.19) * h
      const point = u => [x + u * dx, y + u * dy - sin(u * pi) * lift]
      path([point(clamp(f + (back ? 0.14 : -0.14))), point(f)], '#ffd878', h * 0.029, 5)
      ctx.translate(...point(f))
      ctx.scale((back ? -dir : dir) * h * power, h * power)
      ctx.rotate(0.32 * (back ? 1 : -1) * cos(f * pi))
      const feather = (points, fill) => {
        ctx.beginPath()
        for (const [u, v] of points) ctx.lineTo(u, v)
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
        ctx.lineWidth = 0.011
        ctx.lineJoin = 'round'
        ctx.strokeStyle = '#4a2b22'
        ctx.stroke()
      }
      feather([[-0.06, 0], [-0.24, -0.051], [-0.2, 0.063]], '#422b20')
      for (const side of [-1, 1]) {
        const tip = side * (0.18 + 0.07 * flap)
        feather([[0.07, 0], [0.01, tip * 0.72], [-0.19, tip], [-0.12, tip * 0.76],
          [-0.18, tip * 0.72], [-0.12, tip * 0.59], [-0.15, tip * 0.55], [-0.075, 0]], '#643d29')
        path([[0.06, 0], [-0.03, tip * 0.7], [-0.18, tip * 0.92]], '#dc9e4f', 0.018)
      }
      feather([[-0.13, 0], [0.025, -0.065], [0.12, -0.028], [0.07, 0.063]], '#ffe7bf')
      circle(0.105, -0.03, 0.067, '#492f27')
      circle(0.105, -0.022, 0.052, '#fff1d7')
      path([[0.066, -0.055], [0.125, -0.064]], '#6d4024', 0.017)
      circle(0.122, -0.045, 0.015, '#362324')
      feather([[0.145, -0.045], [0.206, -0.02], [0.145, 0]], '#ef9a22')
    } else if (move === 'arcane' || move === 'moon') {
      const charge = clamp(1 + phase * 1.7) * clamp(1 - phase * 2.6)
      const radius = h * (0.12 + charge * 0.09) * power
      if (charge > 0) {
        ctx.globalAlpha = charge
        halo(x, y, radius * 1.65, color + 'cd')
        for (let i = 0; i < 2; i++) {
          const ring = []
          for (let j = 0; j <= 6; j++) {
            const a = j * pi / 3 + phase * 4 + i * pi / 6
            ring.push([x + cos(a) * radius, y + sin(a) * radius])
          }
          path(ring, i ? '#fffbe9' : color, h * 0.015, 4)
        }
        ctx.globalAlpha = 1
      }
      projectile(x, y, tx, ty, h * power, phase, color)
      if (phase >= 0 && phase <= 1) {
        const center = py - sin(pi * k) * h * power * 0.076
        const r = h * power * 0.102
        if (move === 'moon') {
          ctx.translate(px, center)
          ctx.scale(dir, 1)
          ctx.beginPath()
          ctx.arc(0, 0, r * 1.45, -1.7, 1.7)
          ctx.quadraticCurveTo(r * 1.25, 0, -0.13 * r, -1.43 * r)
          ctx.fillStyle = '#e9fff9'
          ctx.fill()
        } else {
          for (let i = 0; i < 4; i++) {
            const a = k * 8 + pi * i / 2
            circle(px + r * cos(a), center + r * sin(a), r * 0.23, '#ffe29c')
          }
        }
      }
    }
    ctx.restore()
  }

  function draw(input, W, H, idleSeconds = 0, blur = 1) {
    blurScale = blur
    const s = battleFrame(input),
      small = W < 761,
      t = s.quiet ? 0 : s.active ? s.ms / 1000 : idleSeconds
    const X = W * (small ? 0.805 : 0.813),
      E = W - X,
      Y = H * (small ? 0.581 : 0.738)
    const h =
      Math.min(H * (small ? 0.166 : 0.233), W * (small ? 0.293 : 0.168)) *
      (s.active ? 1.11 : 1)
    const bh = h * (s.boss ? 1.18 : 0.66)
    const { p, wind, swing, hitTime, attack, recoil, death } = s
    const hero = combatStyle(s.actor), boss = combatStyle(s.foe)
    const flight = attackPhase(s), incoming = attackPhase(s, true)
    const melee = !hero || hero.melee
    const travel = melee ? s.travel : 0
    ctx.clearRect(0, 0, W, H)
    const homeX = X,
      dist = Math.max(0, X - E - h * (s.boss ? 0.86 : 0.725))
    const px = homeX - travel * dist,
      py = Y - h * 0.13 * sin(travel * pi)
    const ex = E - h * (recoil * 0.13 + death * 0.18),
      ey =
        Y -
        (s.boss ? 0 : bh * (0.14 + 0.047 * sin(2.4 * t))) -
        h * (0.23 * death + 0.085 * recoil)
    const strikePose =
      attack === 'cast' ? clamp(1 - Math.abs(p - 0.53) * 2) : swing
    function rangedPose(style, phase) {
      if (phase === null) return 0
      if (style.move === 'falcon') return phase >= 0 && phase < 1.7 ? 5 : 0
      const charge = clamp(1 + phase * 1.7) * clamp(1 - phase * 2.2)
      return Math.round(charge * (style.move === 'arrow' ? 8 : 7))
    }
    const pose = melee
      ? Math.round(8 * strikePose - 2 * wind + 2 * travel + sin(travel * pi) * 2)
      : rangedPose(hero, flight)
    const body = sprite(s.actor, pose)
    if (body && ctx.canvas?.dataset && !ctx.canvas.dataset.painted)
      ctx.canvas.dataset.painted = 'true'
    const enemy = sprite(
      s.foe,
      boss && !boss.melee ? rangedPose(boss, incoming) : s.boss
        ? Math.round(1 - recoil * 4 + (s.incoming ? 4 * sin(3 * p) : 0))
        : Math.round(sin(t * 4) * 2),
    )
    sigil(X, Y, h, '#8276ff', t, s.active)
    if (death < 1) sigil(E, Y, bh, s.boss ? '#f9367c' : '#fc7355', -t, s.active)
    if (travel > 0.01) {
      ctx.save()
      ctx.globalAlpha = Math.min(1, travel * 3)
      const dots = Array.from({ length: 40 }, (_, i) => [
        X - (dist * i) / 39,
        Y - h * 0.035 * sin((i / 39) * pi),
      ])
      path(dots, '#6b45eb88', 0.065 * h, 15)
      path(dots, '#d3efff', 0.012 * h, 6)
      ctx.restore()
      if (body)
        for (let i = 3; i > 0; i--)
          drawArt(
            body,
            px + Math.min(dist * travel, h * 0.14 * i),
            py,
            h,
            false,
            0.16 * (1 - i / 4) * sin(travel * pi),
          )
    }
    halo(px, py - h * 0.44, h * 0.69, '#9987ff86')
    halo(ex, ey - bh * 0.48, bh * 0.77, s.boss ? '#f5377090' : '#ff919b80')
    if (death < 1) {
      ctx.save()
      if (s.boss) {
        ctx.shadowBlur = 14 * blurScale
        ctx.shadowColor = '#ec245b'
      }
      ctx.translate(ex, ey)
      ctx.rotate(-0.17 * recoil - 0.58 * death)
      drawArt(enemy, 0, 0, bh * (1 - death * 0.65), s.boss, 1 - death)
      if (boss?.melee && s.incoming) {
        ctx.scale(-1, 1)
        slash(-bh * 0.19, -bh * 0.47, bh, p - 0.39, boss.move === 'sun')
      }
      ctx.restore()
    }
    if (boss && !boss.melee) {
      ranged(boss, ex + bh * 0.29, ey - bh * (boss.move === 'arcane' ? 0.87 : 0.66),
        X - h * 0.36, Y - h * 0.5, bh, incoming, false)
    }
    if (s.incoming) {
      const k = (p - 0.07) / 0.71
      if (!boss || boss.melee) projectile(
        E + bh * 0.24,
        Y - bh * 0.54,
        X - h * 0.36,
        Y - h * 0.5,
        h,
        k,
        '#ff6843',
      )
      shield(X - h * 0.35, Y - h * 0.51, h, (p - 0.26) / 0.97)
      burst(X - h * 0.36, Y - h * 0.5, h * 0.68, (p - 0.78) / 0.4, '#5fefff')
      if (attack === 'block' && melee)
        projectile(
          X - h * 0.36,
          Y - h * 0.5,
          E,
          Y - bh * 0.52,
          h,
          (p - 0.78) / 0.67,
          '#4ccfff',
        )
      if (attack === 'block')
        burst(E, Y - bh * 0.52, h * 0.75, (p - 1.45) / 0.44, '#a4faff')
    }
    if (body) {
      drawArt(body, px, py, h * (1 + 0.006 * sin(t * 2.6)))
      // Only legacy skins lack an integrated weapon. Starter blades use their own geometry.
      if (!hero) sword(px, py, h, strikePose, t, wind)
      if (!melee) {
        const level = { arrow: 0.55, falcon: 0.73, arcane: 0.86, moon: 0.73 }[hero.move]
        ranged(hero, X - h * (hero.move === 'arrow' ? 0.43 : 0.31), Y - h * level,
          E + bh * 0.1, Y - bh * 0.53, h, flight, attack === 'finisher')
      }
      if (travel > 0)
        slash(px - h * 0.19, py - h * 0.47, h, hitTime, attack === 'finisher' || hero?.move === 'sun')
      if (melee && attack === 'cast')
        projectile(
          X - 0.4 * h,
          Y - 0.54 * h,
          E + 0.12 * bh,
          Y - 0.5 * bh,
          h,
          (p - 0.43) / 0.82,
          '#8752ff',
        )
    }
    if (!s.quiet)
      for (let i = 0; i < 18; i++) {
        const f = (t * 0.31 + i * 0.63) % 1
        ctx.globalAlpha = sin(pi * f) * 0.77
        circle(
          (i % 2 ? px : ex) + sin(i * 44 + t * 0.5) * h * 0.4,
          Y - f * h * 0.86,
          h * ((i % 3) + 1) * 0.004,
          i % 2 ? '#f3faff' : '#fff5bb',
        )
      }
    ctx.globalAlpha = 1
    if (attack === 'block' && p > 1.45)
      burst(E, Y - bh * 0.56, h * 0.58, (p - 1.45) / 0.38, '#ffcb7b')
    if (attack !== 'idle') {
      const finish = attack === 'finisher'
      burst(
        E,
        Y - bh * 0.56,
        h * (finish ? 1.14 : 0.78),
        hitTime / (finish ? 0.82 : 0.46),
        finish ? '#ffb532' : hero?.color ?? '#a57eff',
      )
      if (finish && hitTime >= 0 && hitTime < 0.8) {
        ctx.save()
        ctx.globalAlpha = 1 - hitTime / 0.8
        for (let i = 0; i < 15; i++) {
          const a = i * 2.4,
            d = h * (0.12 + hitTime * 0.75),
            x = E + d * cos(a),
            y = Y - bh * 0.54 + d * sin(a) + h * hitTime ** 2 * 0.32
          path(
            [
              [x, y],
              [x + cos(a) * h * 0.075, y + sin(a) * h * 0.075],
            ],
            i % 2 ? '#fffbed' : '#ffa547',
            h * 0.018,
            5,
          )
        }
        ctx.restore()
      }
    }
    return s
  }
  return { draw, sprite, warm, suspend, clear() {
    suspend()
    for (const el of poses.values()) el.width = 0
    poses.clear()
  } }
}
// A host-owned snapshot is read only. No countdown, dispatch, persistence or reward channel.
export function mountBattle(
  canvas,
  read,
  { loadModel, customPortrait, onError = () => {}, onFrame, fps = 60 } = {},
) {
  const ready = new Map(),
    pending = new Set(),
    failed = new Set()
  let visible = true, frozen = false, warmed = false, timer = 0
  let ended = false,
    dirty = true,
    raf = 0,
    w = 0,
    h = 0,
    last = -Infinity,
    signature = '',
    idle = 0
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const paint = painter(ctx, {
    getModel: (id) => ready.get(id),
    onMissing: request,
    customPortrait,
  })
  async function request(id) {
    if (ended || !id || ready.has(id) || pending.has(id) || failed.has(id))
      return
    pending.add(id)
    try {
      const data = await loadModel(id)
      if (ended) return
      const model = data instanceof ArrayBuffer ? await decodeGLB(data, id) : data
      if (!model?.p || !model?.t) throw Error('Missing model geometry')
      if (ended) return
      // Only the current player and latest boss need decoded meshes.
      if (ready.size >= 2) {
        const actor = read().appearanceId
        for (const key of ready.keys()) if (key !== actor) ready.delete(key)
      }
      ready.set(id, model)
      resume()
    } catch (e) {
      if (!ended) {
        failed.add(id)
        await onError(e, id)
        dirty = true
      }
    } finally {
      pending.delete(id)
    }
  }
  // Keep scene coordinates and device pixels intact. On high-DPI phones the
  // sky and navigation margins never receive paint, including boss effects.
  const quality = autoQuality()
  const arena = canvas.parentElement
  function resize() {
    const d = Math.min(devicePixelRatio || 1, quality.current.scale)
    w = arena.clientWidth
    h = arena.clientHeight
    const mobile = w < 761 && d > 1
    const extent = Math.min(h * 0.166, w * 0.293) * 1.11
    const top = mobile ? Math.max(0, Math.floor(h * 0.581 - extent * 2.25 - 32)) : 0
    const bottom = mobile ? Math.min(h, Math.ceil(h * 0.581 + extent * 1.3 + 32)) : h
    canvas.style.position = 'absolute'
    canvas.style.top = top + 'px'
    canvas.style.height = bottom - top + 'px'
    canvas.width = Math.round(w * d)
    canvas.height = Math.round((bottom - top) * d)
    ctx.setTransform(d, 0, 0, d, 0, -top * d)
    dirty = true
  }
  const ro = new ResizeObserver(() => { resize(); resume() })
  ro.observe(arena)
  resize()
  const blocked = () => ended || document.hidden || !visible || frozen
  function schedule() {
    if (!blocked()) raf = requestAnimationFrame(frame)
  }
  function frame(now) {
    if (blocked()) return
    if (!w || !h) return
    const s = read()
    if (s.status === 'running' || s.status === 'finished') {
      if (quality.sample(now)) resize()
      schedule()
    } else {
      quality.reset()
      timer = setTimeout(schedule, s.status === 'idle' && !s.reducedMotion ? 48 : 96)
    }
    if (!dirty && now - last < 1000 / Math.max(1, fps) - 0.5) return
    const key = [
      s.status,
      s.baseId,
      s.appearanceId,
      s.reducedMotion,
      s.seed,
      s.durationMs,
      s.elapsedMs,
      s.status === 'finished' ? s.outroMs : 0,
    ].join('|')
    if (
      !dirty &&
      signature === key &&
      (s.status !== 'idle' || s.reducedMotion || now - last < 65)
    )
      return
    if (s.status === 'idle') idle += Math.min(100, now - last) / 1000
    last = now
    signature = key
    dirty = false
    try {
      const result = paint.draw(s, w, h, idle, quality.current.blur)
      onFrame?.(result)
      if (!warmed && !s.reducedMotion && ready.has(s.appearanceId)) {
        warmed = true
        paint.warm(s.appearanceId)
      }
    } catch (e) {
      onError(e)
      stop()
    }
  }
  function resume() {
    quality.reset()
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    if (blocked()) {
      paint.suspend()
      warmed = false
    } else {
      dirty = true
      raf = requestAnimationFrame(frame)
    }
  }
  const observer = typeof IntersectionObserver === 'undefined' ? null
    : new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting
        resume()
      })
  observer?.observe(canvas)
  const hide = () => { frozen = true; resume() }
  const show = () => { frozen = false; resume() }
  const retry = () => { failed.clear(); resume() }
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  window.addEventListener('online', retry)
  document.addEventListener('visibilitychange', resume)
  resume()
  function stop() {
    if (ended) return
    ended = true
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    observer?.disconnect()
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('pageshow', show)
    window.removeEventListener('online', retry)
    ro.disconnect()
    document.removeEventListener('visibilitychange', resume)
    ready.clear()
    paint.clear()
    delete canvas.dataset.painted
    ctx.clearRect(0, 0, w, h)
  }
  return stop
}
