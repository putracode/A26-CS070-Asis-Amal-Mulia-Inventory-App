from olah import *
import json

def build():
    p,t,i,x,a,s,bad,split=prepare()
    rec=s.sort_values('sku_code').drop(columns=['terjual','full_name','retail_price','wholesale_price','min_wholesale_qty','variant_name']).copy()
    rec['kelompok']=rec['kelompok'].astype(str)
    items=x[['transaction_date','transaction_code','sku_code','quantity','price_type']].copy()
    items['transaction_code']=pd.factorize(items.transaction_code)[0]
    items['price_type']=items.price_type.eq('WHOLESALE').astype(int)
    data=json.dumps([rec.to_dict('records'),items.values.tolist()],ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    html=(BASE/'dashboard.template.html').read_text('utf8')
    (OUT/'Dashboard.html').write_text(html.replace('__DATA__',data),'utf8')

if __name__=='__main__':
    build()
