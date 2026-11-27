import { resolveRequest } from './exchanges.js'
import { bookShipment } from './courier.js'
import { Router, raw } from 'express'
import { randomUUID } from 'node:crypto'
import { put } from '@vercel/blob'
import { mkdir, writeFile } from 'node:fs/promises'
import mongoose from 'mongoose'
import { z } from 'zod'
import {
  Product,
  Order,
  Coupon,
  User,
  Content,
  Subscriber,
  Message,
  Movement,
  Audit,
  available,
} from './models.js'
import { settings } from './database.js'
import { permit } from './auth.js'
import { orderView, updateOrder } from './commerce.js'
import { roles, fail, statuses, live } from './config.js'
import {
  required,
  str,
  productInput,
  couponInput,
  asset,
  money,
} from './validation.js'
export const admin = Router()
const log = (req, action, subject, session) =>
  Audit.create([{ actor: req.user.email, action, subject }], { session })
admin.get('/products', permit('products'), async (req, res) =>
  res.json(await Product.find().sort({ createdAt: -1 })),
)
async function saveProduct(raw, id, req, tx) {
  const d = productInput.parse(raw)
  const p = id ? await Product.findById(id).session(tx) : new Product()
  if (!p) fail(404, 'Product unavailable.')
  const previous = p.variants || []
  for (const v of previous)
    if (!d.variants.some((n) => n.sku === v.sku))
      fail(
        400,
        'Existing SKUs must be retained for order history. Archive the product to remove it from sale.',
      )
  d.variants = d.variants.map((v) => {
    const old = previous.find((i) => i.sku === v.sku)
    return {
      ...v,
      physical: old?.physical ?? v.physical,
      reserved: old?.reserved || 0,
      damaged: old?.damaged || 0,
    }
  })
  Object.assign(p, d)
  await p.save({ session: tx })
  for (const v of d.variants.filter(
    (v) => !previous.some((old) => old.sku === v.sku),
  ))
    await Movement.create(
      [
        {
          sku: v.sku,
          delta: v.physical,
          kind: 'Opening stock',
          actor: req.user.email,
        },
      ],
      { session: tx },
    )
  await log(req, 'Product saved', p.slug, tx)
  return p
}
admin.post('/products', permit('products'), async (req, res) =>
  res
    .status(201)
    .json(
      await mongoose.connection.transaction((tx) =>
        saveProduct(req.body, null, req, tx),
      ),
    ),
)
admin.put('/products/:id', permit('products'), async (req, res) =>
  res.json(
    await mongoose.connection.transaction((tx) =>
      saveProduct(req.body, req.params.id, req, tx),
    ),
  ),
)
admin.post('/products/import', permit('products'), async (req, res) => {
  const rows = z.array(productInput).min(1).max(200).parse(req.body)
  await mongoose.connection.transaction(async (tx) => {
    for (const d of rows) {
      const p = await Product.findOne({ slug: d.slug }).session(tx)
      await saveProduct(d, p?.id, req, tx)
    }
  })
  res.json({ count: rows.length })
})
admin.post('/products/bulk', permit('products'), async (req, res) => {
  const d = z
    .object({
      ids: z
        .array(z.string().regex(/^[a-f\d]{24}$/i))
        .min(1)
        .max(200),
      published: z.boolean(),
    })
    .parse(req.body)
  await Product.updateMany(
    { _id: { $in: d.ids } },
    { $set: { published: d.published } },
  )
  await log(req, 'Bulk publication', String(d.ids.length))
  res.json({ ok: true })
})
admin.post(
  '/media',
  permit('products'),
  raw({
    type: ['image/jpeg', 'image/png', 'image/webp'],
    limit: process.env.VERCEL === '1' ? '4mb' : '5mb',
  }),
  async (req, res) => {
    const b = req.body
    if (!Buffer.isBuffer(b)) fail(400, 'Choose a JPEG, PNG or WebP file.')
    const ext = b.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
      ? 'jpg'
      : b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
        ? 'png'
        : b.toString('ascii', 0, 4) === 'RIFF' &&
            b.toString('ascii', 8, 12) === 'WEBP'
          ? 'webp'
          : ''
    if (!ext) fail(400, 'The image file is invalid.')
    const file = randomUUID() + '.' + ext
    if (process.env.VERCEL === '1' || process.env.BLOB_READ_WRITE_TOKEN) {
      if (!process.env.BLOB_READ_WRITE_TOKEN)
        fail(
          503,
          'Connect a public Vercel Blob store to upload photos, or enter an HTTPS image URL.',
        )
      const blob = await put('products/' + file, b, {
        access: 'public',
        contentType: ext === 'jpg' ? 'image/jpeg' : 'image/' + ext,
      })
      return res.json({ url: blob.url })
    }
    await mkdir('.local/uploads', { recursive: true })
    await writeFile('.local/uploads/' + file, b)
    res.json({ url: '/uploads/' + file })
  },
)
admin.get('/inventory', permit('inventory'), async (req, res) => {
  const [products, movements] = await Promise.all([
    Product.find().select('name variants lowStock cost'),
    Movement.find().sort({ createdAt: -1 }).limit(200),
  ])
  res.json({ products, movements })
})
admin.post('/inventory', permit('inventory'), async (req, res) => {
  const d = z
    .object({
      sku: required(),
      delta: z.number().int().min(-100000).max(100000),
      kind: z.enum([
        'Receipt',
        'Adjustment',
        'Damage',
        'Reconciliation',
        'Return',
      ]),
      note: required(300),
    })
    .parse(req.body)
  await mongoose.connection.transaction(async (tx) => {
    const p = await Product.findOne({ 'variants.sku': d.sku }).session(tx)
    if (!p) fail(404, 'SKU unavailable.')
    const v = p.variants.find((v) => v.sku === d.sku)
    if (d.kind === 'Damage') {
      if (d.delta <= 0) fail(400, 'Enter a positive damaged quantity.')
      v.damaged += d.delta
    } else v.physical += d.delta
    if (available(v) < 0)
      fail(409, 'Adjustment would consume reserved or unavailable stock.')
    await p.save({ session: tx })
    await Movement.create(
      [
        {
          ...d,
          delta: d.kind === 'Damage' ? 0 : d.delta,
          ref: d.note,
          actor: req.user.email,
        },
      ],
      { session: tx },
    )
    await log(req, 'Stock ' + d.kind, d.sku, tx)
  })
  res.json({ ok: true })
})
admin.post('/orders/:ref/requests/:id', permit('orders'), async (req, res) =>
  res.json(
    await resolveRequest(
      req.params.ref,
      req.params.id,
      req.body,
      req.user.email,
    ),
  ),
)
admin.post('/orders/:ref/shipment', permit('orders'), async (req, res) =>
  res.json(await bookShipment(req.params.ref, req.user.email)),
)
admin.get('/orders', permit('orders'), async (req, res) =>
  res.json(
    (await Order.find().sort({ createdAt: -1 })).map((o) => orderView(o, true)),
  ),
)
admin.patch('/orders/:ref', permit('orders'), async (req, res) => {
  const d = z
    .object({
      status: z.enum(statuses).optional(),
      payment: z
        .enum(['Unpaid', 'Paid', 'Refunded', 'Partially refunded'])
        .optional(),
      courier: str().optional(),
      tracking: str().optional(),
      notes: str(3000).optional(),
      refunded: money.optional(),
    })
    .parse(req.body)
  res.json(await updateOrder(req.params.ref, d, req.user.email))
})
admin.get('/customers', permit('customers'), async (req, res) =>
  res.json(
    await User.find({ role: 'Customer' }).select(
      'name email addresses notes segment createdAt',
    ),
  ),
)
admin.get('/customers/:id', permit('customers'), async (req, res) =>
  res.json(
    await Order.find({ user: req.params.id }).select(
      'ref total status createdAt',
    ),
  ),
)
admin.patch('/customers/:id', permit('customers'), async (req, res) => {
  const d = z.object({ notes: str(3000), segment: str(80) }).parse(req.body)
  await User.updateOne({ _id: req.params.id, role: 'Customer' }, { $set: d })
  res.json({ ok: true })
})
admin.get('/messages', permit('customers'), async (req, res) =>
  res.json(await Message.find().sort({ createdAt: -1 })),
)
admin.get('/coupons', permit('marketing'), async (req, res) =>
  res.json(await Coupon.find().sort({ code: 1 })),
)
admin.put('/coupons', permit('marketing'), async (req, res) => {
  const d = couponInput.parse(req.body)
  res.json(
    await Coupon.findOneAndUpdate(
      { code: d.code },
      { $set: d },
      { new: true, upsert: true },
    ),
  )
})
admin.get('/subscribers', permit('marketing'), async (req, res) =>
  res.json(await Subscriber.find().select('email consentAt')),
)
const blankAsset = asset.or(z.literal(''))
const cms = z.object({
  title: required(),
  kicker: str(),
  subtitle: str(350),
  hero: asset,
  mobileHero: blankAsset,
  announcement: str(250),
  about: str(8000),
  online: z.boolean().default(false),
  cod: z.boolean(),
  bank: z.boolean(),
  bankDetails: str(800),
  email: z.email().or(z.literal('')),
  whatsapp: str(30).regex(/^(\+?\d{8,15})?$/),
  instagram: z.url({ protocol: /^https$/ }).or(z.literal('')),
  facebook: z.url({ protocol: /^https$/ }).or(z.literal('')),
  delivery: str(8000),
  exchange: str(8000),
  privacy: str(8000),
  terms: str(8000),
  faq: str(8000),
  sizeGuide: str(8000),
  shipping: money,
  freeOver: money,
  taxPercent: z.number().min(0).max(100),
  reserveHours: z.number().int().min(0).max(720),
  categories: z.array(z.object({ name: required(80), image: asset })).max(50),
  sections: z
    .array(
      z.enum([
        'categories',
        'arrivals',
        'featured',
        'bestsellers',
        'about',
        'newsletter',
      ]),
    )
    .max(6)
    .refine((v) => new Set(v).size === v.length),
  shippingRules: z
    .array(
      z.object({
        city: str(80),
        province: str(80),
        maxGrams: z.number().int().min(0),
        fee: money,
      }),
    )
    .max(200),
  featuredTitle: str(),
  featuredImage: blankAsset,
  featuredCollection: str(),
})
admin.get('/settings', permit('content'), async (req, res) => {
  const { rolePermissions, ...cfg } = await settings()
  res.json(cfg)
})
admin.put('/settings', permit('content'), async (req, res) => {
  const d = cms.parse(req.body)
  await Content.updateOne(
    { _id: 'store' },
    {
      $set: Object.fromEntries(
        Object.entries(d).map(([k, v]) => ['data.' + k, v]),
      ),
    },
  )
  await log(req, 'Store settings updated', 'store')
  res.json(d)
})
admin.get('/staff', permit('staff'), async (req, res) =>
  res.json({
    staff: await User.find({ role: { $ne: 'Customer' } }).select(
      'email name role',
    ),
    permissions: (await settings()).rolePermissions,
    roles: Object.keys(roles),
  }),
)
admin.put('/staff', permit('staff'), async (req, res) => {
  if (req.user.role !== 'Super Administrator')
    fail(403, 'Only the super administrator can assign roles.')
  const d = z
    .object({
      email: z.email().toLowerCase(),
      role: z.enum(Object.keys(roles)),
    })
    .parse(req.body)
  const u = await User.findOne({ email: d.email })
  if (!u) fail(404, 'This person must register an account first.')
  if (u.id === req.user.id)
    fail(400, 'Use a different administrator to change your own role.')
  u.role = d.role
  await u.save()
  await log(req, 'Role assigned', d.email)
  res.json({ ok: true })
})
admin.put('/permissions', permit('staff'), async (req, res) => {
  if (req.user.role !== 'Super Administrator')
    fail(403, 'Only the super administrator can edit permissions.')
  const d = z
    .object({
      role: z.enum(
        Object.keys(roles).filter(
          (k) => !['Customer', 'Super Administrator'].includes(k),
        ),
      ),
      permissions: z.array(z.enum(roles['Super Administrator'])),
    })
    .parse(req.body)
  await Content.updateOne(
    { _id: 'store' },
    { $set: { ['data.rolePermissions.' + d.role]: d.permissions } },
  )
  await log(req, 'Permissions changed', d.role)
  res.json({ ok: true })
})
admin.get('/reports', permit('reports'), async (req, res) => {
  const range = z
    .object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
    .parse(req.query)
  const filter = {}
  if (range.from || range.to) {
    filter.createdAt = {}
    if (range.from)
      filter.createdAt.$gte = new Date(range.from + 'T00:00:00+05:00')
    if (range.to)
      filter.createdAt.$lt = new Date(
        new Date(range.to + 'T00:00:00+05:00').getTime() + 86400000,
      )
  }
  const [orders, products, customers] = await Promise.all([
    Order.find(filter).select('createdAt status payment subtotal discount refunded shipping tax total method items.name items.category items.qty items.price items.cost').lean(),
    Product.find(live() ? { demo: { $ne: true } } : {}).select('variants cost lowStock').lean(),
    User.countDocuments({ role: 'Customer' }),
  ])
  const r = {
    orders: orders.length,
    customers,
    pending: 0,
    delivered: 0,
    cancelled: 0,
    returned: 0,
    today: 0,
    gross: 0,
    discounts: 0,
    refunds: 0,
    shipping: 0,
    tax: 0,
    net: 0,
    profit: 0,
    valuation: 0,
    low: [],
    days: {},
    products: {},
    categories: {},
    payments: {},
  }
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' })
  const today = day.format(Date.now())
  for (const p of products)
    for (const v of p.variants) {
      r.valuation += (v.physical - v.damaged) * (p.cost || 0)
      if (available(v) <= p.lowStock) r.low.push(v.sku)
    }
  for (const o of orders) {
    const date = day.format(o.createdAt)
    if (date === today) r.today++
    const key = o.status.toLowerCase()
    if (['pending', 'delivered', 'cancelled', 'returned'].includes(key))
      r[key]++
    if (!['Paid', 'Refunded', 'Partially refunded'].includes(o.payment))
      continue
    r.gross += o.subtotal
    r.discounts += o.discount
    r.refunds += o.refunded
    r.shipping += o.shipping
    r.tax += o.tax
    const net = o.subtotal - o.discount - o.refunded
    r.net += net
    r.profit += net - o.items.reduce((s, i) => s + i.qty * i.cost, 0)
    r.days[date] = (r.days[date] || 0) + net
    r.payments[o.method] = (r.payments[o.method] || 0) + o.total - o.refunded
    for (const i of o.items) {
      r.products[i.name] = (r.products[i.name] || 0) + i.qty
      r.categories[i.category] =
        (r.categories[i.category] || 0) + i.price * i.qty
    }
  }
  res.json(r)
})
admin.get('/audit', permit('staff'), async (req, res) =>
  res.json(await Audit.find().sort({ createdAt: -1 }).limit(250)),
)
