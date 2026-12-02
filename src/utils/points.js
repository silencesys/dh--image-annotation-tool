/**
 * Remove points that are (almost) on top of the previous one, and a last
 * point that lies on the first one. A double-click adds the same point twice
 * before it finishes a polygon, so this keeps the polygon clean.
 * @param {Array<{x:number,y:number}>} points
 * @param {number} minDistance - points closer than this are merged
 * @returns {Array<{x:number,y:number}>}
 */
export const removeDuplicatePoints = (points, minDistance = 0) => {
  const close = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= minDistance
  const result = points.filter((point, index) => index === 0 || !close(point, points[index - 1]))
  while (result.length > 1 && close(result[result.length - 1], result[0])) {
    result.pop()
  }
  return result
}
