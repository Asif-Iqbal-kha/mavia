import mongoose from 'mongoose'
import { connect } from '../server/database.js'
import { Content, Product } from '../server/models.js'
await connect(process.env.MONGODB_URI)
try {
  const version = 'migration-001-inventory'
  if (!(await Content.exists({ _id: version }))) {
    await mongoose.connection.transaction(async (tx) => {
      await Product.updateMany(
        { weight: { $exists: false } },
        { $set: { weight: 0 } },
        { session: tx },
      )
      await Content.updateOne(
        { _id: version },
        { $setOnInsert: { data: { completedAt: new Date() } } },
        { upsert: true, session: tx },
      )
    })
  }
  console.log('Schema indexes and data migrations are up to date.')
} finally {
  await mongoose.disconnect()
}
