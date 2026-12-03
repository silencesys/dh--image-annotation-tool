import OpenSeadragon from 'openseadragon'

/**
 * Interaction with rectangles drawn over OpenSeadragon (IIIF / DZI) images.
 *
 * With the move tool a press selects the rectangle; dragging its body moves
 * it and dragging one of the eight handles resizes it. With the eraser tool a
 * press removes it.
 */

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const SELECTED_CLASS = 'is-selected'
// Smallest allowed rectangle side, in screen pixels.
const MIN_SIZE_PX = 6

/**
 * Add resize handles to the overlay element (once).
 * @param {HTMLElement} element
 */
const ensureHandles = (element) => {
  element.classList.add('ima-selectable')
  if (element.querySelector('.openSeaDragon__Handle')) return
  HANDLES.forEach(handle => {
    const node = document.createElement('div')
    node.className = `openSeaDragon__Handle openSeaDragon__Handle--${handle}`
    node.dataset.handle = handle
    element.appendChild(node)
  })
}

// Called with the id of the selected shape, or null when nothing is selected.
let selectionListener = null
export const setSelectionListener = (listener) => {
  selectionListener = listener
}
const notifySelection = (id) => selectionListener && selectionListener(id)

/**
 * Keep the number badge of a shape at its top-left corner.
 * @param {OpenSeadragon.Viewer} viewer
 * @param {object} object - OSDRectangle or OSDPolygon with a `badge` element
 * @param {OpenSeadragon.Point} point - top-left corner in viewport coordinates
 */
export const placeBadge = (viewer, object, point) => {
  if (!object.badge) return
  if (viewer.getOverlayById(object.badge)) {
    viewer.updateOverlay(object.badge, point, OpenSeadragon.Placement.BOTTOM_LEFT)
  } else {
    viewer.addOverlay({ element: object.badge, location: point, placement: OpenSeadragon.Placement.BOTTOM_LEFT })
  }
}

/**
 * Top-left corner of a shape in viewport coordinates.
 */
export const topLeftOf = (viewer, object) => {
  if (object.name === 'Polygon') {
    const xs = object.points.map(p => p.x)
    const ys = object.points.map(p => p.y)
    return viewer.viewport.imageToViewportCoordinates(Math.min(...xs), Math.min(...ys))
  }
  return new OpenSeadragon.Point(object.overlay.x, object.overlay.y)
}

/**
 * Deselect every rectangle, optionally except one.
 * @param {HTMLElement} [except]
 */
export const clearSelection = (except = null) => {
  document.querySelectorAll(`.ima-selectable.${SELECTED_CLASS}`).forEach(node => {
    if (node !== except) node.classList.remove(SELECTED_CLASS)
  })
  // Vertex handles of polygons.
  document.querySelectorAll('.openSeaDragon__VertexHandles').forEach(group => {
    Array.from(group.children).forEach(node => {
      if (!except || node.dataset.id !== except.dataset.id) node.remove()
    })
  })
  if (!except) notifySelection(null)
}

/**
 * Compute the rectangle after a move or resize.
 * All values are in viewport coordinates.
 * @param {{x:number,y:number,width:number,height:number}} start - rectangle when the drag started
 * @param {string} handle - 'move' or one of HANDLES
 * @param {number} dx
 * @param {number} dy
 * @param {number} minSize - smallest allowed width/height
 */
