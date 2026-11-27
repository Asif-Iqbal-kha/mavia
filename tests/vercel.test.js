import { test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { localMongo } from '../server/devdb.js'

test('Vercel function initializes once under concurrent traffic and preserves routes, origins, and sessions', async () => {
  process.env.VERCEL = '1'
  process.env.VERCEL_ENV = 'production'
  process.env.VERCEL_PROJECT_PRODUCTION_URL = 'shop.example.test'
  process.env.CRON_SECRET = 'local-test-secret-for-cron'
  delete process.env.PUBLIC_ORIGIN
  delete process.env.MONGODB_URI
  const { default: app } = await import('../api/store.js')
  const db = await localMongo()
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  const route = (path) =>
    base + '/api/store?__store_path=' + encodeURIComponent(path)
  try {
    assert.equal((await fetch(route('robots.txt'))).status, 200)
    assert.equal((await fetch(route('api/health'))).status, 503)
    process.env.MONGODB_URI = db.getUri('sitaraz_vercel')
    const results = await Promise.all([
      fetch(route('api/health')),
      fetch(route('api/bootstrap')),
    ])
    assert.deepEqual(
      results.map((r) => r.status),
      [200, 200],
    )
    const cookie = results[1].headers.getSetCookie()[0].split(';')[0]
    const headers = {
      cookie,
      origin: 'https://' + new URL(base).host,
      'content-type': 'application/json',
    }
    const attempts = await fetch(route('api/auth/login'), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: 'missing@example.test',
        password: 'test-password',
      }),
    })
    assert.equal(attempts.status, 401)
    assert.ok(await mongoose.model('RateLimitWindow').countDocuments())
    const quote = await fetch(route('api/quote'), {
      method: 'POST',
      headers,
      body: '{}',
    })
    assert.equal((await quote.json()).total, 0)
    assert.equal(quote.headers.get('set-cookie'), null)
    const denied = await fetch(route('api/quote'), {
      method: 'POST',
      headers: { ...headers, origin: 'https://other.example.test' },
      body: '{}',
    })
    assert.equal(denied.status, 403)
    assert.equal((await fetch(base + '/api/does-not-exist')).status, 404)
    assert.match(
      await (await fetch(route('sitemap.xml'))).text(),
      /https:\/\/shop\.example\.test\/shop/,
    )
    assert.equal((await fetch(route('api/jobs/maintenance'))).status, 401)
    assert.equal(
      (
        await fetch(route('api/jobs/maintenance'), {
          headers: { authorization: 'Bearer ' + process.env.CRON_SECRET },
        })
      ).status,
      200,
    )
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await mongoose.disconnect()
    await db.stop()
  }
})
