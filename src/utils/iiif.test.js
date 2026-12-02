import manifestV3 from './__fixtures__/manifest-v3.json'
import manifestV2 from './__fixtures__/manifest-v2.json'
import { detectResourceType, labelToString, parseManifest, resolveIiifUrl, fullImageUrl, loadTileSource } from './iiif'

const jsonResponse = (body, ok = true) => () => Promise.resolve({
  ok,
  status: ok ? 200 : 404,
  statusText: ok ? 'OK' : 'Not Found',
  text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body))
})

describe('labelToString', () => {
  it('reads Presentation 3 language maps, preferring English', () => {
    expect(labelToString({ cs: ['Žaltář'], en: ['Psalter'] })).toBe('Psalter')
    expect(labelToString({ none: ['f. 1r'] })).toBe('f. 1r')
    expect(labelToString({ de: ['Blatt'] })).toBe('Blatt')
  })
  it('reads Presentation 2 labels', () => {
    expect(labelToString('1r')).toBe('1r')
    expect(labelToString({ '@value': 'x', '@language': 'en' })).toBe('x')
    expect(labelToString(undefined, 'fallback')).toBe('fallback')
  })
})

describe('detectResourceType', () => {
  it('detects manifests and image services', () => {
    expect(detectResourceType(manifestV3)).toBe('manifest3')
    expect(detectResourceType(manifestV2)).toBe('manifest2')
    expect(detectResourceType({ '@context': 'http://iiif.io/api/image/3/context.json', id: 'x', type: 'ImageService3' })).toBe('image3')
    expect(detectResourceType({ '@context': 'http://iiif.io/api/image/2/context.json', '@id': 'x', protocol: 'http://iiif.io/api/image' })).toBe('image2')
    expect(detectResourceType({ type: 'Collection' })).toBe('collection')
    expect(detectResourceType({ hello: 'world' })).toBe(null)
  })
})

describe('parseManifest (Presentation 3)', () => {
  const manifest = parseManifest(manifestV3)

  it('reads manifest metadata', () => {
    expect(manifest.version).toBe(3)
    expect(manifest.id).toBe('https://example.org/iiif/ms-1/manifest.json')
    expect(manifest.label).toBe('Psalter & Hours')
    expect(manifest.canvases).toHaveLength(3)
  })

  it('uses the Image API 3 service of a painting annotation', () => {
    const [canvas] = manifest.canvases
    expect(canvas.label).toBe('f. 1r')
    expect(canvas.id).toBe('https://example.org/iiif/ms-1/canvas/f1r')
    expect(canvas.image).toMatchObject({
      serviceId: 'https://images.example.org/iiif/3/f1r',
      serviceVersion: 3,
      tileSource: 'https://images.example.org/iiif/3/f1r/info.json',
      imageUrl: 'https://images.example.org/iiif/3/f1r/full/max/0/default.jpg'
    })
  })

  it('picks the first item of a Choice and handles Image API 2 services', () => {
    const canvas = manifest.canvases[1]
    expect(canvas.thumbnail).toBe('https://example.org/thumbs/f1v.jpg')
    expect(canvas.image).toMatchObject({
      serviceId: 'https://images.example.org/iiif/2/f1v-natural',
      serviceVersion: 2,
      tileSource: 'https://images.example.org/iiif/2/f1v-natural/info.json',
      imageUrl: 'https://images.example.org/iiif/2/f1v-natural/full/full/0/default.jpg'
    })
  })

  it('falls back to a static image when there is no image service', () => {
    const canvas = manifest.canvases[2]
    expect(canvas.label).toBe('Canvas 3')
    expect(canvas.image.tileSource).toEqual({ type: 'image', url: 'https://example.org/static/f2r.png' })
    expect(canvas.image.serviceId).toBe(null)
  })
})

describe('parseManifest (Presentation 2)', () => {
  it('reads canvases from the first sequence', () => {
    const manifest = parseManifest(manifestV2)
    expect(manifest.version).toBe(2)
    expect(manifest.canvases).toHaveLength(1)
    expect(manifest.canvases[0].label).toBe('1r')
    expect(manifest.canvases[0].image.tileSource).toBe('https://images.example.org/iiif/2/p1/info.json')
  })

  it('rejects documents that are not manifests', () => {
    expect(() => parseManifest({ type: 'ImageService3' })).toThrow()
  })
})

