#!/usr/bin/env python3
"""Build a bounded, validated-ledger Wallet City snapshot. No credentials/signing."""
import argparse, concurrent.futures as cf, datetime as dt, json, os, re, tempfile, time
from collections import Counter, defaultdict
from decimal import Decimal, getcontext
from pathlib import Path
from urllib.request import Request, urlopen

getcontext().prec = 48
TOKENS = {
    'BURN': ('rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd','4255524E00000000000000000000000000000000'),
    'IMM': ('rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP','IMM'),
    'XRPyro': ('rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va','58525079726F0000000000000000000000000000'),
    'FUSE': ('rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt','4655534500000000000000000000000000000000'),
}
HOSTS=('https://s2.ripple.com','https://s1.ripple.com')
D=Decimal
HASH=re.compile(r'^[A-Fa-f0-9]{64}$')
ADDR=re.compile(r'^r[1-9A-HJ-NP-Za-km-z]{24,34}$')
EPOCH=946684800
def rpc(method, p):
    raw=json.dumps({'method':method,'params':[p]}).encode()
    for i in range(4):
        try:
            with urlopen(Request(HOSTS[i%len(HOSTS)],raw,{'Content-Type':'application/json'}),timeout=14) as src:
                result=json.load(src)['result']
            if result.get('status')=='success' or result.get('error') in ('actNotFound','objectNotFound'): return result
        except (ValueError,KeyError,OSError): pass
        time.sleep(.15*(i+1))
    raise RuntimeError('XRPL RPC unavailable: '+method)

def pages(method, params, field, max_pages, ledger=None):
    # Pagination markers are node-specific, so keep one upstream per complete attempt.
    raw=lambda p: json.dumps({'method':method,'params':[p]}).encode()
    best=([],False)
    for host in HOSTS:
        p=dict(params); rows=[]; seen=set()
        for _ in range(max_pages):
            try:
                with urlopen(Request(host,raw(p),{'Content-Type':'application/json'}),timeout=15) as src:
                    r=json.load(src)['result']
                if r.get('status')!='success' or (ledger is not None and (r.get('validated') is not True or r.get('ledger_index')!=ledger)): break
                if method=='account_tx' and (r.get('ledger_index_min',10**18)>params['ledger_index_min'] or r.get('ledger_index_max',0)<params['ledger_index_max']): break
                rows.extend(r[field]); marker=r.get('marker')
                if marker is None: return rows,True
                key=json.dumps(marker,sort_keys=True)
                if key in seen: break
                seen.add(key); p['marker']=marker
            except (ValueError,KeyError,OSError): break
        if len(rows)>len(best[0]): best=rows,False
        if len(rows) and len(seen)>=max_pages:return best
    return best

def ledger(i):
    r=rpc('ledger',{'ledger_index':i})
    if r.get('validated') is not True: raise RuntimeError('ledger was not validated')
    x=r['ledger']; return int(r['ledger_index']),int(x['close_time']),x['ledger_hash']

def left_boundary(tip,target):
    left=max(1,tip-90000); right=tip
    if ledger(left)[1]>=target: raise RuntimeError('time window greater than configured lookback')
    while left+1<right:
        m=(left+right)//2
        if ledger(m)[1]<target:left=m
        else:right=m
    return right

def history(account, lo,hi,n):
    return pages('account_tx',dict(account=account,ledger_index_min=lo,ledger_index_max=hi,limit=200,forward=False),'transactions',n)

def unpack(row):
    tx=row.get('tx_json') or row.get('tx') or {}; m=row.get('meta') or {}; h=row.get('hash') or tx.get('hash')
    if row.get('validated') is not True or m.get('TransactionResult')!='tesSUCCESS' or not isinstance(h,str) or not HASH.fullmatch(h):return None
    return tx,m,h.upper()

def affected(m):
    for wrap in m.get('AffectedNodes',[]):
        for kind,n in wrap.items():
            if kind in ('CreatedNode','ModifiedNode','DeletedNode'):yield kind,n

