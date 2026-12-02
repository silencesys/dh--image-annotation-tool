/**
 * @jest-environment node
 */
// Tests for the server-side IIIF proxy in api/_lib/iiifProxy.js.
const { loadIiifJson, handle, isPrivateAddress } = require('../../api/_lib/iiifProxy')

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }]
const response = (status, body, headers = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (name) => headers[name.toLowerCase()] || null },
  body: null,
  text: async () => body
})
const info = JSON.stringify({ '@context': 'http://iiif.io/api/image/2/context.json', '@id': 'https://img.example.org/iiif/2/a', protocol: 'http://iiif.io/api/image' })

describe('isPrivateAddress', () => {
  it('rejects internal addresses', () => {
    ['127.0.0.1', '10.0.0.1', '172.16.5.4', '192.168.0.1', '169.254.169.254', '100.64.1.1', '0.0.0.0', '::1', 'fd12::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:7f00:1']
      .forEach(ip => expect(isPrivateAddress(ip)).toBe(true))
  })
  it('accepts public addresses', () => {
    ['8.8.8.8', '93.184.216.34', '2606:4700::1111'].forEach(ip => expect(isPrivateAddress(ip)).toBe(false))
  })
})

describe('loadIiifJson', () => {
  it('loads a IIIF info.json', async () => {
    const fetch = jest.fn(async () => response(200, info))
    await expect(loadIiifJson('https://img.example.org/iiif/2/a/info.json', { fetch, lookup: publicLookup })).resolves.toEqual({ status: 200, body: info })
  })
  it('refuses non-http URLs, credentials and local hosts', async () => {
    const fetch = jest.fn()
    await expect(loadIiifJson('file:///etc/passwd', { fetch })).rejects.toMatchObject({ status: 400 })
    await expect(loadIiifJson('https://user:pw@example.org/', { fetch, lookup: publicLookup })).rejects.toMatchObject({ status: 400 })
    await expect(loadIiifJson('http://localhost:8080/info.json', { fetch })).rejects.toMatchObject({ status: 403 })
    await expect(loadIiifJson('http://169.254.169.254/latest/meta-data', { fetch })).rejects.toMatchObject({ status: 403 })
    await expect(loadIiifJson('https://internal.example.org/x', { fetch, lookup: async () => [{ address: '10.1.1.1' }] })).rejects.toMatchObject({ status: 403 })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('checks redirect targets too', async () => {
    const fetch = jest.fn(async () => response(302, '', { location: 'http://127.0.0.1/secret' }))
    await expect(loadIiifJson('https://img.example.org/a', { fetch, lookup: publicLookup })).rejects.toMatchObject({ status: 403 })
  })
  it('follows allowed redirects', async () => {
    const fetch = jest.fn()
      .mockResolvedValueOnce(response(301, '', { location: '/iiif/2/a/info.json' }))
      .mockResolvedValueOnce(response(200, info))
    await expect(loadIiifJson('https://img.example.org/old', { fetch, lookup: publicLookup })).resolves.toMatchObject({ status: 200 })
    expect(fetch.mock.calls[1][0]).toBe('https://img.example.org/iiif/2/a/info.json')
  })
  it('only returns IIIF JSON', async () => {
    const html = jest.fn(async () => response(200, '<html></html>'))
    await expect(loadIiifJson('https://example.org/', { fetch: html, lookup: publicLookup })).rejects.toMatchObject({ status: 415 })
    const otherJson = jest.fn(async () => response(200, '{"secret": true}'))
    await expect(loadIiifJson('https://example.org/api', { fetch: otherJson, lookup: publicLookup })).rejects.toMatchObject({ status: 415 })
  })
  it('refuses documents over 5 MB', async () => {
    const big = jest.fn(async () => response(200, info, { 'content-length': String(6 * 1024 * 1024) }))
    await expect(loadIiifJson('https://example.org/big.json', { fetch: big, lookup: publicLookup })).rejects.toMatchObject({ status: 413 })
  })
  it('passes on upstream errors', async () => {
    const missing = jest.fn(async () => response(404, 'nope'))
    await expect(loadIiifJson('https://example.org/missing.json', { fetch: missing, lookup: publicLookup })).rejects.toMatchObject({ status: 404 })
  })
})

describe('handle', () => {
  const res = () => {
    const r = { headers: {}, setHeader: (k, v) => { r.headers[k] = v }, end: (b) => { r.body = b } }
    return r
  }
  it('answers GET requests with the document and no CORS header', async () => {
    const r = res()
    await handle({ method: 'GET', url: '/api/iiif-proxy?url=' + encodeURIComponent('https://img.example.org/iiif/2/a/info.json') }, r, { fetch: async () => response(200, info), lookup: publicLookup })
    expect(r.statusCode).toBe(200)
    expect(r.body).toBe(info)
    expect(r.headers['Access-Control-Allow-Origin']).toBeUndefined()
  })
  it('rejects other methods and missing url', async () => {
    const post = res(); await handle({ method: 'POST', url: '/api/iiif-proxy' }, post)
    expect(post.statusCode).toBe(405)
    const empty = res(); await handle({ method: 'GET', url: '/api/iiif-proxy' }, empty)
    expect(empty.statusCode).toBe(400)
  })
})
