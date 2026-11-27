import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { requestLimit } from './rate-limits.js'
import mongoose from 'mongoose'
import { z } from 'zod'
import nodemailer from 'nodemailer'
import { Session, User, Product } from './models.js'
import { fail, roles, publicOrigin } from './config.js'
import { settings } from './database.js'
import { email, required, str } from './validation.js'
export const hash = (v) => crypto.createHash('sha256').update(v).digest('hex')
const secure = () => process.env.NODE_ENV === 'production'
const writeCookie = (res, token) =>
  res.cookie('sitaraz', token, {
    httpOnly: true,
    secure: secure(),
    sameSite: 'lax',
    path: '/',
    maxAge: 1000 * 86400 * 30,
  })
export async function loadIdentity(req, res) {
  const token = req.headers.cookie
    ?.split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith('sitaraz='))
    ?.slice(8)
  req.session =
    token &&
    (await Session.findOne({
      token: hash(token),
      expires: { $gt: new Date() },
    }))
  if (!req.session) {
    const raw = crypto.randomBytes(32).toString('hex')
    req.session = await Session.create({
      token: hash(raw),
      expires: new Date(Date.now() + 30 * 86400000),
    })
    writeCookie(res, raw)
  }
  req.user = req.session.user && (await User.findById(req.session.user))
  req.basket = req.user || req.session
  req.owner = (req.user ? 'u:' : 's:') + req.basket.id
}
export async function identity(req, res, next) {
  await loadIdentity(req, res)
  next()
}
export const signed = (req, res, next) =>
  req.user ? next() : fail(401, 'Please sign in.')
export async function permissions(user) {
  if (!user || user.role === 'Customer') return []
  if (user.role === 'Super Administrator') return roles['Super Administrator']
  return (await settings()).rolePermissions?.[user.role] || []
}
export const permit = (permission) => async (req, res, next) =>
  (await permissions(req.user)).includes(permission)
    ? next()
    : fail(403, 'Your role does not have access.')
export const userView = async (u) =>
  u
    ? {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        addresses: u.addresses,
        permissions: await permissions(u),
      }
    : null
export const auth = Router()
const limited = requestLimit('auth', {
  windowMs: 900000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' },
})
auth.use(limited)
const credentials = z.object({ email, password: z.string().min(8).max(72) })
async function login(req, res, user) {
  const raw = crypto.randomBytes(32).toString('hex')
  await mongoose.connection.transaction(async (tx) => {
    const guest = await Session.findById(req.session._id).session(tx)
    if (!guest || guest.user) fail(409, 'Refresh before signing in again.')
    const account = await User.findById(user._id).session(tx)
    for (const line of guest.cart) {
      const current = account.cart.find(
        (i) => i.sku === line.sku && i.product.equals(line.product),
      )
      const p = await Product.findById(line.product).session(tx)
      const v = p?.variants.find((i) => i.sku === line.sku)
      const n = Math.min(
        99,
        v ? v.physical - v.reserved - v.damaged : 0,
        (current?.qty || 0) + line.qty,
      )
      if (current) current.qty = n
      else if (n) account.cart.push({ ...line.toObject(), qty: n })
    }
    account.cart = account.cart.filter((i) => i.qty > 0)
    account.wishlist = [...new Set([...account.wishlist, ...guest.wishlist])]
    await account.save({ session: tx })
    guest.user = user._id
    guest.cart = []
    guest.wishlist = []
    guest.token = hash(raw)
    await guest.save({ session: tx })
  })
  writeCookie(res, raw)
  res.json(await userView(user))
}
auth.post('/register', async (req, res) => {
  const d = credentials.extend({ name: required(100) }).parse(req.body)
  const user = await User.create({
    ...d,
    password: await bcrypt.hash(d.password, 12),
  })
  await login(req, res, user)
})
auth.post('/login', async (req, res) => {
  const d = credentials.parse(req.body),
    u = await User.findOne({ email: d.email })
  if (!u || !(await bcrypt.compare(d.password, u.password)))
    fail(401, 'Email or password is incorrect.')
  await login(req, res, u)
})
auth.post('/logout', async (req, res) => {
  await Session.deleteOne({ _id: req.session._id })
  res.clearCookie('sitaraz', { path: '/' })
  res.json({ ok: true })
})
auth.patch('/profile', signed, async (req, res) => {
  Object.assign(
    req.user,
    z
      .object({
        name: required(100),
        addresses: z.array(required(400)).max(10),
      })
      .parse(req.body),
  )
  await req.user.save()
  res.json(await userView(req.user))
})
auth.post('/forgot', async (req, res) => {
  const address = email.parse(req.body.email)
  if (
    !process.env.SMTP_URL ||
    !publicOrigin() ||
    !process.env.MAIL_FROM
  )
    fail(
      503,
      'Password reset email has not been configured. Please contact the store.',
    )
  const u = await User.findOne({ email: address })
  if (u) {
    const token = crypto.randomBytes(32).toString('hex')
    u.resetHash = hash(token)
    u.resetUntil = new Date(Date.now() + 1800000)
    await u.save()
    await nodemailer
      .createTransport(process.env.SMTP_URL)
      .sendMail({
        from: process.env.MAIL_FROM,
        to: u.email,
        subject: 'Reset your SITARAZ password',
        text:
          'Reset your password within 30 minutes: ' +
          publicOrigin() +
          '/account/reset?token=' +
          token,
      })
  }
  res.json({ ok: true })
})
auth.post('/reset', async (req, res) => {
  const { token, password } = z
    .object({ token: required(128), password: credentials.shape.password })
    .parse(req.body)
  const hashed = await bcrypt.hash(password, 12)
  await mongoose.connection.transaction(async (tx) => {
    const u = await User.findOneAndUpdate(
      { resetHash: hash(token), resetUntil: { $gt: new Date() } },
      { $set: { password: hashed }, $unset: { resetHash: 1, resetUntil: 1 } },
      { session: tx },
    )
    if (!u) fail(400, 'This reset link has expired or was already used.')
    await Session.deleteMany({ user: u._id }, { session: tx })
  })
  res.json({ ok: true })
})
