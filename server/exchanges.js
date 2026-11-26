import mongoose from 'mongoose'
import crypto from 'node:crypto'
import { z } from 'zod'
import { Order, Product, Movement, Audit, available } from './models.js'
import { fail } from './config.js'
import { required } from './validation.js'
import { enqueueOrderEmail } from './notifications.js'
export async function resolveRequest(ref, id, body, actor) {
  const d = z
    .object({
      decision: z.enum(['Declined', 'Exchange received']),
      oldSku: required(70).optional(),
      newSku: required(70).optional(),
      quantity: z.number().int().min(1).max(99).optional(),
      note: required(500),
    })
    .parse(body)
  return mongoose.connection.transaction(async (tx) => {
    const order = await Order.findOne({ ref }).session(tx),
      r = order?.requests.id(id)
    if (!r) fail(404, 'Request unavailable.')
    if (r.resolution)
      return { resolution: r.resolution, reference: r.replacement }
    if (d.decision === 'Exchange received') {
      if (r.kind !== 'Exchange' || order.status !== 'Delivered')
        fail(409, 'Only a delivered order can be exchanged.')
      const line = order.items.find((i) => i.sku === d.oldSku)
      if (!line || !d.quantity || d.quantity > line.qty)
        fail(400, 'Select the returned SKU and eligible quantity.')
      const p = await Product.findById(line.product).session(tx)
      const returned = p?.variants.find((v) => v.sku === d.oldSku),
        replacement = p?.variants.find((v) => v.sku === d.newSku)
      if (
        !returned ||
        !replacement ||
        !p.published ||
        d.newSku === d.oldSku ||
        available(replacement) < d.quantity
      )
        fail(
          409,
          'Choose an available replacement size or colour of the same product.',
        )
      returned.physical += d.quantity
      p.sold = Math.max(0, p.sold - d.quantity)
      replacement.reserved += d.quantity
      await p.save({ session: tx })
      r.replacement =
        'SZ-' + crypto.randomBytes(6).toString('hex').toUpperCase()
      const item = {
        ...line.toObject(),
        sku: replacement.sku,
        size: replacement.size,
        color: replacement.color,
        price: 0,
        qty: d.quantity,
      }
      const [exchange] = await Order.create(
        [
          {
            ref: r.replacement,
            owner: order.owner,
            user: order.user,
            key: 'exchange-' + r.id,
            contact: order.contact,
            items: [item],
            subtotal: 0,
            total: 0,
            discount: 0,
            shipping: 0,
            tax: 0,
            method: 'Exchange',
            payment: 'Paid',
            status: 'Confirmed',
            demo: order.demo,
            stockState: 'reserved',
            history: [{ status: 'Confirmed', at: new Date() }],
            notes: 'Exchange for ' + ref,
          },
        ],
        { session: tx },
      )
      await Movement.insertMany(
        [
          {
            sku: returned.sku,
            delta: d.quantity,
            kind: 'Exchange return',
            ref,
            actor,
          },
          {
            sku: replacement.sku,
            reserved: d.quantity,
            delta: 0,
            kind: 'Exchange reservation',
            ref: r.replacement,
            actor,
          },
        ],
        { session: tx },
      )
      await enqueueOrderEmail(exchange, tx)
    }
    r.resolution = d.decision
    r.note = d.note
    await order.save({ session: tx })
    await Audit.create([{ actor, action: d.decision, subject: ref }], {
      session: tx,
    })
    return { resolution: r.resolution, reference: r.replacement }
  })
}
