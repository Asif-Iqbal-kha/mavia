import crypto from 'node:crypto'
import { Order, Audit } from './models.js'
import { fail } from './config.js'
export function courierEnabled() {
  return Boolean(
    process.env.COURIER_API_URL?.startsWith('https://') &&
    process.env.COURIER_API_TOKEN,
  )
}
// The operator's adapter translates this contract to the contracted courier's API.
// An order reference is a stable booking key across network retries and workers.
export async function bookShipment(ref, actor) {
  if (!courierEnabled()) fail(503, 'Courier booking is not configured.')
  const order = await Order.findOne({ ref })
  if (!order || order.demo || order.status !== 'Packed')
    fail(409, 'Booking requires a packed live order.')
  if (order.tracking)
    return { courier: order.courier, tracking: order.tracking }
  const nonce = crypto.randomUUID()
  const locked = await Order.findOneAndUpdate(
    {
      _id: order._id,
      status: 'Packed',
      tracking: { $in: [null, ''] },
      $or: [
        { bookingUntil: { $exists: false } },
        { bookingUntil: null },
        { bookingUntil: { $lt: new Date() } },
      ],
    },
    {
      $set: { bookingKey: nonce, bookingUntil: new Date(Date.now() + 120000) },
    },
    { new: true },
  )
  if (!locked)
    fail(409, 'A booking is already in progress. Refresh before retrying.')
  try {
    const response = await fetch(process.env.COURIER_API_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
      headers: {
        authorization: 'Bearer ' + process.env.COURIER_API_TOKEN,
        'content-type': 'application/json',
        'idempotency-key': ref,
      },
      body: JSON.stringify({
        reference: ref,
        recipient: order.contact,
        currency: 'PKR',
        collectPaisa:
          order.method === 'Cash on Delivery' && order.payment === 'Unpaid'
            ? order.total
            : 0,
        items: order.items.map((i) => ({ sku: i.sku, quantity: i.qty })),
      }),
    })
    if (!response.ok)
      fail(502, 'Courier booking failed. Retry with the same order.')
    const d = await response.json()
    if (
      typeof d.tracking !== 'string' ||
      !d.tracking.trim() ||
      typeof d.courier !== 'string' ||
      !d.courier.trim()
    )
      fail(502, 'Courier returned incomplete tracking details.')
    const set = {
      courier: d.courier.slice(0, 160),
      tracking: d.tracking.slice(0, 160),
    }
    await Order.updateOne(
      { _id: order._id, bookingKey: nonce },
      { $set: set, $unset: { bookingUntil: 1, bookingKey: 1 } },
    )
    await Audit.create({ actor, action: 'Courier booking', subject: ref })
    return set
  } finally {
    await Order.updateOne(
      { _id: order._id, bookingKey: nonce },
      { $unset: { bookingUntil: 1, bookingKey: 1 } },
    )
  }
}
