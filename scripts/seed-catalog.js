import mongoose from 'mongoose'
import { parseArgs } from 'node:util'
import { connect, installSampleCatalog } from '../server/database.js'
import { Product } from '../server/models.js'

const { values } = parseArgs({
  options: { preview: { type: 'boolean', default: false } },
})
const dbName = values.preview ? process.env.MONGODB_DEV_DB : undefined
if (
  values.preview &&
  !/^[a-zA-Z0-9_]+_(preview|demo|dev)$/.test(dbName || '')
) {
  throw new Error('Set MONGODB_DEV_DB to the dedicated preview database.')
}
try {
  await connect(process.env.MONGODB_URI, dbName ? { dbName } : {})
  await installSampleCatalog({ demoCheckout: values.preview })
  const products = await Product.find({
    demo: true,
    catalogSample: true,
    published: true,
  }).lean()
  const variants = products.flatMap((product) => product.variants)
  const quantity = variants.reduce(
    (total, v) => total + v.physical - v.reserved - v.damaged,
    0,
  )
  console.log(
    mongoose.connection.name,
    '—',
    products.length,
    'sample designs,',
    variants.length,
    'variants,',
    quantity,
    'sample units available',
  )
} catch (error) {
  console.error('Catalog setup failed:', error.name, error.code || '')
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
