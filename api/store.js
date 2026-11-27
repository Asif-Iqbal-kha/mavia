import express from 'express'
import { timingSafeEqual } from 'node:crypto'
import { connect } from '../server/database.js'
import { makeApp, serveBuild } from '../server/app.js'
import { expireReservations } from '../server/commerce.js'
import { deliverEmails } from '../server/notifications.js'

// A warm instance shares both the connection pool and any pending cold start.
let ready
function databaseReady() {
  ready ??= connect(process.env.MONGODB_URI, {
    maxPoolSize: 5,
    minPoolSize: 0,
    maxIdleTimeMS: 60000,
  }).catch((error) => {
    ready = undefined
    throw error
  })
  return ready
}

const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  const url = new URL(req.url, 'http://localhost')
  const path = url.searchParams.get('__store_path')
  url.searchParams.delete('__store_path')
  // The router may forward the original URL or the rewritten function URL.
  if (url.pathname === '/api/store' && path !== null) {
    url.pathname = '/' + path.replace(/^\/+/, '')
  }
  req.url = url.pathname + url.search
  next()
})
app.use(async (req, res, next) => {
  // Only the API, sitemap and product metadata read MongoDB while serving a page.
  if (['GET', 'HEAD'].includes(req.method) &&
      !/^\/(?:api(?:\/|$)|products\/|sitemap\.xml\/?$)/i.test(req.path)) return next()
  try {
    await databaseReady()
    next()
  } catch (error) {
    console.error(
      'Database initialization failed',
      error.name,
      error.code || '',
    )
    res
      .set('Cache-Control', 'no-store')
      .status(503)
      .json({ error: 'The store database is temporarily unavailable.' })
  }
})
app.get('/api/jobs/maintenance', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(204).end()
  const actual = Buffer.from(req.get('authorization') || '')
  const expected = Buffer.from('Bearer ' + secret)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return res.status(401).end()
  }
  await Promise.all([expireReservations(), deliverEmails()])
  res.json({ ok: true })
})
app.use(makeApp())
serveBuild(app)
export default app