export const transformRect = (start, handle, dx, dy, minSize = 0) => {
  if (handle === 'move') {
    return { x: start.x + dx, y: start.y + dy, width: start.width, height: start.height }
  }
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height
  if (handle.includes('w')) left = Math.min(left + dx, right - minSize)
  if (handle.includes('e')) right = Math.max(right + dx, left + minSize)
  if (handle.includes('n')) top = Math.min(top + dy, bottom - minSize)
  if (handle.includes('s')) bottom = Math.max(bottom + dy, top + minSize)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Attach move / resize / erase behaviour to a drawn rectangle.
 * @param {OSDRectangle} osdRectangle
 * @param {OpenSeadragon.Viewer} viewer
 * @param {Function} onChange - called with the rectangle after it was moved or resized
 * @param {Function} onDelete - called with the rectangle when it should be removed
 * @returns {OpenSeadragon.MouseTracker}
 */
function handleOverlay (osdRectangle, viewer, onChange, onDelete) {
  const element = osdRectangle.element
  ensureHandles(element)
  let drag = null

  const toViewportPoint = (originalEvent) =>
    viewer.viewport.windowToViewportCoordinates(OpenSeadragon.getMousePosition(originalEvent))

  return new OpenSeadragon.MouseTracker({
    element,
    pressHandler: (event) => {
      const tool = element.dataset.tool
      if (tool === 'erasing') {
        clearSelection()
        onDelete(osdRectangle)
        return
      }
      if (tool !== 'cursor') return

      clearSelection(element)
      element.classList.add(SELECTED_CLASS)
      notifySelection(osdRectangle.id)
      const overlay = viewer.getOverlayById(element)
      if (!overlay) return
      const bounds = overlay.getBounds(viewer.viewport)
      const target = event.originalEvent && event.originalEvent.target
      drag = {
        handle: (target && target.dataset && target.dataset.handle) || 'move',
        start: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        startPoint: toViewportPoint(event.originalEvent),
        minSize: viewer.viewport.deltaPointsFromPixels(new OpenSeadragon.Point(MIN_SIZE_PX, 0), true).x,
        rect: null
      }
      event.preventDefaultAction = true
    },
    dragHandler: (event) => {
      if (!drag) return
      const point = toViewportPoint(event.originalEvent)
      const rect = transformRect(drag.start, drag.handle, point.x - drag.startPoint.x, point.y - drag.startPoint.y, drag.minSize)
      drag.rect = new OpenSeadragon.Rect(rect.x, rect.y, rect.width, rect.height)
      viewer.updateOverlay(element, drag.rect)
      placeBadge(viewer, osdRectangle, new OpenSeadragon.Point(rect.x, rect.y))
      event.preventDefaultAction = true
    },
    releaseHandler: () => {
      if (drag && drag.rect) {
        osdRectangle.overlay = drag.rect
        try {
          onChange(osdRectangle)
        } catch (e) {
          console.error(e)
        }
      }
      drag = null
    }
  })
}

/**
 * Attach select / move / reshape / erase behaviour to all polygons of an SVG
 * layer (see OSDPolygon). Dragging a polygon moves it, dragging one of its
 * vertex handles moves that vertex.
 * @param {object} layer - from getSvgLayer
 * @param {OpenSeadragon.Viewer} viewer
 * @param {Function} findObject - returns the polygon object for an id
 * @param {Function} onChange - called with the polygon after it changed
 * @param {Function} onDelete - called with the polygon when it should be removed
 * @returns {OpenSeadragon.MouseTracker}
 */
export function handleShapes (layer, viewer, findObject, onChange, onDelete) {
  let drag = null

  const toImagePoint = (originalEvent) => viewer.viewport.viewportToImageCoordinates(
    viewer.viewport.windowToViewportCoordinates(OpenSeadragon.getMousePosition(originalEvent))
  )

  return new OpenSeadragon.MouseTracker({
    element: layer.element,
    pressHandler: (event) => {
      const target = event.originalEvent && event.originalEvent.target
      const id = target && target.dataset && target.dataset.id
      const polygon = id && findObject(id)
      if (!polygon) return
      const tool = viewer.element.dataset.tool
      if (tool === 'erasing') {
        clearSelection()
        onDelete(polygon)
        return
      }
      if (tool !== 'cursor') return
      clearSelection(polygon.element)
      polygon.select()
      notifySelection(polygon.id)
      drag = {
        polygon,
        vertex: target.dataset.index !== undefined ? Number(target.dataset.index) : null,
        start: polygon.points.map(point => ({ ...point })),
        startPoint: toImagePoint(event.originalEvent),
        moved: false
      }
      event.preventDefaultAction = true
    },
    dragHandler: (event) => {
      if (!drag) return
      const point = toImagePoint(event.originalEvent)
      const dx = point.x - drag.startPoint.x
      const dy = point.y - drag.startPoint.y
      drag.polygon.points = drag.start.map((vertex, index) => {
        if (drag.vertex === null || drag.vertex === index) {
          return { x: vertex.x + dx, y: vertex.y + dy }
        }
        return vertex
      })
      drag.moved = true
      placeBadge(viewer, drag.polygon, topLeftOf(viewer, drag.polygon))
      event.preventDefaultAction = true
    },
    releaseHandler: () => {
      if (drag && drag.moved) {
        try {
          onChange(drag.polygon)
        } catch (e) {
          console.error(e)
        }
      }
      drag = null
    }
  })
}

export default handleOverlay