def payment(row, asset):
    value=unpack(row)
    if not value:return None
    tx,m,h=value; s,d=tx.get('Account',''),tx.get('Destination','')
    if tx.get('TransactionType')!='Payment' or not ADDR.fullmatch(s) or not ADDR.fullmatch(d) or s==d:return None
    delivered=m.get('delivered_amount',m.get('DeliveredAmount'))
    created=any(k=='CreatedNode' and n.get('LedgerEntryType')=='AccountRoot' and n.get('NewFields',{}).get('Account')==d for k,n in affected(m))
    sendmax=tx.get('SendMax')
    if isinstance(delivered,str) and delivered.isdigit() and (sendmax is None or isinstance(sendmax,str) and sendmax.isdigit()) and not tx.get('Paths'):
        kind='Activation' if created else 'XRP transfer'; amount=D(delivered)/1000000; unit='XRP'
    elif isinstance(delivered,dict) and (delivered.get('issuer'),delivered.get('currency'))==asset and (sendmax is None or isinstance(sendmax,dict) and (sendmax.get('issuer'),sendmax.get('currency'))==asset) and not tx.get('Paths'):
        kind='Token transfer'; amount=D(delivered['value']);unit='TOKEN'
    else:return None
    if not amount.is_finite() or amount<=0:return None
    return s,d,kind,unit,amount,h,int(tx.get('date',0)),tx.get('DestinationTag')

def deltas(m, account, token):
    xrp=tok=D(0)
    for k,n in affected(m):
        newer=n.get('FinalFields',n.get('NewFields',{})); older=n.get('PreviousFields',{})
        if n.get('LedgerEntryType')=='AccountRoot' and newer.get('Account')==account and 'Balance' in newer and 'Balance' in older:
            xrp+=(D(newer['Balance'])-D(older['Balance']))/1000000
        if n.get('LedgerEntryType')!='RippleState':continue
        high=newer.get('HighLimit',{}).get('issuer'); low=newer.get('LowLimit',{}).get('issuer')
        if high==low or {high,low}!={account,token[0]}:continue
        bal=newer.get('Balance',{}); before=older.get('Balance',{})
        if bal.get('currency')!=token[1]:continue
        a=D(bal.get('value',0)); b=D(before.get('value',a))
        if k=='CreatedNode': b=D(0)
        if k=='DeletedNode': a=D(0)
        tok+=(a-b)*(1 if low==account else -1)
    return xrp,tok

def pool_events(rows,pool,token):
    turnover=Counter(); lp=Counter()
    for row in rows:
        value=unpack(row)
        if not value:continue
        tx,m,h=value;a=tx.get('Account');typ=tx.get('TransactionType')
        if not a or a==pool or a==token[0]:continue
        if typ in ('AMMDeposit','AMMWithdraw') and any(n.get('LedgerEntryType')=='AMM' and n.get('FinalFields',{}).get('Account')==pool for k,n in affected(m)):lp[a]+=1
        if typ not in ('OfferCreate','Payment'):continue
        px,pt=deltas(m,pool,token)
        if px*pt>=0:continue
        ax,at=deltas(m,a,token); ax+=D(tx.get('Fee','0'))/1000000
        # Only attribute trades when the signer has opposing asset deltas that match the pool direction.
        if ax*at<0 and ax*px<0 and at*pt<0:turnover[a]+=min(abs(px),abs(ax))
    return turnover,lp

def ts(seconds):
    return dt.datetime.fromtimestamp(seconds+EPOCH,dt.timezone.utc).isoformat()

def label(addr):return addr[:7]+'…'+addr[-5:]
def edge(name,e):
    s,d,k,u,v,h,t,tag=e
    return dict(market=name,kind=k,source=s,destination=d,source_name=label(s),destination_name=label(d),
                amount=str(v),unit=name if u=='TOKEN' else u,receipt='https://xrpscan.com/tx/'+h,
                detail=('Validated '+ts(t) if t else 'Validated ledger transaction')+(f' · destination tag {tag}' if tag is not None else '')+(' · transfer only; not verified sale proceeds' if k=='XRP transfer' else ''))

