/**
 * Download the image of a region.
 *
 * Geometry is in image pixels: { type: 'rect', x, y, width, height } or
 * { type: 'polygon', points: [{x, y}, ...] }. Rectangles are saved as they
 * are; polygons as their bounding box with everything outside the polygon
 * made transparent (PNG).
 */

/**
 * Integer bounding box of a geometry, clipped to the image.
 * @returns {{x:number,y:number,width:number,height:number}|null}
 */
export const boundingBox = (geometry, imageWidth = Infinity, imageHeight = Infinity) => {
  const xs = geometry.type === 'rect' ? [geometry.x, geometry.x + geometry.width] : geometry.points.map(p => p.x)
  const ys = geometry.type === 'rect' ? [geometry.y, geometry.y + geometry.height] : geometry.points.map(p => p.y)
  const left = Math.max(0, Math.floor(Math.min(...xs)))
  const top = Math.max(0, Math.floor(Math.min(...ys)))
  const right = Math.min(imageWidth, Math.ceil(Math.max(...xs)))
  const bottom = Math.min(imageHeight, Math.ceil(Math.max(...ys)))
  if (right - left < 1 || bottom - top < 1) return null
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * IIIF Image API URL of a region.
 * @param {string} serviceId
 * @param {number} version - Image API version
 * @param {{x:number,y:number,width:number,height:number}} box
 */
export const iiifRegionUrl = (serviceId, version, box) =>
  `${serviceId.replace(/\/+$/, '')}/${box.x},${box.y},${box.width},${box.height}/${version >= 3 ? 'max' : 'full'}/0/default.jpg`

/**
 * Let the browser save a blob as a file.
 */
export const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new window.Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error('The image could not be read.'))
  image.src = src
})

const blobToImage = async (blob) => {
  if (window.createImageBitmap) return window.createImageBitmap(blob)
  const url = URL.createObjectURL(blob)
  try {
    return await loadImage(url)
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
}

const canvasToBlob = (canvas, type) => new Promise((resolve, reject) => {
  canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The region could not be encoded.'))), type)
})

/**
 * Cut a region out of an image.
 * @param {CanvasImageSource} source
 * @param {{x,y,width,height}} sourceBox - part of `source` to use (source pixels)
 * @param {object} geometry - region geometry in image pixels
 * @param {{x,y,width,height}} box - bounding box of the region in image pixels
 * @returns {Promise<Blob>} PNG
 */
export const cropToPng = async (source, sourceBox, geometry, box) => {
  const scale = sourceBox.width / box.width
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(box.width * scale))
  canvas.height = Math.max(1, Math.round(box.height * scale))
  const context = canvas.getContext('2d')
  if (geometry.type === 'polygon') {
    context.beginPath()
    geometry.points.forEach(({ x, y }, index) => {
      const px = (x - box.x) * scale
      const py = (y - box.y) * scale
      index ? context.lineTo(px, py) : context.moveTo(px, py)
    })
    context.closePath()
    context.clip()
  }
  context.drawImage(source, sourceBox.x, sourceBox.y, sourceBox.width, sourceBox.height, 0, 0, canvas.width, canvas.height)
  return canvasToBlob(canvas, 'image/png')
}

/**
 * Save a region of a local image (data URL or blob URL).
 */
export const saveLocalRegion = async ({ imageSrc, geometry, fileName }) => {
  const image = await loadImage(imageSrc)
  const box = boundingBox(geometry, image.naturalWidth, image.naturalHeight)
  if (!box) throw new Error('The region is outside the image.')
  const blob = await cropToPng(image, box, geometry, box)
  downloadBlob(blob, `${fileName}.png`)
  return { saved: true }
}

/**
 * Save a region of a IIIF image. The image server crops the region; when the
 * server does not allow other websites to read it (no CORS), the browser
 * cannot save it directly and the URL of the crop is returned instead, to be
 * opened by the user.
 */
export const saveIiifRegion = async ({ serviceId, version, geometry, width, height, fileName, fetcher = (...args) => window.fetch(...args) }) => {
  const box = boundingBox(geometry, width, height)
  if (!box) throw new Error('The region is outside the image.')
  const url = iiifRegionUrl(serviceId, version, box)
  let response
  try {
    response = await fetcher(url)
  } catch (e) {
    return { saved: false, url }
  }
  if (!response.ok) throw new Error(`The image server responded with ${response.status}.`)
  const blob = await response.blob()
  if (geometry.type === 'rect') {
    downloadBlob(blob, `${fileName}.jpg`)
    return { saved: true }
  }
  // The server may deliver a smaller image than requested (size limits).
  const image = await blobToImage(blob)
  const png = await cropToPng(image, { x: 0, y: 0, width: image.width, height: image.height }, geometry, box)
  downloadBlob(png, `${fileName}.png`)
  return { saved: true }
}

/**
 * Save a region of a plain image on another server (IIIF canvas without an
 * image service).
 */
export const saveRemoteImageRegion = async ({ url, geometry, fileName, fetcher = (...args) => window.fetch(...args) }) => {
  let response
  try {
    response = await fetcher(url)
  } catch (e) {
    return { saved: false, url }
  }
  if (!response.ok) throw new Error(`The server responded with ${response.status}.`)
  const image = await blobToImage(await response.blob())
  const box = boundingBox(geometry, image.width, image.height)
  if (!box) throw new Error('The region is outside the image.')
  const blob = await cropToPng(image, box, geometry, box)
  downloadBlob(blob, `${fileName}.png`)
  return { saved: true }
}
