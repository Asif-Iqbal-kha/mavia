import mongoose from 'mongoose'
import crypto from 'node:crypto'
import { Audit, Order } from './models.js'
import { fail, live } from './config.js'
export const onlineMethod = 'Safepay Checkout'
export function gatewayReady() {
  return Boolean(
    process.env.SAFEPAY_API_KEY &&
    process.env.SAFEPAY_WEBHOOK_SECRET &&
    process.env.PUBLIC_ORIGIN?.startsWith('https://') &&
    process.env.SAFEPAY_ENV === (live() ? 'production' : 'sandbox'),
  )
}
const sandbox = () => process.env.SAFEPAY_ENV === 'sandbox'
async function createTracker(paisa) {
  const base = sandbox()
    ? 'https://sandbox.api.getsafepay.com'
    : 'https://api.getsafepay.com'
  // Safepay v1 init accepts the amount in major currency units.
  const response = await fetch(base + '/order/v1/init', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      amount: paisa / 100,
      currency: 'PKR',
      client: process.env.SAFEPAY_API_KEY,
      environment: process.env.SAFEPAY_ENV,
    }),
  })
  if (!response.ok)
    fail(502, 'Safepay could not initialize checkout. Please retry.')
  return (await response.json()).data
}
export async function paymentLink(ref, owner) {
  if (!gatewayReady()) fail(503, 'Online checkout is unavailable.')
  let order = await Order.findOne({
    ref,
    owner,
    method: onlineMethod,
    status: 'Pending',
    payment: 'Unpaid',
  })
  if (!order) fail(409, 'This order is unavailable for payment.')
  let token = order.gatewayTracker
  if (!token) {
    // Concurrent requests may initialize an unused tracker. Only the winning persisted tracker is exposed.
    const result = await createTracker(order.total)
    if (typeof result?.token !== 'string' || !result.token)
      fail(502, 'Payment checkout could not be started.')
    await Order.updateOne(
      {
        _id: order._id,
        gatewayTracker: null,
        status: 'Pending',
        payment: 'Unpaid',
      },
      { $set: { gatewayTracker: result.token } },
    )
    order = await Order.findOne({
      _id: order._id,
      status: 'Pending',
      payment: 'Unpaid',
    })
    if (!order?.gatewayTracker) fail(409, 'This order is no longer payable.')
    token = order.gatewayTracker
  }
  const back = process.env.PUBLIC_ORIGIN + '/confirmation'
  const url = new URL(
    sandbox()
      ? 'https://sandbox.api.getsafepay.com/checkout'
      : 'https://getsafepay.com/checkout',
  )
  url.search = new URLSearchParams({
    beacon: token,
    order_id: ref,
    env: process.env.SAFEPAY_ENV,
    cancel_url: back,
    redirect_url: back,
    webhooks: 'true',
    source: 'custom',
  }).toString()
  return { url: url.href }
}
export async function receivePayment(req, res) {
  if (!gatewayReady()) fail(503, 'Gateway is not configured.')
  const data = req.body?.data,
    sig = req.get('x-sfpy-signature')
  if (!data || !sig || !/^[a-f0-9]{128}$/i.test(sig))
    fail(403, 'Invalid payment notification.')
  const expected = crypto
    .createHmac('sha512', process.env.SAFEPAY_WEBHOOK_SECRET)
    .update(JSON.stringify(data))
    .digest()
  if (!crypto.timingSafeEqual(expected, Buffer.from(sig, 'hex')))
    fail(403, 'Invalid payment notification.')
  // Safepay payment:created notifications carry the paid state and major-unit amount.
  const n = data.notification || data
  if (n.state !== 'PAID') return res.json({ received: true })
  if (
    typeof n.tracker !== 'string' ||
    n.currency !== 'PKR' ||
    !/^\d+(\.\d{1,2})?$/.test(String(n.amount))
  )
    fail(400, 'Invalid payment details.')
  const [units, fraction = ''] = String(n.amount).split('.'),
    paisa = Number(units) * 100 + Number(fraction.padEnd(2, '0'))
  await mongoose.connection.transaction(async (tx) => {
    const o = await Order.findOne({
      gatewayTracker: n.tracker,
      method: onlineMethod,
    }).session(tx)
    if (!o || o.total !== paisa)
      fail(409, 'Payment details do not match this order.')
    if (o.payment !== 'Unpaid') return
    o.payment = 'Paid'
    await o.save({ session: tx })
    await Audit.create(
      [
        {
          actor: 'safepay',
          subject: o.ref,
          action:
            o.status === 'Cancelled'
              ? 'Late payment on cancelled order — refund review required'
              : 'Payment verified',
        },
      ],
      { session: tx },
    )
  })
  res.json({ received: true })
}
