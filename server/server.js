const express = require('express')
const path = require('node:path')
const { installAuth, auditSink } = require('./auth')
const { mongoStore, localStore } = require('./storage')
const applications = require('./routes/applications')

function createApp(store, config = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store'
    })
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.get('Host') || '')) {
      return res.status(403).json({ error: 'Use the localhost address.' })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.get('Origin')
      if ((origin && origin !== req.protocol + '://' + req.get('Host')) || req.get('Sec-Fetch-Site') === 'cross-site') {
        return res.status(403).json({ error: 'Cross-site requests are blocked.' })
      }
      if (!req.is('application/json')) return res.status(415).json({ error: 'Expected JSON.' })
    }
    next()
  })
  app.use(express.json({ limit: '8kb' }))
  const audit = auditSink(config.writeAudit)
  installAuth(app, store, audit, config)
  app.use('/api/applications', applications(store, audit))
  app.use(express.static(path.resolve(__dirname, '../client'), { cacheControl: false }))
  app.use((req, res) => res.status(404).json({ error: 'Not found.' }))
  app.use((err, req, res, next) => {
    const status = [400, 413, 415].includes(err.status) ? err.status : 500
    res.status(status).json({ error: status === 500 ? 'Server error.' : 'Invalid request body.' })
  })
  return app
}

async function start() {
  require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true })
  const port = Number(process.env.PORT || 5000)
  const store = process.env.MONGO_URI ? await mongoStore(process.env.MONGO_URI)
    : localStore(path.join(__dirname, 'tracker.sqlite'))
  const writeAudit = process.env.TRACKER_AUDIT === '1' ? event => console.log(JSON.stringify(event)) : null
  const server = createApp(store, { writeAudit }).listen(port, '127.0.0.1', () =>
    console.error('Tracker ready at http://127.0.0.1:' + port))
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => store.close()))
}

if (require.main === module) start().catch(() => {
  console.error('Startup failed. Check database access and server/.env settings.')
  process.exitCode = 1
})
module.exports = { createApp }
