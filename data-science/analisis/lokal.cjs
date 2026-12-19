// Server baca saja untuk demonstrasi yang dijalankan di komputer lokal.
// Menyimpan salinan HTML terakhir sebagai mode cadangan bila database lokal terputus.
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')

const port = Number(process.env.DS_PORT || 8765)
const rawUrl = process.env.DS_LOCAL_URL || ''
let target = null
if (rawUrl) {
  target = new URL(rawUrl)
  if (target.hostname !== '127.0.0.1' || target.search || !['postgres:', 'postgresql:'].includes(target.protocol)) {
    throw Error('Gunakan PostgreSQL 127.0.0.1 tanpa parameter tambahan.')
  }
}

const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'"
const STATIC_HTML_PATH = path.join(__dirname, 'hasil', 'Dashboard.html')
const DS_RISK_JSON_PATH = path.join(__dirname, '..', 'handoff', 'ds_stockout_risk_predictions.json')
let lastGoodHtml = null
let lastSyncedAt = null

function buildLiveDsRisk(products) {
  if (!fs.existsSync(DS_RISK_JSON_PATH)) return null
  try {
    const raw = JSON.parse(fs.readFileSync(DS_RISK_JSON_PATH, 'utf8'))
    const bySku = new Map(products.map(p => [p.sku_code, p]))
    const actions = {
      TINGGI: 'Prioritas jahit segera (stok tipis / peluang permintaan 4 minggu tinggi)',
      SEDANG: 'Pantau & siapkan bahan jahit 4 minggu ke depan',
      RENDAH: 'Stok mencukupi; belum perlu dijahit',
    }
    const preds = (raw.predictions || []).map(row => {
      const live = bySku.get(row.sku_code)
      const cs = live ? Number(live.current_stock) : Number(row.current_stock)
      const ms = live ? Number(live.min_stock) : Number(row.min_stock)
      const p = Number(Number(row.demand_prob_4w || 0).toFixed(4))
      let risk = 'RENDAH'
      if (cs <= Math.floor(ms / 2) || (cs <= ms && p >= 0.35) || (p >= 0.65 && cs <= ms + 2)) {
        risk = 'TINGGI'
      } else if (cs <= ms || p >= 0.40) {
        risk = 'SEDANG'
      }
      return {
        ...row,
        current_stock: cs,
        min_stock: ms,
        abc_class: live ? live.kelompok : row.abc_class,
        risk_level: risk,
        recommended_action: actions[risk],
      }
    })
    return { ...raw, predictions: preds }
  } catch {
    return null
  }
}

function loadPgClient() {
  const { Client } = require(require.resolve('pg', { paths: [__dirname, path.resolve(__dirname, '../../backend')] }))
  return Client
}

function assignVelocity(products, items) {
  const sold = new Map()
  for (const [d, , code, q] of items) {
    if (d >= '2026-05-01' && d <= '2026-10-31') sold.set(code, (sold.get(code) || 0) + Number(q))
  }
  const byUnit = new Map()
  for (const p of products) {
    const qty = sold.get(p.sku_code) || 0
    if (!byUnit.has(p.unit)) byUnit.set(p.unit, [])
    byUnit.get(p.unit).push({ p, qty })
  }
  for (const list of byUnit.values()) {
    list.sort((a, b) => b.qty - a.qty || a.p.sku_code.localeCompare(b.p.sku_code))
    const total = list.reduce((s, r) => s + r.qty, 0)
    let cum = 0
    for (const r of list) {
      const prior = total > 0 ? cum / total : 1
      r.p.kelompok = prior < 0.7 ? 'Cepat' : prior < 0.9 ? 'Sedang' : 'Lambat'
      cum += r.qty
    }
  }
}

function formatWib(date) {
  const fmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  return fmt.format(date) + ' WIB'
}

function injectFallbackBanner(html, sourceLabel, syncedDate) {
  const ts = formatWib(syncedDate)
  const banner = `<div id="fallback-banner" role="alert" style="background:#fff3cd;border:1px solid #d39e00;color:#5c3d00;border-radius:12px;padding:12px 16px;margin-bottom:14px;font-size:14px"><b>Mode cadangan aktif:</b> Database lokal tidak dapat dijangkau saat ini. Menampilkan ${sourceLabel}. <b>Terakhir sinkron:</b> ${ts}. Muat ulang setelah database aktif kembali.</div>`
  return html.includes('<main>') ? html.replace('<main>', '<main>\n' + banner) : banner + html
}

