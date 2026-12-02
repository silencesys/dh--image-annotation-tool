import OpenSeadragon from 'openseadragon'
import { getRandomNumber } from './math'

const SVG_NS = 'http://www.w3.org/2000/svg'

const svg = (name, attributes = {}) => {
  const node = document.createElementNS(SVG_NS, name)
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value))
  return node
}

const pointsToString = (points) => points.map(({ x, y }) => `${x},${y}`).join(' ')

/**
 * A dot of constant screen size at an image coordinate: a zero-length line
 * with a round cap and a non-scaling stroke (circles would grow with zoom).
 */
const dot = (x, y, className, size) => svg('line', {
  x1: x, y1: y, x2: x, y2: y,
  class: className,
  'stroke-width': size,
  'stroke-linecap': 'round',
  'vector-effect': 'non-scaling-stroke'
})

/**
 * SVG layer laid over the image opened in OpenSeadragon. It uses image pixel
 * coordinates (viewBox = image size), so shapes drawn into it follow the image
 * when it is panned or zoomed. One layer exists per opened image.
 *
 * @param {OpenSeadragon.Viewer} viewer
 * @returns {{ element: HTMLElement, svg: SVGElement, shapes: SVGGElement, handles: SVGGElement, draft: SVGGElement } | null}
 */
export const getSvgLayer = (viewer) => {
  const item = viewer && viewer.world && viewer.world.getItemAt(0)
  if (!item) return null
  if (!item.imaSvgLayer) {
    const size = item.getContentSize()
    const element = document.createElement('div')
    element.className = 'openSeaDragon__SvgLayer'
    const root = svg('svg', {
      viewBox: `0 0 ${size.x} ${size.y}`,
      preserveAspectRatio: 'none',
      width: '100%',
      height: '100%'
    })
    const shapes = svg('g', { class: 'openSeaDragon__Shapes' })
    const handles = svg('g', { class: 'openSeaDragon__VertexHandles' })
    const draft = svg('g', { class: 'openSeaDragon__Draft' })
    root.append(shapes, handles, draft)
    element.appendChild(root)
    item.imaSvgLayer = { element, svg: root, shapes, handles, draft, size }
  }
  const layer = item.imaSvgLayer
  if (!viewer.getOverlayById(layer.element)) {
    viewer.addOverlay(layer.element, item.getBounds())
    const overlay = viewer.getOverlayById(layer.element)
    // The layer covers the whole image: let clicks through to the
    // rectangles and the viewer underneath. Shapes opt back in via CSS.
    if (overlay && overlay.elementWrapper) overlay.elementWrapper.style.pointerEvents = 'none'
  }
  return layer
}

/**
 * Size of `pixels` screen pixels in image coordinates.
 */
export const pixelsToImage = (viewer, pixels) => {
  const viewportDelta = viewer.viewport.deltaPointsFromPixels(new OpenSeadragon.Point(pixels, 0), true)
  return viewer.viewport.viewportToImageCoordinates(viewportDelta.x, 0).x -
    viewer.viewport.viewportToImageCoordinates(0, 0).x
}

/**
 * Show the polygon that is being drawn (points + rubber band to the cursor).
 * @param {object} layer - from getSvgLayer
 * @param {Array<{x:number,y:number}>} points - image coordinates
 * @param {{x:number,y:number}|null} cursor - image coordinates of the pointer
 * @param {object} apparance - { fill, stroke }
 */
export const renderDraft = (layer, points, cursor = null, apparance = {}) => {
  if (!layer) return
  layer.draft.replaceChildren()
  if (!points.length) return
  const linePoints = cursor ? [...points, cursor] : points
  layer.draft.appendChild(svg('polyline', {
    points: pointsToString(linePoints),
    class: 'openSeaDragon__DraftLine',
    stroke: apparance.stroke || 'rgb(173, 90, 46)',
    fill: apparance.fill || 'rgba(173, 90, 46, 0.25)'
  }))
  points.forEach(({ x, y }, index) => {
    layer.draft.appendChild(dot(x, y, `openSeaDragon__DraftPoint${index === 0 ? ' openSeaDragon__DraftPoint--first' : ''}`, index === 0 ? 12 : 8))
  })
}

/**
 * Polygon drawn over an OpenSeadragon image. Points are kept in image pixel
 * coordinates, which is also what the TEI export needs.
 */
class OSDPolygon {
  /**
   * @param {object} layer - from getSvgLayer
   * @param {Array<{x:number,y:number}>} points - image coordinates
   * @param {{fill:string, stroke:string, strokeWidth:(string|number)}} apparance
   */
  constructor (layer, points, apparance = {}) {
    this._name = 'Polygon'
    this._randomNumber = getRandomNumber()
    this._layer = layer
    this._apparance = {
      fill: apparance.fill || 'rgba(30, 62, 111, 0.5)',
      stroke: apparance.stroke || 'rgb(30, 62, 111)',
      strokeWidth: apparance.strokeWidth || 3
    }
    this._element = svg('polygon', {
      class: 'openSeaDragon__Shape ima-selectable',
      fill: this._apparance.fill,
      stroke: this._apparance.stroke,
      'stroke-width': this._apparance.strokeWidth,
      'vector-effect': 'non-scaling-stroke'
    })
    this._element.dataset.id = this.id
    this.overlayHandler = null
    this.points = points
    layer.shapes.appendChild(this._element)
  }

  get name () {
    return this._name
  }

  get id () {
    return `Polygon-${this._randomNumber}`
  }

  get element () {
    return this._element
  }

  get points () {
    return this._points
  }

  set points (points) {
    this._points = points.map(({ x, y }) => ({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }))
    this._element.setAttribute('points', pointsToString(this._points))
    if (this._element.classList.contains('is-selected')) this.renderHandles()
  }

  /** Points in image coordinates (same meaning as Polygon.scaledPoints). */
  get scaledPoints () {
    return this._points
  }

  get scaledPointsAsString () {
    return this._points.map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`).join(' ')
  }

  get export () {
    return {
      name: this._name,
      points: this._points,
      apparance: { ...this._apparance }
    }
  }

  toJSON () {
    return { id: this.id, ...this.export }
  }

  select () {
    this._element.classList.add('is-selected')
    this.renderHandles()
  }

  deselect () {
    this._element.classList.remove('is-selected')
    this._layer.handles.querySelectorAll(`[data-id="${this.id}"]`).forEach(node => node.remove())
  }

  /** Draw one handle per vertex; dragging a handle moves that vertex. */
  renderHandles () {
    this._layer.handles.querySelectorAll(`[data-id="${this.id}"]`).forEach(node => node.remove())
    this._points.forEach(({ x, y }, index) => {
      const outer = dot(x, y, 'openSeaDragon__VertexHandle', 12)
      outer.dataset.id = this.id
      outer.dataset.index = index
      const inner = dot(x, y, 'openSeaDragon__VertexHandleInner', 6)
      inner.dataset.id = this.id
      this._layer.handles.append(outer, inner)
    })
  }

  remove () {
    this.deselect()
    this._element.remove()
  }
}

export default OSDPolygon
