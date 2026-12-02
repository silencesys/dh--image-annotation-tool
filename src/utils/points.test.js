import { removeDuplicatePoints } from './points'

describe('removeDuplicatePoints', () => {
  it('merges the double point of a double-click', () => {
    const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 10.5, y: 10.5 }]
    expect(removeDuplicatePoints(points, 2)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }])
  })
  it('drops a last point lying on the first one', () => {
    const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 1, y: 1 }]
    expect(removeDuplicatePoints(points, 2)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }])
  })
  it('keeps distinct points', () => {
    const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]
    expect(removeDuplicatePoints(points, 2)).toEqual(points)
  })
})
