import mongoose from 'mongoose'
const { Schema, model } = mongoose
const oid = Schema.Types.ObjectId
const line = new Schema(
  { product: oid, sku: String, qty: Number },
  { _id: false },
)
export const User = model(
  'User',
  new Schema(
    {
      email: { type: String, unique: true },
      password: String,
      name: String,
      role: { type: String, default: 'Customer' },
      addresses: { type: [String], default: [] },
      cart: [line],
      wishlist: [String],
      notes: String,
      segment: String,
      resetHash: String,
      resetUntil: Date,
    },
    { timestamps: true },
  ),
)
export const Session = model(
  'Session',
  new Schema({
    token: { type: String, unique: true },
    user: oid,
    cart: [line],
    wishlist: [String],
    expires: { type: Date, expires: 0 },
  }),
)
const variant = new Schema(
  {
    sku: String,
    size: String,
    color: String,
    physical: Number,
    reserved: { type: Number, default: 0 },
    damaged: { type: Number, default: 0 },
  },
  { _id: false },
)
export const Product = model(
  'Product',
  new Schema(
    {
      slug: { type: String, unique: true },
      name: String,
      category: String,
      collection: String,
      fabric: String,
      brand: String,
      description: String,
      care: String,
      stitching: String,
      price: Number,
      original: Number,
      cost: Number,
      images: [String],
      video: String,
      seo: String,
      variants: [variant],
      published: Boolean,
      featured: Boolean,
      demo: Boolean,
      catalogSample: Boolean,
      weight: { type: Number, default: 0 },
      lowStock: { type: Number, default: 3 },
      sold: { type: Number, default: 0 },
    },
    {
      timestamps: true,
      optimisticConcurrency: true,
      suppressReservedKeysWarning: true,
    },
  ),
)
Product.schema.index({ published: 1, category: 1, createdAt: -1 })
Product.schema.index({ 'variants.sku': 1 }, { unique: true, sparse: true })
export const Order = model(
  'Order',
  new Schema(
    {
      ref: { type: String, unique: true },
      owner: String,
      user: oid,
      key: String,
      signature: String,
      contact: Object,
      items: [
        {
          _id: false,
          product: oid,
          sku: String,
          name: String,
          size: String,
          color: String,
          qty: Number,
          price: Number,
          cost: Number,
          category: String,
        },
      ],
      subtotal: Number,
      discount: Number,
      shipping: Number,
      tax: Number,
      total: Number,
      coupon: String,
      status: String,
      payment: String,
      method: String,
      courier: String,
      tracking: String,
      notes: String,
      demo: Boolean,
      history: [{ _id: false, status: String, at: Date }],
      requests: [
        {
          kind: String,
          reason: String,
          at: Date,
          resolution: String,
          note: String,
          replacement: String,
        },
      ],
      refunded: { type: Number, default: 0 },
      stockState: String,
      bookingKey: String,
      bookingUntil: Date,
      gatewayTracker: String,
    },
    { timestamps: true },
  ),
)
Order.schema.index({ owner: 1, key: 1 }, { unique: true })
export const Coupon = model(
  'Coupon',
  new Schema({
    code: { type: String, unique: true },
    type: String,
    value: Number,
    minimum: Number,
    limit: Number,
    used: { type: Number, default: 0 },
    expires: Date,
    active: Boolean,
    category: String,
    product: String,
  }),
)
export const Content = model(
  'Content',
  new Schema({ _id: String, data: Schema.Types.Mixed }, { minimize: false }),
)
export const Movement = model(
  'Movement',
  new Schema(
    {
      sku: String,
      delta: Number,
      reserved: Number,
      kind: String,
      ref: String,
      actor: String,
    },
    { timestamps: true },
  ),
)
export const Audit = model(
  'Audit',
  new Schema(
    { actor: String, action: String, subject: String },
    { timestamps: true },
  ),
)
export const Subscriber = model(
  'Subscriber',
  new Schema({ email: { type: String, unique: true }, consentAt: Date }),
)
export const Message = model(
  'Message',
  new Schema(
    { email: String, name: String, text: String },
    { timestamps: true },
  ),
)
export const Review = model(
  'Review',
  new Schema(
    { product: oid, user: oid, name: String, rating: Number, text: String },
    { timestamps: true },
  ),
)
Review.schema.index({ product: 1, user: 1 }, { unique: true })
export const available = (v) => v.physical - v.reserved - v.damaged
export function publicProduct(p) {
  const { cost, __v, ...rest } = p.toObject()
  return {
    ...rest,
    variants: p.variants.map((v) => ({
      sku: v.sku,
      size: v.size,
      color: v.color,
      stock: available(v),
    })),
  }
}
