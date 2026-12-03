import { buildFacsimile, escapeXml, localImageUrl, polygonPoints, rectangleCoordinates, zoneIdBase } from './tei'

const rect = (x, y, rx, ry) => ({ name: 'Rectangle', scaled: { x, y, rx, ry, width: rx - x, height: ry - y } })
const polygon = (points) => ({ name: 'Polygon', scaledPoints: points.map(([x, y]) => ({ x, y })) })

const TEI_NS = 'http://www.tei-c.org/ns/1.0'

/**
 * Parse the snippet the same way it is used: pasted inside a TEI document.
 */
const parseInTei = (snippet) => {
  const xml = `<TEI xmlns="${TEI_NS}">${snippet}</TEI>`
  const doc = new window.DOMParser().parseFromString(xml, 'application/xml')
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0)
  return doc
}

const XML_ID = 'http://www.w3.org/XML/1998/namespace'

describe('buildFacsimile', () => {
  const localImage = { lrx: 1200, lry: 1800, fileName: 'ms_001r.jpg' }

  it('produces only a well-formed <facsimile> element', () => {
    const code = buildFacsimile({ objects: [rect(10, 20, 110, 220)], backgroundSettings: localImage })
    expect(code.startsWith('<facsimile>')).toBe(true)
    expect(code.endsWith('</facsimile>')).toBe(true)
    expect(code).not.toMatch(/<\?xml|<TEI|xmlns/)
    parseInTei(code)
  })

  it('closes every zone element', () => {
    const code = buildFacsimile({ objects: [rect(10, 20, 110, 220), rect(0, 0, 5, 5)], backgroundSettings: localImage })
    const doc = parseInTei(code)
    const zones = doc.getElementsByTagNameNS(TEI_NS, 'zone')
    expect(zones).toHaveLength(2)
    expect(zones[0].parentNode.localName).toBe('surface')
    expect(zones[1].parentNode.localName).toBe('surface')
  })

  it('refers to local images by file name (same folder as the XML)', () => {
    const doc = parseInTei(buildFacsimile({ objects: [], backgroundSettings: localImage }))
    const graphic = doc.getElementsByTagNameNS(TEI_NS, 'graphic')[0]
    expect(graphic.getAttribute('url')).toBe('ms_001r.jpg')
    expect(graphic.getAttribute('width')).toBe('1200px')
    expect(graphic.getAttribute('height')).toBe('1800px')
  })

  it('keeps the original zone identifier convention for local images', () => {
    const doc = parseInTei(buildFacsimile({ objects: [rect(10, 20, 110, 220), rect(1, 1, 50, 50)], backgroundSettings: localImage }))
    const surface = doc.getElementsByTagNameNS(TEI_NS, 'surface')[0]
    const zones = doc.getElementsByTagNameNS(TEI_NS, 'zone')
    expect(surface.getAttributeNS(XML_ID, 'id')).toBe('fol-01r')
    expect(zones[0].getAttributeNS(XML_ID, 'id')).toBe('fol-01r--1')
    expect(zones[1].getAttributeNS(XML_ID, 'id')).toBe('fol-01r--2')
    expect(zones[0].getAttribute('ulx')).toBe('10')
    expect(zones[0].getAttribute('lry')).toBe('220')
  })

  it('writes polygons as TEI points', () => {
    const doc = parseInTei(buildFacsimile({ objects: [polygon([[1, 2], [30.4, 2], [30, 40.6]])], backgroundSettings: localImage }))
    expect(doc.getElementsByTagNameNS(TEI_NS, 'zone')[0].getAttribute('points')).toBe('1,2 30,2 30,41')
  })

  it('escapes file names and keeps identifiers valid', () => {
    const settings = { lrx: 10, lry: 10, fileName: 'a & b <1>.png' }
    const code = buildFacsimile({ objects: [rect(1, 1, 5, 5)], backgroundSettings: settings })
    const doc = parseInTei(code)
    expect(doc.getElementsByTagNameNS(TEI_NS, 'graphic')[0].getAttribute('url')).toBe('a%20&%20b%20<1>.png')
    const id = doc.getElementsByTagNameNS(TEI_NS, 'zone')[0].getAttributeNS(XML_ID, 'id')
    expect(id).toMatch(/^[A-Za-z_][\w.-]*$/)
  })

  it('uses the IIIF image, canvas and label for images from manifests', () => {
    const settings = {
      lrx: 4000,
      lry: 6000,
      fileName: 'f. 1r',
      url: 'https://images.example.org/iiif/3/f1r/info.json',
      iiif: {
        manifestId: 'https://example.org/iiif/ms-1/manifest.json',
        manifestLabel: 'Psalter',
        canvasId: 'https://example.org/iiif/ms-1/canvas/f1r?a=1&b=2',
        canvasLabel: 'f. 1r',
        serviceId: 'https://images.example.org/iiif/3/f1r',
        serviceVersion: 3,
        imageUrl: 'https://images.example.org/iiif/3/f1r/full/max/0/default.jpg'
      }
    }
    const code = buildFacsimile({ objects: [rect(100, 100, 200, 200)], backgroundSettings: settings })
    expect(code).toContain('&amp;b=2')
    const doc = parseInTei(code)
    const surface = doc.getElementsByTagNameNS(TEI_NS, 'surface')[0]
    expect(surface.getAttribute('sameAs')).toBe('https://example.org/iiif/ms-1/canvas/f1r?a=1&b=2')
    expect(surface.getAttributeNS(XML_ID, 'id')).toBe('fol-f.-1r')
    expect(doc.getElementsByTagNameNS(TEI_NS, 'label')[0].textContent).toBe('f. 1r')
    const graphic = doc.getElementsByTagNameNS(TEI_NS, 'graphic')[0]
    expect(graphic.getAttribute('url')).toBe('https://images.example.org/iiif/3/f1r/full/max/0/default.jpg')
    expect(graphic.getAttribute('mimeType')).toBe('image/jpeg')
    expect(doc.getElementsByTagNameNS(TEI_NS, 'zone')[0].getAttributeNS(XML_ID, 'id')).toBe('fol-f.-1r--1')
  })

  it('skips zones without an area but keeps numbering stable', () => {
    const code = buildFacsimile({ objects: [rect(5, 5, 5, 50), rect(1, 1, 20, 20)], backgroundSettings: localImage })
    const zones = parseInTei(code).getElementsByTagNameNS(TEI_NS, 'zone')
    expect(zones).toHaveLength(1)
    expect(zones[0].getAttributeNS(XML_ID, 'id')).toBe('fol-01r--2')
  })
})

