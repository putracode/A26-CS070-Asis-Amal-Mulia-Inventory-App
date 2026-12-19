from olah import *
import json

def load_ds_risk():
    path = INPUT / 'ds_stockout_risk_predictions.json'
    if not path.exists():
        return None
    raw = json.loads(path.read_text('utf8'))
    return {
        'generated_at': raw.get('generated_at'),
        'horizon_weeks': raw.get('horizon_weeks'),
        'period_label': raw.get('period_label'),
        'selected_model': raw.get('selected_model'),
        'probability_threshold': raw.get('probability_threshold'),
        'target_definition': raw.get('target_definition'),
        'synthetic_notice': raw.get('synthetic_notice'),
        'metrics_holdout_2026': raw.get('metrics_holdout_2026'),
        'model_comparison': raw.get('model_comparison', []),
        'limitations': raw.get('limitations', []),
        'summary_counts': raw.get('summary_counts'),
        'predictions': raw.get('predictions', []),
    }

def build():
    p,t,i,x,a,s,bad,split=prepare()
    rec=s.sort_values('sku_code').drop(columns=['terjual','full_name','retail_price','wholesale_price','min_wholesale_qty','variant_name']).copy()
    rec['kelompok']=rec['kelompok'].astype(str)
    items=x[['transaction_date','transaction_code','sku_code','quantity','price_type']].copy()
    items['transaction_code']=pd.factorize(items.transaction_code)[0]
    items['price_type']=items.price_type.eq('WHOLESALE').astype(int)
    ds_risk=load_ds_risk()
    data=json.dumps([rec.to_dict('records'),items.values.tolist(),ds_risk],ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    html=(BASE/'dashboard.template.html').read_text('utf8')
    (OUT/'Dashboard.html').write_text(html.replace('__DATA__',data),'utf8')

if __name__=='__main__':
    build()
