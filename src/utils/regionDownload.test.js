import { boundingBox, iiifRegionUrl, saveIiifRegion } from './regionDownload'

describe('region download helpers', () => {
  it('computes clipped integer bounding boxes', () => {
    expect(boundingBox({ type: 'rect', x: 10.4, y: 20.6, width: 100.2, height: 50 }, 1000, 1000)).toEqual({ x: 10, y: 20, width: 101, height: 51 })
    expect(boundingBox({ type: 'polygon', points: [{ x: -5, y: 5 }, { x: 50, y: 2 }, { x: 30, y: 80 }] }, 40, 60)).toEqual({ x: 0, y: 2, width: 40, height: 58 })
    expect(boundingBox({ type: 'rect', x: 200, y: 200, width: 10, height: 10 }, 100, 100)).toBe(null)
  })
  it('builds IIIF region URLs for both API versions', () => {
    const box = { x: 1, y: 2, width: 30, height: 40 }
    expect(iiifRegionUrl('https://i.org/iiif/3/a/', 3, box)).toBe('https://i.org/iiif/3/a/1,2,30,40/max/0/default.jpg')
    expect(iiifRegionUrl('https://i.org/iiif/2/a', 2, box)).toBe('https://i.org/iiif/2/a/1,2,30,40/full/0/default.jpg')
  })
  it('returns the crop URL when the server blocks the browser (CORS)', async () => {
    const result = await saveIiifRegion({
      serviceId: 'https://i.org/iiif/2/a',
      version: 2,
      geometry: { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
      width: 100,
      height: 100,
      fileName: 'fol-a--1',
      fetcher: () => Promise.reject(new TypeError('Failed to fetch'))
    })
    expect(result).toEqual({ saved: false, url: 'https://i.org/iiif/2/a/0,0,10,10/full/0/default.jpg' })
  })
})
