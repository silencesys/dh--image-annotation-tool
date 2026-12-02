// jsdom has no Path2D; the shapes only need it to exist.
global.Path2D = class {
  rect () {}
  moveTo () {}
  lineTo () {}
  closePath () {}
}
const { geometryOf, withGeometry, handlesOf, handleAt, transformGeometry } = require('./canvasShapes')
const Rectangle = require('./Rectangle').default
const Polygon = require('./Polygon').default

const apparance = { strokeStyle: 'red', fillStyle: 'blue', lineWidth: 3 }

describe('geometry in image pixels', () => {
  it('reads rectangles drawn at any zoom', () => {
    const rect = new Rectangle({ x: 50, y: 25, width: 100, height: 40 }, 0.5, apparance)
    expect(geometryOf(rect)).toEqual({ type: 'rect', x: 100, y: 50, width: 200, height: 80 })
  })
  it('reads polygons', () => {
    const polygon = new Polygon([{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 30 }], 2, apparance)
    expect(geometryOf(polygon).points).toEqual([{ x: 5, y: 5 }, { x: 10, y: 5 }, { x: 10, y: 15 }])
  })
  it('creates a new shape with the same look and zoom', () => {
    const rect = new Rectangle({ x: 50, y: 25, width: 100, height: 40 }, 0.5, apparance)
    const moved = withGeometry(rect, { type: 'rect', x: 110, y: 60, width: 200, height: 80 })
    expect(moved).not.toBe(rect)
    expect(moved.scaled).toMatchObject({ x: 110, y: 60, rx: 310, ry: 140 })
    expect(moved.apparance).toEqual(apparance)
    const polygon = new Polygon([{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 30 }], 2, apparance)
    expect(withGeometry(polygon, { type: 'polygon', points: [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }] }).scaledPointsAsString).toBe('1,2 3,4 5,6')
  })
})

describe('handles', () => {
  const rect = { type: 'rect', x: 10, y: 20, width: 100, height: 50 }
  it('has eight rectangle handles', () => {
    expect(handlesOf(rect).map(h => h.handle)).toEqual(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'])
    expect(handlesOf(rect).find(h => h.handle === 'se')).toMatchObject({ x: 110, y: 70 })
  })
  it('finds a handle within the hit radius', () => {
    expect(handleAt(rect, { x: 112, y: 68 }, 4)).toMatchObject({ handle: 'se' })
    expect(handleAt(rect, { x: 60, y: 45 }, 4)).toBe(null)
  })
  it('has one handle per polygon vertex', () => {
    const polygon = { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }
    expect(handleAt(polygon, { x: 9, y: 1 }, 2)).toMatchObject({ handle: 'vertex', index: 1 })
  })
})

describe('transformGeometry', () => {
  const rect = { type: 'rect', x: 10, y: 20, width: 100, height: 50 }
  it('moves', () => {
    expect(transformGeometry(rect, { handle: 'move' }, 5, -5)).toEqual({ ...rect, x: 15, y: 15 })
  })
  it('resizes from corners and edges', () => {
    expect(transformGeometry(rect, { handle: 'se' }, 20, 10)).toEqual({ type: 'rect', x: 10, y: 20, width: 120, height: 60 })
    expect(transformGeometry(rect, { handle: 'nw' }, 10, 10)).toEqual({ type: 'rect', x: 20, y: 30, width: 90, height: 40 })
    expect(transformGeometry(rect, { handle: 'e' }, 10, 99)).toEqual({ type: 'rect', x: 10, y: 20, width: 110, height: 50 })
  })
  it('keeps a minimum size', () => {
    expect(transformGeometry(rect, { handle: 'w' }, 500, 0, 4)).toMatchObject({ x: 106, width: 4 })
  })
  it('moves a polygon or a single vertex', () => {
    const polygon = { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }
    expect(transformGeometry(polygon, { handle: 'move' }, 1, 2).points).toEqual([{ x: 1, y: 2 }, { x: 11, y: 2 }, { x: 11, y: 12 }])
    expect(transformGeometry(polygon, { handle: 'vertex', index: 2 }, 5, 0).points).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 15, y: 10 }])
  })
})
