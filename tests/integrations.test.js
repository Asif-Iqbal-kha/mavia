import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import mongoose from 'mongoose'
import { localMongo } from '../server/devdb.js'
import { connect, seedDemo } from '../server/database.js'
import { Order, Product, Audit, User, Session } from '../server/models.js'
import { resolveRequest } from '../server/exchanges.js'
import { receivePayment } from '../server/payments.js'
import { makeApp } from '../server/app.js'
import { hash } from '../server/auth.js'
let db, http, origin
before(async () => {
  db = await localMongo()
  await connect(db.getUri('sitaraz_integrations'))
  await seedDemo()
  http = makeApp().listen(0, '127.0.0.1')
  await new Promise((r) => http.once('listening', r))
  origin = 'http://127.0.0.1:' + http.address().port
})
after(async () => {
  await new Promise((r) => http.close(r))
  await mongoose.disconnect()
  await db.stop()
})
test('duplicate signed payment events update the matching order once', async () => {
  Object.assign(process.env, {
    SAFEPAY_ENV: 'sandbox',
    SAFEPAY_API_KEY: 'test-api',
    SAFEPAY_WEBHOOK_SECRET: 'fixture-only',
    PUBLIC_ORIGIN: 'https://store.example.test',
  })
  const order = await Order.create({
    ref: 'SZ-PAYMENT',
    key: 'test',
    owner: 's:test',
    method: 'Safepay Checkout',
    payment: 'Unpaid',
    status: 'Pending',
    total: 320050,
    gatewayTracker: 'test-tracker',
  })
  const data = {
    notification: {
      state: 'PAID',
      tracker: 'test-tracker',
      amount: '3200.50',
      currency: 'PKR',
    },
  }
  const sign = (d) =>
    crypto
      .createHmac('sha512', process.env.SAFEPAY_WEBHOOK_SECRET)
      .update(JSON.stringify(d))
      .digest('hex')
  const send = (data, sig) =>
    receivePayment({ body: { data }, get: () => sig }, { json: (v) => v })
  await assert.rejects(send(data, 'no-signature'), { status: 403 })
  const wrong = { notification: { ...data.notification, amount: '3000.00' } }
  await assert.rejects(send(wrong, sign(wrong)), { status: 409 })
  await send(data, sign(data))
  await send(data, sign(data))
  assert.equal((await Order.findById(order.id)).payment, 'Paid')
  assert.equal(await Audit.countDocuments({ actor: 'safepay' }), 1)
})
test('received exchange produces one reserved replacement and records the returned unit', async () => {
  const p = await Product.findOne({ category: 'Men' }),
    [old, next] = p.variants
  const o = await Order.create({
    ref: 'SZ-ORIGINAL',
    owner: 's:original',
    key: 'once',
    method: 'Cash on Delivery',
    payment: 'Paid',
    contact: {},
    items: [
      {
        product: p._id,
        sku: old.sku,
        name: p.name,
        size: old.size,
        color: old.color,
        price: p.price,
        qty: 1,
      },
    ],
    total: p.price,
    status: 'Delivered',
    demo: true,
    requests: [{ kind: 'Exchange', reason: 'Size change' }],
  })
  const request = {
    decision: 'Exchange received',
    oldSku: old.sku,
    newSku: next.sku,
    quantity: 1,
    note: 'Return received in sellable condition',
  }
  const result = await resolveRequest(o.ref, o.requests[0].id, request, 'staff')
  await resolveRequest(o.ref, o.requests[0].id, request, 'staff')
  const updated = await Product.findById(p.id)
  assert.equal(updated.variants[0].physical, old.physical + 1)
  assert.equal(updated.variants[1].reserved, 1)
  assert.equal(await Order.countDocuments({ ref: result.reference }), 1)
})
test('password reset consumes the token, revokes existing sessions and accepts the new password', async () => {
  const token = crypto.randomBytes(32).toString('hex')
  const u = await User.create({
    email: 'reset@example.test',
    name: 'Reset test',
    password: 'disabled',
    resetHash: hash(token),
    resetUntil: new Date(Date.now() + 30000),
  })
  await Session.create({
    token: hash('prior-session'),
    user: u._id,
    expires: new Date(Date.now() + 30000),
  })
  const post = (path, data) =>
    fetch(origin + '/api/auth/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  const payload = { token, password: 'updated-test-password' }
  assert.equal((await post('reset', payload)).status, 200)
  assert.equal(await Session.countDocuments({ user: u._id }), 0)
  assert.equal((await post('reset', payload)).status, 400)
  assert.equal(
    (await post('login', { email: u.email, password: payload.password }))
      .status,
    200,
  )
})