describe('resolveIiifUrl', () => {
  it('resolves manifests', async () => {
    const result = await resolveIiifUrl('https://example.org/m.json', jsonResponse(manifestV3))
    expect(result.kind).toBe('manifest')
    expect(result.manifest.canvases).toHaveLength(3)
  })

  it('resolves Image API info.json', async () => {
    const info = { '@context': 'http://iiif.io/api/image/3/context.json', id: 'https://img.example.org/iiif/3/a', type: 'ImageService3', width: 10, height: 20 }
    const result = await resolveIiifUrl('https://img.example.org/iiif/3/a/info.json', jsonResponse(info))
    expect(result.kind).toBe('image')
    expect(result.tileSource).toBe('https://img.example.org/iiif/3/a/info.json')
    expect(result.info.imageUrl).toBe(fullImageUrl('https://img.example.org/iiif/3/a', 3))
  })

  it('passes non-JSON sources (DZI) through to OpenSeadragon', async () => {
    const result = await resolveIiifUrl('https://example.org/image.dzi', jsonResponse('<Image xmlns="http://schemas.microsoft.com/deepzoom/2008"/>'))
    expect(result).toEqual({ kind: 'other', tileSource: 'https://example.org/image.dzi' })
  })

  it('reports HTTP errors', async () => {
    await expect(resolveIiifUrl('https://example.org/missing.json', jsonResponse('', false))).rejects.toThrow(/404/)
  })

  it('refuses collections with a helpful message', async () => {
    await expect(resolveIiifUrl('https://example.org/c.json', jsonResponse({ '@context': 'http://iiif.io/api/presentation/3/context.json', type: 'Collection' })))
      .rejects.toThrow(/Collection/)
  })
})

describe('CORS proxy fallback', () => {
  const info = { '@context': 'http://iiif.io/api/image/2/context.json', '@id': 'https://img.example.org/iiif/2/a', protocol: 'http://iiif.io/api/image', width: 10, height: 20 }
  const jsonOk = (body) => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    text: () => Promise.resolve(JSON.stringify(body)),
    json: () => Promise.resolve(body)
  })
  // The browser blocks the direct request (CORS); the proxy answers.
  const corsBlocked = (proxyAnswer) => jest.fn((url) => url.startsWith('/api/iiif-proxy?url=')
    ? Promise.resolve(proxyAnswer)
    : Promise.reject(new TypeError('Failed to fetch')))

  it('loads manifests through the proxy when CORS blocks them', async () => {
    const fetcher = corsBlocked(jsonOk(manifestV3))
    const result = await resolveIiifUrl('https://example.org/m.json', fetcher)
    expect(result.kind).toBe('manifest')
    expect(result.viaProxy).toBe(true)
    expect(fetcher).toHaveBeenLastCalledWith('/api/iiif-proxy?url=https%3A%2F%2Fexample.org%2Fm.json', expect.anything())
  })

  it('does not use the proxy when the direct request works', async () => {
    const fetcher = jest.fn(() => Promise.resolve(jsonOk(manifestV3)))
    const result = await resolveIiifUrl('https://example.org/m.json', fetcher)
    expect(result.viaProxy).toBe(false)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('explains when the proxy cannot load the document either', async () => {
    const failed = { ok: false, status: 415, headers: { get: () => 'application/json' }, json: () => Promise.resolve({ error: 'Only IIIF JSON documents can be loaded.' }) }
    await expect(resolveIiifUrl('https://example.org/x.dzi', corsBlocked(failed))).rejects.toThrow(/CORS.*Only IIIF JSON/)
  })

  it('falls back to OpenSeadragon when there is no proxy (HTML answer)', async () => {
    const html = { ok: true, status: 200, headers: { get: () => 'text/html' }, text: () => Promise.resolve('<!doctype html>') }
    const result = await resolveIiifUrl('https://example.org/a/info.json', corsBlocked(html))
    expect(result.kind).toBe('other')
  })

  it('gives OpenSeadragon the info.json loaded through the proxy', async () => {
    const tileSource = await loadTileSource('https://img.example.org/iiif/2/a/info.json', null, corsBlocked(jsonOk(info)))
    expect(tileSource).toMatchObject({ '@id': 'https://img.example.org/iiif/2/a', width: 10 })
  })

  it('adds a missing service id', async () => {
    const { '@id': omitted, ...withoutId } = info
    const tileSource = await loadTileSource('https://img.example.org/iiif/2/a/info.json', null, corsBlocked(jsonOk(withoutId)))
    expect(tileSource['@id']).toBe('https://img.example.org/iiif/2/a')
  })

  it('upgrades an http service id to https on https pages (mixed content)', async () => {
    const original = window.location
    delete window.location
    window.location = { protocol: 'https:' }
    try {
      const httpInfo = { ...info, '@id': 'http://manuscripta.at/iiif/2/AT%2F5000%2FAT5000-25%2FAT5000-25_003v.jpg' }
      const tileSource = await loadTileSource('https://manuscripta.at/cantaloupe/iiif/2/AT!5000!AT5000-25!AT5000-25_003v.jpg/info.json', null, corsBlocked(jsonOk(httpInfo)))
      expect(tileSource['@id']).toBe('https://manuscripta.at/iiif/2/AT%2F5000%2FAT5000-25%2FAT5000-25_003v.jpg')
    } finally {
      window.location = original
    }
  })

  it('keeps plain images and non-IIIF sources as they are', async () => {
    expect(await loadTileSource('https://e.org/a.png', 'image')).toEqual({ type: 'image', url: 'https://e.org/a.png' })
    const xml = { ok: true, status: 200, headers: { get: () => 'application/xml' }, text: () => Promise.resolve('<Image/>') }
    expect(await loadTileSource('https://e.org/a.dzi', null, () => Promise.resolve(xml))).toBe('https://e.org/a.dzi')
  })
})
