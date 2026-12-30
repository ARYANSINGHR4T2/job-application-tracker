const { randomBytes, scrypt, timingSafeEqual, createHash, createHmac } = require('node:crypto')
const derive = require('node:util').promisify(scrypt)
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const digest = token => createHash('sha256').update(token).digest('hex')
const cookieName = 'tracker_session'
const lifetime = 8 * 60 * 60 * 1000
const dummy = randomBytes(16).toString('hex') + '.' + randomBytes(32).toString('hex')

async function passwordRecord(password, salt = randomBytes(16).toString('hex')) {
  const hash = await derive(password, salt, 32, options)
  return salt + '.' + hash.toString('hex')
}

function auditSink(write) {
  const key = randomBytes(32)
  const tag = input => createHmac('sha256', key).update(input).digest('hex').slice(0, 20)
  return (req, event, username) => {
    if (write) write({ time: new Date().toISOString(), event, client: tag('ip/' + req.ip),
      account: tag('user/' + username) })
  }
}

function installAuth(app, store, audit, { clock = Date.now, limit = 20 } = {}) {
  const sessions = new Map()
  const attempts = new Map()
  const flags = { path: '/', httpOnly: true, sameSite: 'strict' }
  function prune(now) {
    for (const [key, info] of sessions) if (info.expires <= now) sessions.delete(key)
    for (const [key, bucket] of attempts) if (bucket.expires <= now) attempts.delete(key)
  }
  app.use('/api', (req, res, next) => {
    const token = /(?:^|;\s*)tracker_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
    prune(clock())
    if (token) {
      req.sessionKey = digest(token)
      req.user = sessions.get(req.sessionKey)?.user
    }
    next()
  })
  for (const mode of ['login', 'register']) {
    app.post('/api/' + mode, async (req, res) => {
      const now = clock()
      const bucket = attempts.get(req.ip) || { count: 0, expires: now + 60_000 }
      attempts.set(req.ip, bucket)
      if (++bucket.count > limit) {
        return res.set('Retry-After', String(Math.ceil((bucket.expires - now) / 1000)))
          .status(429).json({ error: 'Too many attempts. Please wait a minute.' })
      }
      const { username: raw, password } = req.body || {}
      const username = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
      if (!/^[a-z0-9_-]{3,32}$/.test(username) || typeof password !== 'string' ||
          password.length < 12 || password.length > 128) {
        return res.status(400).json({ error: 'Use a 3–32 character username and a 12–128 character password.' })
      }
      let user
      if (mode === 'register') {
        user = await store.register(username, await passwordRecord(password))
        if (!user) return res.status(409).json({ error: 'That username is already taken.' })
      } else {
        user = await store.find(username)
        const record = user?.password || dummy
        const actual = await passwordRecord(password, record.split('.')[0])
        if (!timingSafeEqual(Buffer.from(record), Buffer.from(actual)) || !user) {
          audit(req, 'login_failure', username)
          return res.status(401).json({ error: 'Incorrect username or password.' })
        }
        audit(req, 'login_success', username)
      }
      const token = randomBytes(32).toString('hex')
      const identity = { id: user.id, username }
      sessions.delete(req.sessionKey)
      sessions.set(digest(token), { user: identity, expires: clock() + lifetime })
      res.cookie(cookieName, token, { ...flags, secure: req.secure, maxAge: lifetime })
        .status(mode === 'register' ? 201 : 200).json({ username })
    })
  }
  app.post('/api/logout', (req, res) => {
    sessions.delete(req.sessionKey)
    res.clearCookie(cookieName, flags).status(204).end()
  })
  app.get('/api/session', (req, res) => res.json({ username: req.user?.username ?? null }))
  app.use('/api', (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Sign in to continue.' }))
}

module.exports = { installAuth, auditSink }