def collect_market(name, token, lo,hi,args):
    issuer,currency=token
    lines,complete=pages('account_lines',dict(account=issuer,ledger_index=hi,limit=400),'lines',args.holder_pages,hi)
    holdings=sorted([(D(line['balance']).copy_abs(),line['account']) for line in lines if line['currency']==currency and D(line['balance'])<0],reverse=True)
    a=rpc('amm_info',dict(asset={'currency':'XRP'},asset2={'currency':currency,'issuer':issuer},ledger_index=hi))
    if a.get('amm') and (a.get('validated') is not True or a.get('ledger_index')!=hi):raise RuntimeError('unverified pool')
    pool=a.get('amm',{}).get('account');traders=Counter(); lp=Counter(); pool_complete=False; prows=[]
    if pool:
        prows,pool_complete=history(pool,lo,hi,args.history_pages)
        traders,lp=pool_events(prows,pool,token)
    controls={issuer:'Issuer',**({pool:'XRP AMM account'} if pool else {})}
    # Exclude known pool from holder ranks, preserve its separate balance as context.
    held=dict((wallet,value) for value,wallet in holdings)
    top=[w for v,w in holdings if w not in controls][:args.holders]
    seeds=dict.fromkeys([*top,*[w for w,_ in traders.most_common(args.traders)],*[w for w,_ in lp.most_common(4)],issuer])
    with cf.ThreadPoolExecutor(max_workers=4) as ex:
        histories=dict(zip(seeds,ex.map(lambda w:history(w,lo,hi,args.history_pages),seeds)))
    events={}
    for rows,_ in histories.values():
        for row in rows:
            e=payment(row,token)
            if e and e[0]!=pool and e[1]!=pool:events[e[5]]=e
    # Give every seed a chance to appear, then fill with largest observed events by each denomination.
    ordered=[]; emitted=set()
    def add(e):
        if e[5] not in emitted:ordered.append(e);emitted.add(e[5])
    for kind,unit in (('Token transfer','TOKEN'),('Activation','XRP'),('XRP transfer','XRP')):
        subset=sorted((e for e in events.values() if e[2]==kind),key=lambda e:(e[4],e[6],e[5]),reverse=True)
        for e in subset[:(8 if kind=='Activation' else 18)]:add(e)
    leaders=[dict(key=w,label=label(w),balance=str(held.get(w,0)),turnover_xrp=str(traders[w]),lp_events=lp[w],role=controls.get(w,'Wallet')) for w in seeds]
    return (dict(leaders=leaders,movement_only=True,issuer=issuer,currency=currency,pool=pool,
                 observed_holders=len(holdings),holders_complete=complete,pool_history_complete=pool_complete,
                 wallets_scanned=len(histories),wallet_histories_complete=sum(ok for _,ok in histories.values()),
                 observed_transfers=len(events),first_ledger=lo,last_ledger=hi),[edge(name,e) for e in ordered], [edge(name,e) for e in events.values()])

def atomic(path, data):
    blob=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    fd,temp=tempfile.mkstemp(dir=path.parent,prefix='.wallet-city-')
    try:
        with os.fdopen(fd,'wb') as f:f.write(blob);f.flush();os.fsync(f.fileno())
        os.replace(temp,path)
    finally:
        if os.path.exists(temp):os.unlink(temp)

def main():
    p=argparse.ArgumentParser()
    p.add_argument('output');p.add_argument('--archive');p.add_argument('--base');p.add_argument('--registry')
    p.add_argument('--hours',type=int,choices=range(1,49),default=24)
    p.add_argument('--holders',type=int,choices=range(1,41),default=12)
    p.add_argument('--traders',type=int,choices=range(1,21),default=8)
    p.add_argument('--history-pages',type=int,choices=range(1,31),default=2)
    p.add_argument('--holder-pages',type=int,choices=range(1,101),default=35)
    a=p.parse_args(); hi,close,hash_=ledger('validated'); lo=left_boundary(hi,close-a.hours*3600)
    report=json.loads(Path(a.base).read_text()) if a.base else dict(markets={},edges=[])
    report.update(as_of=ts(close),ledger_index=hi,ledger_hash=hash_)
    tokens=dict(TOKENS)
    if a.registry:
        extra=json.loads(Path(a.registry).read_text())
        for k,v in extra.items():
            if not re.fullmatch(r'[a-zA-Z0-9 ._-]{1,18}',k) or k in tokens or k in report['markets'] or not isinstance(v,list) or len(v)!=2 or not ADDR.fullmatch(v[0]) or not re.fullmatch(r'(?:[A-Z0-9]{3}|[A-F0-9]{40})',v[1]) or v[1]=='XRP':
                raise ValueError('invalid or duplicate registry entry')
            tokens[k]=tuple(v)
    if len(set(tokens)|set(report['markets']))>12 or len(tokens)>len(set(tokens.values())):raise ValueError('too many or duplicate token districts')
    report['edges']=[x for x in report['edges'] if x.get('market') not in tokens]
    archive={}
    with cf.ThreadPoolExecutor(max_workers=2) as ex:
        futures={k:ex.submit(collect_market,k,v,lo,hi,a) for k,v in tokens.items()}
        for k in tokens:
            market,rows,full=futures[k].result()
            if not market['observed_holders']:raise RuntimeError('No verified positive balances for '+k)
            report['markets'][k]=market; report['edges']+=rows; archive[k]=full
            print(k,market['observed_holders'],market['wallets_scanned'],market['observed_transfers'],
                  'holder pages complete:',market['holders_complete'],'complete wallet histories:',market['wallet_histories_complete'],flush=True)
    if len(json.dumps(report,ensure_ascii=False,separators=(',',':')).encode())>128*1024:raise RuntimeError('report exceeds private route size')
    atomic(a.output,report)
    if a.archive:atomic(a.archive,dict(as_of=report['as_of'],ledger_index=hi,transfers=archive))
if __name__=='__main__': main()
