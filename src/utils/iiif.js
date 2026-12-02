/**
 * Helpers for IIIF resources.
 *
 * Supports:
 *  - IIIF Image API 2 and 3 (info.json), which OpenSeadragon can open directly;
 *  - IIIF Presentation API 3 manifests (and, for backwards compatibility,
 *    Presentation API 2 manifests), from which the user picks a canvas.
 */

const PRESENTATION_2_CONTEXT = 'http://iiif.io/api/presentation/2/context.json'

const asArray = (value) => {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

const contexts = (json) => asArray(json && json['@context']).filter(ctx => typeof ctx === 'string')

/**
 * Turn a IIIF label (v3 language map, v2 string / array / {@value}) into a string.
 * @param {*} label
 * @param {string} [fallback]
 * @returns {string}
 */
export const labelToString = (label, fallback = '') => {
  if (label === undefined || label === null) return fallback
  if (typeof label === 'string') return label
  if (typeof label === 'number') return String(label)
  if (Array.isArray(label)) {
    return label.map(item => labelToString(item)).filter(Boolean).join(', ') || fallback
  }
  if (typeof label === 'object') {
    if ('@value' in label) return String(label['@value'])
    // Presentation 3 language map: prefer English, then "none", then anything.
    const languages = Object.keys(label)
    const preferred = ['en', 'none', ...languages].find(lang => Array.isArray(label[lang]) && label[lang].length)
    if (preferred) return label[preferred].join(', ')
  }
  return fallback
}

/**
 * Detect what kind of IIIF resource the JSON document is.
 * @param {object} json
 * @returns {'manifest3'|'manifest2'|'collection'|'image3'|'image2'|null}
 */
export const detectResourceType = (json) => {
  if (!json || typeof json !== 'object') return null
  const ctx = contexts(json)
  const type = json.type || json['@type']

  if (type === 'Manifest') return 'manifest3'
  if (type === 'sc:Manifest' || (ctx.includes(PRESENTATION_2_CONTEXT) && Array.isArray(json.sequences))) return 'manifest2'
  if (type === 'Collection' || type === 'sc:Collection') return 'collection'
  if (type === 'ImageService3' || ctx.some(c => c.includes('iiif.io/api/image/3'))) return 'image3'
  if (type === 'ImageService2' || type === 'iiif:Image' || ctx.some(c => c.includes('iiif.io/api/image/2') || c.includes('iiif.io/api/image/1'))) return 'image2'
  if (json.protocol === 'http://iiif.io/api/image') return 'image2'
  return null
}

const serviceId = (service) => (service && (service.id || service['@id'])) || null
const serviceType = (service) => (service && (service.type || service['@type'])) || ''

const isImageService = (service) => {
  const type = serviceType(service)
  if (['ImageService1', 'ImageService2', 'ImageService3', 'iiif:ImageProfile'].includes(type)) return true
  const ctx = asArray(service && service['@context']).join(' ')
  if (ctx.includes('iiif.io/api/image')) return true
  return asArray(service && service.profile).some(p => typeof p === 'string' && p.includes('iiif.io/api/image'))
}

const serviceVersion = (service) => {
  if (serviceType(service) === 'ImageService3') return 3
  const ctx = asArray(service && service['@context']).join(' ')
  if (ctx.includes('iiif.io/api/image/3')) return 3
  const profile = asArray(service && service.profile).join(' ')
  if (profile.includes('iiif.io/api/image/3')) return 3
  return 2
}

/**
 * Strip a trailing "/info.json" and trailing slashes from a service id.
 * @param {string} id
 */
export const normaliseServiceId = (id) => id.replace(/\/info\.json$/, '').replace(/\/+$/, '')

/**
 * URL of the full image delivered by a IIIF Image API service.
 * @param {string} id - image service id
 * @param {number} version - Image API version (2 or 3)
 */
export const fullImageUrl = (id, version = 3) =>
  `${normaliseServiceId(id)}/full/${version >= 3 ? 'max' : 'full'}/0/default.jpg`

/**
 * URL of a small thumbnail delivered by a IIIF Image API service.
 */
export const thumbnailUrl = (id, size = 120) => `${normaliseServiceId(id)}/full/!${size},${size}/0/default.jpg`

/**
 * Pick the image body of a Presentation 3 painting annotation.
 * Choice bodies resolve to their first (default) item.
 */
const imageBody = (body) => {
  for (const candidate of asArray(body)) {
    if (!candidate) continue
    if (candidate.type === 'Choice') {
      const picked = imageBody(candidate.items)
      if (picked) return picked
    } else if (
      candidate.type === 'Image' ||
      (typeof candidate.format === 'string' && candidate.format.startsWith('image/')) ||
      asArray(candidate.service).some(isImageService)
    ) {
      return candidate
    }
  }
  return null
}

const describeImage = (body) => {
  if (!body) return null
  const service = asArray(body.service).find(isImageService)
  const id = serviceId(service)
  if (id) {
    const version = serviceVersion(service)
    return {
      serviceId: normaliseServiceId(id),
      serviceVersion: version,
      tileSource: `${normaliseServiceId(id)}/info.json`,
      imageUrl: fullImageUrl(id, version),
      thumbnail: thumbnailUrl(id),
      width: body.width,
      height: body.height
    }
  }
  const url = body.id || body['@id']
  if (!url) return null
  return {
    serviceId: null,
    serviceVersion: null,
    tileSource: { type: 'image', url },
    imageUrl: url,
    thumbnail: url,
    width: body.width,
    height: body.height
  }
}

const thumbnailOf = (resource) => {
  const thumb = asArray(resource && resource.thumbnail)[0]
  if (!thumb) return null
  if (typeof thumb === 'string') return thumb
  return thumb.id || thumb['@id'] || null
}

/**
 * Extract canvases from a Presentation API 3 manifest.
 * @param {object} manifest
 */
const canvasesFromManifest3 = (manifest) => asArray(manifest.items)
  .filter(item => item && item.type === 'Canvas')
  .map((canvas, index) => {
    const annotations = asArray(canvas.items).flatMap(page => asArray(page && page.items))
    const painting = annotations.filter(anno => anno && asArray(anno.motivation).includes('painting'))
    const image = painting.map(anno => describeImage(imageBody(anno.body))).find(Boolean) || null
    return {
      id: canvas.id,
      index,
      label: labelToString(canvas.label, `Canvas ${index + 1}`),
      width: canvas.width,
      height: canvas.height,
      thumbnail: thumbnailOf(canvas) || (image && image.thumbnail),
      image
    }
  })

/**
 * Extract canvases from a Presentation API 2 manifest.
 * @param {object} manifest
 */
const canvasesFromManifest2 = (manifest) => asArray(manifest.sequences)
  .slice(0, 1)
  .flatMap(sequence => asArray(sequence.canvases))
  .map((canvas, index) => {
    const resource = asArray(canvas.images).map(img => img && img.resource).find(Boolean)
    let image = null
    if (resource) {
      const body = resource['@type'] === 'oa:Choice' ? resource.default : resource
      image = describeImage({
        id: body && body['@id'],
        service: body && body.service,
        width: body && body.width,
        height: body && body.height
      })
    }
    return {
      id: canvas['@id'],
      index,
      label: labelToString(canvas.label, `Canvas ${index + 1}`),
      width: canvas.width,
      height: canvas.height,
      thumbnail: thumbnailOf(canvas) || (image && image.thumbnail),
      image
    }
  })

/**
 * Parse a IIIF Presentation manifest (v3 or v2).
 * @param {object} json
 * @param {string} [url] - the URL the manifest was loaded from
 * @returns {{ id: string, label: string, version: number, canvases: Array }}
 */
export const parseManifest = (json, url = null) => {
  const type = detectResourceType(json)
  if (type === 'manifest3') {
    return {
      id: json.id || url,
      label: labelToString(json.label, 'Untitled manifest'),
      version: 3,
      canvases: canvasesFromManifest3(json)
    }
  }
  if (type === 'manifest2') {
    return {
      id: json['@id'] || url,
      label: labelToString(json.label, 'Untitled manifest'),
      version: 2,
      canvases: canvasesFromManifest2(json)
    }
  }
  throw new Error('This document is not a IIIF Presentation manifest.')
}

/**
 * Load a URL and tell what it points to.
 *
 * Resolves with one of:
 *  - { kind: 'manifest', manifest }        IIIF Presentation 2/3 manifest
 *  - { kind: 'image', tileSource, info }   IIIF Image API info.json
 *  - { kind: 'other', tileSource }         anything else (e.g. DZI), passed to OpenSeadragon as-is
 *
 * Rejects when the server answers with an HTTP error or the document is a
 * IIIF Collection.
 *
 * @param {string} url
 * @param {Function} [fetcher]
 */
export const resolveIiifUrl = async (url, fetcher = (...args) => window.fetch(...args)) => {
  let response
  try {
    response = await fetcher(url, { headers: { Accept: 'application/ld+json, application/json;q=0.9, */*;q=0.8' } })
  } catch (error) {
    // Network / CORS failure: still let OpenSeadragon try (it may succeed for
    // tile sources it understands); it reports its own errors.
    return { kind: 'other', tileSource: url, error }
  }
  if (!response.ok) {
    const status = `${response.status} ${response.statusText || ''}`.trim()
    throw new Error(`Could not load the URL – the server responded with ${status}.`)
  }

  let json = null
  try {
    json = JSON.parse(await response.text())
  } catch (e) {
    // Not JSON (e.g. a DZI XML descriptor) – let OpenSeadragon handle it.
    return { kind: 'other', tileSource: url }
  }

  const type = detectResourceType(json)
  if (type === 'manifest3' || type === 'manifest2') {
    return { kind: 'manifest', manifest: parseManifest(json, url) }
  }
  if (type === 'collection') {
    throw new Error('This is a IIIF Collection. Please open one of the manifests it contains.')
  }
  if (type === 'image3' || type === 'image2') {
    const version = type === 'image3' ? 3 : 2
    const id = normaliseServiceId(json.id || json['@id'] || url)
    return {
      kind: 'image',
      tileSource: url,
      info: {
        serviceId: id,
        serviceVersion: version,
        imageUrl: fullImageUrl(id, version),
        width: json.width,
        height: json.height
      }
    }
  }
  return { kind: 'other', tileSource: url }
}

/**
 * Short, human-readable name for a canvas, used for the document title and
 * as a basis for TEI identifiers.
 */
export const canvasFileName = (manifest, canvas) => {
  const label = ((canvas && canvas.label) || '').trim()
  return label || `canvas-${((canvas && canvas.index) || 0) + 1}`
}