async function renderLive() {
  if (!target) throw Error('DS_LOCAL_URL belum diatur.')
  const Client = loadPgClient()
  const db = new Client({ connectionString: target.href, connectionTimeoutMillis: 3000, statement_timeout: 10000 })
  await db.connect()
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const products = (await db.query("SELECT sku_code, full_name, school_level, category, unit, current_stock, min_stock, order_up_to FROM products ORDER BY sku_code")).rows
    for (const p of products) {
      p.nama_tampil = p.full_name.replaceAll('Uk. ', '')
      p.alert_status = p.current_stock <= Math.floor(p.min_stock / 2) ? 'KRITIS' : p.current_stock <= p.min_stock ? 'MENIPIS' : 'AMAN'
      p.recommended_restock_qty = p.current_stock <= p.min_stock ? Math.max(0, p.order_up_to - p.current_stock) : 0
      if (!['pcs', 'bks'].includes(p.unit)) throw Error('Satuan belum didukung')
    }
    const items = (await db.query({ rowMode: 'array', text: "SELECT to_char(t.transaction_date,'YYYY-MM-DD'), dense_rank() over(order by t.id)::int, i.sku_code, i.quantity, (i.price_type='WHOLESALE')::int FROM transactions t JOIN transaction_items i ON t.id=i.transaction_id ORDER BY t.transaction_date" })).rows
    assignVelocity(products, items)
    const last = (await db.query("SELECT to_char(start_date,'DD-MM-YYYY') AS mulai FROM forecasts ORDER BY generated_at DESC LIMIT 1")).rows[0]
    await db.query('COMMIT')
    const dsRisk = buildLiveDsRisk(products)
    const data = JSON.stringify([products, items, dsRisk]).replaceAll('<', '\\u003c')
    return fs.readFileSync(path.join(__dirname, 'dashboard.template.html'), 'utf8')
      .replace('Stok dari berkas produk. Batas dan sasaran dihitung AI mulai 7 Desember 2026.', last ? 'Stok dari database lokal. Awal prediksi terakhir ' + last.mulai + '.' : 'Stok dari database lokal. Prediksi belum dijalankan. Batas bawaan masih berlaku.')
      .replace('Salinan tetap, tanpa sambungan ke database.', 'Database demo lokal. Muat ulang untuk membaca transaksi terbaru. Pilih tanggal transaksi yang ingin diperiksa.')
      .replace('Grafik memakai simulasi yang mengacu pada data toko, dari 2 Januari 2023 hingga 6 Desember 2026.', 'Grafik mencakup data demo yang dimuat dan transaksi uji lokal.')
      .replace('__DATA__', () => data)
  } finally {
    await db.end()
  }
}

function renderFallback() {
  if (lastGoodHtml && lastSyncedAt) {
    return {
      html: injectFallbackBanner(lastGoodHtml, 'salinan terakhir dari database lokal', lastSyncedAt),
      syncedAt: lastSyncedAt,
    }
  }
  const stat = fs.statSync(STATIC_HTML_PATH)
  const staticHtml = fs.readFileSync(STATIC_HTML_PATH, 'utf8')
  return {
    html: injectFallbackBanner(staticHtml, 'salinan statis hasil/Dashboard.html', stat.mtime),
    syncedAt: stat.mtime,
  }
}

const server = http.createServer(async (req, res) => {
  if (req.headers.host !== '127.0.0.1:' + port || req.method !== 'GET' || req.url !== '/') {
    res.writeHead(404)
    res.end()
    return
  }
  try {
    const html = await renderLive()
    lastGoodHtml = html
    lastSyncedAt = new Date()
    res.writeHead(200, {
      'Content-Type': 'text/html;charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': CSP,
      'X-DS-Fallback': 'false',
      'X-DS-Last-Synced': lastSyncedAt.toISOString(),
    })
    res.end(html)
  } catch {
    try {
      const { html, syncedAt } = renderFallback()
      res.writeHead(200, {
        'Content-Type': 'text/html;charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': CSP,
        'X-DS-Fallback': 'true',
        'X-DS-Last-Synced': syncedAt.toISOString(),
      })
      res.end(html)
    } catch {
      res.writeHead(503, { 'Content-Type': 'text/plain;charset=utf-8' })
      res.end('Periksa database lokal, tabel, serta salinan hasil/Dashboard.html.')
    }
  }
})

server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/'))
