#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JuGu 업무 포털 시연용(env) — 정적 품질 게이트 (CI: push/PR 마다 실행, 실패 시 exit 1)

env(시연용) 구성: E-ENGINE(e-engine/) · IWAP(iwap/) · IRP(irp/) 3종만 남긴 공개 데모.
  · 대문 index.html · 하위 3앱 모두 로그인/비밀번호 없이 바로 열린다(env-auth-guard.js 는 no-op).
  · 전체본(관리자 계정 로그인 · SUVIOL E-SUPERVISION · AI RULES · ECO-CALC · EIS · briefing)은
    `onenieks-maker/env7` 저장소에서 관리한다.

검사 항목
  1) 필수 페이지 존재 / 시연 대상 외 폴더(제거 대상) 미포함
  2) HTML 내부 리소스 경로(script/link/img/source/poster/CSS url) 및 내부 링크 존재
  3) HTML 인라인 스크립트·저장소 JS 문법(node --check) / gzip 내장 JSON 무결성
  4) 중복 id, 평문 비밀번호·API 키 노출
  5) 시연용 핵심 마커: 대문 3카드·로그인 UI 없음, env-auth-guard no-op,
     E-ENGINE 즉시 열림(0001 잠금 우회)·중립 브랜드, IWAP 딥 포레스트 & 틸 HMI, IRP 핵심 마커,
     외부 CDN 미사용

