import Rectangle from './Rectangle'
import Polygon from './Polygon'

/**
 * Geometry helpers for shapes drawn on local images (Canvas mode).
 *
 * Rectangle and Polygon store their coordinates multiplied by the zoom level
 * at which they were drawn (`scale`); these helpers work in image pixels
 * instead, which is what the canvas layers use.
 */

const RECT_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

export const HANDLE_CURSORS = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  vertex: 'grab',
  move: 'move'
}

/**
 * Shape geometry in image pixels.
 * @returns {{type:'rect',x:number,y:number,width:number,height:number}|{type:'polygon',points:Array}}
 */
export const geometryOf = (object) => {
  if (object.name === 'Rectangle') {
    return {
      type: 'rect',
      x: object.x / object.scale,
      y: object.y / object.scale,
      width: object.width / object.scale,
      height: object.height / object.scale
    }
  }
  return { type: 'polygon', points: object.points.map(({ x, y }) => ({ x: x / object.scale, y: y / object.scale })) }
}

/**
 * Create a new shape like `object` but with a different geometry. A new
 * instance is needed because the shapes are Path2D objects that keep every
 * path they have been drawn with.
 */
export const withGeometry = (object, geometry) => {
  const s = object.scale
  let created
  if (geometry.type === 'rect') {
    created = new Rectangle({ x: geometry.x * s, y: geometry.y * s, width: geometry.width * s, height: geometry.height * s }, s, object.apparance)
  } else {
    created = new Polygon(geometry.points.map(({ x, y }) => ({ x: x * s, y: y * s })), s, object.apparance)
  }
  created.copyApparance(object.apparance)
  created.category = object.category
  return created
}

/** A fresh Path2D for the geometry (used for drawing and hit testing). */
export const pathOf = (geometry) => {
  const path = new Path2D()
  if (geometry.type === 'rect') {
    path.rect(geometry.x, geometry.y, geometry.width, geometry.height)
  } else {
    geometry.points.forEach(({ x, y }, index) => (index ? path.lineTo(x, y) : path.moveTo(x, y)))
    path.closePath()
  }
  return path
}

/**
 * Handles of a selected shape: eight resize handles for rectangles, one per
 * vertex for polygons.
 * @returns {Array<{handle:string, index?:number, x:number, y:number}>}
 */
export const handlesOf = (geometry) => {
  if (geometry.type === 'polygon') {
    return geometry.points.map(({ x, y }, index) => ({ handle: 'vertex', index, x, y }))
  }
  const { x, y, width, height } = geometry
  const position = {
    nw: [x, y],
    n: [x + width / 2, y],
    ne: [x + width, y],
    e: [x + width, y + height / 2],
    se: [x + width, y + height],
    s: [x + width / 2, y + height],
    sw: [x, y + height],
    w: [x, y + height / 2]
  }
  return RECT_HANDLES.map(handle => ({ handle, x: position[handle][0], y: position[handle][1] }))
}

/**
 * Handle under the point, if any.
 * @param {object} geometry
 * @param {{x:number,y:number}} point - image pixels
 * @param {number} radius - hit radius in image pixels
 */
export const handleAt = (geometry, point, radius) =>
  handlesOf(geometry).find(({ x, y }) => Math.abs(x - point.x) <= radius && Math.abs(y - point.y) <= radius) || null

/**
 * Geometry after dragging by (dx, dy) in image pixels.
 * @param {object} start - geometry when the drag started
 * @param {{handle:string, index?:number}} grip - 'move', a rectangle handle or a polygon vertex
 * @param {number} minSize - smallest rectangle side in image pixels
 */
export const transformGeometry = (start, grip, dx, dy, minSize = 1) => {
  if (start.type === 'polygon') {
    return {
      type: 'polygon',
      points: start.points.map((point, index) =>
        grip.handle === 'move' || (grip.handle === 'vertex' && grip.index === index)
          ? { x: point.x + dx, y: point.y + dy }
          : point)
    }
  }
  if (grip.handle === 'move') {
    return { ...start, x: start.x + dx, y: start.y + dy }
  }
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height
  if (grip.handle.includes('w')) left = Math.min(left + dx, right - minSize)
  if (grip.handle.includes('e')) right = Math.max(right + dx, left + minSize)
  if (grip.handle.includes('n')) top = Math.min(top + dy, bottom - minSize)
  if (grip.handle.includes('s')) bottom = Math.max(bottom + dy, top + minSize)
  return { type: 'rect', x: left, y: top, width: right - left, height: bottom - top }
}