describe('categories', () => {
  const categories = [{ id: 'a', name: 'Initial', type: 'initial', color: '#D85A30' }, { id: 'r', name: 'Region', type: '', color: '#1E3E6F' }]
  it('writes the category as zone/@type', () => {
    const initial = { ...rect(1, 1, 20, 20), category: 'a' }
    const plain = { ...rect(30, 30, 50, 50), category: 'r' }
    const legacy = rect(60, 60, 80, 80)
    const zones = parseInTei(buildFacsimile({ objects: [initial, plain, legacy], backgroundSettings: { lrx: 100, lry: 100, fileName: '001.jpg' }, categories }))
      .getElementsByTagNameNS(TEI_NS, 'zone')
    expect(zones[0].getAttribute('type')).toBe('initial')
    expect(zones[1].hasAttribute('type')).toBe(false)
    expect(zones[2].hasAttribute('type')).toBe(false)
  })
})

describe('helpers', () => {
  it('normalises and clips rectangles', () => {
    expect(rectangleCoordinates({ x: 50, y: 60, rx: -10, ry: 10 }, 100, 100)).toEqual({ ulx: 0, uly: 10, lrx: 50, lry: 60 })
    expect(rectangleCoordinates({ x: 10, y: 10, rx: 10, ry: 30 }, 100, 100)).toBe(null)
  })

  it('needs at least three distinct polygon points', () => {
    expect(polygonPoints([{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 }], 10, 10)).toBe(null)
    expect(polygonPoints([{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 5 }, { x: 1, y: 1 }], 10, 10)).toBe('1,1 5,1 5,5')
  })

  it('escapes XML special characters', () => {
    expect(escapeXml('a&b<c>"d\'')).toBe('a&amp;b&lt;c&gt;&quot;d&apos;')
  })

  it('builds relative URLs for local images', () => {
    expect(localImageUrl('C:\\fakepath\\scan 01#2.jpg')).toBe('scan%2001%232.jpg')
    expect(localImageUrl('folio.png')).toBe('folio.png')
  })

  it('creates NCName identifiers', () => {
    expect(zoneIdBase({ fileName: '001.jpg' })).toBe('fol-001')
    expect(zoneIdBase({ fileName: 'noextension' })).toBe('fol-ion')
    expect(zoneIdBase({ fileName: 'ab c.jpg' })).toBe('fol-b-c')
    expect(zoneIdBase({ iiif: { canvasLabel: '12 v' } })).toBe('fol-12-v')
  })
})
