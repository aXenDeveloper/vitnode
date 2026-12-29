import { postgresDatabase } from '@vitnode/api/lib/postgres-database'
import { checkDocsDeployment } from '@vitnode/docs/config.api'
import { config } from 'dotenv'

import manifest from '../src/generated/docs-manifest.json' with { type: 'json' }

config({ quiet: true })
const url = process.env.POSTGRES_URL
if (!url)
  throw new Error('Provide the target POSTGRES_URL for the handbook check.')

const db = postgresDatabase({ url, driver: 'postgres-js', max: 1 })
try {
  await checkDocsDeployment(
    db,
    { source: 'hybrid', manifest },
    { activate: process.argv.includes('--activate') },
  )
} finally {
  await db.$client.end()
}
