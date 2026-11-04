"""Real HTTP checks against an isolated SBCL instance; never uses production secrets."""
import http.client
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import tempfile
import time
import unittest
from http.cookies import SimpleCookie
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
class Client:
    def __init__(self, port, ip='192.0.2.1'):
        self.port, self.ip, self.cookies = port, ip, {}
    def request(self, method, path, fields=None, headers=None, raw=None):
        headers = {'User-Agent': 'Lisp-Lab-Integration', 'X-Real-IP': self.ip, **(headers or {})}
        if self.cookies:
            headers['Cookie'] = '; '.join(f'{k}={v}' for k, v in self.cookies.items())
        body = raw
        if fields is not None:
            body = urlencode(fields).encode()
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=8)
        conn.request(method, path, body, headers)
        response = conn.getresponse()
        data = response.read()
        if not response.getheader("Content-Type", "").startswith("image/png"):
            data = data.decode()
        for key, val in response.getheaders():
            if key.lower() == 'set-cookie':
                cookie = SimpleCookie(); cookie.load(val)
                self.cookies.update({k: v.value for k, v in cookie.items()})
        result = response.status, dict(response.getheaders()), data
        conn.close()
        return result
    def login(self):
        status, headers, body = self.request('GET', '/login')
        assert status == 200
        csrf = re.search(r'name="csrf" value="([a-f0-9]+)"', body)[1]
        status, headers, _ = self.request('POST', '/do-login', {'username': 'test', 'password': 'test-password-123', 'csrf': csrf})
        assert status == 302, status
        status, _, body = self.request('GET', '/workspace')
        assert status == 200
        return re.search(r'name="csrf-token" content="([a-f0-9]+)"', body)[1]

