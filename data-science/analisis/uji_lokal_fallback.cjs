// Uji mode cadangan lokal.cjs saat PostgreSQL lokal tidak dapat dihubungi.
const assert = require('node:assert')
const http = require('node:http')
const path = require('node:path')
const { spawn } = require('node:child_process')

const PORT = Number(process.env.DS_TEST_PORT || 18765)

function fetchRoot(port) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: '/', headers: { Host: `127.0.0.1:${port}` } }, res => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
    })
    req.on('error', reject)
    req.setTimeout(8000, () => req.destroy(new Error('Request timeout')))
  })
}

async function waitReady(proc, port) {
  for (let i = 0; i < 40; i++) {
    if (proc.exitCode !== null) throw new Error('lokal.cjs berhenti lebih awal dengan kode ' + proc.exitCode)
    try {
      return await fetchRoot(port)
    } catch {
      await new Promise(r => setTimeout(r, 150))
    }
  }
  throw new Error('Server lokal.cjs tidak merespons.')
}

;(async () => {
  const child = spawn(process.execPath, [path.join(__dirname, 'lokal.cjs')], {
    env: {
      ...process.env,
      DS_PORT: String(PORT),
      DS_LOCAL_URL: 'postgresql://uji:uji@127.0.0.1:1/nonexistent_demo_db',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    const res = await waitReady(child, PORT)
    assert.strictEqual(res.status, 200, `Harusnya HTTP 200 fallback, dapat ${res.status}`)
    assert.strictEqual(res.headers['x-ds-fallback'], 'true', 'Header X-DS-Fallback harus true')
    assert.ok(res.headers['x-ds-last-synced'], 'Header X-DS-Last-Synced harus terisi')
    assert.ok(res.body.includes('id="fallback-banner"'), 'Banner fallback tidak ditemukan')
    assert.ok(res.body.includes('Mode cadangan aktif:'), 'Teks mode cadangan tidak ditemukan')
    assert.ok(res.body.includes('Terakhir sinkron:'), 'Stempel waktu terakhir sinkron tidak ditemukan')
    assert.ok(res.body.includes('SKU-0247'), 'Data dashboard cadangan tidak termuat')
    assert.ok(res.body.includes('Belum perlu dipesan'), 'Label Belum perlu dipesan tidak ada di template')
    console.log('LULUS: uji fallback lokal.cjs HTTP 200 + banner + stempel waktu:', res.headers['x-ds-last-synced'])
  } finally {
    child.kill()
  }
})().catch(err => {
  console.error('GAGAL:', err.message)
  process.exit(1)
})
