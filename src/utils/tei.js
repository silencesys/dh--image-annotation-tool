/**
 * TEI P5 serialisation of marked zones.
 *
 * Produces a <facsimile> element that is well-formed XML and valid against
 * tei_all, ready to be pasted inside a TEI document (the snippet inherits the
 * TEI namespace from the document it is pasted into).
 */

/**
 * Escape a value for use inside a double-quoted XML attribute.
 * @param {*} value
 */
export const escapeXml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')
  // Characters not allowed in XML 1.0.
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')

/**
 * Make a string usable inside an xml:id (NCName characters only).
 * Whitespace and other characters are replaced by "-".
 * @param {string} value
 */
export const toNCNamePart = (value) => String(value ?? '')
  .normalize('NFC')
  .replace(/[^\p{L}\p{N}._-]+/gu, '-')
  .replace(/-{2,}/g, '-')
  .replace(/^[-.]+|[-.]+$/g, '')

/**
 * Make sure the identifier is a valid NCName (must not start with a digit,
 * ".", or "-").
 * @param {string} id
 */
export const toNCName = (id) => {
  const cleaned = String(id ?? '').replace(/[^\p{L}\p{N}._-]+/gu, '-')
  return /^[\p{L}_]/u.test(cleaned) ? cleaned : `id-${cleaned}`
}

/**
 * Base used to build zone identifiers.
 *
 * Local images keep the original IMA convention (`fol-` + last three
 * characters of the file name before the first dot, e.g. "ms_001r.jpg" →
 * "fol-01r--1") so existing @facs references keep working. Images opened from
 * a IIIF manifest use the whole canvas label (e.g. "f. 12r" → "fol-f-12r--1").
 */
export const zoneIdBase = (backgroundSettings = {}) => {
  const { iiif, fileName } = backgroundSettings
  if (iiif && iiif.canvasLabel) {
    return toNCName(`fol-${toNCNamePart(iiif.canvasLabel) || 'canvas'}`)
  }
  const name = String(fileName || 'image')
  const withoutExtension = name.indexOf('.') > 0 ? name.substring(0, name.indexOf('.')) : name
  const part = toNCNamePart(withoutExtension.substring(withoutExtension.length - 3)) || 'img'
  return toNCName(`fol-${part}`)
}

const round = (value) => Math.round(Number(value) || 0)
const clamp = (value, min, max) => (max > min ? Math.min(Math.max(value, min), max) : value)

/**
 * Coordinates of a rectangle zone, normalised so that ulx < lrx and
 * uly < lry and clipped to the surface.
 */
export const rectangleCoordinates = (scaled, width, height) => {
  const x1 = clamp(round(Math.min(scaled.x, scaled.rx)), 0, width)
  const x2 = clamp(round(Math.max(scaled.x, scaled.rx)), 0, width)
  const y1 = clamp(round(Math.min(scaled.y, scaled.ry)), 0, height)
  const y2 = clamp(round(Math.max(scaled.y, scaled.ry)), 0, height)
  if (x2 - x1 < 1 || y2 - y1 < 1) return null
  return { ulx: x1, uly: y1, lrx: x2, lry: y2 }
}

/**
 * The @points value of a polygon zone ("x,y x,y x,y ..."). TEI requires at
 * least three points.
 */
export const polygonPoints = (points, width, height) => {
  const rounded = (points || []).map(({ x, y }) => [clamp(round(x), 0, width), clamp(round(y), 0, height)])
  // Drop consecutive duplicates.
  const unique = rounded.filter((point, index) => {
    const previous = rounded[index - 1]
    return !previous || previous[0] !== point[0] || previous[1] !== point[1]
  })
  if (unique.length > 1) {
    const [first, last] = [unique[0], unique[unique.length - 1]]
    if (first[0] === last[0] && first[1] === last[1]) unique.pop()
  }
  if (unique.length < 3) return null
  return unique.map(point => point.join(',')).join(' ')
}

