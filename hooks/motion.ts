// The motion probe (spec §14.3, B-53): a surface module drawing nothing. It tells the hooks module whether
// the viewer asked for less motion, so the finish can jump to its last frame. Only a `Client` can read it.
import type { ClientModule } from 'claude-code'

let told: boolean | undefined

const Motion: ClientModule = (_props, surface) => {
  if (surface.isMotionReduced !== told) {
    told = surface.isMotionReduced
    surface.post({ reduced: told })
  }
  return surface.elements.Box({})
}
export default Motion
