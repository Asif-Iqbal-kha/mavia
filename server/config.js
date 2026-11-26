export const roles = {
  'Super Administrator': [
    'products',
    'inventory',
    'orders',
    'customers',
    'marketing',
    'content',
    'reports',
    'staff',
  ],
  'Store Manager': [
    'products',
    'inventory',
    'orders',
    'customers',
    'marketing',
    'content',
    'reports',
  ],
  'Inventory Manager': ['products', 'inventory'],
  'Order Manager': ['orders'],
  'Marketing Manager': ['marketing', 'content'],
  'Customer Support': ['customers', 'orders'],
  Accountant: ['reports'],
  Customer: [],
}
export const statuses = [
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Returned',
]
export const defaults = {
  title: 'The Heritage Edit',
  kicker: 'THE SIGNATURE COLLECTION',
  subtitle:
    'Embroidered silhouettes, considered details, and a sense of occasion.',
  hero: '/media/hero.webp',
  mobileHero: '',
  announcement: 'SITARAZ CLOTHING  ·  EST. 2020',
  categories: [],
  sections: [
    'categories',
    'arrivals',
    'featured',
    'bestsellers',
    'about',
    'newsletter',
  ],
  about: 'Established in 2020, SITARAZ Clothing is a Pakistani clothing brand.',
  email: '',
  whatsapp: '',
  instagram: '',
  facebook: '',
  delivery: '',
  exchange: '',
  privacy: '',
  terms: '',
  faq: '',
  sizeGuide: '',
  online: false,
  cod: false,
  bank: false,
  bankDetails: '',
  shipping: 0,
  freeOver: 0,
  taxPercent: 0,
  shippingRules: [],
  rolePermissions: roles,
  featuredTitle: 'The Festive Edit',
  featuredImage: '',
  featuredCollection: '',
  reserveHours: 0,
}
export const live = () =>
  process.env.NODE_ENV === 'production' || process.env.STORE_MODE === 'live'
export function publicOrigin() {
  if (process.env.PUBLIC_ORIGIN)
    return process.env.PUBLIC_ORIGIN.replace(/\/$/, '')
  if (process.env.VERCEL !== '1') return undefined
  const host =
    (process.env.VERCEL_ENV === 'production' &&
      process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    process.env.VERCEL_URL
  return host ? 'https://' + host : undefined
}
export const fail = (status, message) => {
  throw Object.assign(new Error(message), { status })
}
export const textId = (value) => /^[a-f0-9]{24}$/i.test(String(value))