/**
 * Convert a drawn object (Rectangle, OSDRectangle, Polygon) into zone
 * attributes.
 */
const zoneAttributes = (object, width, height) => {
  switch (object && object.name) {
    case 'Rectangle': {
      const coords = rectangleCoordinates(object.scaled, width, height)
      return coords && { ulx: coords.ulx, uly: coords.uly, lrx: coords.lrx, lry: coords.lry }
    }
    case 'Polygon': {
      const points = polygonPoints(object.scaledPoints, width, height)
      return points && { points }
    }
    default:
      return null
  }
}

const attributes = (attrs) => Object.entries(attrs)
  .filter(([, value]) => value !== undefined && value !== null && value !== '')
  .map(([name, value]) => ` ${name}="${escapeXml(value)}"`)
  .join('')

/**
 * Relative URL of a local image. The image is expected to sit in the same
 * folder as the TEI file, so only the file name is used. Characters that are
 * not allowed in a TEI pointer (whitespace) or that would change the meaning
 * of a relative URL ("%", "#", "?") are percent-encoded.
 * @param {string} fileName
 */
export const localImageUrl = (fileName) => String(fileName || 'image')
  .split(/[\\/]/).pop()
  .replace(/%/g, '%25')
  .replace(/#/g, '%23')
  .replace(/\?/g, '%3F')
  .replace(/\s/g, (c) => encodeURIComponent(c))

/**
 * URL used for the <graphic> element.
 */
const graphicFor = (backgroundSettings) => {
  const { iiif, fileName } = backgroundSettings
  if (iiif && iiif.imageUrl) {
    return { url: iiif.imageUrl, mimeType: iiif.imageUrl.endsWith('.jpg') ? 'image/jpeg' : undefined }
  }
  if (backgroundSettings.url) {
    // Remote, non-IIIF source (e.g. DZI): keep the absolute URL.
    return { url: String(backgroundSettings.url).replace(/\s/g, (c) => encodeURIComponent(c)) }
  }
  return { url: localImageUrl(fileName) }
}

/**
 * Build the <facsimile> TEI snippet.
 * @param {object} params
 * @param {Array} params.objects - drawn objects
 * @param {object} params.backgroundSettings - current background (size, file name, IIIF info)
 * @param {Array} [params.categories] - region categories; their `type` becomes the zone's @type
 * @returns {string}
 */
export const buildFacsimile = ({ objects = [], backgroundSettings = {}, categories = [] }) => {
  const width = round(backgroundSettings.lrx)
  const height = round(backgroundSettings.lry)
  const base = zoneIdBase(backgroundSettings)
  const { iiif } = backgroundSettings
  const graphic = graphicFor(backgroundSettings)

  const surfaceAttrs = {
    'xml:id': base,
    ulx: 0,
    uly: 0,
    lrx: width,
    lry: height,
    sameAs: iiif && iiif.canvasId
  }
  const graphicAttrs = {
    url: graphic.url,
    mimeType: graphic.mimeType,
    width: width > 0 ? `${width}px` : undefined,
    height: height > 0 ? `${height}px` : undefined
  }

  const lines = []
  lines.push('<facsimile>')
  lines.push(`  <surface${attributes(surfaceAttrs)}>`)
  if (iiif && (iiif.canvasLabel || iiif.manifestId)) {
    lines.push(`    <label>${escapeXml(iiif.canvasLabel || iiif.manifestLabel)}</label>`)
  }
  lines.push(`    <graphic${attributes(graphicAttrs)}/>`)
  objects.forEach((object, index) => {
    const zone = zoneAttributes(object, width, height)
    if (zone) {
      const category = object.category && categories.find(c => c.id === object.category)
      lines.push(`    <zone${attributes({ 'xml:id': `${base}--${index + 1}`, type: category ? category.type : undefined, ...zone })}/>`)
    }
  })
  lines.push('  </surface>')
  lines.push('</facsimile>')
  return lines.join('\n')
}
