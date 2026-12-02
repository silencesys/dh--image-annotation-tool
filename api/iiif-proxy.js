/**
 * Vercel function: GET /api/iiif-proxy?url=<IIIF manifest or info.json URL>
 *
 * Loads IIIF JSON documents from servers that do not allow cross-origin
 * requests (no CORS headers). See api/_lib/iiifProxy.js for the limits.
 * No CORS headers are sent, so only this app (same origin) can use it.
 */
const { handle } = require('./_lib/iiifProxy')

module.exports = (req, res) => handle(req, res)
