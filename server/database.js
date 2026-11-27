import mongoose from 'mongoose'
import dns from 'node:dns/promises'
import { Product, Content, Movement } from './models.js'
import { sampleCategories, sampleProducts } from './sample-catalog.js'
import { defaults, live } from './config.js'
export async function connect(uri, options = {}) {
  if (!uri) throw new Error('MONGODB_URI must point to a MongoDB replica set.')
  if (uri.startsWith('mongodb+srv://') && process.env.MONGODB_DNS_SERVER) {
    dns.setServers([process.env.MONGODB_DNS_SERVER])
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, ...options })
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName && hello.msg !== 'isdbgrid')
    throw new Error(
      'Checkout requires a replica set or sharded MongoDB cluster.',
    )
  await Promise.all(
    mongoose.modelNames().map((n) => mongoose.model(n).createIndexes()),
  )
  await Content.updateOne(
    { _id: 'store' },
    { $setOnInsert: { data: defaults } },
    { upsert: true },
  )
}
export async function installSampleCatalog({ demoCheckout = false } = {}) {
  if (demoCheckout && live())
    throw new Error('Demo checkout requires a development database.')
  const marker = 'sample-catalog-v2'
  if (await Content.exists({ _id: marker })) return
  await mongoose.connection.transaction(async (session) => {
    if (await Content.exists({ _id: marker }).session(session)) return
    const legacy = await Content.exists({ _id: 'demo-seed-v1' }).session(
      session,
    )
    for (const sample of sampleProducts) {
      const existing = await Product.findOne({ slug: sample.slug }).session(
        session,
      )
      if (existing) {
        if (legacy && existing.demo) {
          existing.catalogSample = true
          await existing.save({ session })
        }
        continue
      }
      await Product.create([sample], { session })
      await Movement.insertMany(
        sample.variants.map((v) => ({
          sku: v.sku,
          delta: v.physical,
          reserved: 0,
          kind: 'Opening sample stock',
          actor: 'sample-catalog',
          ref: sample.slug,
        })),
        { session },
      )
    }
    await Content.updateOne(
      { _id: 'store', 'data.categories': { $size: 0 } },
      {
        $set: { 'data.categories': sampleCategories },
      },
      { session },
    )
    await Content.updateOne(
      { _id: 'store', 'data.featuredImage': '', 'data.featuredCollection': '' },
      {
        $set: {
          'data.featuredImage': '/media/rust.webp',
          'data.featuredCollection': 'Festive Edit',
        },
      },
      { session },
    )
    if (demoCheckout && !legacy) {
      await Content.updateOne(
        { _id: 'store' },
        {
          $set: {
            'data.cod': true,
            'data.shipping': 20000,
            'data.freeOver': 600000,
            'data.sizeGuide':
              'Sample ready-to-wear chest measurements in inches: S 36, M 38, L 40, XL 42.',
            'data.announcement': 'THE HERITAGE EDIT  ·  EXPLORE THE COLLECTION',
          },
        },
        { session },
      )
    }
    await Content.create([{ _id: marker, data: { installedAt: new Date() } }], {
      session,
    })
  })
}
export async function seedDemo() {
  return installSampleCatalog({ demoCheckout: true })
}
export async function settings(session) {
  const row = await Content.findById('store')
    .session(session || null)
    .lean()
  return { ...defaults, ...row?.data }
}
