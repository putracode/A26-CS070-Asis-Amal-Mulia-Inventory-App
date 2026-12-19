"""Kontrak data aplikasi A26-CS070. Semua transformasi berlangsung pada salinan."""
from pathlib import Path
import pandas as pd

if not __debug__:
    raise RuntimeError("Jalankan tanpa -O agar validasi aktif.")

BASE=Path(__file__).resolve().parent
OUT=BASE/'hasil'
BUKTI=BASE/'bukti'
INPUT=BASE.parent/'handoff'
AI=BASE.parents[1]/'ai-service'/'dataset'
NAMES=['products','transactions','transaction_items']
START,END='2026-05-01','2026-10-31'

def load():
    return [pd.read_csv(INPUT/(s+'.csv'),keep_default_na=False) for s in NAMES]

def check(p,t,i):
    for df,key in zip((p,t,i),['sku_code','transaction_code','item_id']):
        assert len(df) and df[key].is_unique,'Kunci ganda'
        for col in df.columns.difference(['notes']):
            assert df[col].notna().all() and df[col].astype(str).str.strip().ne('').all(),'Kolom kosong'
    assert p.current_stock.ge(0).all(),'Stok negatif'
    assert p[['retail_price','wholesale_price','min_wholesale_qty']].gt(0).all().all(),'Harga atau ambang nol'
    assert pd.to_datetime(t.transaction_date,format='%Y-%m-%d').between('2023-01-02','2026-12-06').all(),'Tanggal di luar periode'
    assert i.transaction_code.isin(t.transaction_code).all() and i.sku_code.isin(p.sku_code).all()
    assert p.unit.isin(['pcs','bks']).all() and i.price_type.isin(['RETAIL','WHOLESALE']).all()
    assert i.quantity.gt(0).all() and i.unit_price.gt(0).all() and (i.quantity*i.unit_price).equals(i.subtotal)
    s=i.groupby('transaction_code')[['quantity','subtotal']].sum().sort_index()
    h=t.set_index('transaction_code').sort_index()
    assert h.total_qty.equals(s.quantity) and h.total_amount.equals(s.subtotal)
    j=i.merge(p,on='sku_code',suffixes=('','_p'),validate='m:1')
    for a,b in [('item_name','full_name'),('size','size_p'),('category','category_p'),('school_level','school_level_p')]:
        assert j[a].equals(j[b]),a
    wh=j.quantity>=j.min_wholesale_qty
    assert wh.equals(j.price_type.eq('WHOLESALE'))
    assert j.unit_price.equals(j.retail_price.mask(wh,j.wholesale_price))
    assert not t.notes.str.contains(r'@|\d{8,}').any(),'Periksa catatan privat'
    return i.merge(t[['transaction_code','transaction_date','customer_code']],on='transaction_code',validate='m:1').merge(p[['sku_code','unit']],on='sku_code',validate='m:1')

def inject():
    results=[]
    for table,col,value in [(0,'sku_code','SKU-0002'),(0,'size',''),(0,'current_stock',-1),(0,'retail_price',0),(1,'transaction_date','2030-01-01')]:
        data=load()
        data[table].loc[0,col]=value
        try: check(*data)
        except AssertionError as e: results.append([col,str(value),str(e)])
        else: raise ValueError(col)
    return pd.DataFrame(results,columns=['kolom','nilai_uji','terdeteksi'])

def weeks(p,t,x):
    monday=lambda dates:pd.to_datetime(dates).dt.to_period('W-SUN').dt.start_time.dt.strftime('%Y-%m-%d')
    tmp=t.assign(week_start=monday(t.transaction_date))
    retail=tmp.customer_code.eq('UMUM')
    g=tmp[retail].groupby('week_start')
    truth=pd.DataFrame({'transactions':tmp.groupby('week_start').size(),'units_umum':g.total_qty.sum(),
        'units_mitra':tmp[~retail].groupby('week_start').total_qty.sum(),'revenue':g.total_amount.sum()}).fillna(0)
    sku=x.assign(week_start=monday(x.transaction_date),segmen=x.customer_code.eq('UMUM').map({True:'units_umum',False:'units_mitra'}))
    unit=sku.groupby(['week_start','sku_code','segmen']).quantity.sum().unstack(fill_value=0)
    prev=None
    report=[]
    for split in ['train','test']:
        a=pd.read_csv(AI/(split+'_mingguan.csv')).set_index('week_start')
        idx=pd.to_datetime(a.index)
        assert a.index.is_unique and idx.equals(pd.date_range(idx[0],idx[-1],freq='W-MON'))
        assert prev is None or prev+pd.Timedelta(days=7)==idx[0]
        prev=idx[-1]
        delta=(a[truth.columns]-truth.loc[a.index])
        assert delta.notna().all().all() and delta.eq(0).all().all()
        keys=pd.MultiIndex.from_product([a.index,p.sku_code],names=['week_start','sku_code'])
        long=unit.reindex(keys,fill_value=0).reset_index().merge(p[['sku_code','size','unit','category','school_level']],on='sku_code',validate='m:1')
        for col in ['units_umum','units_mitra']:
            assert (long.groupby('week_start')[col].sum()==a[col]).all()
        long['sumber_data']='sintetis'
        long.to_csv(OUT/(split+'_sku_mingguan.csv.gz'),index=False,compression={'method':'gzip','mtime':0})
        report.append([split,a.index.min(),a.index.max(),len(a),len(long),int(delta.abs().sum().sum())])
    return pd.DataFrame(report,columns=['set','senin_awal','senin_akhir','minggu','baris_sku','selisih'])

def prepare():
    OUT.mkdir(exist_ok=True)
    p,t,i=load()
    x=check(p,t,i)
    for name in NAMES:
        path=INPUT/(name+'.csv')
        if (AI/path.name).exists():
            assert path.read_bytes().replace(b'\r\n',b'\n')==(AI/path.name).read_bytes().replace(b'\r\n',b'\n')
    bad=inject()
    split=weeks(p,t,x)
    a=x[x.transaction_date.between(START,END)].copy()
    a['bulan']=a.transaction_date.str[:7]
    stock=pd.read_csv(BUKTI/'stok_prediksi.csv')
    s=p.merge(stock,on=['sku_code','current_stock'],validate='1:1')
    assert len(s)==len(p)
    s['nama_tampil']=s.full_name.str.replace('Uk. ','',regex=False)
    assert s.nama_tampil.is_unique
    s['terjual']=s.sku_code.map(a.groupby('sku_code').quantity.sum()).fillna(0).astype(int)
    s=s.sort_values(['unit','terjual','sku_code'],ascending=[True,False,True])
    prior=(s.groupby('unit').terjual.cumsum()-s.terjual)/s.groupby('unit').terjual.transform('sum')
    s['kelompok']=pd.cut(prior,[-1,.7,.9,1.1],labels=['Cepat','Sedang','Lambat'],right=False)
    expected=(s.order_up_to-s.current_stock).clip(lower=0).where(s.current_stock<=s.min_stock,0)
    assert s.recommended_restock_qty.equals(expected)
    for name,frame in [('produk_dan_stok',s),('uji_negatif',bad),('pemisahan',split)]:
        frame.to_csv(OUT/(name+'.csv'),index=False)
    return p,t,i,x,a,s,bad,split

if __name__=='__main__':
    print(prepare()[-1])
