import mongoose from 'mongoose'
import { gatewayReady, onlineMethod } from './payments.js'
import { enqueueOrderEmail } from './notifications.js'
import crypto from 'node:crypto'
import { Router } from 'express'
import { requestLimit } from './rate-limits.js'
import { z } from 'zod'
import {
  Product,
  Order,
  Coupon,
  Movement,
  User,
  Session,
  available,
  Audit,
} from './models.js'
import { settings } from './database.js'
import { fail, live } from './config.js'
import { contact, phone, required, str } from './validation.js'
import { signed, hash } from './auth.js'
export const commerce = Router()
export const published = () =>
  live() ? { published: true, demo: { $ne: true } } : { published: true }
export const browsable = () =>
  live()
    ? {
        published: true,
        $or: [{ demo: { $ne: true } }, { catalogSample: true }],
      }
    : { published: true }
const freshBasket = (req, tx) =>
  (req.user ? User : Session).findById(req.basket._id).session(tx)
const cartInput = z.object({
  product: z.string().regex(/^[0-9a-f]{24}$/i),
  sku: required(70),
  qty: z.number().int().min(0).max(99),
})
commerce.put('/cart', async (req, res) => {
  const d = cartInput.parse(req.body)
  const cart = await mongoose.connection.transaction(async (tx) => {
    const basket = await freshBasket(req, tx)
    const index = basket.cart.findIndex(i => String(i.product) === d.product && i.sku === d.sku)
    if (d.qty) {
      const p = await Product.findOne({
          _id: d.product,
          ...published(),
        }).session(tx),
        v = p?.variants.find((i) => i.sku === d.sku)
      if (!v || d.qty > available(v))
        fail(
          409,
          'This quantity is unavailable. Please choose a different quantity or size.',
        )
      if (index < 0 && basket.cart.length >= 50)
        fail(400, 'Your bag can hold 50 different variants.')
      if (index < 0) basket.cart.push(d)
      else basket.cart[index].qty = d.qty
    } else if (index >= 0) {
      basket.cart.splice(index, 1)
    }
    await basket.save({ session: tx })
    return basket.cart.toObject()
  })
  res.json({ ok: true, cart })
})
commerce.put('/wishlist', async (req, res) => {
  const d = z
    .object({ product: cartInput.shape.product, saved: z.boolean() })
    .parse(req.body)
  if (d.saved && !(await Product.exists({ _id: d.product, ...browsable() })))
    fail(404, 'Product unavailable.')
  await (req.user ? User : Session).updateOne(
    { _id: req.basket._id },
    d.saved
      ? { $addToSet: { wishlist: d.product } }
      : { $pull: { wishlist: d.product } },
  )
  res.json({ ok: true })
})
const quoteInput = z.object({
  coupon: str(40).default(''),
  province: str(80).default(''),
  city: str(80).default(''),
})
async function quote(cart, d, tx) {
  const cfg = await settings(tx)
  const items = []
  const products = await Product.find({
    _id: { $in: cart.map(line => line.product) },
    ...published(),
  }).session(tx)
  const byId = new Map(products.map(p => [p.id, p]))
  for (const line of cart) {
    const p = byId.get(String(line.product))
    const v = p?.variants.find((v) => v.sku === line.sku)
    if (!v || available(v) < line.qty)
      fail(
        409,
        'An item is no longer available in this quantity. Update your bag.',
      )
    items.push({
      product: p._id,
      sku: v.sku,
      name: p.name,
      size: v.size,
      color: v.color,
      qty: line.qty,
      price: p.price,
      cost: p.cost || 0,
      category: p.category,
      weight: p.weight || 0,
    })
  }
  const subtotal = items.reduce((sum, i) => sum + i.qty * i.price, 0)
  const weight = items.reduce((sum, i) => sum + i.qty * i.weight, 0)
  const rule = (cfg.shippingRules || []).find(
    (r) =>
      (!r.province || r.province === d.province) &&
      (!r.city || r.city.toLowerCase() === d.city.toLowerCase()) &&
      (!r.maxGrams || weight <= r.maxGrams),
  )
  let shipping = items.length ? (rule?.fee ?? cfg.shipping) : 0
  if (cfg.freeOver && subtotal >= cfg.freeOver) shipping = 0
  let discount = 0,
    coupon = null
  if (d.coupon) {
    coupon = await Coupon.findOne({
      code: d.coupon.toUpperCase(),
      active: true,
    }).session(tx)
    const eligible =
      coupon &&
      items
        .filter(
          (i) =>
            (!coupon.category || i.category === coupon.category) &&
            (!coupon.product || String(i.product) === coupon.product),
        )
        .reduce((a, i) => a + i.qty * i.price, 0)
    if (
      !coupon ||
      !eligible ||
      (coupon.expires && coupon.expires <= new Date()) ||
      (coupon.limit && coupon.used >= coupon.limit) ||
      subtotal < coupon.minimum
    )
      fail(400, 'This coupon is unavailable for your bag.')
    if (coupon.type === 'shipping') shipping = 0
    else
      discount =
        coupon.type === 'percent'
          ? Math.round((eligible * coupon.value) / 100)
          : Math.min(eligible, coupon.value)
  }
  const tax = Math.round(((subtotal - discount) * cfg.taxPercent) / 100)
  return {
    items,
    subtotal,
    discount,
    shipping,
    tax,
    total: subtotal - discount + shipping + tax,
    coupon: coupon?.code || '',
  }
}
function publicQuote(q) {
  return { ...q, items: q.items.map(({ cost, ...i }) => i) }
}
commerce.post('/quote', async (req, res) =>
  res.json(
    publicQuote(await quote(req.basket.cart, quoteInput.parse(req.body), null)),
  ),
)
export function orderView(o, admin = false) {
  const {
    owner,
    key,
    signature,
    __v,
    user,
    gatewayTracker,
    bookingKey,
    bookingUntil,
    ...rest
  } = o.toObject()
  if (!admin) delete rest.notes
  return { ...rest, items: rest.items.map(({ cost, ...i }) => i) }
}
commerce.post('/orders', async (req, res) => {
  const d = z
    .object({
      contact,
      method: z.enum(['Cash on Delivery', 'Bank Transfer', onlineMethod]),
      coupon: str(40).default(''),
      key: z.uuid(),
    })
    .parse(req.body)
  const signature = hash(JSON.stringify([d.contact, d.method, d.coupon]))
  const byKey = { owner: req.owner, key: d.key }
  async function place(tx) {
    const prior = await Order.findOne(byKey).session(tx)
    if (prior) {
      if (prior.signature !== signature)
        fail(409, 'This checkout has already been submitted.')
      return prior
    }
    const cfg = await settings(tx)
    if (
      !(d.method === onlineMethod
        ? cfg.online && gatewayReady()
        : d.method === 'Cash on Delivery'
          ? cfg.cod
          : cfg.bank && cfg.bankDetails)
    )
      fail(400, 'This payment method is unavailable.')
    const basket = await freshBasket(req, tx)
    if (!basket.cart.length) fail(400, 'Your bag is empty.')
    const q = await quote(basket.cart, { ...d.contact, coupon: d.coupon }, tx)
    const ref = 'SZ-' + crypto.randomBytes(6).toString('hex').toUpperCase()
    for (const line of q.items) {
      const p = await Product.findById(line.product).session(tx),
        v = p.variants.find((v) => v.sku === line.sku)
      v.reserved += line.qty
      await p.save({ session: tx })
      await Movement.create(
        [
          {
            sku: v.sku,
            reserved: line.qty,
            delta: 0,
            kind: 'Reservation',
            ref,
          },
        ],
        { session: tx },
      )
    }
    if (q.coupon)
      await Coupon.updateOne(
        { code: q.coupon },
        { $inc: { used: 1 } },
        { session: tx },
      )
    const [o] = await Order.create(
      [
        {
          ...byKey,
          signature,
          ...q,
          ref,
          contact: d.contact,
          user: req.user?._id,
          method: d.method,
          status: 'Pending',
          payment: 'Unpaid',
          demo: !live(),
          stockState: 'reserved',
          history: [{ status: 'Pending', at: new Date() }],
        },
      ],
      { session: tx },
    )
    await enqueueOrderEmail(o, tx)
    basket.cart = []
    await basket.save({ session: tx })
    return o
  }
  let order
  try {
    order = await mongoose.connection.transaction(place)
  } catch (e) {
    if (e.code !== 11000) throw e
    order = await Order.findOne(byKey)
    if (!order || order.signature !== signature) throw e
  }
  res.status(201).json(orderView(order))
})
commerce.get('/orders', signed, async (req, res) =>
  res.json(
    (await Order.find({ user: req.user._id }).sort({ createdAt: -1 })).map(
      (o) => orderView(o),
    ),
  ),
)
commerce.post(
  '/track',
  requestLimit('tracking', {
    windowMs: 900000,
    limit: 40,
    message: { error: 'Please try again later.' },
  }),
  async (req, res) => {
    const d = z.object({ ref: required(40), phone }).parse(req.body)
    const o = await Order.findOne({
      ref: d.ref.toUpperCase(),
      'contact.phone': d.phone,
    })
    if (!o) fail(404, 'No order matches these details.')
    res.json({
      ref: o.ref,
      status: o.status,
      history: o.history,
      courier: o.courier,
      tracking: o.tracking,
      method: o.method,
      payment: o.payment,
      total: o.total,
      demo: o.demo,
    })
  },
)
commerce.post('/orders/:ref/requests', signed, async (req, res) => {
  const d = z
    .object({
      kind: z.enum(['Cancellation', 'Exchange']),
      reason: required(500),
    })
    .parse(req.body)
  const o = await Order.findOneAndUpdate(
    {
      ref: req.params.ref,
      user: req.user._id,
      status: {
        $in:
          d.kind === 'Exchange'
            ? ['Delivered']
            : ['Pending', 'Confirmed', 'Processing', 'Packed'],
      },
      'requests.kind': { $ne: d.kind },
    },
    { $push: { requests: { ...d, at: new Date() } } },
    { new: true },
  )
  if (!o) fail(409, 'This order is ineligible or already has a request.')
  res.json(orderView(o))
})
const nextStatus = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Processing', 'Cancelled'],
  Processing: ['Packed', 'Cancelled'],
  Packed: ['Shipped', 'Cancelled'],
  Shipped: ['Out for Delivery', 'Returned'],
  'Out for Delivery': ['Delivered', 'Returned'],
  Delivered: ['Returned'],
  Returned: [],
  Cancelled: [],
}
export async function updateOrder(ref, data, actor) {
  return mongoose.connection.transaction(async (tx) => {
    const o = await Order.findOne({ ref }).session(tx)
    if (!o) fail(404, 'Order unavailable.')
    if (
      actor === 'reservation-expiry' &&
      (o.status !== 'Pending' || o.payment !== 'Unpaid')
    )
      return orderView(o, true)
    if (
      o.method === onlineMethod &&
      data.payment === 'Paid' &&
      o.payment !== 'Paid'
    )
      fail(409, 'Online payments require gateway verification.')
    if (
      o.method === onlineMethod &&
      o.payment === 'Unpaid' &&
      data.status &&
      !['Pending', 'Cancelled'].includes(data.status)
    )
      fail(409, 'Payment confirmation is pending.')
    const status = data.status || o.status
    const changed = status !== o.status
    if (changed) {
      if (status === 'Returned' && o.requests.some((r) => r.replacement))
        fail(
          409,
          'This order has exchanged items. Reconcile remaining returns individually in inventory.',
        )
      if (!nextStatus[o.status]?.includes(status))
        fail(400, 'This status transition is unavailable.')
      if (['Shipped', 'Returned', 'Cancelled'].includes(status)) {
        for (const line of o.items) {
          const p = await Product.findById(line.product).session(tx),
            v = p?.variants.find((v) => v.sku === line.sku)
          if (!v) fail(409, 'Inventory record missing.')
          const released = o.stockState === 'reserved' ? -line.qty : 0
          const delta =
            status === 'Shipped'
              ? -line.qty
              : status === 'Returned' && o.stockState === 'shipped'
                ? line.qty
                : 0
          v.reserved += released
          v.physical += delta
          if (status === 'Shipped') p.sold += line.qty
          if (status === 'Returned' && delta)
            p.sold = Math.max(0, p.sold - line.qty)
          await p.save({ session: tx })
          await Movement.create(
            [
              {
                sku: v.sku,
                reserved: released,
                delta,
                kind: status,
                ref,
                actor,
              },
            ],
            { session: tx },
          )
        }
        o.stockState = status === 'Shipped' ? 'shipped' : 'released'
        if (status === 'Cancelled' && o.coupon)
          await Coupon.updateOne(
            { code: o.coupon, used: { $gt: 0 } },
            { $inc: { used: -1 } },
            { session: tx },
          )
      }
      o.status = status
      o.history.push({ status, at: new Date() })
    }
    for (const k of ['payment', 'courier', 'tracking', 'notes', 'refunded'])
      if (data[k] !== undefined) o[k] = data[k]
    if (status === 'Cancelled')
      for (const r of o.requests)
        if (r.kind === 'Cancellation' && !r.resolution) {
          r.resolution = 'Approved'
          r.note = data.notes || 'Order cancelled'
        }
    if (o.refunded > o.total) fail(400, 'Refund exceeds the order total.')
    if (
      (o.payment === 'Refunded' && o.refunded !== o.total) ||
      (o.payment === 'Partially refunded' &&
        !(o.refunded > 0 && o.refunded < o.total)) ||
      (['Paid', 'Unpaid'].includes(o.payment) && o.refunded > 0)
    )
      fail(400, 'Recorded refund and payment status must agree.')
    await o.save({ session: tx })
    if (changed) await enqueueOrderEmail(o, tx)
    await Audit.create(
      [{ actor, action: 'Order updated', subject: ref + ' ' + status }],
      { session: tx },
    )
    return orderView(o, true)
  })
}
export async function expireReservations() {
  const cfg = await settings()
  if (!cfg.reserveHours) return
  const expired = await Order.find({
    status: 'Pending',
    payment: 'Unpaid',
    createdAt: { $lt: new Date(Date.now() - cfg.reserveHours * 3600000) },
  }).limit(100)
  for (const o of expired)
    await updateOrder(o.ref, { status: 'Cancelled' }, 'reservation-expiry')
}
