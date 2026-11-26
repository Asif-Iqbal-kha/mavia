import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
export async function localMongo(persistent = false) {
  const cached = path.join(
    os.homedir(),
    '.cache',
    'mongodb-binaries',
    process.platform === 'win32'
      ? 'mongod-x64-win32-7.0.14.exe'
      : 'mongod-x64-linux-7.0.14',
  )
  const installed =
    process.platform === 'win32'
      ? path.join(
          process.env.ProgramFiles || 'C:/Program Files',
          'MongoDB',
          'Server',
        )
      : ''
  const binaries = [
    process.env.MONGOD_BINARY,
    cached,
    existsSync(installed) &&
      readdirSync(installed)
        .reverse()
        .map((v) => path.join(installed, v, 'bin', 'mongod.exe'))
        .find(existsSync),
  ].filter(Boolean)
  const systemBinary = binaries.find(existsSync)
  const dbPath = path.resolve('.local/mongo')
  if (persistent) mkdirSync(dbPath, { recursive: true })
  return MongoMemoryReplSet.create({
    binary: systemBinary
      ? {
          systemBinary,
          version: systemBinary === cached ? '7.0.14' : undefined,
        }
      : { version: '7.0.14' },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: persistent ? [{ dbPath }] : [],
  })
}
