import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { localMongo } from '../server/devdb.js'
import { connect, seedDemo } from '../server/database.js'
import { makeApp } from '../server/app.js'
import {
  User,
  Product,
  Order,
  Session,
  Coupon,
  Content,
  Movement,
} from '../server/models.js'
let db, http, origin, product, admin, guest
const contact = {
  name: 'Sample shopper',
  phone: '03001234567',
  city: 'Lahore',
  province: 'Punjab',
  address: 'Sample address',
}
function client() {
  let cookie = ''
  return async (url, method = 'GET', body) => {
    const r = await fetch(origin + '/api' + url, {
      method,
      headers: { cookie, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = r.headers.getSetCookie().at(-1)
    if (set) cookie = set.split(';')[0]
    return { status: r.status, body: await r.json() }
  }
}
before(async () => {
  db = await localMongo()
  await connect(db.getUri('sitaraz_test'))
  await seedDemo()
  http = makeApp().listen(0, '127.0.0.1')
  await new Promise((r) => http.once('listening', r))
  origin = 'http://127.0.0.1:' + http.address().port
  product = await Product.findOne({ slug: 'sage-embroidered-kurta' })
  guest = client()
  admin = client()
  await admin('/bootstrap')
  await admin('/auth/register', 'POST', {
    email: 'staff@example.test',
    name: 'Staff',
    password: 'local-test-password',
  })
  await User.updateOne(
    { email: 'staff@example.test' },
    { $set: { role: 'Super Administrator' } },
  )
})
after(async () => {
  await new Promise((r) => http?.close(r))
  await mongoose.disconnect()
  await db?.stop()
})
test('catalog, newsletter consent, guest bag and wishlist persist across registration', async () => {
  const shopper = client(),
    boot = await shopper('/bootstrap')
  assert.equal(boot.body.products.length, 8)
  assert.equal(boot.body.demo, true)
  assert.equal((await shopper('/admin/orders')).status, 403)
  assert.equal(
    (
      await shopper('/newsletter', 'POST', {
        email: 'shopper@example.test',
        consent: false,
      })
    ).status,
    400,
  )
  assert.equal(
    (await shopper('/wishlist', 'PUT', { product: product.id, saved: true }))
      .status,
    200,
  )
  const added = await shopper('/cart', 'PUT', {
    product: product.id,
    sku: product.variants[0].sku,
    qty: 2,
  })
  assert.equal(added.status, 200)
  assert.equal(added.body.cart[0].qty, 2)
  assert.equal(
    (
      await shopper('/auth/register', 'POST', {
        name: 'Customer',
        email: 'buyer@example.test',
        password: 'sample-password',
      })
    ).status,
    200,
  )
  const session = await shopper('/bootstrap')
  assert.equal(session.body.cart[0].qty, 2)
  assert.deepEqual(session.body.wishlist, [product.id])
  assert.equal((await shopper('/auth/logout', 'POST', {})).status, 200)
  assert.equal(
    (
      await shopper('/auth/login', 'POST', {
        email: 'buyer@example.test',
        password: 'sample-password',
      })
    ).status,
    200,
  )
  assert.equal((await shopper('/bootstrap')).body.cart[0].qty, 2)
  assert.equal(
    (await shopper('/auth/forgot', 'POST', { email: 'buyer@example.test' }))
      .status,
    503,
  )
})
test('order totals, replay, tracking, stock release and coupon usage are consistent', async () => {
  await guest('/bootstrap')
  const sku = product.variants[0].sku
  assert.equal(
    (await guest('/cart', 'PUT', { product: product.id, sku, qty: 2 })).status,
    200,
  )
  assert.equal(
    (await guest('/quote', 'POST', { coupon: 'unknown' })).status,
    400,
  )
  assert.equal(
    (
      await admin('/admin/coupons', 'PUT', {
        code: 'LAWN10',
        type: 'percent',
        value: 10,
        minimum: 0,
        limit: 1,
        active: true,
      })
    ).status,
    200,
  )
  const d = {
    key: randomUUID(),
    method: 'Cash on Delivery',
    contact,
    coupon: 'LAWN10',
    total: 1,
  }
  const [a, b] = await Promise.all([
    guest('/orders', 'POST', d),
    guest('/orders', 'POST', d),
  ])
  assert.equal(a.status, 201, JSON.stringify(a.body))
  assert.equal(b.status, 201, JSON.stringify(b.body))
  assert.equal(a.body.ref, b.body.ref)
  assert.equal(a.body.total, product.price * 2 * 0.9)
  assert.equal(await Order.countDocuments({ key: d.key }), 1)
  assert.equal((await Product.findById(product.id)).variants[0].reserved, 2)
  assert.equal(
    (await guest('/track', 'POST', { ref: a.body.ref, phone: '03001111111' }))
      .status,
    404,
  )
  assert.equal(
    (await guest('/track', 'POST', { ref: a.body.ref, phone: '+923001234567' }))
      .body.status,
    'Pending',
  )
  assert.equal(
    (
      await admin('/admin/orders/' + a.body.ref, 'PATCH', {
        status: 'Cancelled',
      })
    ).body.status,
    'Cancelled',
  )
  assert.equal((await Product.findById(product.id)).variants[0].reserved, 0)
  assert.equal((await Coupon.findOne({ code: 'LAWN10' })).used, 0)
})
test('concurrent shoppers cannot oversell the final unit', async () => {
  const p = await Product.findOne({ slug: 'ivory-classic-kurta' })
  p.variants[0].physical = 1
  await p.save()
  const buy = async () => {
    const c = client()
    await c('/bootstrap')
    await c('/cart', 'PUT', { product: p.id, sku: p.variants[0].sku, qty: 1 })
    return c
  }
  const buyers = await Promise.all([buy(), buy()])
  const results = await Promise.all(
    buyers.map((c) =>
      c('/orders', 'POST', {
        key: randomUUID(),
        contact,
        method: 'Cash on Delivery',
      }),
    ),
  )
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
  assert.equal((await Product.findById(p.id)).variants[0].reserved, 1)
})
test('catalog edits, stock receipts, invalid checkout and role restrictions', async () => {
  const p = await Product.findById(product.id),
    payload = p.toObject()
  payload.name = 'Sage Lawn Kurta'
  assert.equal(
    (await admin('/admin/products/' + p.id, 'PUT', payload)).status,
    200,
  )
  assert.equal(
    (
      await admin('/admin/inventory', 'POST', {
        sku: p.variants[0].sku,
        kind: 'Receipt',
        delta: 3,
        note: 'Sample receipt',
      })
    ).status,
    200,
  )
  assert.equal(
    (await Product.findById(p.id)).variants[0].physical,
    p.variants[0].physical + 3,
  )
  assert.equal(
    (
      await guest('/orders', 'POST', {
        key: randomUUID(),
        method: 'Cash on Delivery',
        contact: { ...contact, phone: '123' },
      })
    ).status,
    400,
  )
  assert.equal((await guest('/admin/inventory')).status, 403)
  assert.equal((await admin('/admin/reports')).status, 200)
})

test('sample stock is preserved on a repeat seed and can only be browsed in the live store', async () => {
  const shopper = client()
  const p = await Product.findOne({ slug: 'gulab-pintuck-kurta' })
  p.variants[0].physical = 2
  await p.save()
  await seedDemo()
  assert.equal((await Product.findById(p.id)).variants[0].physical, 2)
  await shopper('/bootstrap')
  const line = { product: p.id, sku: p.variants[0].sku, qty: 1 }
  assert.equal((await shopper('/cart', 'PUT', line)).status, 200)
  process.env.STORE_MODE = 'live'
  try {
    const catalog = (await shopper('/bootstrap')).body
    assert.equal(
      catalog.products.filter((i) => i.demo && i.catalogSample).length,
      8,
    )
    assert.equal(catalog.demo, false)
    assert.equal(
      (await shopper('/wishlist', 'PUT', { product: p.id, saved: true }))
        .status,
      200,
    )
    assert.equal((await shopper('/cart', 'PUT', line)).status, 409)
    assert.equal(
      (
        await shopper('/orders', 'POST', {
          key: randomUUID(),
          contact,
          method: 'Cash on Delivery',
        })
      ).status,
      409,
    )
  } finally {
    delete process.env.STORE_MODE
  }
})
