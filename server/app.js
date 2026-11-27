import express from 'express'
import { gatewayReady, receivePayment, paymentLink } from './payments.js'
import { courierEnabled } from './courier.js'
import helmet from 'helmet'
import { requestLimit } from './rate-limits.js'
import { z, ZodError } from 'zod'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  Product,
  Subscriber,
  Message,
  Review,
  Order,
  publicProduct,
} from './models.js'
import { auth, identity, loadIdentity, signed, userView } from './auth.js'
import { commerce, published, browsable } from './commerce.js'
import { admin } from './admin.js'
import { settings } from './database.js'
import { email, required } from './validation.js'
import { fail, live, publicOrigin } from './config.js'
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
export function makeApp() {
  const app = express()
  app.disable('x-powered-by')
  if (process.env.VERCEL === '1' || process.env.TRUST_PROXY === '1')
    app.set('trust proxy', 1)
  const prod = process.env.NODE_ENV === 'production'
  app.use(
    helmet({
      contentSecurityPolicy: prod
        ? {
            directives: {
              imgSrc: ["'self'", 'data:', 'https:'],
              scriptSrc: ["'self'"],
              mediaSrc: ["'self'", 'https:'],
            },
          }
        : false,
      strictTransportSecurity: prod ? undefined : false,
    }),
  )
  app.use(
    '/uploads',
    express.static(path.resolve('.local/uploads'), {
      immutable: true,
      maxAge: '1y',
      dotfiles: 'deny',
    }),
  )
  app.use('/api', express.json({ limit: '2mb' }), (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const origin = req.get('origin')
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      origin &&
      origin !==
        (process.env.VERCEL === '1'
          ? 'https://' + req.get('host')
          : publicOrigin() || req.protocol + '://' + req.get('host'))
    )
      return res.status(403).json({ error: 'Unrecognized request origin.' })
    if (
      req.get('sec-fetch-site') === 'cross-site' &&
      !['GET', 'HEAD'].includes(req.method)
    )
      return res.status(403).json({ error: 'Cross-site request rejected.' })
    next()
  })
  app.get('/api/health', (req, res) => res.json({ ok: true }))
  app.post('/api/payments/safepay/webhook', receivePayment)
  app.get('/api/bootstrap', async (req, res) => {
    const [store, products, user] = await Promise.all([
      settings(),
      Product.find(browsable()).sort({ createdAt: -1 }),
      loadIdentity(req, res).then(() => userView(req.user)),
    ])
    const { rolePermissions, shippingRules, ...cfg } = store
    res.json({
      settings: {
        ...cfg,
        courierEnabled: courierEnabled(),
        online: !!cfg.online && gatewayReady(),
      },
      products: products.map(publicProduct),
      user,
      wishlist: req.basket.wishlist,
      cart: req.basket.cart,
      demo: !live(),
    })
  })
  app.use('/api', identity)
  app.post('/api/payments/:ref/start', async (req, res) =>
    res.json(await paymentLink(req.params.ref, req.owner)),
  )
  const forms = requestLimit('forms', {
    windowMs: 900000,
    limit: 50,
    message: { error: 'Too many submissions. Try again later.' },
  })
  app.post('/api/newsletter', forms, async (req, res) => {
    const d = z.object({ email, consent: z.literal(true) }).parse(req.body)
    await Subscriber.updateOne(
      { email: d.email },
      { $setOnInsert: { email: d.email, consentAt: new Date() } },
      { upsert: true },
    )
    res.json({ ok: true })
  })
  app.post('/api/contact', forms, async (req, res) => {
    const d = z
      .object({ email, name: required(100), text: required(3000) })
      .parse(req.body)
    await Message.create(d)
    res.json({ ok: true })
  })
  app.get('/api/reviews/:id', async (req, res) =>
    res.json(
      await Review.find({ product: req.params.id })
        .select('name rating text createdAt')
        .sort({ createdAt: -1 }),
    ),
  )
  app.post('/api/reviews/:id', signed, async (req, res) => {
    const d = z
      .object({ rating: z.number().int().min(1).max(5), text: required(1500) })
      .parse(req.body)
    if (
      !(await Order.exists({
        user: req.user._id,
        'items.product': req.params.id,
        status: 'Delivered',
      }))
    )
      fail(403, 'Review this product after delivery.')
    await Review.findOneAndUpdate(
      { product: req.params.id, user: req.user._id },
      { $set: { ...d, name: req.user.name } },
      { upsert: true },
    )
    res.json({ ok: true })
  })
  app.use('/api/auth', auth)
  app.use('/api/admin', admin)
  app.use('/api', commerce)
  app.use('/api', (req, res) =>
    res.status(404).json({ error: 'API route unavailable.' }),
  )
  app.get('/robots.txt', (req, res) =>
    res
      .type('text')
      .send(
        'User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /bag\nDisallow: /checkout\nDisallow: /track-order\nDisallow: /confirmation\nDisallow: /wishlist\nDisallow: /api/\n' +
          (publicOrigin() ? 'Sitemap: ' + publicOrigin() + '/sitemap.xml' : ''),
      ),
  )
  app.get('/sitemap.xml', async (req, res) => {
    const base =
      publicOrigin() || 'http://localhost:' + (process.env.PORT || 5173)
    const products = await Product.find(published()).select('slug category')
    const urls = [
      '/',
      '/shop',
      ...new Set(
        products.map((p) => '/collections/' + encodeURIComponent(p.category)),
      ),
      ...products.map((p) => '/products/' + p.slug),
    ]
    res
      .type('xml')
      .send(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          urls
            .map((u) => '<url><loc>' + esc(base + u) + '</loc></url>')
            .join('') +
          '</urlset>',
      )
  })
  app.use((err, req, res, next) => {
    const validation = err instanceof ZodError,
      conflict = err.code === 11000 || err.name === 'VersionError'
    const status =
      validation || err.name === 'CastError'
        ? 400
        : conflict
          ? 409
          : err.status || 500
    if (status >= 500)
      console.error(
        JSON.stringify({
          event: 'request_error',
          path: req.path,
          type: err.name,
        }),
      )
    res.status(status).json({
      error: validation
        ? err.issues
            .map((i) =>
              [i.path.join('.'), i.message].filter(Boolean).join(' — '),
            )
            .join('. ')
        : conflict
          ? 'This record already exists or has changed. Refresh and try again.'
          : status >= 500 && status !== 503
            ? 'The store could not complete this request. Please try again.'
            : err.message,
    })
  })
  return app
}
export function serveBuild(app) {
  app.use(express.static(path.resolve('dist'), { index: false }))
  app.get('/{*route}', async (req, res) => {
    let html = await readFile('dist/index.html', 'utf8'),
      meta = '',
      title = 'SITARAZ Clothing | Pakistani Fashion',
      desc = 'Explore the SITARAZ clothing collections.',
      status = 200
    const url =
      (publicOrigin() || 'http://localhost:' + (process.env.PORT || 5173)) +
      req.path
    const match = req.path.match(/^\/products\/([\w-]+)$/)
    let structured = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'SITARAZ Clothing',
      logo: new URL('/media/sitaraz-wordmark.png', url).href,
      url: publicOrigin(),
    }
    if (match) {
      const p = await Product.findOne({ slug: match[1], ...browsable() })
      if (p) {
        title = p.name + ' | SITARAZ Clothing'
        desc = p.seo || p.description
        meta +=
          '<meta property="og:image" content="' +
          esc(new URL(p.images[0], url)) +
          '">'
        structured = {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: p.name,
          description: desc,
          image: p.images.map((i) => new URL(i, url).href),
          sku: p.variants[0]?.sku,
          ...(!p.demo
            ? {
                offers: {
                  '@type': 'Offer',
                  priceCurrency: 'PKR',
                  price: p.price / 100,
                  url,
                },
              }
            : {}),
        }
      } else status = 404
    } else if (
      !/^\/(?:$|shop$|collections\/[^/]+$|pages\/[^/]+$|bag$|wishlist$|track-order$|checkout$|confirmation$|account(?:\/reset)?$|admin(?:\/[^/]+)?$)/.test(
        req.path,
      )
    )
      status = 404
    if (structured['@type'] === 'Organization')
      meta += '<meta property="og:image" content="' + esc(structured.logo) + '">'
    if (
      /^\/(admin|account|checkout|confirmation|bag|wishlist|track-order)/.test(
        req.path,
      ) ||
      req.originalUrl.includes('?') ||
      status === 404
    )
      meta += '<meta name="robots" content="noindex">'
    meta +=
      '<meta name="description" content="' +
      esc(desc) +
      '"><meta property="og:title" content="' +
      esc(title) +
      '"><meta property="og:description" content="' +
      esc(desc) +
      '"><link rel="canonical" href="' +
      esc(url) +
      '"><script type="application/ld+json">' +
      JSON.stringify(structured).replaceAll('<', '\\u003c') +
      '</script>'
    html = html.replace(
      /<title>.*?<\/title>/,
      '<title>' + esc(title) + '</title>' + meta,
    )
    res.status(status).type('html').send(html)
  })
}
