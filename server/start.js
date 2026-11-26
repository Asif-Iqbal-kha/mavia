import { deliverEmails } from './notifications.js'
import { connect } from './database.js'
import { makeApp, serveBuild } from './app.js'
import { expireReservations } from './commerce.js'
if (
  process.env.NODE_ENV === 'production' &&
  !process.env.PUBLIC_ORIGIN?.startsWith('https://')
)
  throw new Error('Set PUBLIC_ORIGIN to the HTTPS storefront origin.')
await connect(process.env.MONGODB_URI)
const app = makeApp()
serveBuild(app)
app.listen(Number(process.env.PORT || 3000), () =>
  console.log('SITARAZ server is ready.'),
)
setInterval(
  () =>
    Promise.all([expireReservations(), deliverEmails()]).catch(console.error),
  60000,
).unref()
