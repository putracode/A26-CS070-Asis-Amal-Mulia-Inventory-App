"""Uji integrasi sekali jalan pada seed baru di mesin sendiri. Semua mutasi khusus DB sekali pakai."""
import os
from pathlib import Path
from urllib.parse import urlsplit
import pandas as pd
import requests


ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'bukti'
OUT.mkdir(exist_ok=True)
URL = os.environ['DS_API']
target = urlsplit(URL)
if not __debug__ or target.scheme != 'http' or target.hostname != '127.0.0.1' or os.environ.get('DS_DB_SEMENTARA') != 'YA':
    raise RuntimeError("Uji mutasi hanya untuk API lokal dengan database sekali pakai, tanpa -O.")
auth = {'Authorization': 'Bearer ' + os.environ['DS_TOKEN']}

def req(path, post=False, **data):
    r = requests.request('POST' if post else 'GET', URL + '/' + path,
        json=data if post else None, params=None if post else data, headers=auth,
        allow_redirects=False, timeout=150)
    assert r.status_code in (200, 201), (path, r.status_code)
    return r.json()

def stok():
    return pd.DataFrame(req('products', limit=500)['data']).set_index('sku_code').sort_index()

def rendah():
    return {r['sku_code'] for r in req('products/low-stock')['data']}

def save(name, rows):
    pd.DataFrame(rows).to_csv(OUT / (name+'.csv'), index=False)

p,t,i = [pd.read_csv(ROOT.parent/'handoff'/(s+'.csv'), keep_default_na=False)
         for s in ['products','transactions','transaction_items']]
seed = stok()
assert seed.current_stock.equals(p.set_index('sku_code').sort_index().current_stock)
assert req('transactions', limit=1)['meta']['total'] == len(t)
run = req('forecasts/generate', True, startDate='2026-12-07', weeksAhead=4)['data']
s = stok()
m = s.min_stock
q = s.current_stock
status = pd.Series('AMAN',index=s.index).mask(q<=m,'MENIPIS').mask(q<=m//2,'KRITIS')
order = (s.order_up_to-q).clip(lower=0).where(q<=m,0)
assert s.alert_status.equals(status) and s.recommended_restock_qty.equals(order)
assert rendah()==set(s.index[q<=m])
f = pd.DataFrame(run['stockRecommendations']).set_index('sku_code').sort_index()
assert f.recommended_order_qty.equals(order) and f.status.equals(status)
save('stok_prediksi',s[['current_stock','min_stock','order_up_to','alert_status','recommended_restock_qty']].reset_index())
rows=[]
for start,end in [('2026-05-01','2026-10-31'),('2026-06-01','2026-08-31'),('2026-10-01','2026-10-31')]:
    period=dict(startDate=start,endDate=end)
    h=t[t.transaction_date.between(start,end)]
    x=i[i.transaction_code.isin(h.transaction_code)].groupby('sku_code').quantity.sum()
    data=req('insights',withSmartInsight='true',narrativeMode='template',**period)['data']
    top=data['topProducts'][0]
    assert top['total_sold']==x.max()==x[top['sku_code']]
    summary=data['summary']
    assert summary['kritis_count']==status.eq('KRITIS').sum()
    assert summary['menipis_count']==status.eq('MENIPIS').sum()
    sm=data['smartInsight']['metrics']
    meta=req('transactions',limit=1,**period)['meta']
    for k,l,v in [('transactions','total',len(h)),('revenue','totalRevenue',h.total_amount.sum()),('qty','totalItems',h.total_qty.sum())]:
        assert int(sm[k])==int(meta[l])==v,(k,sm[k],meta[l],v)
    rows.append([start,end,len(h),h.total_qty.sum(),h.total_amount.sum(),top['sku_code'],x.max(),summary['kritis_count'],summary['menipis_count'],'Lulus'])
save('rekonsiliasi',pd.DataFrame(rows,columns='mulai akhir nota unit_api rupiah sku_teratas jumlah_teratas kritis menipis status'.split()))
assert req('transactions',limit=1,startDate='2030-01-01',endDate='2030-02-01')['meta']['total']==0
sku='SKU-0001'
pid=s.loc[sku,'id']
def check(step, delta, incoming, sold):
    n=stok()
    expected=q.copy()
    expected.loc[sku]+=delta
    assert n.current_stock.equals(expected) and n.current_stock.min()>=0
    assert (sku in rendah())==(expected[sku]<=m[sku])
    assert req('transactions',limit=1)['meta']['totalItems']==t.total_qty.sum()+sold
    return [step,sku,q[sku],incoming,sold,n.current_stock[sku],n.alert_status[sku],sku in rendah(),len(n),0]
log=[check('Sesudah prediksi',0,0,0)]
req('transactions',True,customerCode='UMUM',paymentMethod='Tunai',transactionDate='2026-12-08',items=[dict(productId=pid,quantity=5)])
log.append(check('Penjualan',-5,0,5))
req('stock-movements',True,productId=pid,movementType='IN',quantity=20,notes='Uji data sintetis')
log.append(check('Barang masuk',15,20,5))
save('mutasi_api',pd.DataFrame(log,columns='tahap sku awal masuk_kumulatif keluar_kumulatif saldo status peringatan sku_diperiksa selisih'.split()))
print(rows,log)
