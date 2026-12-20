"""Run after cargo build with DATABASE_URL pointing at a disposable PostgreSQL DB."""
import json
import os
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen
from urllib.error import HTTPError

base = 'http://127.0.0.1:18080/api/v1'
owner, expert = 'demo-owner', 'demo-expert'
case = dict(language='ru', vehicle=dict(make='BMW', model='320i', year=2015),
            description='Периодически пропадает тяга. +7 700 000 00 00')


def call(path, data=None, user=owner, status=200, mime='application/json'):
    headers = {'Authorization': 'Bearer ' + user}
    if data is not None and not isinstance(data, bytes):
        data = json.dumps(data).encode()
        headers['Content-Type'] = mime
    elif data:
        headers['Content-Type'] = mime
    try:
        res = urlopen(Request(base + path if path.startswith('/') else path, data, headers), timeout=8)
    except HTTPError as e:
        res = e
    body = res.read()
    assert res.status in (status if isinstance(status,tuple) else (status,)), (path, status, res.status, body[:250])
    result = json.loads(body)
    if res.status >= 400:
        expected = {400:'INVALID_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',
                    409:'INVALID_STATE',413:'FILE_TOO_LARGE',415:'UNSUPPORTED_MEDIA_TYPE',
                    502:'UPSTREAM_UNAVAILABLE'}
        assert result['code'] == expected[res.status] and result['message'], result
    return result


def upload(path, content, status, copies=1):
    part = b'--test\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\nContent-Type: application/pdf\r\n\r\n'
    return call(path, (part + content + b'\r\n') * copies + b'--test--\r\n',
                status=status, mime='multipart/form-data; boundary=test')


def restart():
    api.terminate()
    api.wait()
    start()


def start(enabled='true'):
    global api
    api = subprocess.Popen(['target/debug/hackathon-api'], env=dict(os.environ,
        DEMO_MODE=enabled, FRONTEND_ORIGINS='http://localhost:3000', PAYMENT_NETWORK='mock', BIND='127.0.0.1:18080',
        AI_BASE_URL='http://127.0.0.1:28001', PAYMENTS_BASE_URL='http://127.0.0.1:28002',
        MIN_CONFIRMATIONS='1', UPSTREAM_TIMEOUT_SECONDS='1'))
    for _ in range(80):
        time.sleep(.05)
        assert api.poll() is None and mocks.poll() is None
        try:
            for port in (28001, 28002, 18080):
                call(f'http://127.0.0.1:{port}/health')
            return
        except OSError:
            pass
    raise RuntimeError('health check failed')


