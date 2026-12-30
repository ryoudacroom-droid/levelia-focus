import { renderActor } from './raster.mjs'

// Only the current actor is cloned. Transfer the completed buffers back.
self.onmessage = ({ data: { model, melee, poses } }) => {
  for (const pose of poses) {
    const frame = renderActor(model, pose, melee)
    self.postMessage({ pose, frame }, [frame.rgb.buffer])
  }
  self.postMessage(null)
}
