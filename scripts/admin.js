import { readFileSync, existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import { connect } from '../server/database.js'
import { User, Audit } from '../server/models.js'
import { email } from '../server/validation.js'
const { values } = parseArgs({
  options: {
    local: { type: 'boolean', default: false },
    email: { type: 'string' },
    name: { type: 'string', default: 'Store administrator' },
  },
})
const address = email.parse(values.email)
const uri =
  (!values.local && process.env.MONGODB_URI) ||
  (!process.env.NODE_ENV && existsSync('.local/dev-uri')
    ? readFileSync('.local/dev-uri', 'utf8')
    : null)
await connect(
  uri,
  !values.local &&
    process.env.MONGODB_DEV_DB &&
    process.env.NODE_ENV !== 'production'
    ? { dbName: process.env.MONGODB_DEV_DB }
    : {},
)
try {
  const existing = await User.findOne({ email: address })
  if (existing) {
    existing.role = 'Super Administrator'
    await existing.save()
  } else {
    if (
      !process.env.ADMIN_PASSWORD ||
      process.env.ADMIN_PASSWORD.length < 12 ||
      Buffer.byteLength(process.env.ADMIN_PASSWORD) > 72
    )
      throw Error(
        'Set ADMIN_PASSWORD to a unique 12–72 byte password or register this email in the app first.',
      )
    await User.create({
      email: address,
      name: values.name,
      password: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12),
      role: 'Super Administrator',
    })
  }
  await Audit.create({
    actor: 'operator-cli',
    action: 'Super administrator provisioned',
    subject: address,
  })
  console.log('Administrator role assigned.')
} finally {
  await mongoose.disconnect()
}
