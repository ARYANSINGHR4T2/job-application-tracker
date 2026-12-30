const express = require('express')
const statuses = ['Applied', 'Interview', 'Offer', 'Rejected']
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 100
const only = (obj, keys) => obj && !Array.isArray(obj) && Object.keys(obj).every(key => keys.includes(key))

function summary(rows) {
  const counts = Object.fromEntries(statuses.map(s => [s, 0]))
  for (const row of rows) counts[row.status]++
  const total = rows.length
  return { total, counts, open: counts.Applied + counts.Interview,
    offerRate: total ? Math.round(100 * counts.Offer / total) : null }
}

module.exports = function applications(store, audit) {
  const router = express.Router()
  const invalid = res => res.status(400).json({ error: 'Check the company, role, date and status.' })
  const missing = res => res.status(404).json({ error: 'Application not found.' })
  router.get('/', async (req, res) => res.json(await store.list(req.user.id)))
  router.get('/summary', async (req, res) => res.json(summary(await store.list(req.user.id))))
  router.post('/', async (req, res) => {
    if (!only(req.body, ['company', 'role', 'status', 'appliedDate'])) return invalid(res)
    const { company, role, status = 'Applied', appliedDate = new Date().toISOString().slice(0, 10) } = req.body
    if (!text(company) || !text(role) || !statuses.includes(status) ||
        typeof appliedDate !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(appliedDate) ||
        !Number.isFinite(Date.parse(appliedDate)) || new Date(appliedDate).toISOString().slice(0, 10) !== appliedDate) {
      return invalid(res)
    }
    res.status(201).json(await store.add(req.user.id, {
      company: company.trim(), role: role.trim(), status, appliedDate: new Date(appliedDate).toISOString()
    }))
  })
  router.param('id', (req, res, next, id) => /^[0-9a-f]{24}$/.test(id) ? next() : missing(res))
  router.put('/:id', async (req, res) => {
    if (!only(req.body, ['status']) || !statuses.includes(req.body.status)) return invalid(res)
    const row = await store.update(req.user.id, req.params.id, req.body.status)
    if (!row) {
      audit(req, 'record_miss', req.user.username)
      return missing(res)
    }
    res.json(row)
  })
  router.delete('/:id', async (req, res) => {
    if (!await store.remove(req.user.id, req.params.id)) {
      audit(req, 'record_miss', req.user.username)
      return missing(res)
    }
    res.status(204).end()
  })
  return router
}
