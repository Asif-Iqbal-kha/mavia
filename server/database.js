import mongoose from 'mongoose'
import dns from 'node:dns/promises'
import { Product, Content } from './models.js'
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
export async function seedDemo() {
  if (live())
    throw new Error('Sample catalog is only available in development.')
  if (await Content.exists({ _id: 'demo-seed-v1' })) return
  const records = [
    [
      'Sage Embroidered Kurta',
      'Women',
      'Everyday Edit',
      'Cotton lawn',
      'Sage',
      'sage',
      4250,
      0,
    ],
    [
      'Ivory Classic Kurta',
      'Men',
      'Everyday Edit',
      'Cotton',
      'Ivory',
      'ivory',
      3850,
      0,
    ],
    [
      'Meher Three-Piece Suit',
      'Festive',
      'Festive Edit',
      'Cambric',
      'Terracotta',
      'rust',
      7950,
      8950,
    ],
    [
      'Indigo Printed Lawn',
      'Unstitched',
      'Heritage Edit',
      'Lawn',
      'Indigo',
      'indigo',
      3450,
      0,
    ],
  ]
  for (const [
    name,
    category,
    collection,
    fabric,
    color,
    image,
    price,
    original,
  ] of records) {
    const slug = name.toLowerCase().replaceAll(' ', '-')
    await Product.updateOne(
      { slug },
      {
        $setOnInsert: {
          slug,
          name,
          category,
          collection,
          fabric,
          brand: 'SITARAZ',
          price: price * 100,
          original: original * 100,
          images: ['/media/' + image + '.webp'],
          demo: true,
          published: true,
          featured: true,
          description:
            'A ' +
            color.toLowerCase() +
            ' ' +
            fabric.toLowerCase() +
            ' design from the ' +
            collection +
            '.',
          care: 'Gentle cold wash with similar colours.',
          stitching: category === 'Unstitched' ? 'Unstitched' : 'Ready to wear',
          variants: (category === 'Unstitched'
            ? ['Unstitched']
            : ['S', 'M', 'L', 'XL']
          ).map((size) => ({
            sku: image.toUpperCase() + '-' + size,
            size,
            color,
            physical: 8,
            reserved: 0,
            damaged: 0,
          })),
        },
      },
      { upsert: true },
    )
  }
  await Content.updateOne(
    { _id: 'store', 'data.categories': { $size: 0 } },
    {
      $set: {
        'data.categories': records.map((r) => ({
          name: r[1],
          image: '/media/' + r[5] + '.webp',
        })),
        'data.cod': true,
        'data.shipping': 20000,
        'data.freeOver': 600000,
        'data.featuredImage': '/media/rust.webp',
        'data.featuredCollection': 'Festive Edit',
        'data.sizeGuide':
          'Sample ready-to-wear chest measurements in inches: S 36, M 38, L 40, XL 42.',
        'data.announcement': 'THE HERITAGE EDIT  ·  EXPLORE THE COLLECTION',
      },
    },
  )
  await Content.updateOne(
    { _id: 'demo-seed-v1' },
    { $set: { data: { installed: true } } },
    { upsert: true },
  )
}
export async function settings(session) {
  const row = await Content.findById('store')
    .session(session || null)
    .lean()
  return { ...defaults, ...row?.data }
}