class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='lisp-lab-http-')
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0)); cls.port = sock.getsockname()[1]
        setup = os.environ.get('LISP_SETUP', os.environ.get('QUICKLISP_SETUP', str(ROOT / '.deps/setup.lisp')))
        env = {**os.environ, 'LISP_AUTH_USER': 'test', 'LISP_AUTH_PASS': 'test-password-123',
               'LISP_SESSION_SECRET': '0123456789abcdef0123456789abcdef', 'LISP_PORT': str(cls.port),
               'LISP_DATA_FILE': cls.temp.name + '/functions.json', 'LISP_LOG_DIR': cls.temp.name,
               'LISP_PUBLIC_ORIGIN': f'http://127.0.0.1:{cls.port}'}
        env.pop('LISP_APP_NO_AUTOSTART', None)
        cls.log = open(cls.temp.name + '/server.txt', 'w+')
        cls.process = subprocess.Popen(['sbcl', '--dynamic-space-size', '192', '--no-userinit', '--non-interactive', '--load', setup, '--load', str(ROOT / 'lisp-app/src/app.lisp')], cwd=ROOT, env=env, stdout=cls.log, stderr=cls.log)
        for _ in range(100):
            try:
                if Client(cls.port).request('GET', '/healthz')[0] == 200: return
            except OSError: pass
            if cls.process.poll() is not None: break
            time.sleep(.1)
        cls.process.terminate(); cls.process.wait(timeout=5)
        cls.log.seek(0)
        raise RuntimeError(cls.log.read()[-6000:])
    @classmethod
    def tearDownClass(cls):
        cls.process.terminate(); cls.process.wait(timeout=5)
        cls.log.close(); cls.temp.cleanup()
    def setUp(self):
        self.client = Client(self.port, f'192.0.2.{list(self.__class__.__dict__).index(self._testMethodName) + 1}')
    def test_public_surface(self):
        status, headers, body = self.client.request('GET', '/')
        self.assertEqual(status, 200); self.assertIn('Small expressions.', body)
        self.assertIn('viewport', body); self.assertIn("script-src 'self'", headers['Content-Security-Policy'])
        self.assertEqual(headers['Cache-Control'], 'no-store, no-transform')
        for path in ['/assets/app.js', '/assets/app.css', '/api/catalog', '/healthz', '/learn', '/sitemap.xml', '/robots.txt', '/social-card.png']:
            self.assertEqual(self.client.request('GET', path)[0], 200, path)
        self.assertEqual(self.client.request('GET', '/workspace')[0], 302)
    def test_methods_and_auth(self):
        for path in ['/api/practice', '/api/eval', '/api/redefine', '/api/functions/delete', '/api/challenge', '/logout', '/do-login']:
            self.assertEqual(self.client.request('GET', path)[0], 405, path)
        for path in ['/api/eval', '/api/redefine', '/api/functions/delete']:
            self.assertEqual(self.client.request('POST', path, {'expr': '(+ 1 2)'})[0], 401, path)
        self.assertEqual(self.client.request('GET', '/api/functions')[0], 401)
    def test_seo(self):
        _, headers, body = self.client.request('GET', '/')
        self.assertNotIn('X-Robots-Tag', headers); self.assertIn('rel="canonical"', body)
        _, _, body = self.client.request('GET', '/learn')
        self.assertIn('Everything starts with an expression', body)
        self.assertNotIn('{{LESSONS}}', body)
        _, _, body = self.client.request('GET', '/sitemap.xml')
        import xml.etree.ElementTree as ET
        entries = ET.fromstring(body).findall('{http://www.sitemaps.org/schemas/sitemap/0.9}url')
        self.assertEqual(len(entries), 2)
        self.assertEqual(self.client.request('GET', '/login')[1]['X-Robots-Tag'], 'noindex, nofollow')
    def test_login_csrf(self):
        self.assertEqual(self.client.request('POST', '/do-login', {'username': 'test', 'password': 'test-password-123'})[0], 403)
        _, headers, _ = self.client.request('GET', '/login')
        self.assertIn('Secure', headers['Set-Cookie']); self.assertIn('HttpOnly', headers['Set-Cookie'])
        self.assertIn('SameSite=Strict', headers['Set-Cookie'])
    def test_library_lifecycle(self):
        token = self.client.login(); headers = {'X-CSRF-Token': token}
        self.assertEqual(self.client.request('POST', '/api/eval', {'expr': '1'})[0], 403)
        self.assertEqual(self.client.request('POST', '/api/redefine', {'name': 'square', 'parameters': 'x', 'body': '(* x x)'}, headers)[0], 200)
        status, _, body = self.client.request('POST', '/api/eval', {'expr': '(square 7)'}, headers)
        self.assertEqual(status, 200); self.assertEqual(json.loads(body)['result'], '49')
        self.assertEqual(self.client.request('POST', '/api/redefine', {'name': 'format', 'body': '1'}, headers)[0], 422)
        self.assertEqual(self.client.request('POST', '/api/functions/delete', {'name': 'square'}, headers)[0], 200)
        self.assertEqual(json.loads(self.client.request('GET', '/api/functions')[2]), [])
        self.assertEqual(self.client.request('POST', '/logout', {'csrf': token})[0], 302)
        self.assertEqual(self.client.request('GET', '/api/functions')[0], 401)
    def test_forged_cookie_does_not_revoke_valid_session(self):
        self.client.login()
        cookie = self.client.cookies['__Host-lisp-session']
        from urllib.parse import unquote
        session_id = unquote(cookie).split(':', 1)[0]
        forged = Client(self.port, '192.0.2.250')
        forged.cookies['__Host-lisp-session'] = session_id + ':invalid'
        self.assertEqual(forged.request('GET', '/api/functions')[0], 401)
        self.assertEqual(self.client.request('GET', '/api/functions')[0], 200)
        replay = Client(self.port, '192.0.2.251')
        self.assertEqual(replay.request('GET', '/api/functions?' + urlencode({'__Host-lisp-session': cookie}))[0], 401)
    def test_public_isolation_and_examples(self):
        _, _, raw = self.client.request('GET', '/api/catalog'); catalog = json.loads(raw)
        self.assertEqual(len(catalog['lessons']), 6)
        for example in catalog['examples']:
            status, _, body = self.client.request('POST', '/api/practice', {'expr': example['code']})
            self.assertEqual(status, 200, (example['id'], body))
        self.assertEqual(self.client.request('POST', '/api/practice', {'expr': '(square 7)'})[0], 422)
        status, _, body = self.client.request('POST', '/api/challenge', {'id': 'answer', 'expr': '(* 6 7)'})
        self.assertEqual(status, 200); self.assertEqual(json.loads(body)['passed'], 'yes')
    def test_reader_attacks(self):
        for source in ['#.(+ 1 2)', '#1000000000(0)', '(reduce \'funcall #(sb-ext:posix-getenv "PATH"))', '(loop)', '(expt 2 99999999)', '(+ 1 2) #.(+ 3 4)']:
            status, _, body = self.client.request('POST', '/api/practice', {'expr': source})
            self.assertEqual(status, 422, (source, body)); self.assertIn('error', json.loads(body))
        self.assertEqual(self.client.request('GET', '/healthz')[0], 200)
    def test_origin_and_body(self):
        self.assertEqual(self.client.request('POST', '/api/practice', {'expr': '1'}, {'Origin': 'https://evil.invalid'})[0], 403)
        self.assertEqual(self.client.request('POST', '/api/practice', raw=b'x'*33000, headers={'Content-Type': 'application/x-www-form-urlencoded'})[0], 413)
        self.assertEqual(self.client.request('POST', '/api/practice', raw=b'{}', headers={'Content-Type': 'application/json'})[0], 415)
        self.assertEqual(self.client.request('POST', '/api/practice', {'expr': 'λ'*6000})[0], 413)
    def test_rate_cannot_spoof_cf_header(self):
        statuses = [self.client.request('POST', '/api/practice', {'expr': '1'}, {'CF-Connecting-IP': f'198.51.100.{i}'})[0] for i in range(22)]
        self.assertEqual(statuses[:20], [200]*20); self.assertEqual(statuses[20:], [429, 429])
    def test_analysis_is_inert(self):
        status, _, body = self.client.request('POST', '/api/analyze', {'expr': '(+ 1 (* 2 3))'})
        self.assertEqual(status, 200)
        tree = json.loads(body)['forms'][0]
        self.assertEqual(tree['kind'], 'list'); self.assertEqual(len(tree['children']), 3)
        self.assertEqual(self.client.request('POST', '/api/analyze', {'expr': '#.(+ 1 2)'})[0], 422)
        self.assertEqual(self.client.request('POST', '/api/analyze', {'expr': '(open "file")'})[0], 200)
    def test_unknown_routes(self):
        for path in ['/.git/config', '/src/app.lisp', '/static/../config/config.lisp', '/not-found']:
            self.assertEqual(self.client.request('GET', path)[0], 404, path)

if __name__ == '__main__': unittest.main(verbosity=2)
