const $ = id => document.getElementById(id)
const fields = form => Object.fromEntries(new FormData(form))
let registering = false
let items = []
let busy = false

async function request(path, method = 'GET', data = {}) {
  const options = { method }
  if (method !== 'GET') {
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(data)
  }
  const res = await fetch('/api/' + path, options)
  if (res.status === 204) return
  const body = await res.json()
  if (res.status === 401 && path !== 'login') showUser(null)
  if (!res.ok) throw Error(body.error || 'Please try again.')
  return body
}

async function run(task) {
  if (busy) return
  busy = true
  $('error').textContent = ''
  document.querySelectorAll('button, select').forEach(el => el.disabled = true)
  try { await task() }
  catch (err) {
    $('error').textContent = err.message
    $('error').scrollIntoView({ block: 'nearest' })
  } finally {
    document.querySelectorAll('button, select').forEach(el => el.disabled = false)
    busy = false
  }
}

function resetForm() {
  $('add').reset()
  const now = new Date()
  $('add').elements.appliedDate.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function showUser(username) {
  $('who').textContent = username || ''
  $('welcome').hidden = !!username
  $('account').hidden = $('dashboard').hidden = !username
  $('auth').reset()
  resetForm()
  $('filter').value = ''
  items = []
  $('rows').replaceChildren()
  $('empty').textContent = ''
  for (const name of ['total', 'open', 'interview', 'offers', 'rate']) $(name).textContent = '—'
}

async function refresh() {
  const [data, summary] = await Promise.all([request('applications'), request('applications/summary')])
  items = data
  $('total').textContent = summary.total
  $('open').textContent = summary.open
  $('interview').textContent = summary.counts.Interview
  $('offers').textContent = summary.counts.Offer
  $('rate').textContent = summary.offerRate === null ? '—' : summary.offerRate + '%'
  render()
}

function element(tag, content) {
  const node = document.createElement(tag)
  node.textContent = content
  return node
}

function render() {
  const filter = $('filter').value
  const rows = items.filter(item => !filter || item.status === filter)
  $('rows').replaceChildren()
  $('empty').textContent = rows.length ? '' : items.length ? 'No roles with this status.' : 'Add your first application above.'
  for (const item of rows) {
    const row = document.createElement('li')
    const title = document.createElement('div')
    title.append(element('strong', item.company), element('span', item.role))
    const state = document.createElement('select')
    state.setAttribute('aria-label', 'Status for ' + item.role + ' at ' + item.company)
    for (const option of [...$('filter').options].slice(1)) state.add(new Option(option.value, option.value))
    state.value = item.status
    const path = 'applications/' + item._id
    state.onchange = () => run(async () => {
      try {
        await request(path, 'PUT', { status: state.value })
        await refresh()
      } catch (err) { state.value = item.status; throw err }
    })
    const remove = element('button', 'Remove')
    remove.setAttribute('aria-label', 'Remove ' + item.role + ' at ' + item.company)
    remove.onclick = () => {
      if (confirm('Remove ' + item.role + ' at ' + item.company + '?')) run(async () => {
        await request(path, 'DELETE')
        await refresh()
      })
    }
    row.append(title, element('time', item.appliedDate.slice(0, 10)), state, remove)
    $('rows').append(row)
  }
}

$('switch').onclick = () => {
  registering = !registering
  $('title').textContent = $('enter').textContent = registering ? 'Create account' : 'Sign in'
  $('switch').textContent = registering ? 'Back to sign in' : 'Create an account'
  $('auth').elements.password.autocomplete = registering ? 'new-password' : 'current-password'
  $('error').textContent = ''
}

$('auth').onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const user = await request(registering ? 'register' : 'login', 'POST', fields($('auth')))
    showUser(user.username)
    await refresh()
  })
}
$('logout').onclick = () => run(async () => {
  await request('logout', 'POST')
  showUser(null)
  if (registering) $('switch').onclick()
})
$('filter').onchange = render
$('add').onsubmit = event => {
  event.preventDefault()
  run(async () => {
    await request('applications', 'POST', fields($('add')))
    resetForm()
    $('filter').value = ''
    await refresh()
  })
}
run(async () => {
  const { username } = await request('session')
  showUser(username)
  if (username) await refresh()
})
