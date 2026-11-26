import { existsSync, writeFileSync } from 'node:fs'
import mongoose from 'mongoose'
import { createServer } from 'vite'
import { connect, seedDemo } from './database.js'
import { deliverEmails } from './notifications.js'
import { localMongo } from './devdb.js'
import { makeApp } from './app.js'
import { expireReservations } from './commerce.js'
if (existsSync('.env')) process.loadEnvFile('.env')
if (process.env.NODE_ENV === 'production')
  throw new Error('Use npm start in production.')
const forceLocal = process.argv.includes('--local')
const uri = forceLocal ? null : process.env.MONGODB_URI
const local = uri ? null : await localMongo(true)
const demoDb = forceLocal ? undefined : process.env.MONGODB_DEV_DB
if (demoDb && !/^[a-zA-Z0-9_]+_(preview|demo|dev)$/.test(demoDb))
  throw new Error(
    'Choose a dedicated development database ending in _preview, _demo, or _dev.',
  )
await connect(
  uri || local.getUri('sitaraz_dev'),
  demoDb ? { dbName: demoDb } : {},
)
if (!local && demoDb && !process.env.STORE_MODE) await seedDemo()
if (local) {
  writeFileSync('.local/dev-uri', local.getUri('sitaraz_dev'))
  if (!process.env.STORE_MODE) await seedDemo()
}
const app = makeApp(),
  port = Number(process.env.PORT || 5173)
const http = app.listen(port, '127.0.0.1')
const vite = await createServer({
  server: { middlewareMode: true, hmr: { server: http } },
  appType: 'spa',
})
app.use(vite.middlewares)
const timer = setInterval(
  () =>
    Promise.all([expireReservations(), deliverEmails()]).catch(console.error),
  60000,
).unref()
console.log('SITARAZ is ready at http://127.0.0.1:' + port)
async function close() {
  clearInterval(timer)
  await vite.close()
  http.close()
  await mongoose.disconnect()
  await local?.stop()
  process.exit()
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
