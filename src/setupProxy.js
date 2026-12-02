/**
 * Development server only (npm start): serves the IIIF CORS proxy at
 * /api/iiif-proxy, like the Vercel function in api/iiif-proxy.js does in
 * production. Set IIIF_PROXY_ALLOW_PRIVATE=1 to allow local test servers.
 */
const { handle } = require('../api/_lib/iiifProxy')

module.exports = function (app) {
  app.get('/api/iiif-proxy', (req, res) => {
    handle(req, res, { allowPrivate: process.env.IIIF_PROXY_ALLOW_PRIVATE === '1' })
  })
}
