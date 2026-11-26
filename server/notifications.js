import mongoose from 'mongoose'
import nodemailer from 'nodemailer'
const Notice =
  mongoose.models.Notice ||
  mongoose.model(
    'Notice',
    new mongoose.Schema(
      {
        key: { type: String, unique: true },
        to: String,
        ref: String,
        status: String,
        courier: String,
        tracking: String,
        state: { type: String, default: 'queued' },
        attempts: { type: Number, default: 0 },
        nextAt: { type: Date, default: Date.now },
      },
      { timestamps: true },
    ),
  )
export async function enqueueOrderEmail(order, tx) {
  if (
    !process.env.SMTP_URL ||
    !process.env.MAIL_FROM ||
    !order.contact?.email ||
    order.demo
  )
    return
  const key = order.ref + '-' + order.status
  await Notice.updateOne(
    { key },
    {
      $setOnInsert: {
        key,
        to: order.contact.email,
        ref: order.ref,
        status: order.status,
        courier: order.courier,
        tracking: order.tracking,
      },
    },
    { upsert: true, session: tx },
  )
}
export async function deliverEmails() {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM) return
  const mail = nodemailer.createTransport(process.env.SMTP_URL)
  for (let i = 0; i < 10; i++) {
    const job = await Notice.findOneAndUpdate(
      { state: { $in: ['queued', 'sending'] }, nextAt: { $lte: new Date() } },
      {
        $set: { state: 'sending', nextAt: new Date(Date.now() + 600000) },
        $inc: { attempts: 1 },
      },
      { sort: { nextAt: 1 }, new: true },
    )
    if (!job) break
    try {
      const message = [
        'Order ' + job.ref,
        'Status: ' + job.status,
        job.courier && 'Courier: ' + job.courier,
        job.tracking && 'Tracking: ' + job.tracking,
      ]
        .filter(Boolean)
        .join('\n')
      await mail.sendMail({
        from: process.env.MAIL_FROM,
        to: job.to,
        subject: 'SITARAZ order ' + job.ref + ' · ' + job.status,
        text: message,
      })
      await Notice.updateOne({ _id: job._id }, { $set: { state: 'sent' } })
    } catch {
      await Notice.updateOne(
        { _id: job._id },
        {
          $set: {
            state: job.attempts >= 10 ? 'failed' : 'queued',
            nextAt: new Date(
              Date.now() + Math.min(86400000, 60000 * 2 ** job.attempts),
            ),
          },
        },
      )
    }
  }
}
