// Server baca saja untuk demonstrasi yang dijalankan di komputer lokal.
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const {Client} = require(require.resolve('pg',{paths:[__dirname,path.resolve(__dirname,'../../backend')]}))
const port = Number(process.env.DS_PORT || 8765)
const target = new URL(process.env.DS_LOCAL_URL)
if(target.hostname!=='127.0.0.1'||target.search||!['postgres:','postgresql:'].includes(target.protocol))throw Error('Gunakan PostgreSQL 127.0.0.1 tanpa parameter tambahan.')
async function render(){
  const db = new Client({connectionString:target.href,connectionTimeoutMillis:5000,statement_timeout:10000})
  await db.connect()
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const products = (await db.query("SELECT sku_code, full_name, school_level, category, unit,current_stock,min_stock,order_up_to FROM products ORDER BY sku_code")).rows
    for(const p of products){
      p.nama_tampil=p.full_name.replaceAll('Uk. ','')
      p.alert_status=p.current_stock<=Math.floor(p.min_stock/2)?'KRITIS':p.current_stock<=p.min_stock?'MENIPIS':'AMAN'
      p.recommended_restock_qty=p.current_stock<=p.min_stock?Math.max(0,p.order_up_to-p.current_stock):0
      if(!['pcs','bks'].includes(p.unit))throw Error('Satuan belum didukung')
    }
    const items = (await db.query({rowMode:'array',text:"SELECT to_char(t.transaction_date,'YYYY-MM-DD'), dense_rank() over(order by t.id)::int, i.sku_code, i.quantity, (i.price_type='WHOLESALE')::int FROM transactions t JOIN transaction_items i ON t.id=i.transaction_id ORDER BY t.transaction_date"})).rows
    const last = (await db.query("SELECT to_char(start_date,'DD-MM-YYYY') AS mulai FROM forecasts ORDER BY generated_at DESC LIMIT 1")).rows[0]
    await db.query('COMMIT')
    const data=JSON.stringify([products,items]).replaceAll('<','\\u003c')
    return fs.readFileSync(path.join(__dirname,'dashboard.template.html'),'utf8')
      .replace('Stok dari berkas produk. Batas dan sasaran dihitung AI mulai 7 Desember 2026.',last?'Stok dari database lokal. Awal prediksi terakhir '+last.mulai+'.':'Stok dari database lokal. Prediksi belum dijalankan. Batas bawaan masih berlaku.')
      .replace('Salinan tetap, tanpa sambungan ke database.','Database demo lokal. Muat ulang untuk membaca transaksi terbaru. Pilih tanggal transaksi yang ingin diperiksa.')
      .replace('Grafik memakai simulasi yang mengacu pada data toko, dari 2 Januari 2023 hingga 6 Desember 2026.','Grafik mencakup data demo yang dimuat dan transaksi uji lokal.')
      .replace('__DATA__',()=>data)
  } finally {await db.end()}
}
http.createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+port||req.method!=='GET'||req.url!=='/'){res.writeHead(404);res.end();return}
  try{
    const html=await render()
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'"})
    res.end(html)
  }catch{res.writeHead(503);res.end('Periksa database lokal, tabel, serta satuan produk.')}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'))
