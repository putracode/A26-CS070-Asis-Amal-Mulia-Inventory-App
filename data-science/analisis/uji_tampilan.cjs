const { chromium } = require('playwright-core')
const path = require('path')
const url = require('url')
const fs = require('fs')
const assert = require('assert')

function resolveBrowser() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].filter(Boolean)
  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe
  }
  throw new Error('Browser Chrome/Edge tidak ditemukan. Setel variabel lingkungan CHROME.')
}

;(async () => {
  const browser = await chromium.launch({ executablePath: resolveBrowser(), headless: true })
  try {
    const page = await browser.newPage()
    const err = []
    const rows = ['lebar,skenario,hasil']
    page.on('pageerror', e => err.push(e.message))
    const dir = __dirname
    if (process.argv[2]) {
      await page.goto(url.pathToFileURL(path.join(dir, 'pemilik.html')).href)
      await page.pdf({ path: path.join(dir, 'hasil/Laporan-Pemilik.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true })
      return
    }
    for (const width of [1366, 1280, 390, 360]) {
      await page.setViewportSize({ width, height: 880 })
      await page.goto(url.pathToFileURL(path.join(dir, 'hasil/Dashboard.html')).href)
      const check = (ok, key) => {
        assert(ok, `${width}px: ${key}`)
        rows.push([width, key, 'Lulus'].join(','))
      }
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Lebar halaman')
      await page.selectOption('#sort', 'fast')
      await page.screenshot({ path: path.join(dir, 'bukti', 'tampilan-' + width + '.png'), fullPage: true })
      await page.selectOption('#sort', 'alert')
      for (const [a, b, e, top] of [
        ['05-01', '10-31', [1644, 5193, 109, 3], 125],
        ['06-01', '08-31', [1275, 4049, 80, 3], 124],
        ['10-01', '10-31', [122, 475, 10, 3], 41],
      ]) {
        await page.fill('#start', '2026-' + a)
        await page.fill('#end', '2026-' + b)
        const k = await page.locator('#numbers b').allTextContents()
        check(
          JSON.stringify(e) === JSON.stringify(k.map(s => +s.replaceAll('.', ''))) &&
            parseInt(await page.locator('#top em').first().innerText(), 10) === top,
          'KPI dan terlaris ' + a + ' hingga ' + b
        )
      }
      await page.fill('#start', '2026-11-01')
      check((await page.innerText('#msg')).includes('akhir'), 'Tanggal terbalik')
      await page.fill('#end', '2028-01-01')
      await page.fill('#start', '2027-01-01')
      check((await page.innerText('#msg')).includes('Belum ada'), 'Periode kosong')
      await page.click('button')
      await page.waitForSelector('#numbers b')
      await page.selectOption('#school', 'SMA')
      check((await page.innerText('#numbers')).includes('773'), 'Jenjang SMA')
      await page.selectOption('#cat', 'Atasan Panjang')
      check((await page.innerText('#top')).includes('SMA (S)'), 'Jenis atasan')
      await page.selectOption('#school', '')
      await page.selectOption('#cat', 'Atribut (Catatan Bawah)')
      check((await page.innerText('#series')).includes('bungkus'), 'Bungkus')
      await page.click('button')
      await page.waitForTimeout(100)
      await page.fill('#search', 'SKU-0247')
      check(
        (await page.locator('#rows tr').count()) === 1 && (await page.innerText('#rows')).includes('KRITIS'),
        'Cari SKU kritis'
      )
      await page.fill('#search', 'SKU-0001')
      check(
        (await page.locator('#rows tr').count()) === 1 && (await page.innerText('#rows')).includes('Belum perlu dipesan'),
        'Label Belum perlu dipesan'
      )
      await page.fill('#search', '')
      const allTableText = await page.innerText('#rows')
      check(
        allTableText.includes('Cepat') && allTableText.includes('Sedang') && allTableText.includes('Lambat'),
        'Kelompok ABC Cepat Sedang Lambat'
      )
      await page.selectOption('#sort', 'slow')
      check((await page.locator('#rows tr:first-child td:nth-child(4)').innerText()) === '0', 'Produk lambat')
    }
    assert.deepEqual(err, [])
    fs.writeFileSync(path.join(dir, 'bukti/uji_tampilan.csv'), rows.join('\n') + '\n')
    console.log(rows.length - 1)
  } finally {
    await browser.close()
  }
})()
