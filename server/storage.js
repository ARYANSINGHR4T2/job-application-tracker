const { randomBytes } = require('node:crypto')
const id = () => randomBytes(12).toString('hex')

function localStore(filename = ':memory:') {
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS applications (
      _id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id),
      company TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, appliedDate TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_owner ON applications(owner, appliedDate DESC);
  `)
  const fields = '_id, company, role, status, appliedDate'
  const insert = db.prepare('INSERT OR IGNORE INTO users VALUES (?, ?, ?)')
  const find = db.prepare('SELECT * FROM users WHERE username = ?')
  const list = db.prepare(`SELECT ${fields} FROM applications WHERE owner = ? ORDER BY appliedDate DESC, rowid DESC`)
  const add = db.prepare(`INSERT INTO applications VALUES (?, ?, ?, ?, ?, ?) RETURNING ${fields}`)
  const update = db.prepare(`UPDATE applications SET status = ? WHERE owner = ? AND _id = ? RETURNING ${fields}`)
  const remove = db.prepare('DELETE FROM applications WHERE owner = ? AND _id = ?')
  return {
    register(username, hash) {
      const key = id()
      return insert.run(key, username, hash).changes ? { id: key, username } : null
    },
    find: username => find.get(username),
    list: owner => list.all(owner),
    add: (owner, row) => add.get(id(), owner, row.company, row.role, row.status, row.appliedDate),
    update: (owner, key, status) => update.get(status, owner, key),
    remove: (owner, key) => remove.run(owner, key).changes,
    close: () => db.close()
  }
}

async function mongoStore(uri) {
  const mongoose = require('mongoose')
  const Application = require('./models/Application')
  const User = mongoose.models.TrackerUser || mongoose.model('TrackerUser', new mongoose.Schema({
    _id: String, username: { type: String, unique: true, required: true }, password: String
  }))
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 })
  await Promise.all([User.init(), Application.init()])
  const fields = '_id company role status appliedDate'
  return {
    async register(username, hash) {
      try {
        const user = await User.create({ _id: id(), username, password: hash })
        return { id: user.id, username }
      } catch (err) {
        if (err.code === 11000) return null
        throw err
      }
    },
    find: username => User.findOne({ username }),
    list: owner => Application.find({ owner }).select(fields).sort({ appliedDate: -1, _id: -1 }).lean(),
    async add(owner, row) {
      const app = await Application.create({ ...row, owner })
      return { ...row, _id: app._id }
    },
    update: (owner, _id, status) => Application.findOneAndUpdate(
      { _id, owner }, { $set: { status } }, { returnDocument: 'after', runValidators: true }
    ).select(fields).lean(),
    remove: async (owner, _id) => (await Application.deleteOne({ owner, _id })).deletedCount,
    close: () => mongoose.disconnect()
  }
}

module.exports = { localStore, mongoStore }
