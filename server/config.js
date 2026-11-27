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
  title: 'Meher in Rust',
  kicker: 'FESTIVE READY-TO-WEAR',
  subtitle:
    'Pale floral embroidery on rust cambric. A matching dupatta completes the three-piece.',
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
  about: [
    'Established in 2020, SITARAZ Clothing is a Pakistani fashion brand dedicated to bringing style, elegance, and quality together. With a passion for fashion and a commitment to customer satisfaction, we offer thoughtfully selected clothing collections that reflect modern trends while celebrating Pakistani culture and tradition.',
    'SITARAZ is committed to making fashion accessible and convenient for everyone. Our online store is available 24/7, allowing customers to explore and shop their favorite styles anytime, anywhere.',
    'Alongside our online presence, SITARAZ proudly operates a physical store in Mardan, Pakistan, where customers can experience our collections in person.',
    'Whether you shop online or visit us in-store, our goal is to provide a convenient shopping experience, quality products, and styles that make every moment special.',
  ].join('\n\n'),
  email: 'helpcare@sitaraz.com',
  whatsapp: '+923496541743',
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