def demo():
    for origin in ('http://localhost:3000','http://localhost:4000'):
        headers = {'Origin':origin,'Access-Control-Request-Method':'POST',
                   'Access-Control-Request-Headers':'authorization,content-type'}
        with urlopen(Request(base+'/cases', headers=headers, method='OPTIONS')) as response:
            allowed = response.headers.get('access-control-allow-origin')
            if origin.endswith(':3000'):
                assert allowed == origin
                assert 'POST' in response.headers['access-control-allow-methods']
                for key in ('authorization','content-type'):
                    assert key in response.headers['access-control-allow-headers'].lower()
            else:
                assert not allowed
    call('/cases', user='bad', status=401)
    call('/cases', b'{', status=400)
    call('/cases', b'{}', status=415, mime='text/plain')
    delayed = '/cases/' + call('/cases',dict(case,description='delayed'),status=201)['caseId']
    with ThreadPoolExecutor(1) as pool:
        late = pool.submit(call, delayed+'/analysis', b'', owner, 409)
        time.sleep(.15)
        call(delayed+'/submit',dict(approvedSummary='Проверено'))
        late.result()
    assert call(delayed)['analysis'] is None and call(delayed)['approvedSummary']=='Проверено'
    call('/cases', case, expert, 403)
    call('/cases', dict(case, language='en'), status=400)
    for desc in ('timeout', 'invalid'):
        p = '/cases/' + call('/cases', dict(case, description=desc, language='kk'), status=201)['caseId']
        call(p + '/analysis', b'', status=502)
        assert call(p)['state'] == 'DRAFT'
    c = call('/cases', case, status=201)
    p = '/cases/' + c['caseId']
    call(p, user='demo-owner-2', status=404)
    call(p, user=expert, status=404)
    assert c not in call('/cases', user=expert)['items']
    a = p + '/analysis'
    assert call(a, b'')['estimateItems'] == []
    for lang, name in [('ru','Замена турбокомпрессора'),('kk','Турбокомпрессорды ауыстыру')]:
        data = dict(case,language=lang,description=name+' — 650 000 ₸.')
        fixture = call('/cases',data,status=201)['caseId']
        assert call('/cases/'+fixture+'/analysis',b'')['estimateItems'] == [
            dict(name=name,amountKzt=650000,source='Описание водителя')]
    assert upload(a, b'%PDF-broken', 200)['warnings']==['DOCUMENT_UNREADABLE']
    upload(a, b'%PDF-' + bytes(5*1024**2-5), 200)
    upload(a, b'wrong', 415)
    upload(a, b'%PDF-1.7', 400, 2)
    upload(a, b'%PDF-' + bytes(5*1024**2), 413)
    assert upload(a, b'%PDF-1.7', 200)['estimateItems'][0]['amountKzt'] == 650000
    assert call(p + '/submit', dict(approvedSummary='Пропадает тяга'))['state'] == 'SUBMITTED'
    call(a, b'', expert, 403)
    call(a, b'', status=409)
    public = call(p, user=expert)
    assert public in call('/cases', user=expert)['items']
    assert set(public) == {'caseId','state','vehicle','language','approvedSummary','sharedHistory'}
    assert public['sharedHistory'] is None
    assert '700' not in str(public)
    r, i = p + '/review', p + '/invoice'
    call(i, b'', status=409)
    report = dict(preview='Вопросы для СТО', body='Запросите коды ошибок', priceZat='1000000')
    call(r, dict(report, priceZat='1.2'), expert, 400)
    for invalid in ('01','0','-1','1e6',100):
        call(r, dict(report, priceZat=invalid), expert, 400)
    with ThreadPoolExecutor(4) as pool:
        replies=list(pool.map(lambda _:call(r,report,expert,(201,409)),range(4)))
    assert sum('reviewId' in item for item in replies)==1
    assert call(r,user=expert)['body']==report['body']
    call(r, report, expert, 409)
    assert call(r)['body'] is None
    call(i, b'', expert, 403)
    # Adapter saved an address but failed before returning it.
    retry = '/cases/' + call('/cases', case, status=201)['caseId']
    call(retry + '/submit', dict(approvedSummary='Проверка повтора'))
    call(retry + '/review', dict(report, priceZat='999'), expert, 201)
    call(retry + '/invoice', b'', status=502)
    assert call(retry + '/review')['body'] is None
    assert call(retry)['state']=='REVIEW_READY'
    call(retry+'/invoice',status=404)
    restart()
    call(retry+'/invoice',status=404)
    assert call(retry + '/invoice', b'')['status'] == 'AWAITING_PAYMENT'
    with ThreadPoolExecutor(4) as pool:
        invoices = list(pool.map(lambda _: call(i, b''), range(4)))
    first = invoices[0]
    assert all(x == first for x in invoices)
    assert first['status'] == 'AWAITING_PAYMENT'
    restart()
    assert call(p)['state'] == 'PAYMENT_PENDING' and call(i) == first
    simulate = 'http://127.0.0.1:28002/internal/v1/invoices/' + first['invoiceId'] + '/simulate'
    inject = simulate.replace('/simulate','/test-dto')
    for key,wrong in [('invoiceId','x'),('reviewId','x'),('caseId','x'),('network','testnet'),
                      ('amountZat','100'),('recipientAddress','other'),('createdAt','badZ'),
                      ('createdAt','2000-01-01T00:00:00Z'),('confirmations',0),('status','UNKNOWN')]:
        changed = dict(first,status='CONFIRMED',confirmations=1)
        changed[key] = wrong
        call(inject,changed)
        call(i,status=502)
        assert call(r)['body'] is None and call(i,b'')==first
    call(inject,first)
    for amount, count, expected in [('500000',1,'UNDERPAID'), ('1000000',0,'CONFIRMING'),
                                    ('1000000',1,'CONFIRMED'), ('1000000',1,'CONFIRMED')]:
        call(simulate, dict(receivedZat=amount, confirmations=count))
        assert call(i)['status'] == expected
        assert call(r)['body'] == (report['body'] if expected == 'CONFIRMED' else None)
    assert call(p)['state'] == 'UNLOCKED'
    call(r, user='demo-owner-2', status=404)
    print('PASS AutoBrief mock, roles, uploads, AI errors, concurrent billing, restart, unlock')


