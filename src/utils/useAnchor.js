import { useEffect, useRef, useState } from 'react'

const round = (box) => box && {
  left: Math.round(box.left),
  top: Math.round(box.top),
  right: Math.round(box.right),
  bottom: Math.round(box.bottom)
}
const same = (a, b) => (!a && !b) || (a && b && a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom)

/**
 * Follow the screen position of something that moves without React knowing
 * (zooming, panning, dragging): reads `getBox()` every animation frame while
 * `active` and re-renders only when the box changes.
 * @param {Function} getBox - returns {left, top, right, bottom} or null
 * @param {boolean} active
 */
export default function useAnchor (getBox, active) {
  const [anchor, setAnchor] = useState(null)
  const latest = useRef(getBox)
  latest.current = getBox

  useEffect(() => {
    if (!active) {
      setAnchor(null)
      return
    }
    let frame
    const tick = () => {
      const box = round(latest.current())
      setAnchor(previous => (same(previous, box) ? previous : box))
      frame = window.requestAnimationFrame(tick)
    }
    tick()
    return () => window.cancelAnimationFrame(frame)
  }, [active])

  return anchor
}
