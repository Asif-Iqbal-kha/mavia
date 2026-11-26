import { createHash } from 'node:crypto'
import mongoose from 'mongoose'
import { rateLimit } from 'express-rate-limit'

const Window = mongoose.model(
  'RateLimitWindow',
  new mongoose.Schema({
    _id: String,
    hits: Number,
    expires: { type: Date, expires: 0 },
  }),
)

export function requestLimit(scope, options) {
  if (process.env.VERCEL !== '1') return rateLimit(options)
  const windowMs = options.windowMs
  function bucket(key) {
    const slot = Math.floor(Date.now() / windowMs)
    const digest = createHash('sha256').update(key).digest('hex')
    return {
      id: scope + ':' + slot + ':' + digest,
      expires: new Date((slot + 1) * windowMs),
    }
  }
  return rateLimit({
    ...options,
    store: {
      prefix: scope,
      async increment(key) {
        const { id, expires } = bucket(key)
        const row = await Window.findOneAndUpdate(
          { _id: id },
          { $inc: { hits: 1 }, $setOnInsert: { expires } },
          { upsert: true, new: true },
        ).lean()
        return { totalHits: row.hits, resetTime: row.expires }
      },
      async decrement(key) {
        await Window.updateOne(
          { _id: bucket(key).id, hits: { $gt: 0 } },
          { $inc: { hits: -1 } },
        )
      },
      async resetKey(key) {
        await Window.deleteOne({ _id: bucket(key).id })
      },
    },
  })
}