def compose_demo():
    chat = call('/support/chat', dict(message='How can the mechanic attach a photo?',
                                     language='en', role='expert', screen='detail'))
    assert chat['reply'].strip() and chat['suggestions']
    created = call('/cases', case, status=201)
    path = '/cases/' + created['caseId']
    print('MOCK · BMW 320i ·', created['caseId'])
    analysis = upload(path + '/analysis', b'%PDF-1.7', 200)
    print(analysis['estimateItems'][0])
    call(path + '/submit', dict(approvedSummary=analysis['summary']))
    call(path + '/review', dict(preview='Вопросы для СТО', body='Запросите коды ошибок',
                                priceZat='1000000'), expert, 201)
    attachment = path + '/review/attachment'
    pdf = b'%PDF-1.7\n% Synthetic attachment for the access test\n'
    multipart = (b'--test\r\nContent-Disposition: form-data; name="file"; filename="inspect.pdf"'
                 b'\r\nContent-Type: application/pdf\r\n\r\n' + pdf + b'\r\n--test--\r\n')
    mime = 'multipart/form-data; boundary=test'
    call(attachment, multipart, status=403, mime=mime)
    assert call(attachment, multipart, expert, mime=mime)['size'] == len(pdf)
    assert call(path + '/review')['hasAttachment']
    assert call(path + '/review')['body'] is None

    def assert_attachment(user, expected):
        request = Request(base + attachment, headers={'Authorization': 'Bearer ' + user})
        try:
            res = urlopen(request, timeout=8)
        except HTTPError as error:
            res = error
        with res:
            assert res.status == expected, (user, res.status, expected)
            if expected == 200:
                assert res.headers.get_content_type() == 'application/pdf'
                assert res.read() == pdf

    assert_attachment(expert, 200)
    assert_attachment(owner, 403)
    assert_attachment('demo-owner-2', 404)
    invoice = call(path + '/invoice', b'')
    assert invoice['network'] == 'mock'

    for amount, count, expected in [('500000',1,'UNDERPAID'), ('1000000',0,'CONFIRMING'),
                                    ('1000000',1,'CONFIRMED')]:
        simulator = os.environ.get('PAYMENTS_SMOKE_URL')
        if simulator:
            receipt = simulator.rstrip('/') + '/internal/v1/invoices/' + invoice['invoiceId'] + '/simulate'
            call(receipt, dict(receivedZat=amount, confirmations=count))
        else:
            subprocess.run(['docker', 'compose', 'exec', '-T', 'payments', 'python', '/stubs.py',
                            'simulate', invoice['invoiceId'], amount, str(count)],
                           check=True, stdout=subprocess.DEVNULL)
        assert call(path + '/invoice')['status'] == expected
        report = call(path + '/review')['body']
        assert bool(report) == (expected == 'CONFIRMED')
        assert_attachment(owner, 200 if expected == 'CONFIRMED' else 403)
        print(expected, 'отчёт и вложение доступны' if report else 'отчёт и вложение закрыты')
    assert_attachment('demo-owner-2', 404)
    assert call(path)['state'] == 'UNLOCKED'


if sys.argv[1:] == ['--compose']:
    base = os.environ.get('AUTOBRIEF_SMOKE_API', 'http://127.0.0.1:8080').rstrip('/') + '/api/v1'
    compose_demo()
    sys.exit(0)

api = None
with tempfile.TemporaryFile() as log:
    mocks = subprocess.Popen([sys.executable, 'tests/stubs.py'], stderr=log, env=dict(os.environ, AI_PORT='28001', PAYMENTS_PORT='28002', TEST_PAYMENT_RETRY='1', MIN_CONFIRMATIONS='1'))
    try:
        start('false')
        call('/cases',status=401)
        call('/cases',user=expert,status=401)
        restart()
        if sys.argv[1:]==['--legacy']:
            assert call('/cases/case-demo-001/review')['body']=='Коды ошибок'
            assert call('/cases/case-demo-001/invoice')['createdAt']=='2026-12-19T07:00:00Z'
            assert call('/cases/case-demo-002')['state']=='REVIEW_READY'
            call('/cases/case-demo-002/invoice',status=404)
            assert call('/cases/case-demo-002/invoice',b'')['invoiceId']=='invoice-demo-002'
            print('PASS migration, existing access, stable reservation')
        else:
            demo()
    finally:
        for process in (api, mocks):
            if process:
                process.terminate()
                process.wait()