의존성: Python 3 표준 라이브러리 + Node.js(node --check). Playwright 불필요.
"""
import base64, gzip, json, os, re, subprocess, sys, tempfile, urllib.parse
from collections import defaultdict
from html.parser import HTMLParser

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
NODE = os.environ.get('NODE_BIN') or 'node'
fails, passes, warns = [], [], []


def ok(cond, msg):
    if cond:
        passes.append(msg)
    else:
        fails.append(msg)
    return bool(cond)


class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.refs, self.scripts, self.styles, self.title, self.metas = [], [], [], [], '', []
        self._script = None
        self._style = None
        self._title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get('id'):
            self.ids.append(a['id'])
        for k in ('src', 'href', 'poster'):
            if a.get(k) is not None:
                self.refs.append((tag, k, a.get(k), a))
        if tag == 'meta':
            self.metas.append(a)
        if tag == 'script':
            self._script = {'attrs': a, 'buf': []}
        elif tag == 'style':
            self._style = []
        elif tag == 'title':
            self._title = True

    def handle_endtag(self, tag):
        if tag == 'script' and self._script is not None:
            self.scripts.append((self._script['attrs'], ''.join(self._script['buf'])))
            self._script = None
        elif tag == 'style' and self._style is not None:
            self.styles.append(''.join(self._style))
            self._style = None
        elif tag == 'title':
            self._title = False

    def handle_data(self, d):
        if self._script is not None:
            self._script['buf'].append(d)
        elif self._style is not None:
            self._style.append(d)
        elif self._title:
            self.title += d


def js_syntax(code, module=False):
    suffix = '.mjs' if module else '.js'
    with tempfile.NamedTemporaryFile('w', suffix=suffix, delete=False, encoding='utf-8') as f:
        f.write(code)
        path = f.name
    try:
        r = subprocess.run([NODE, '--check', path], capture_output=True, text=True, timeout=90)
        return None if r.returncode == 0 else ((r.stderr or r.stdout).strip().splitlines()[:3])
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass


def resolve(base_dir, ref):
    r = ref.split('#')[0].split('?')[0]
    if not r:
        return None
    r = urllib.parse.unquote(r)
    p = os.path.join(ROOT, r.lstrip('/')) if r.startswith('/') else os.path.normpath(os.path.join(base_dir, r))
    return p


def exists_target(p, is_dir_ok=True):
    if os.path.isdir(p):
        return os.path.exists(os.path.join(p, 'index.html')) if is_dir_ok else True
    return os.path.exists(p)


def is_external(v):
    return v.startswith(('http://', 'https://', '//'))


def main():
    try:
        v = subprocess.run([NODE, '--version'], capture_output=True, text=True, timeout=20)
        ok(v.returncode == 0, 'Node.js 사용 가능 (%s)' % (v.stdout.strip() or '?'))
    except Exception as e:
        ok(False, 'Node.js 미설치: %s' % e)

    # 1) 필수 페이지 (시연용 3종)
    PAGES = ['index.html', 'e-engine/index.html', 'iwap/index.html', 'irp/index.html', 'assets/env-auth-guard.js']
    for p in PAGES:
        ok(os.path.exists(os.path.join(ROOT, p)), '페이지 존재 %s' % p)

    # 시연용 env 는 3종만 둔다 — 나머지 앱·폴더는 env7 에 보존(env 에는 없어야 한다)
    for ex in ('suviol-e-engine', 'suviol-ai-rules', 'eco-calc', 'eis', 'briefing',
               'heroes', 'hyper-dodge', 'jihu-quest', 'pokemon-catch', 'pokemon-football',
               't-log', 'three-kingdoms', 'jg-beat', 'itp', 'eco-law-radar'):
        ok(not os.path.exists(os.path.join(ROOT, ex)), '시연용 제외 폴더 없음 %s' % ex)

    html_files = []
    for root, dirs, files in os.walk(ROOT):
        if '.git' in dirs:
            dirs.remove('.git')
        for f in files:
            if f.lower().endswith(('.html', '.htm')):
                html_files.append(os.path.join(root, f))
    html_files.sort()

    for path in html_files:
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        base_dir = os.path.dirname(path)
        raw = open(path, encoding='utf-8', errors='replace').read()
        p = Parser()
        p.feed(raw)
        p.close()
        ok(bool(p.title.strip()), '[%s] <title> 있음' % rel)
        ok(any(m.get('name') == 'viewport' for m in p.metas), '[%s] viewport meta' % rel)
        cnt = defaultdict(int)
        for i in p.ids:
            cnt[i] += 1
        dups = sorted(k for k, n in cnt.items() if n > 1)
        ok(not dups, '[%s] 중복 id 없음 %s' % (rel, dups[:5] if dups else ''))
        missing, ext_res = [], []
        for tag, attr, val, a in p.refs:
            v = (val or '').strip()
            if not v or v.startswith(('#', 'data:', 'blob:', 'javascript:', 'mailto:', 'tel:')):
                continue
            if is_external(v):
                if tag != 'a':
                    ext_res.append(v)
                continue
            if attr == 'href' and tag == 'link' and ('canonical' in (a.get('rel') or '')):
                continue
            target = resolve(base_dir, v)
            if target and not exists_target(target):
                missing.append('%s:%s=%s' % (tag, attr, v))
        ok(not missing, '[%s] 로컬 리소스·링크 존재 %s' % (rel, missing[:5] if missing else ''))
        ok(not ext_res, '[%s] 외부 CDN 리소스 없음 %s' % (rel, ext_res[:3] if ext_res else ''))
        bad_css = []
        for st in p.styles:
            for m in re.findall(r'url\(\s*[\'\"]?([^\'\")]+)', st):
                if m.startswith(('data:', 'http', '#')):
                    continue
                t = resolve(base_dir, m)
                if t and not exists_target(t):
                    bad_css.append(m)
        ok(not bad_css, '[%s] 인라인 CSS url 경로 %s' % (rel, sorted(set(bad_css))[:4] if bad_css else ''))
        bad_js = []
        for idx, (attrs, content) in enumerate(p.scripts):
            typ = (attrs.get('type') or '').strip().lower()
            if attrs.get('src') or not content.strip():
                continue
            if typ in ('application/json', 'application/ld+json'):
                if attrs.get('id', '').endswith('-gz'):
                    try:
                        gzip.decompress(base64.b64decode(re.sub(r'\s+', '', content)))
                    except Exception as e:
                        bad_js.append('block %d gzip: %s' % (idx, str(e)[:60]))
                else:
                    try:
                        json.loads(content)
                    except Exception as e:
                        bad_js.append('block %d json: %s' % (idx, str(e)[:60]))
                continue
            if typ and typ not in ('text/javascript', 'application/javascript', 'module'):
                continue
            err = js_syntax(content, module=(typ == 'module'))
            if err:
                bad_js.append('block %d: %s' % (idx, (err[0] if isinstance(err, list) else err)[:120]))
        ok(not bad_js, '[%s] 인라인 JS/JSON 문법 %s' % (rel, bad_js[:2] if bad_js else ''))

    # 1-2) 시연용 하위 페이지 — env-auth-guard.js 상대경로 참조(파일은 no-op)
    for path in html_files:
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        if rel == 'index.html':
            continue
        depth = rel.count('/')
        want = '../' * depth + 'assets/env-auth-guard.js'
        raw = open(path, encoding='utf-8', errors='replace').read()
        ok(('<script src="%s"></script>' % want) in raw, '[%s] env 인증 가드 참조(%s · no-op)' % (rel, want))

    # 2) 저장소 JS 문법 점검
    js_files, bad_js_files = [], []
    for root, dirs, files in os.walk(ROOT):
        if '.git' in dirs:
            dirs.remove('.git')
        for f in files:
            if f.endswith('.js'):
                js_files.append(os.path.join(root, f))
    for path in sorted(js_files):
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        code = open(path, encoding='utf-8', errors='replace').read()
        if not code.strip():
            continue
        is_mod = bool(re.search(r'^\s*(?:import|export)\s', code, re.M)) or '/assets/index-' in rel
        err = js_syntax(code, module=is_mod)
        if err and not is_mod:
            if js_syntax(code, module=True) is None:
                err = None
        if err:
            bad_js_files.append('%s: %s' % (rel, (err[0] if isinstance(err, list) else err)[:120]))
    ok(not bad_js_files, '저장소 JS 문법(%d files) %s' % (len(js_files), bad_js_files[:2] if bad_js_files else ''))

    # 3) 비밀·평문 비밀번호 스캔 (API 키 토큰)
    SECRET_RE = re.compile(r'(?:AIza[0-9A-Za-z_\-]{20,}|AQ\.[0-9A-Za-z_\-]{20,}|sk-[0-9A-Za-z_\-]{20,}|ghp_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z\-]{10,})')
    secret_hits = []
    for root, dirs, files in os.walk(ROOT):
        if '.git' in dirs:
            dirs.remove('.git')
        for f in files:
            if not f.lower().endswith(('.html', '.js', '.css', '.json', '.md', '.txt', '.yml', '.yaml', '.py')):
                continue
            rel = os.path.relpath(os.path.join(root, f), ROOT).replace(os.sep, '/')
            if rel.startswith('tools/ci/'):
                continue
            txt = open(os.path.join(root, f), encoding='utf-8', errors='replace').read()
            for m in SECRET_RE.findall(txt):
                secret_hits.append('%s:%s...' % (rel, m[:8]))
    ok(not secret_hits, 'API 키·토큰 노출 0 %s' % (secret_hits[:3] if secret_hits else ''))

    # 4) 시연용 대문 — 로그인 없이 3카드 바로 노출
    H = lambda rel: open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace').read()
    portal = H('index.html')
    ok(portal.count('<a class="card') == 2 and portal.count('class="card irp-split"') == 1,
       '대문: 시연용 카드 3개만(E-ENGINE · IWAP · IRP[2분할])')
    card_hrefs = re.findall(r'<a class="(?:card|half)[^"]*" href="([^"]+)"', portal)
    ok(card_hrefs == ['./e-engine/', './iwap/', './irp/', './irp-mobile/'], '대문: 카드 링크(E-ENGINE·IWAP·IRP PC/모바일) %s' % card_hrefs)
    ok('class="demo">시연용</i>' in portal and 'data-testid="irp-mobile-field"' in portal
       and '2,663건' in portal and '3D 히트맵' in portal,
       '대문: IRP 카드 좌/우 2분할(모바일 쪽 시연용 배지 · 기존 태그 유지)')
    _mob = H('irp-mobile/index.html')
    ok(os.path.isfile(os.path.join(ROOT, 'irp-mobile/demo-data.js'))
       and os.path.isfile(os.path.join(ROOT, 'irp-mobile/manifest.json'))
       and os.path.isfile(os.path.join(ROOT, 'irp-mobile/icon.svg')),
       'IRP 모바일(시연): demo-data.js · manifest.json · icon.svg 존재')
    ok("IRP_MOBILE_VARIANT='demo'" in _mob and 'irp_mobile_demo_v1' in _mob
       and all(('data-nav="%s"' % k) in _mob for k in ('home', 'report', 'loto', 'ar')),
       'IRP 모바일(시연): 무비번 시연판 · 4버튼(홈·신고·LOTO·AR) · localStorage irp_mobile_demo_v1')
    ok('IRP MOBILE' in _mob and 'INTELLIGENT RISK PLATFORM' in _mob and 'cine' in _mob,
       'IRP 모바일(시연): 열자마자 시네마틱 인트로(로고 · 레터박스)')
    ok(not re.search(r'(src|href)="https?://', _mob),
       'IRP 모바일(시연): 외부 CDN·리소스 0(오프라인 동작)')
    ok(all(x not in portal for x in ('id="gate"', 'id="gate-form"', 'id="gate-code"', 'id="gate-id"',
                                     'id="gate-submit"', 'type="password"', 'supabase', 'signInWithPassword',
                                     '비밀번호를 입력', 'suviol.env.auth')),
       '대문: 로그인/인증 UI·스크립트 없음(비번 없이 바로 3카드 노출)')
    ok('E-ENGINE' in portal and 'IWAP' in portal and 'IRP' in portal, '대문: 3개 모듈 명칭 노출')

    # 5) env-auth-guard.js — no-op 통과(차단·리다이렉트 없음)
    guard = H('assets/env-auth-guard.js')
    ok('no-op' in guard and 'location.replace' not in guard and 'location.href' not in guard
       and 'fetch(' not in guard and "visibility = 'hidden'" not in guard,
       '인증 가드: no-op 통과(로그인 화면·숨김·리다이렉트 없음)')
    ok('suviol.env.auth' not in guard, '인증 가드: Supabase/세션 의존 없음(시연용)')

    # 6) E-ENGINE — 0001 잠금 즉시 통과 + 중립 브랜드 + 제거 앱 링크 없음
    ee = H('e-engine/index.html')
    ok('id="lockScreen"' in ee and 'data-testid="lock-screen" hidden' in ee
       and 'hideLock();\n}' in ee and 'if(lockIsUnlocked()) hideLock(); else showLock();' not in ee,
       'E-ENGINE: 0001 잠금 화면 제거(숨김 마크업 + initLock 즉시 hideLock 통과)')
    ok('id="lockInput"' in ee and 'LOCK_HASH' in ee, 'E-ENGINE: 기존 잠금 코드·데이터 보존(트리거만 제거)')
    ee_allow = ('suviol.env.auth.v1', 'suviol_e_engine_ee_unlocked_v1', 'suviol_e_engine_ee_lock_fail_v1',
                'suviol_iwap_config_v1', 'suviol_iwap_cache_v1', 'suviol_iwap_sync_v1',
                'suviol.audio.mute.v1', 'suviol.audio.volume.v1',
                'suviol-ai-rules', 'suviol-e-engine', 'suviol.local')
    ee_leak = []
    for root, dirs, files in os.walk(os.path.join(ROOT, 'e-engine')):
        for fn in files:
            if fn.lower().endswith(('.png', '.jpg', '.jpeg', '.gif', '.webp', '.mp3', '.woff2')):
                continue
            fp = os.path.join(root, fn)
            txt = open(fp, encoding='utf-8', errors='replace').read()
            masked = txt
            for tok in ee_allow:
                masked = re.sub(re.escape(tok), '', masked, flags=re.I)
            if re.search(r'suviol|수비올', masked, re.I):
                ee_leak.append(os.path.relpath(fp, ROOT).replace(os.sep, '/'))
    ok(not ee_leak, 'E-ENGINE: SUVIOL/수비올 이름·로고 미노출(중립 브랜드) %s' % ee_leak[:4])
    ok(all(x not in ee for x in ('../suviol-ai-rules/', '../eis/', '../suviol-e-engine/', '../briefing/')),
       'E-ENGINE: 제거된 앱(env7 전용) 링크 없음')
    ok('id="lotoBoxSec"' in ee and 'data-testid="loto-box-table"' in ee and 'lotoBoxHtml()' in ee,
       'E-ENGINE: LOTO 함 현황 핵심 기능 마커')
    ok('Portal HOME' in ee and 'href="../"' in ee and '../iwap/' in ee and '../irp/' in ee,
       'E-ENGINE: Portal HOME · IWAP · IRP 링크')

    # 7) IWAP — 딥 포레스트 & 틸 · 16:9 HMI (bd332f5)
    iwap = H('iwap/index.html')
    ok('DEEP FOREST' in iwap and '16:9' in iwap and 'Process Overview' in iwap,
       'IWAP: 딥 포레스트 & 틸 · 16:9 HMI · Process Overview 마커')
    ok('Portal HOME' in iwap and 'home-pill' in iwap and 'href="../"' in iwap, 'IWAP: 🏠 Portal HOME 링크')
    ok('var EQUIP_TEMP_WARN = 55, EQUIP_TEMP_DANGER = 80;' in iwap, 'IWAP: 열화상 주의 기준 55℃ 통일')
    ok('var IES_GUIDE = {' in iwap and 'function iesKey3Html' in iwap and 'data-act="ies-big"' in iwap,
       'IWAP: 비상조치 큰글씨 1·2·3 카드·도해·조치 크게 보기')

    # 8) IRP — 지능형 위험성평가
    irp = H('irp/index.html')
    ok('Portal HOME' in irp and 'btnPortalHome' in irp and 'href="../"' in irp, 'IRP: Portal HOME 링크(../)')
    ok('2,663' in irp, 'IRP: 위험성평가 2,663건 데이터 마커')

    print('PASS %d · FAIL %d · WARN %d' % (len(passes), len(fails), len(warns)))
    for w in warns:
        print('  WARN', w)
    for f in fails:
        print('  FAIL', f)
    if fails:
        print('\nQUALITY GATE: FAILED')
        return 1
    print('\nQUALITY GATE: PASSED')
    return 0


if __name__ == '__main__':
    sys.exit(main())
