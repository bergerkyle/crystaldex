// Download Bulbapedia location maps into the `location-maps` bucket.
// Run: pnpm sync:maps [--force]   (requires the same Supabase env vars as the API sync)
// The same job is served by GET /api/sync/maps.
import { syncLocationMaps } from '../api/mapSync.js'

for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile?.(file)
  } catch {
    // Missing env files are fine; on CI the vars are injected directly.
  }
}

const result = await syncLocationMaps({
  force: process.argv.includes('--force'),
})
console.log(
  `[maps] uploaded ${result.uploaded}, already present ${result.alreadyPresent}, ` +
    `${result.notAttempted} other locations not attempted`,
)
if (result.missing.length) {
  console.log(`[maps] ${result.missing.length} not found:`)
  for (const m of result.missing) console.log(`  - ${m}`)
}
