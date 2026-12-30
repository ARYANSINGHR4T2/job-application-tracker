const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { createApp } = require('../server')
const { localStore, mongoStore } = require('../storage')

const mongo = process.env.TEST_MONGO === '1'
let shared
before(async () => {
  if (mongo) {
    // CI uses a throwaway service, never the normal MONGO_URI.
    shared = await mongoStore('mongodb://127.0.0.1:27017/ci_' + require('node:crypto').randomUUID().replaceAll('-', ''))
  }
})
after(async () => { if (shared) await shared.close() })

async function fixture(t, config) {
  const store = shared || localStore()
  const app = createApp(store, config)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    if (!shared) store.close()
  })
  return async (path, method = 'GET', data, cookie, headers = {}) => {
    const result = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
      body: data === undefined ? undefined : JSON.stringify(data)
    })
    const raw = result.headers.get('set-cookie')
    return { status: result.status, body: result.status === 204 ? null : await result.json(),
      cookie: raw?.split(';')[0], raw }
  }
}
const credentials = username => ({ username, password: 'a long test phrase' })
const job = { company: 'Acme', role: 'Developer', appliedDate: '2026-01-02' }

test('private routes require an account and mutations require same-origin JSON', async t => {
  const call = await fixture(t)
  assert.equal((await call('applications')).status, 401)
  assert.equal((await call('applications/summary')).status, 401)
  assert.equal((await call('register', 'POST', {}, '', { Origin: 'https://example.test' })).status, 403)
  assert.equal((await call('register', 'POST', {}, '', { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await call('register', 'POST', { username: 'demo', password: 'short' })).status, 400)
  assert.equal((await call('register', 'POST', { body: 'x'.repeat(9000) })).status, 413)
})

test('registration, duplicate prevention, logout, login and expiry', async t => {
  let now = Date.now()
  const call = await fixture(t, { clock: () => now })
  const alice = await call('register', 'POST', credentials('Alice'))
  assert.equal(alice.status, 201)
  assert.match(alice.raw, /HttpOnly/)
  assert.match(alice.raw, /SameSite=Strict/)
  assert.deepEqual(alice.body, { username: 'alice' })
  assert.equal((await call('register', 'POST', credentials('alice'))).status, 409)
  assert.equal((await call('logout', 'POST', {}, alice.cookie)).status, 204)
  assert.equal((await call('applications', 'GET', undefined, alice.cookie)).status, 401)
  const login = await call('login', 'POST', credentials('Alice'))
  assert.equal(login.status, 200)
  assert.notEqual(alice.cookie, login.cookie)
  assert.equal((await call('session', 'GET', undefined, login.cookie)).body.username, 'alice')
  now += 8 * 3600 * 1000
  assert.equal((await call('applications', 'GET', undefined, login.cookie)).status, 401)
})

test('each account can only read and change its own applications and totals', async t => {
  const call = await fixture(t)
  const a = (await call('register', 'POST', credentials('owner'))).cookie
  const b = (await call('register', 'POST', credentials('other'))).cookie
  const row = await call('applications', 'POST', job, a)
  assert.equal(row.status, 201)
  assert.equal(row.body.status, 'Applied')
  const path = 'applications/' + row.body._id
  assert.deepEqual((await call('applications', 'GET', undefined, b)).body, [])
  assert.equal((await call('applications/summary', 'GET', undefined, b)).body.total, 0)
  assert.equal((await call(path, 'PUT', { status: 'Rejected' }, b)).status, 404)
  assert.equal((await call(path, 'DELETE', {}, b)).status, 404)
  assert.equal((await call('applications', 'GET', undefined, a)).body[0].status, 'Applied')
  assert.equal((await call(path, 'PUT', { status: 'Offer' }, a)).body.status, 'Offer')
  await call('applications', 'POST', { ...job, status: 'Interview' }, a)
  assert.deepEqual((await call('applications/summary', 'GET', undefined, a)).body,
    { total: 2, open: 1, counts: { Applied: 0, Interview: 1, Offer: 1, Rejected: 0 }, offerRate: 50 })
  assert.equal((await call(path, 'DELETE', {}, a)).status, 204)
  assert.equal((await call(path, 'DELETE', {}, a)).status, 404)
})

test('reject client-supplied owners, extra properties and invalid dates or states', async t => {
  const call = await fixture(t)
  const { cookie } = await call('register', 'POST', credentials('tester'))
  for (const bad of [{ owner: 'other' }, { role: {} }, { company: '  ' },
    { appliedDate: '2026-02-30' }, { status: 'Invalid' }, { _id: 'chosen' }]) {
    assert.equal((await call('applications', 'POST', { ...job, ...bad }, cookie)).status, 400)
  }
  const { body } = await call('applications', 'POST', job, cookie)
  assert.equal((await call('applications/' + body._id, 'PUT', { status: 'Offer', owner: 'other' }, cookie)).status, 400)
})

test('login failures are rate limited and audit output excludes credentials and addresses', async t => {
  const events = []
  const call = await fixture(t, { limit: 2, writeAudit: event => events.push(event) })
  await call('register', 'POST', credentials('secretname'))
  const wrong = { username: 'secretname', password: 'a different phrase' }
  assert.equal((await call('login', 'POST', wrong)).status, 401)
  assert.equal((await call('login', 'POST', wrong)).status, 429)
  assert.equal(events.length, 1)
  assert.equal(events[0].event, 'login_failure')
  assert.doesNotMatch(JSON.stringify(events), /secretname|phrase|127\.0\.0\.1/)
})
