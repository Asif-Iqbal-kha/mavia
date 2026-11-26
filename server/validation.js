import { z } from 'zod'
export const str = (max = 160) => z.string().trim().max(max)
export const required = (max = 160) => str(max).min(1)
export const money = z.number().int().min(0).max(1000000000)
export const email = z.email().trim().toLowerCase().max(254)
export const phone = z
  .string()
  .trim()
  .regex(/^(03\d{9}|\+923\d{9})$/, 'Enter 03XXXXXXXXX or +923XXXXXXXXX')
  .transform((v) => (v.startsWith('+92') ? '0' + v.slice(3) : v))
export const provinces = [
  'Punjab',
  'Sindh',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Islamabad Capital Territory',
  'Gilgit-Baltistan',
  'Azad Jammu and Kashmir',
]
export const contact = z.object({
  name: required(100),
  phone,
  email: email.or(z.literal('')).default(''),
  province: z.enum(provinces),
  city: required(80),
  address: required(400),
  postal: str(12).default(''),
  instructions: str(500).default(''),
})
export const asset = z
  .string()
  .max(1500)
  .refine(
    (v) => /^\/media\/[\w.-]+$|^\/uploads\/[\w.-]+$|^https:\/\/[^\s]+$/.test(v),
    'Use an uploaded image or an HTTPS image URL',
  )
export const productInput = z
  .object({
    name: required(),
    slug: required().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    category: required(),
    collection: str().default(''),
    fabric: str().default(''),
    brand: str().default('SITARAZ'),
    description: str(4000).default(''),
    care: str(600).default(''),
    stitching: str().default(''),
    seo: str(300).default(''),
    video: asset.or(z.literal('')).default(''),
    images: z.array(asset).min(1).max(12),
    price: money.positive(),
    original: money.default(0),
    cost: money.default(0),
    weight: z.number().int().min(0).max(1000000).default(0),
    lowStock: z.number().int().min(0).default(3),
    published: z.boolean(),
    featured: z.boolean().default(false),
    variants: z
      .array(
        z.object({
          sku: required(70),
          size: required(60),
          color: required(60),
          physical: z.number().int().min(0).max(100000),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine(
    (p) => new Set(p.variants.map((v) => v.sku)).size === p.variants.length,
    'Each variant needs a unique SKU',
  )
  .refine(
    (p) => !p.original || p.original >= p.price,
    'Original price must cover the sale price',
  )
export const couponInput = z
  .object({
    code: required(40)
      .regex(/^[a-zA-Z0-9_-]+$/)
      .transform((v) => v.toUpperCase()),
    type: z.enum(['percent', 'fixed', 'shipping']),
    value: money,
    minimum: money,
    limit: z.number().int().min(0),
    active: z.boolean(),
    expires: z.coerce.date().nullable().optional(),
    category: str().default(''),
    product: str().default(''),
  })
  .refine(
    (v) => v.type !== 'percent' || v.value <= 100,
    'Percentage must be 100 or less',
  )
