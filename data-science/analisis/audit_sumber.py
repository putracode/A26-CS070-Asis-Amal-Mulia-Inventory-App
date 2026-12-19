"""Opsional. Jalankan dengan dua direktori sumber privat sebagai argumen. Hanya ekspor kolom terpilih."""
import sys
from pathlib import Path
import pandas as pd

real, v4 = map(Path,sys.argv[1:3])
out = Path(__file__).resolve().parent/'privat'
out.mkdir(exist_ok=True)
def read(folder,name):
    return pd.read_csv(folder/(name+'.csv'),keep_default_na=False)
def save(df,name):
    df.to_csv(out/(name+'.csv'), index=False)

book=read(real,'buku_penjualan_2024_2025_transaksi')
day=read(real,'buku_penjualan_2024_2025_rekap_harian')
assert book.id_transaksi.is_unique and day.tanggal.is_unique
assert book.groupby('tanggal').nominal_rp.sum().reindex(day.tanggal,fill_value=0).tolist()==day.total_hitungan_sistem_rp.tolist()
sales=book[book.kelompok_arus_kas=='Penjualan Barang']
save(sales.groupby('bulan').nominal_rp.agg(nota='size',rupiah='sum').reset_index(),'asli_bulanan')
save(day.loc[day.selisih_rp.ne(0),['tanggal','total_hitungan_sistem_rp','total_tertulis_buku_rp','selisih_rp']],'asli_selisih_harian')
nota=read(real,'sampel_nota_2026')
nota['hitung_ulang']=nota.banyaknya*nota.harga_satuan
save(nota[['id_nota','no_baris','banyaknya','harga_satuan','jumlah','hitung_ulang']],'asli_sampel_nota')
cat=read(real,'katalog_harga_2026')
v=read(v4,'varian')
m=v.merge(cat,left_on='id_katalog',right_on='id_varian',suffixes=('_v4','_asli'),validate='m:1')
s=m.drop_duplicates('id_katalog').sample(20,random_state=20261214)
cols=['id_varian_v4','id_katalog','nama_produk','kelompok','varian']
for k in ['ukuran','harga_eceran','harga_grosir']:
    cols += [k+'_v4', k+'_asli']
    print(k,sum(s[k+'_v4'].astype(str)==s[k+'_asli'].astype(str)))
save(s[cols],'sampel_katalog_v4')
mov=read(v4,'mutasi_stok_sintetis').sort_values('id_mutasi')
assert mov.groupby('id_varian').jumlah.cumsum().equals(mov.saldo_setelah)
assert mov.saldo_setelah.min()>=0
closing=read(v4,'saran_restock_sintetis').set_index('id_varian')
bal=mov.pivot_table(index='id_varian',columns='jenis_mutasi',values='jumlah',aggfunc='sum',fill_value=0)
bal['akhir']=closing.stok_akhir
bal['selisih']=bal.iloc[:,:-1].sum(axis=1)-bal.akhir
assert len(bal)==len(v) and bal.selisih.eq(0).all()
save(bal.reset_index(),'saldo_v4_sintetis')
# Hitung frekuensi dari saldo akhir setiap hari, termasuk hari tanpa mutasi.
hist=mov.pivot_table(index='tanggal',columns='id_varian',values='saldo_setelah',aggfunc='last')
hist=hist.reindex(pd.date_range('2026-05-01','2026-10-31').strftime('%Y-%m-%d')).ffill()
assert hist.notna().all().all()
empty=hist.eq(0).sum().rename('hari_habis')
save(closing[['nama_produk','ukuran']].join(empty).reset_index(),'hari_habis_v4_sintetis')
print(len(book),len(day),len(cat),len(nota),len(mov),len(bal),len(hist))
