/**
 * Server-side loader for IIIF JSON documents (Presentation manifests and
 * Image API info.json) from servers that do not send CORS headers.
 *
 * Used by the Vercel function api/iiif-proxy.js and, during development, by
 * src/setupProxy.js. Deliberately narrow so it cannot be used as an open proxy:
 *  - GET of http(s) URLs only, no credentials in the URL;
 *  - hosts must resolve to public IP addresses (no localhost / private
 *    networks / cloud metadata endpoints), also after redirects;
 *  - only JSON documents that look like IIIF are returned, up to 5 MB.
 * Image tiles are not proxied: browsers load them without CORS.
 */
const dns = require('dns').promises
const net = require('net')

const MAX_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 15000
const MAX_REDIRECTS = 3

class ProxyError extends Error {
  constructor (status, message) {
    super(message)
    this.status = status
  }
}

const ipv4ToInt = (ip) => ip.split('.').reduce((acc, part) => (acc * 256) + Number(part), 0)
const inRange = (ip, cidr) => {
  const [base, bits] = cidr.split('/')
  const mask = bits === '0' ? 0 : (~0 << (32 - Number(bits))) >>> 0
  return ((ipv4ToInt(ip) & mask) >>> 0) === ((ipv4ToInt(base) & mask) >>> 0)
}
const PRIVATE_V4 = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.168.0.0/16', '198.18.0.0/15',
  '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4'
]

/**
 * Whether an IP address is private, loopback, link-local or otherwise not
 * on the public internet.
 * @param {string} ip
 */
const isPrivateAddress = (ip) => {
  if (net.isIPv4(ip)) return PRIVATE_V4.some(range => inRange(ip, range))
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase()
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPrivateAddress(mapped[1])
    const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (mappedHex) {
      const [high, low] = [parseInt(mappedHex[1], 16), parseInt(mappedHex[2], 16)]
      return isPrivateAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`)
    }
    return lower === '::' || lower === '::1' ||
      /^f[cd]/.test(lower) || // unique local fc00::/7
      /^fe[89ab]/.test(lower) || // link-local fe80::/10
      /^ff/.test(lower) || // multicast
      lower.startsWith('64:ff9b:') || lower.startsWith('2001:db8')
  }
  return true
}

/**
 * Check that a URL may be fetched. Throws ProxyError otherwise.
 * @param {string} value
 * @param {{ allowPrivate?: boolean, lookup?: Function }} options
 * @returns {Promise<URL>}
 */
const assertAllowedUrl = async (value, { allowPrivate = false, lookup = dns.lookup } = {}) => {
  let url
  try {
    url = new URL(value)
  } catch (e) {
    throw new ProxyError(400, 'The url parameter is not a valid URL.')
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new ProxyError(400, 'Only http and https URLs can be loaded.')
  if (url.username || url.password) throw new ProxyError(400, 'URLs with credentials are not allowed.')
  if (allowPrivate) return url
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (/^localhost$/i.test(host) || /\.localhost$/i.test(host)) throw new ProxyError(403, 'This host is not allowed.')
  const addresses = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => [])
  if (!addresses.length) throw new ProxyError(502, `Could not resolve ${host}.`)
  if (addresses.some(({ address }) => isPrivateAddress(address))) throw new ProxyError(403, 'This host is not allowed.')
  return url
}

/**
 * Whether a parsed JSON document looks like a IIIF resource.
 */
const looksLikeIiif = (json) => {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return false
  const context = JSON.stringify(json['@context'] || '')
  return /iiif/i.test(context) || /iiif/i.test(String(json.protocol || '')) || /iiif/i.test(JSON.stringify(json.profile || ''))
}

const readLimited = async (response) => {
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > MAX_BYTES) throw new ProxyError(413, 'The document is too large.')
  if (!response.body || !response.body.getReader) {
    const text = await response.text()
    if (Buffer.byteLength(text) > MAX_BYTES) throw new ProxyError(413, 'The document is too large.')
    return text
  }
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) {
      reader.cancel().catch(() => {})
      throw new ProxyError(413, 'The document is too large.')
    }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Load a IIIF JSON document.
 * @param {string} target - URL of the manifest / info.json
 * @param {{ allowPrivate?: boolean, fetch?: Function, lookup?: Function }} options
 * @returns {Promise<{ status: number, body: string }>}
 */
const loadIiifJson = async (target, options = {}) => {
  const fetcher = options.fetch || globalThis.fetch
  let url = await assertAllowedUrl(target, options)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    for (let redirects = 0; ; redirects++) {
      let response
      try {
        response = await fetcher(url.href, {
          redirect: 'manual',
          signal: controller.signal,
          headers: { Accept: 'application/ld+json, application/json;q=0.9, */*;q=0.5', 'User-Agent': 'IMA-Image-Annotation-Tool IIIF proxy' }
        })
      } catch (e) {
        throw new ProxyError(502, controller.signal.aborted ? 'The server did not answer in time.' : 'The server could not be reached.')
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        if (!location || redirects >= MAX_REDIRECTS) throw new ProxyError(502, 'Too many redirects.')
        url = await assertAllowedUrl(new URL(location, url).href, options)
        continue
      }
      if (!response.ok) throw new ProxyError(response.status === 404 ? 404 : 502, `The server responded with ${response.status}.`)
      const text = await readLimited(response)
      let json
      try {
        json = JSON.parse(text)
      } catch (e) {
        throw new ProxyError(415, 'Only IIIF JSON documents (manifests, info.json) can be loaded through the proxy.')
      }
      if (!looksLikeIiif(json)) throw new ProxyError(415, 'Only IIIF JSON documents (manifests, info.json) can be loaded through the proxy.')
      return { status: 200, body: text }
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Node (req, res) handler shared by the Vercel function and the dev server.
 */
const handle = async (req, res, options = {}) => {
  const send = (status, body) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.end(body)
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return send(405, JSON.stringify({ error: 'Only GET is supported.' }))
  }
  const target = new URL(req.url, 'http://localhost').searchParams.get('url')
  if (!target) return send(400, JSON.stringify({ error: 'Missing url parameter.' }))
  try {
    const { body } = await loadIiifJson(target, options)
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600')
    return send(200, body)
  } catch (error) {
    const status = error instanceof ProxyError ? error.status : 500
    return send(status, JSON.stringify({ error: error instanceof ProxyError ? error.message : 'The document could not be loaded.' }))
  }
}

module.exports = { loadIiifJson, handle, assertAllowedUrl, isPrivateAddress, looksLikeIiif, ProxyError }
