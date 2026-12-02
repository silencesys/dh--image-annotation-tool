import OSDPolygon, { getSvgLayer, renderDraft, pixelsToImage } from './OSDPolygon'
import { removeDuplicatePoints } from './points'

// Clicking closer than this (in screen pixels) to the first point closes the polygon.
const CLOSE_DISTANCE_PX = 10
// Points closer than this (in screen pixels) are merged, e.g. the two clicks of a double-click.
const DUPLICATE_DISTANCE_PX = 4

/**
 * Polygon drawing on an OpenSeadragon image: every click adds a point, the
 * polygon is finished by double-clicking (the double-clicked point is the
 * last one), clicking its first point, pressing Enter, clicking the polygon
 * tool again or switching to another tool. Escape cancels it.
 *
 * @param {OpenSeadragon.Viewer} viewer
 * @param {Function} onCreate - called with the new OSDPolygon
 * @returns {{ click: Function, move: Function, finish: Function, cancel: Function, destroy: Function }}
 */
function drawPolygon (viewer, onCreate) {
  let points = []
  const isActive = () => viewer.element.dataset.tool === 'pathDrawing'
  const apparance = () => ({
    fill: viewer.element.dataset.fillStyle,
    stroke: viewer.element.dataset.strokeStyle,
    strokeWidth: viewer.element.dataset.lineWidth
  })
  const toImagePoint = (position) => viewer.viewport.viewerElementToImageCoordinates(position)

  const cancel = () => {
    points = []
    renderDraft(getSvgLayer(viewer), points)
  }

  const finish = () => {
    const layer = getSvgLayer(viewer)
    const cleaned = layer ? removeDuplicatePoints(points, pixelsToImage(viewer, DUPLICATE_DISTANCE_PX)) : []
    if (layer && cleaned.length > 2) {
      onCreate(new OSDPolygon(layer, cleaned, apparance()))
    }
    cancel()
  }

  /**
   * Pointer handlers, called by the viewer's drawing tracker (see
   * drawCanvas.js). Only one MouseTracker may listen on the viewer element,
   * otherwise they steal each other's pointer capture.
   */
  const click = (event) => {
    if (!isActive() || !event.quick) return
    const layer = getSvgLayer(viewer)
    if (!layer) return
    const point = toImagePoint(event.position)
    if (points.length > 2) {
      const first = points[0]
      const distance = Math.hypot(point.x - first.x, point.y - first.y)
      if (distance <= pixelsToImage(viewer, CLOSE_DISTANCE_PX)) {
        finish()
        return
      }
    }
    points = [...points, { x: point.x, y: point.y }]
    renderDraft(layer, points, null, apparance())
  }

  /**
   * Double-click finishes the polygon. Both clicks of the double-click were
   * already added as points; finish() merges them into one. The browser's
   * dblclick event is used because OpenSeadragon's own detection counts
   * every quick click and misses double-clicks after fast clicking.
   */
  const dblClick = () => {
    if (!isActive() || !points.length) return
    const layer = getSvgLayer(viewer)
    const cleaned = layer ? removeDuplicatePoints(points, pixelsToImage(viewer, DUPLICATE_DISTANCE_PX)) : []
    if (cleaned.length > 2) {
      finish()
    } else {
      // Not enough points yet: keep drawing, without the duplicated point.
      points = cleaned
      renderDraft(layer, points, null, apparance())
    }
  }

  const move = (event) => {
    if (!isActive() || !points.length) return
    renderDraft(getSvgLayer(viewer), points, toImagePoint(event.position), apparance())
  }

  const onKeyDown = (e) => {
    if (!isActive() || !points.length) return
    if (e.key === 'Escape') cancel()
    if (e.key === 'Enter') finish()
  }
  document.addEventListener('keydown', onKeyDown)
  viewer.element.addEventListener('dblclick', dblClick)

  return {
    finish,
    cancel,
    click,
    move,
    hasPoints: () => points.length > 0,
    destroy: () => {
      document.removeEventListener('keydown', onKeyDown)
      viewer.element && viewer.element.removeEventListener('dblclick', dblClick)
    }
  }
}

export default drawPolygon
