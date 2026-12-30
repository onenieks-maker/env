#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JuGu 업무 포털(env) — 정적 품질 게이트 (CI: push/PR 마다 실행, 실패 시 exit 1)

검사 항목
  1) HTML 내부 리소스 경로(script/link/img/source/poster/CSS url) 및 내부 링크 존재
  2) HTML 인라인 스크립트·저장소 JS 문법(node --check) / gzip 내장 JSON 무결성
  3) 중복 id, 평문 비밀번호·API 키 노출
  4) 제외 대상(개인·게임·음악·여행 폴더) 미포함
  5) 핵심 회귀 마커(포털 잠금/2칸 JUGU·BRIEFING, EIS 5섹터/3,124, IRP 2,663,
     BRIEFING 10·7·12·12슬라이드, SUVIOL 잠금/Portal HOME, /env 기준 링크, 외부 CDN 미사용)

의존성: Python 3 표준 라이브러리 + Node.js(node --check). Playwright 불필요.
"""
import base64, gzip, hashlib, json, os, re, subprocess, sys, tempfile, urllib.parse
from collections import defaultdict
from html.parser import HTMLParser

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
NODE = os.environ.get('NODE_BIN') or 'node'
fails, warns, passes = [], [], []

def ok(cond, msg):
    if cond: passes.append(msg)
    else: fails.append(msg)
    return bool(cond)

def warn(cond, msg):
    if not cond: warns.append(msg)

EXTERNAL_LINKS_ALLOWED = (
    'https://onenieks-maker.github.io/env/',   # JuGu 업무 포털(env) — 자기 자신
)

class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.refs, self.scripts, self.styles, self.title, self.metas = [], [], [], [], '', []
        self._script = None; self._style = None; self._title = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get('id'): self.ids.append(a['id'])
        for k in ('src', 'href', 'poster'):
            if a.get(k) is not None: self.refs.append((tag, k, a.get(k), a))
        if tag == 'meta': self.metas.append(a)
        if tag == 'script': self._script = {'attrs': a, 'buf': []}
        elif tag == 'style': self._style = []
        elif tag == 'title': self._title = True
    def handle_endtag(self, tag):
        if tag == 'script' and self._script is not None:
            self.scripts.append((self._script['attrs'], ''.join(self._script['buf']))); self._script = None
        elif tag == 'style' and self._style is not None:
            self.styles.append(''.join(self._style)); self._style = None
        elif tag == 'title': self._title = False
    def handle_data(self, d):
        if self._script is not None: self._script['buf'].append(d)
        elif self._style is not None: self._style.append(d)
        elif self._title: self.title += d

def js_syntax(code, module=False):
    suffix = '.mjs' if module else '.js'
    with tempfile.NamedTemporaryFile('w', suffix=suffix, delete=False, encoding='utf-8') as f:
        f.write(code); path = f.name
    try:
        r = subprocess.run([NODE, '--check', path], capture_output=True, text=True, timeout=90)
        return None if r.returncode == 0 else ((r.stderr or r.stdout).strip().splitlines()[:3])
    finally:
        try: os.unlink(path)
        except OSError: pass

def resolve(base_dir, ref):
    r = ref.split('#')[0].split('?')[0]
    if not r: return None
    r = urllib.parse.unquote(r)
    p = os.path.join(ROOT, r.lstrip('/')) if r.startswith('/') else os.path.normpath(os.path.join(base_dir, r))
    return p

def exists_target(p, is_dir_ok=True):
    if os.path.isdir(p): return os.path.exists(os.path.join(p, 'index.html')) if is_dir_ok else True
    return os.path.exists(p)

def is_external(v):
    return v.startswith(('http://', 'https://', '//'))

def main():
    # Node 사용 가능 확인
    try:
        v = subprocess.run([NODE, '--version'], capture_output=True, text=True, timeout=20)
        ok(v.returncode == 0, 'Node.js 사용 가능 (%s)' % (v.stdout.strip() or '?'))
    except Exception as e:
        ok(False, 'Node.js 미설치: %s' % e)

    # 1) 필수 페이지
    PAGES = ['index.html', 'briefing/index.html',
             'iwap/index.html', 'irp/index.html',
             'eco-calc/index.html', 'eis/index.html', 'suviol-ai-rules/index.html', 'suviol-e-engine/index.html']
    for p in PAGES:
        ok(os.path.exists(os.path.join(ROOT, p)), '페이지 존재 %s' % p)

    # 업무 전용 포털: 개인·게임·음악·여행 폴더는 포함하지 않는다
    for ex in ('heroes', 'hyper-dodge', 'jihu-quest', 'pokemon-catch', 'pokemon-football', 't-log', 'three-kingdoms', 'jg-beat'):
        ok(not os.path.exists(os.path.join(ROOT, ex)), '제외 대상 폴더 없음 %s' % ex)

    html_files = []
    for root, dirs, files in os.walk(ROOT):
        if '.git' in dirs: dirs.remove('.git')
        for f in files:
            if f.lower().endswith(('.html', '.htm')):
                html_files.append(os.path.join(root, f))
    html_files.sort()

    for path in html_files:
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        base_dir = os.path.dirname(path)
        raw = open(path, encoding='utf-8', errors='replace').read()
        p = Parser(); p.feed(raw); p.close()
        ok(bool(p.title.strip()), '[%s] <title> 있음' % rel)
        # viewport
        vp_ok = any(m.get('name') == 'viewport' for m in p.metas)
        ok(vp_ok, '[%s] viewport meta' % rel)
        # 중복 id
        cnt = defaultdict(int)
        for i in p.ids: cnt[i] += 1
        dups = sorted(k for k, n in cnt.items() if n > 1)
        ok(not dups, '[%s] 중복 id 없음 %s' % (rel, dups[:5] if dups else ''))
        # 리소스/링크
        missing, ext_res = [], []
        for tag, attr, val, a in p.refs:
            v = (val or '').strip()
            if not v or v.startswith(('#', 'data:', 'blob:', 'javascript:', 'mailto:', 'tel:')): continue
            if is_external(v):
                if tag != 'a' and not v.startswith(EXTERNAL_LINKS_ALLOWED):
                    ext_res.append(v)
                elif tag == 'a' and v not in EXTERNAL_LINKS_ALLOWED and not v.startswith('https://onenieks-maker.github.io/'):
                    pass  # 외부 참고 링크(EIS 원문 사이트 등)는 허용
                continue
            if attr == 'href' and tag == 'link' and ('canonical' in (a.get('rel') or '')): continue
            target = resolve(base_dir, v)
            if target and not exists_target(target):
                missing.append('%s:%s=%s' % (tag, attr, v))
        ok(not missing, '[%s] 로컬 리소스·링크 존재 %s' % (rel, missing[:5] if missing else ''))
        ok(not ext_res, '[%s] 외부 CDN 리소스 없음 %s' % (rel, ext_res[:3] if ext_res else ''))
        # CSS url()
        bad_css = []
        for st in p.styles:
            for m in re.findall(r'url\(\s*[\'"]?([^\'")]+)', st):
                if m.startswith(('data:', 'http', '#')): continue
                t = resolve(base_dir, m)
                if t and not exists_target(t): bad_css.append(m)
        ok(not bad_css, '[%s] 인라인 CSS url 경로 %s' % (rel, sorted(set(bad_css))[:4] if bad_css else ''))
        # 스크립트 문법
        bad_js = []
        for idx, (attrs, content) in enumerate(p.scripts):
            typ = (attrs.get('type') or '').strip().lower()
            if attrs.get('src') or not content.strip(): continue
            if typ in ('application/json', 'application/ld+json'):
                if attrs.get('id', '').endswith('-gz'):
                    try:
                        gzip.decompress(base64.b64decode(re.sub(r'\s+', '', content)))
                    except Exception as e:
                        bad_js.append('block %d gzip: %s' % (idx, str(e)[:60]))
                else:
                    try: json.loads(content)
                    except Exception as e: bad_js.append('block %d json: %s' % (idx, str(e)[:60]))
                continue
            if typ and typ not in ('text/javascript', 'application/javascript', 'module'):
                continue
            err = js_syntax(content, module=(typ == 'module'))
            if err: bad_js.append('block %d: %s' % (idx, (err[0] if isinstance(err, list) else err)[:120]))
        ok(not bad_js, '[%s] 인라인 JS/JSON 문법 %s' % (rel, bad_js[:2] if bad_js else ''))

    # 1-2) env 하위 페이지 인증 가드 연결(GitHub Pages 비인증 접근 차단 — 대문 index.html 제외)
    for path in html_files:
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        if rel == 'index.html': continue
        depth = rel.count('/')
        want = '../' * depth + 'assets/env-auth-guard.js'
        raw = open(path, encoding='utf-8', errors='replace').read()
        ok(('<script src="%s"></script>' % want) in raw, '[%s] env 인증 가드(%s)' % (rel, want))

    # 2) 저장소 JS 문법 + 외부 리소스(스크립트/스타일 CDN) 점검
    js_files, bad_js_files = [], []
    for root, dirs, files in os.walk(ROOT):
        if '.git' in dirs: dirs.remove('.git')
        for f in files:
            if f.endswith('.js'):
                js_files.append(os.path.join(root, f))
    for path in sorted(js_files):
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        code = open(path, encoding='utf-8', errors='replace').read()
        if not code.strip(): continue
        # type="module" 로 참조되거나 import/export 문이 있으면 ES module 로 검사
        is_mod = bool(re.search(r'^\s*(?:import|export)\s', code, re.M)) or '/assets/index-' in rel
        err = js_syntax(code, module=is_mod)
        if err and not is_mod:
            # Vite 번들러의 동적 ESM 청크(예: heic2any)는 import/export 문 없이 배포될 수 있다 — module 로 재검사
            if js_syntax(code, module=True) is None:
                err = None
        if err: bad_js_files.append('%s: %s' % (rel, (err[0] if isinstance(err, list) else err)[:120]))
    ok(not bad_js_files, '저장소 JS 문법(%d files) %s' % (len(js_files), bad_js_files[:2] if bad_js_files else ''))

    # 3) 비밀·평문 비밀번호 스캔
    SECRET_RE = re.compile(r'(?:AIza[0-9A-Za-z_\-]{20,}|AQ\.[0-9A-Za-z_\-]{20,}|sk-[0-9A-Za-z_\-]{20,}|ghp_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z\-]{10,})')
    secret_hits = []
    for root, dirs, files in os.walk(ROOT):
        if '.git' in dirs: dirs.remove('.git')
        for f in files:
            if not f.lower().endswith(('.html', '.js', '.css', '.json', '.md', '.txt', '.yml', '.yaml', '.py')): continue
            rel = os.path.relpath(os.path.join(root, f), ROOT).replace(os.sep, '/')
            if rel.startswith('tools/ci/'): continue
            txt = open(os.path.join(root, f), encoding='utf-8', errors='replace').read()
            for m in SECRET_RE.findall(txt): secret_hits.append('%s:%s...' % (rel, m[:8]))
    ok(not secret_hits, 'API 키·토큰 노출 0 %s' % (secret_hits[:3] if secret_hits else ''))
    _portal = open(os.path.join(ROOT, 'index.html'), encoding='utf-8', errors='replace').read()
    ok('type="password"' in _portal and 'id="gate-code"' in _portal and 'id="gate-id"' in _portal and 'id="gate-err"' in _portal
       and 'id="gate-form"' in _portal and 'id="gate-submit"' in _portal
       and 'CODE_HASH' not in _portal and 'sha256HexSync' not in _portal and 'jugu.gate.v1' not in _portal
       and 'sessionStorage' not in _portal and '<noscript>' not in _portal
       and '"12qw"' not in _portal and "'12qw'" not in _portal
       and 'src="./assets/supabase.min.js"' in _portal
       and 'https://wsyeldyjszjinhbbieyl.supabase.co' in _portal
       and 'sb_publishable_FlBXNy5Py_G6BbibembMbA_s4k53EHf' in _portal
       and 'signInWithPassword' in _portal and 'getSession' in _portal and 'onAuthStateChange' in _portal and 'signOut' in _portal
       and "'@suviol.local'" in _portal and 'admin@suviol.local' in _portal and 'dp2@suviol.local' in _portal
       and 'id="acct-badge"' in _portal and 'id="btn-logout"' in _portal and 'data-role' in _portal
       and 'function enterPortal' in _portal,
       '포털 대문: Supabase 실운영 로그인(suviol-env · 로컬 번들 assets/supabase.min.js · signInWithPassword · getSession/onAuthStateChange/signOut · CODE_HASH·sessionStorage 정적 우회 제거 · ADMIN/DP2 권한 분기 · 계정 배지/로그아웃)')
    ok(os.path.exists(os.path.join(ROOT, 'assets/supabase.min.js')) and os.path.getsize(os.path.join(ROOT, 'assets/supabase.min.js')) > 100000,
       '포털: Supabase JS v2 브라우저 번들 로컬 존재(assets/supabase.min.js · 외부 CDN 미사용)')

    # 4) 구 JuGu 저장소 '보이는 링크' 잔존 없음 (env 기준 상대경로·/env 링크만)
    #    · 대문 푸터 © 2027 JUGU 영역의 숨은 더블클릭/더블탭 이동(onenieks-maker.github.io/JuGu/)만 예외 —
    #      <a href> 등 보이는 링크로는 남아 있으면 실패
    jugu_link_files = []
    for path in html_files:
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        raw = open(path, encoding='utf-8', errors='replace').read()
        if re.search(r'<a\b[^>]*\bhref\s*=\s*["\']?[^"\'>]*github\.io/JuGu', raw, re.I) or re.search(r'\bhref\s*=\s*["\']https?://[^"\']*github\.io/JuGu', raw, re.I):
            jugu_link_files.append(rel)
    ok(not jugu_link_files, '구 JuGu 저장소 보이는 링크 없음 %s' % jugu_link_files[:3])
    # 5) 핵심 회귀 마커
    H = lambda rel: open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace').read()
    portal = H('index.html')
    ok(portal.count("var TARGET = 'https://onenieks-maker.github.io/JuGu/';") == 1
       and "querySelectorAll('.footer-copy, .gf-copy')" in portal
       and "addEventListener('dblclick'" in portal and "addEventListener('touchend'" in portal
       and 'now - lastT <= 350' in portal and 'touch-action: manipulation' in portal,
       '포털: 푸터 © 2027 JUGU 숨은 더블클릭·더블탭(350ms) 이동 — 보이는 링크·힌트 없음')
    ok('id="gate"' in portal and 'id="gate-form"' in portal and 'id="gate-submit"' in portal, '포털: 시네마틱 대문 화면 요소')
    ok('id="gate-id"' in portal and 'placeholder="ID"' in portal and 'type="text"' in portal
       and 'id="gate-code"' in portal and 'type="password"' in portal and 'placeholder="PW"' in portal
       and 'id="gate-err"' in portal and 'gateShake' in portal and '아이디 또는 비밀번호가 일치하지 않습니다' in portal
       and 'autocapitalize="off"' in portal and 'enterkeyhint="go"' in portal
       and '회원가입' not in portal and '비밀번호 찾기' not in portal and '비밀번호 재설정' not in portal,
       '포털: 대문 로그인 폼(아이디 type=text · 비밀번호 type=password · 오류 흔들림/안내 · 실패 문구 · 회원가입/비밀번호 찾기 링크 없음)')
    _entry_html = portal.split('id="gate-entry"', 1)[1].split('id="portal"', 1)[0] if 'id="gate-entry"' in portal else ''
    ok('id="gate-form"' in _entry_html and 'id="gate-id"' in _entry_html and 'id="gate-code"' in _entry_html
       and 'id="gate-submit"' in _entry_html and 'type="submit"' in _entry_html
       and '<strong>SIGN IN</strong>' in _entry_html and '<small>ENTER PORTAL</small>' in _entry_html
       and 'ADMIN' not in _entry_html and 'DP2' not in _entry_html
       and 'id="gate-auth"' not in portal and 'function openAuth' not in portal,
       '포털: 대문 카드 안 아이디·비밀번호·SIGN IN 버튼 일체형 로그인 폼(type=submit · Enter 제출 지원 · 계정명 힌트 미노출 · 별도 비밀번호 오버레이 없음)')
    ok('persistSession: true' in portal and "storageKey: 'suviol.env.auth.v1'" in portal
       and 'DP2_ALLOWED_HREFS' in portal and "DP2_ALLOWED_HREFS = ['./iwap/', './irp/', './e-engine/']" in portal
       and 'Array.prototype.forEach.call(items' in portal and 'li.parentNode.removeChild(li)' in portal
       and "event === 'SIGNED_OUT'" in portal,
       '포털: Supabase 세션 유지(persistSession · getSession 복구 · onAuthStateChange) + DP2는 IWAP·IRP·E-ENGINE 3개 카드만 남기고 나머지 DOM 제거')
    ok("sw.querySelectorAll('.suite a.suviol[href]')" in portal and "suiteMeta.textContent = 'ENTERPRISE MODULES · 01'" in portal,
       '포털: DP2 로그인 시 SUVIOL SUITE는 E-ENGINE 카드 1개만 유지(E-SUPERVISION·AI RULES 제거)')
    _guard = open(os.path.join(ROOT, 'assets/env-auth-guard.js'), encoding='utf-8', errors='replace').read()
    ok("DP2_ALLOWED = { iwap: 1, irp: 1, 'e-engine': 1 }" in _guard,
       '인증 가드: DP2 허용 경로 iwap·irp·e-engine 3개(GitHub Pages 직접 접근 시에도 E-ENGINE 허용)')
    gate_js = portal.split('function playGateChime', 1)[1].split('function enterPortal', 1)[0] if 'function playGateChime' in portal else ''
    ok('function playGateChime' in portal and 'AudioContext' in portal and 'playGateChime();' in portal
       and 'setValueAtTime(0.30' in portal and "env:gate-chime" in portal and "'suit-flight'" in gate_js
       and 'highpass' in gate_js and 'sampleRate * 0.010' in gate_js
       and 'bandpass' in gate_js and 'pulseTimes = [0.04, 0.11, 0.18]' in gate_js
       and 'pulseFreqs = [650, 1400, 2600]' in gate_js
       and 'lowpass' in gate_js and 'frequency.setValueAtTime(70, t0 + 0.02)' in gate_js
       and 'exponentialRampToValueAtTime(140, t0 + 0.22)' in gate_js
       and 'exponentialRampToValueAtTime(0.0001, t0 + 0.48)' in gate_js
       and all(f not in gate_js for f in ('987.77', '1318.51', '246.94', '1975.53', 'chimeTone')),
       '포털: 입장 사운드 — 아이언맨 슈트 부팅/비행(미세 클릭 10ms + 3박자 추진 펄스 bandpass 650→1400→2600Hz + 저역 험 70→140Hz 스웰·0.48s 소멸), 멜로디 벨 제거(Web Audio API · 외부 파일 0 · 볼륨 0.30 · env:gate-chime)')
    for label in ('JUGU', 'IWAP 10장 공식 프레젠테이션'):
        ok(('>%s<' % label) in portal, '포털: 폴더 탭 %s' % label)
    ok('Zero-Cost × EWMA·LLM·IWAP' in portal, '포털: BRIEFING 카드 — Zero-Cost × EWMA·LLM·IWAP 한 줄 설명')
    ok('id="link-briefing"' in portal and 'href="./briefing/"' in portal and 'id="tab-jugu"' in portal and 'id="panel-jugu"' in portal, '포털: JUGU·BRIEFING 링크(업무 전용 2칸)')
    ok(all(x not in portal for x in ('JG:BEAT', 'JG STUDIO', 'jg-beat', 'heroes/', 'pokemon', 'three-kingdoms', 'jihu-quest', 'hyper-dodge', 'TRAVEL-LOG', 'T-Log', 'panel-game')),
       '포털: 개인·게임·음악·여행 카드 제거(업무 전용)')
    ok('GAME(study)' not in portal, '포털: 옛 GAME(study) 표기 없음')
    ok('Portal HOME' in H('eis/index.html') and 'id="eisHome"' in H('eis/index.html'), 'EIS: 🏠 Portal HOME 링크')
    ok(not os.path.exists(os.path.join(ROOT, 'itp')) and not os.path.exists(os.path.join(ROOT, 'eco-law-radar')),
       '구버전 폴더 삭제: itp/ · eco-law-radar/ (방류수 TOC는 IWAP·법규는 EIS로 통합 · 리다이렉트 스텁·구 스냅샷 미잔존)')
    ok('Portal HOME' in H('irp/index.html') and 'btnPortalHome' in H('irp/index.html') and 'href="../"' in H('irp/index.html'), 'IRP: Portal HOME 링크(../ = /env/)')
    ok('Portal HOME' in H('eco-calc/index.html') and 'id="ecHome"' in H('eco-calc/index.html'), 'ECO-CALC: 🏠 Portal HOME 링크')
    ok('Portal HOME' in H('iwap/index.html') and 'home-pill' in H('iwap/index.html'), 'IWAP: 🏠 Portal HOME 링크')
    _iwap = H('iwap/index.html'); _tw3 = H('iwap/vendor/iwap_twin3d.js')
    ok('var EQUIP_TEMP_WARN = 55, EQUIP_TEMP_DANGER = 80;' in _iwap, 'IWAP: 열화상 주의 기준 55℃ 통일(EQUIP_TEMP_WARN = 55 · 위험 80)')
    ok('var IES_GUIDE = {' in _iwap and 'function iesKey3Html' in _iwap
       and 'function iesDiagramSvg' in _iwap and 'function iesBigOpen' in _iwap and "ACTIONS['ies-big-close']" in _iwap
       and 'class="ies-emg-guide"' in _iwap and 'iesScenarioId(a.scenario)' in _iwap and 'function iesBigPhotoHtml' in _iwap
       and 'data-act="ies-big"' in _iwap and 'data-act="ies-big-close"' in _iwap,
       'IWAP: 비상조치 큰글씨 1·2·3 카드 + 경량 2D SVG 도해 + 🔍 조치 크게 보기 전체화면 오버레이(경보 상세·IES 패널)')
    ok('window.iesKey3Html' in _tw3 and 'window.iesDiagramSvg' in _tw3 and 'data-act="ies-big"' in _tw3,
       'IWAP: 빨간 IES HUD에 큰글씨 1·2·3 카드 · 2D 도해 · 조치 크게 보기 버튼')
    ok(all(('  ' + _k + ': { k: [') in _iwap for _k in ('chem', 'overflow', 'pipe', 'power', 'flow', 'chemuse', 'pump', 'influent_shock', 'neutralization_lag', 'blower_perf')),
       'IWAP: 비상 시나리오 10종 모두 핵심 조치 1·2·3 + 도해 데이터 보유')
    jugu_hrefs = re.findall(r'<a class="card" href="([^"]+)"', portal)
    ok(jugu_hrefs == ['./iwap/', './irp/', './eco-calc/', './eis/'], '포털: JUGU 실무 4종 링크만(IWAP·IRP·ECO-CALC·EIS) %s' % jugu_hrefs)
    ok('./itp/' not in portal and 'Intelligent TOC Predictor' not in portal, '포털: ITP 카드 제거 — IWAP으로 일원화')
    ok('방류수 TOC 예측' in portal.split('href="./iwap/"', 1)[1].split('</a>', 1)[0], '포털: IWAP 카드 설명에 방류수 TOC 예측 통합 표기')
    ok('suviol-e-engine/' in portal and 'suviol-ai-rules/' in portal, '포털: SUVIOL 카드 2개')
    ok('eco-law' not in portal, '포털: 삭제된 eco-law 링크 없음')

    # BRIEFING — 수비올 공식 양식(A4 가로 27.5×19.05cm) 4종 덱 (IWAP 10 · E-ENGINE 7 · LOTO 9 · RISK 2027 10, 2026-12-30)
    import zipfile
    def _slides_in_pptx(path):
        try:
            with zipfile.ZipFile(path) as z:
                return len([n for n in z.namelist() if re.match(r'ppt/slides/slide\d+\.xml$', n)])
        except Exception:
            return -1
    _decks = (('briefing', 'briefing/index.html', 'IWAP_ZeroCost_10장_프레젠테이션.pptx', 10, 'IWAP 10장'),
              ('briefing/e-engine-7p', 'briefing/e-engine-7p/index.html', 'SUVIOL_E-ENGINE_도입_활용_7장.pptx', 7, 'E-ENGINE 7장'),
              ('briefing/loto', 'briefing/loto/index.html', '마곡_반기_LOTO_안전교육.pptx', 9, 'LOTO 9장'),
              ('briefing/risk-2027', 'briefing/risk-2027/index.html', '2027_위험성_정기평가_근무자_교육.pptx', 10, '위험성평가 10장'))
    for _dir, _page, _pptx, _n, _nm in _decks:
        _h = H(_page); _pp = os.path.join(ROOT, _dir, _pptx)
        ok(len(re.findall(r'class="slide[ \"]', _h)) == _n, 'BRIEFING %s: 슬라이드 %d장' % (_nm, _n))
        ok(('id="counter">01 / %02d<' % _n) in _h, 'BRIEFING %s: 카운터 01/%02d' % (_nm, _n))
        ok(('./' + _pptx) in _h and os.path.exists(_pp) and _slides_in_pptx(_pp) == _n,
           'BRIEFING %s: PPTX 링크·존재·슬라이드 %d장' % (_nm, _n))
        ok(all(os.path.exists(os.path.join(ROOT, _dir, 'assets', 'slide-%d.webp' % _i)) for _i in range(1, _n + 1))
           and not os.path.exists(os.path.join(ROOT, _dir, 'assets', 'slide-%d.webp' % (_n + 1))),
           'BRIEFING %s: 슬라이드 webp %d장(구버전 잔존 없음)' % (_nm, _n))
        ok('1152px' in _h and '798px' in _h and '27.5cm 19.05cm' in _h, 'BRIEFING %s: A4 가로(1152×798) 캔버스·인쇄 @page' % _nm)
        ok('object-fit:fill' in _h and '1920×1330' in _h, 'BRIEFING %s: 슬라이드 원본 1920×1330 비율 유지' % _nm)
    bh = H('briefing/index.html')
    ok('href="../"' in bh and 'Portal HOME' in bh, 'BRIEFING: 🏠 Portal HOME(../) 링크')
    ok('href="../iwap/"' in bh and 'IWAP 라이브 시연' in bh, 'BRIEFING: IWAP 라이브 시연(../iwap/) 링크')
    ok('IWAP_ZeroCost_10장_프레젠테이션.pptx' in bh and
       os.path.exists(os.path.join(ROOT, 'briefing/IWAP_ZeroCost_10장_프레젠테이션.pptx')),
       'BRIEFING: ⬇ PPTX 파일 링크·존재')
    ok('Zero-Cost' in bh and 'Zero-CAPEX' in bh and 'Non-Invasive' in bh and
       'EWMA가 이상을 발견하고' in bh and 'LLM이 의미를 해석하며' in bh and 'IWAP이 조치와 모니터링을 연결합니다' in bh,
       'BRIEFING: Zero-Cost·Zero-CAPEX·EWMA·LLM·IWAP 슬로건')
    ok('Advisory Only' in bh and '자동 제어' in bh and '자동 인터락' in bh, 'BRIEFING: Advisory Only — 자동 제어·자동 인터락 금지')
    ok('IES 10종' in bh and '관제 음성 11종' in bh and '37센서' in bh and '7,744건' in bh and '352일' in bh
       and '5,000만 원' in bh, 'BRIEFING: IES 10종·음성 11종·37센서·7,744건·352일·외주 SI 5,000만 원')
    ok('단일 팩터' not in bh and '단일팩터' not in bh and 'Anomaly' not in bh, 'BRIEFING: 구 용어(단일 팩터·Anomaly) 없음')
    ok('CIMON' in bh and '127.0.0.1:8080/api/live' in bh and 'C:\\IWAP_LOG\\live.csv' in bh and '100% 오프라인' in bh,
       'BRIEFING: Non-Invasive 연동(CIMON·127.0.0.1:8080·live.csv·100% 오프라인)')
    ok('id="btnPrev"' in bh and 'id="btnNext"' in bh and 'touchstart' in bh and 'touchend' in bh and 'ArrowRight' in bh,
       'BRIEFING: 키보드 좌우·버튼·모바일 스와이프 슬라이드 이동')
    _vid = ('assets/IWAP_ZeroCost_홍보시연_영상.mp4', 'assets/IWAP_ZeroCost_홍보시연_영상_poster.png')
    ok('data-video' in bh and 'id="videoModal"' in bh and all(os.path.exists(os.path.join(ROOT, 'briefing', f)) for f in _vid),
       'BRIEFING: 시연영상 모달·영상·포스터 존재')
    ok('src="http' not in bh and 'https://cdn' not in bh and 'href="http' not in bh, 'BRIEFING: 외부 CDN·외부 리소스 없음')
    ok('briefing/master' not in bh and 'briefing/iwap-itp' not in bh and 'briefing/ies-interlock' not in bh and
       'briefing/field-integration' not in bh, 'BRIEFING: 구 브리핑 섹터 링크 제거(단일 덱)')
    _eh = H('briefing/e-engine-7p/index.html')
    ok('v2.0' in _eh and '실험실 공사' in _eh and 'Supabase' in _eh and 'DEV MODE' in _eh and 'SIMOPS' not in _eh and 'simops' not in _eh,
       'BRIEFING E-ENGINE: v2.0(실험실 공사정비·Supabase 동기화·DEV MODE 반영 · SIMOPS 4D 제외)')
    ok('href="../../e-engine/"' in _eh and 'E-ENGINE 열기' in _eh, 'BRIEFING E-ENGINE: E-ENGINE 열기(../../e-engine/) 링크')
    ok(all(('href="../../irp/"' in H(p) and 'IRP 위험성평가' in H(p)) for p in ('briefing/loto/index.html', 'briefing/risk-2027/index.html')),
       'BRIEFING LOTO·RISK: IRP 위험성평가(../../irp/) 링크')
    ok(all(x in portal for x in ('href="./briefing/e-engine-7p/"', 'href="./briefing/loto/"', 'href="./briefing/risk-2027/"')),
       '포털: BRIEFING 카드 4종 링크(IWAP·E-ENGINE 7장·LOTO·위험성평가 2027)')

    # BRIEFING — 사용설명서 3장 매뉴얼 3종 (E-ENGINE · IWAP · IRP, 2026-12-29)
    for _slug, _pptx in (('e-engine-manual', 'SUVIOL_E-ENGINE_사용설명서_3장.pptx'),
                         ('iwap-manual', 'IWAP_사용설명서_3장.pptx'),
                         ('irp-manual', 'IRP_사용설명서_3장.pptx')):
        _mh = H('briefing/%s/index.html' % _slug)
        ok(len(re.findall(r'class="slide[ \"]', _mh)) == 3 and 'id="counter">01 / 03<' in _mh,
           'BRIEFING 매뉴얼: %s 3슬라이드·카운터 01/03' % _slug)
        ok(('./' + _pptx) in _mh and os.path.exists(os.path.join(ROOT, 'briefing', _slug, _pptx)),
           'BRIEFING 매뉴얼: %s PPTX 링크·존재' % _slug)
        ok(all(os.path.exists(os.path.join(ROOT, 'briefing', _slug, 'assets', 'slide-%d.webp' % _i)) for _i in (1, 2, 3)),
           'BRIEFING 매뉴얼: %s 슬라이드 webp 3장' % _slug)
    ok(all(('id="%s"' % _cid) in portal for _cid in ('link-ee-manual', 'link-iwap-manual', 'link-irp-manual')),
       '포털: BRIEFING 사용설명서 3장 카드 3종(E-ENGINE·IWAP·IRP)')

    # BRIEFING — 스크러버 세정 약품 1장 요약 (2026-12-29)
    _sh = H('briefing/scrubber-chemical/index.html')
    ok(len(re.findall(r'class="slide[ \\"]', _sh)) == 1 and 'id="counter">01 / 01<' in _sh and 'id="zmNo">1 / 1</b>' in _sh,
       'BRIEFING 스크러버 요약: 1슬라이드 · 카운터 01/01')
    ok(('./스크러버_세정약품_요약_1장.pptx') in _sh and
       os.path.exists(os.path.join(ROOT, 'briefing', 'scrubber-chemical', '스크러버_세정약품_요약_1장.pptx')),
       'BRIEFING 스크러버 요약: PPTX 링크·존재')
    ok(os.path.exists(os.path.join(ROOT, 'briefing', 'scrubber-chemical', 'assets', 'slide-1.webp')),
       'BRIEFING 스크러버 요약: 슬라이드 webp 1장')
    ok(all(t in _sh for t in ('12% 차염', '10통(200L)', '2.4% 저농도 차염', '50통(1,000L)', '5% 과산화수소', '11~12통(220~240L)',
                             '35% 과산화수소', '2통(28~40L)', '과탄산나트륨', '2~3포(50~75kg)', '한겨울 긴급 대응')),
       'BRIEFING 스크러버 요약: 핵심 수치·결론(12% 차염 10통·2.4% 50통·5% H2O2 11~12통·35% H2O2 2통·과탄산나트륨 2~3포)')
    ok('id="link-scrubber"' in portal and './briefing/scrubber-chemical/' in portal and '<i>1 Slide</i>' in portal and '1장 요약' in portal,
       '포털: BRIEFING 스크러버 1장 요약 카드(1 Slide·PPTX·3D 시연)')

    # BRIEFING 공용 편집·저장 모듈 (briefing-editor.js · 2026-12-30)
    _edjs = H('briefing/assets/briefing-editor.js')
    ok(os.path.exists(os.path.join(ROOT, 'briefing/assets/vendor/jszip.min.js'))
       and os.path.getsize(os.path.join(ROOT, 'briefing/assets/vendor/jszip.min.js')) > 50000
       and 'JSZip' in H('briefing/assets/vendor/jszip.min.js'),
       'BRIEFING 편집기: JSZip 로컬 벤더 포함(외부 CDN 미사용 · 오프라인/CSP 안전)')
    ok(all(_k in _edjs for _k in ("var APP = 'briefing'", 'env_app_state', 'suviol.env.auth.v1', "'deck_'",
                                  '이 기기에 저장됨 (전체 동기화는 포털 로그인 필요)', '＋ 텍스트', '＋ 덮어쓰기', '수정본 PPTX',
                                  '9906000', '6858000', 'bge-btn-edit', 'bge-btn-save', 'bge-btn-pptx', 'admin@suviol.local', 'dp2@suviol.local')),
       'BRIEFING 편집기: 편집(텍스트/덮어쓰기 박스)·저장(env_app_state app=briefing · localStorage 폴백 · ADMIN/DP2)·수정본 PPTX(A4 가로 27.5×19.05cm)')
    for _ep, _es in (('briefing/index.html', './assets/briefing-editor.js'),
                     ('briefing/e-engine-7p/index.html', '../assets/briefing-editor.js'),
                     ('briefing/loto/index.html', '../assets/briefing-editor.js'),
                     ('briefing/risk-2027/index.html', '../assets/briefing-editor.js'),
                     ('briefing/scrubber/index.html', '../assets/briefing-editor.js'),
                     ('briefing/scrubber-chemical/index.html', '../assets/briefing-editor.js')):
        ok(('<script src="%s"></script>' % _es) in H(_ep), 'BRIEFING 편집기: %s 공용 모듈 1줄 연결' % _ep)
    _ecjs = H('e-engine/modules/ee-cloud.js'); _edvjs = H('e-engine/modules/ee-dev.js')
    ok('eeCloudSaveBtn' in _ecjs and "ACTS['cloud-save-now']" in _ecjs and '클라우드 저장 완료 (' in _ecjs
       and '이 기기에 저장됨 (전체 동기화는 포털 로그인 필요)' in _ecjs and 'saveNow: saveNow' in _ecjs
       and 'ee-dev-cloud-save' in _edvjs and '💾 클라우드 저장' in _edvjs,
       'E-ENGINE: 상단 💾 저장 버튼(☁ 칩 옆 · 전체 SYNC 키 강제 upsert · 클라우드 저장 완료 (HH:MM)) + DEV MODE 💾 클라우드 저장 버튼')

    # DP2 안전밸브(안전변) 통합 현황 18개소 + LOTO 함 6개소 (2026-12-30 현장 확정 — 가스 11 · 폐수 4 · UT 3 / NaOH 약품 순환형 수량 0)
    try:
        _dp2 = H('e-engine/assets/dp2_data.js')
        _d = json.loads(_dp2[_dp2.index('{'):_dp2.rindex('}') + 1])
        _psv = _d.get('psvList') or []
        _pc = {}
        for _r in _psv:
            _pc[_r.get('key')] = _pc.get(_r.get('key'), 0) + int(_r.get('qty', 1))
        ok(_pc.get('gas') == 11 and _pc.get('ww') == 4 and _pc.get('ut') == 3 and sum(_pc.values()) == 18
           and (_d.get('psvMeta', {}).get('counts', {}) or {}).get('합계') == 18,
           'E-ENGINE: DP2 안전밸브 통합 현황 18개소(가스 11·폐수 4·UT 3) — psvList 수량 합계 18')
        ok(any(str(_r.get('equip', '')).startswith('NaOH') and int(_r.get('qty', 1)) == 0 for _r in _psv),
           'E-ENGINE: NaOH(가성소다) 릴리프밸브 약품 순환형 · 수량 0 참고행')
        _lb = _d.get('lotoBoxList') or []
        ok(len(_lb) == 6 and sum(int(_r.get('qty', 1)) for _r in _lb) == 6
           and sorted(_r.get('loc') for _r in _lb) == sorted(['SLC_FAB_4F', 'SLC_FAB_3F', 'SLC_가스실_3F', 'SLC_B2F', '폐수처리시설 內', '대기방지시설 MCC Panel']),
           'E-ENGINE: LOTO 함 현황 6개소(가스 4·폐수 1·대기 1) 데이터')
    except Exception as _e:
        ok(False, 'E-ENGINE: DP2 안전밸브·LOTO 함 데이터 파싱 실패 %s' % _e)
    _ee = H('e-engine/index.html')
    ok('id="lotoBoxSec"' in _ee and 'data-testid="loto-box-table"' in _ee and 'lotoBoxHtml()' in _ee and 'function psvQty' in _ee,
       'E-ENGINE: LOTO 화면 LOTO 함 현황 표(lotoBoxSec) + PSV 수량 0 처리(psvQty)')
    try:
        _ipf = re.search(r'<script id="iwap-prefill-data" type="application/json">(.*?)</script>', _iwap, re.S)
        _ip = json.loads(_ipf.group(1))
        _ex = {c.get('k'): c for c in (_ip.get('equipExtra') or [])}
        ok(str(_ex.get('H2SO4 릴리프밸브', {}).get('q')) == '1' and str(_ex.get('NaOH 릴리프밸브', {}).get('q')) == '0'
           and 'fixPsvX' in _iwap,
           'IWAP: H2SO4 릴리프밸브 수량 1 · NaOH 약품 순환형 수량 0 + localStorage 수량 교정(점검이력 보존)')
    except Exception as _e:
        ok(False, 'IWAP: 릴리프밸브 내장 데이터 확인 실패 %s' % _e)

    # E-ENGINE 고객사 시연용 — SUVIOL/수비올 이름·로고 전면 제거 (2026-12-30)
    #   기술 식별자(저장 키·포털 인증 키·다른 앱 폴더 경로·로그인 이메일 도메인)만 예외로 남긴다.
    _ee_allow = ('suviol.env.auth.v1', 'suviol_e_engine_ee_unlocked_v1', 'suviol_e_engine_ee_lock_fail_v1',
                 'suviol_iwap_config_v1', 'suviol_iwap_cache_v1', 'suviol_iwap_sync_v1',
                 'suviol.audio.mute.v1', 'suviol.audio.volume.v1',
                 'suviol-ai-rules', 'suviol-e-engine', 'suviol.local')
    _ee_leak = []
    for _root, _dirs, _files in os.walk(os.path.join(ROOT, 'e-engine')):
        for _fn in _files:
            if _fn.lower().endswith(('.png', '.jpg', '.jpeg', '.gif', '.webp', '.mp3', '.woff2')):
                continue
            _fp = os.path.join(_root, _fn)
            _txt = open(_fp, encoding='utf-8', errors='replace').read()
            _masked = _txt
            for _tok in _ee_allow:
                _masked = re.sub(re.escape(_tok), '', _masked, flags=re.I)
            if re.search(r'suviol|수비올', _masked, re.I):
                _ee_leak.append(os.path.relpath(_fp, ROOT).replace(os.sep, '/'))
    ok(not _ee_leak, 'E-ENGINE: SUVIOL/수비올 이름·로고 미노출 — 표시 문구·타이틀·로고·모듈 전체(기술 저장키·경로만 예외) %s' % _ee_leak[:4])
    ok(not os.path.exists(os.path.join(ROOT, 'e-engine/assets/suviol_symbol.png'))
       and 'suviol_symbol' not in _ee and 'suviol-control-audio' not in _ee
       and './assets/ee-control-audio.js' in _ee and 'window.EEAudio' in _ee,
       'E-ENGINE: 수비올 로고 이미지(suviol_symbol.png) 삭제 · 오디오 모듈 중립 명칭(ee-control-audio.js · EEAudio) · 로고 자리 중립 SVG')
    ok('SUVIOL E-ENGINE' not in portal and '<strong>E-ENGINE</strong>' in portal
       and 'SUVIOL E-SUPERVISION' in portal and 'SUVIOL AI RULES' in portal,
       '포털: E-ENGINE 카드 SUVIOL 표기 제거(E-ENGINE) · SUVIOL E-SUPERVISION·SUVIOL AI RULES 표기 유지')

    # SUVIOL E-SUPERVISION — 「마곡사업소 DP2파트」 현장 추가 + 잠금 비밀번호 0011 (2026-12-30)
    _sup = H('suviol-e-engine/index.html')
    _h0011 = hashlib.sha256(b'0011').hexdigest()
    _h0001 = hashlib.sha256(b'0001').hexdigest()
    ok(("LOCK_DEFAULT_HASH = '%s'" % _h0011) in _sup and ("var def = '%s'" % _h0011) in _sup
       and ("LOCK_DEFAULT_HASH = '%s'" % _h0001) not in _sup
       and ("LOCK_LEGACY_DEFAULT_HASH = '%s'" % _h0001) in _sup,
       'E-SUPERVISION: 잠금 비밀번호 0011(sha256) 기본값 적용 · 기존 0001 해시는 레거시 마이그레이션으로만 유지')
    _supdata = H('suviol-e-engine/js/data.js'); _supapp = H('suviol-e-engine/js/app.js'); _supdp2 = H('suviol-e-engine/js/dp2.js')
    _sites_m = re.search(r"SE\.SITES\s*=\s*\[(.*?)\n  \];", _supdata, re.S)
    _site_ids = re.findall(r"\bid:\s*'([A-Z])'", _sites_m.group(1)) if _sites_m else []
    ok(_site_ids == ['E', 'B', 'C', 'D']
       and "id: 'E', name: '마곡사업소 DP2파트'" in _supdata
       and "id: 'A', name: '마곡 DP2'" not in _supdata
       and all(("id: '%s', name: '%s사업장'" % (_sid, _sid)) in _supdata for _sid in ('B', 'C', 'D')),
       'E-SUPERVISION: 현장 4개만 유지(E 마곡사업소 DP2파트[기본] · B · C · D) — 중복 A(마곡 DP2) 제거 %s' % _site_ids)
    ok("isRealSite = function (siteId) { return siteId === 'E'; }" in _supdp2
       and "if (S.settings.site === 'A') { S.settings.site = 'E'; mig = true; }" in _supapp
       and "if (S.settings.siteData['A'])" in _supapp and "if (/마곡/.test(s)) return 'E';" in _supapp
       and "site: 'E', period: '12m'" in _supapp,
       'E-SUPERVISION: 기존 localStorage site:\'A\'·업로드 적용·매핑 규칙·마곡 파일 추정을 E로 자동 승계, 기본 선택 E')
    ok('./js/magok.js' in _sup and os.path.exists(os.path.join(ROOT, 'suviol-e-engine/js/magok.js'))
       and 'SE.MAGOK' in _supapp and 'renderMagokDashboard' in _supapp and 'SE.MAGOK.renderTab' in _supapp,
       'E-SUPERVISION: 마곡사업소 DP2파트 전용 데이터(magok.js) · 6대 분야·안전밸브·LOTO·설비·도면 탭 연결')
    try:
        _mk = H('suviol-e-engine/js/magok.js')
        _ms = _mk.index('var D = ') + len('var D = ')
        _me = _mk.index(';\n  var e = SE.esc', _ms)
        _md = json.loads(_mk[_ms:_me])
        _mp = _md.get('psv', {}); _ml = _md.get('loto', {})
        _psum = sum(int(r.get('qty', 1)) for r in _mp.get('rows', []))
        _lsum = sum(int(r.get('qty', 1)) for r in _ml.get('rows', []))
        _anames = [a.get('name') for a in _md.get('areas6', [])]
        ok(_psum == 18 and _mp.get('meta', {}).get('counts', {}).get('합계') == 18
           and _lsum == 6 and len(_ml.get('rows', [])) == 6
           and _anames == ['대기', '폐수', 'UT', '가스', '화학물질', '폐기물']
           and _md.get('floor', {}).get('kpTotal') == 26,
           'E-SUPERVISION: 마곡사업소 DP2파트 데이터 — 6대 분야 + 안전밸브 18개소 + LOTO 함 6개소 + 키포인트 26개')
    except Exception as _e2:
        ok(False, 'E-SUPERVISION: magok.js 데이터 파싱 실패 %s' % _e2)

    # SUVIOL E-SUPERVISION — 마곡 DP2(A)·마곡사업소 DP2파트(E) 3D 디지털 트윈 재매핑 (2026-12-30)
    #   E-ENGINE DP2 + IWAP 최신 스냅샷 기준: W1동·SLC동·폐수·WWT·가스저장소/LN2/스크러버·대기방지시설·UT
    _m3d_path = os.path.join(ROOT, 'suviol-e-engine/js/magok3d.js')
    ok('./js/magok3d.js' in _sup and os.path.exists(_m3d_path),
       'E-SUPERVISION 3D: magok3d.js 로드 연결')
    if os.path.exists(_m3d_path):
        _m3 = H('suviol-e-engine/js/magok3d.js')
        ok('SE.MagokFacilityView' in _m3 and 'SE.MagokFacilityView' in _supapp and 'facilityProfile' in _supapp
           and 'id="facPresets"' in _sup and 'renderFacPresets' in _supapp,
           'E-SUPERVISION 3D: 마곡사업소 DP2파트 마곡 3D 뷰 전환(facilityProfile) · 구역 프리셋 동적 연결')
        _need = ['W1동', 'SLC동', '폐수·WWT', '가스저장소', 'LN2', '스크러버', '대기방지시설', 'UT',
                 '키포인트', '인입', 'VMB', 'MCC Panel', '안전밸브', 'LOTO', '미점검',
                 'H₂SO₄', 'NaOH', 'FeCl₃', 'CaCl₂', '약품 순환형', '37', '74']
        _miss = [w for w in _need if w not in _m3]
        ok(not _miss,
           'E-SUPERVISION 3D: 구역/건물 구성 데이터 매핑 (W1·SLC·WWT·가스·LN2·스크러버·대기·UT · 약품 4기 · 안전밸브 · LOTO) %s' % _miss)
        ok(('SE.MAGOK' in _m3) and ('SE.DP2' in _m3) and ('tankPct' in _m3) and ('psvCount' in _m3)
           and ('lotoCount' in _m3) and ('안전밸브 18개소' in _m3) and ('LOTO 함 6개소' in _m3) and ('equip.base' in _m3),
           'E-SUPERVISION 3D: 최신 MAGOK/DP2(IWAP) 스냅샷 동적 참조 — 안전밸브 18 · LOTO 6 · 설비 37+74')
        ok(('Mini3D' in _m3) and ('webglcontextlost' in _m3) and ('simulateContextLoss' in _m3)
           and ('fallback' in _m3) and ('InstancedMesh' in _m3) and ('vertexColors' in _m3),
           'E-SUPERVISION 3D: Mini3D 규칙 — 자동 품질 하향 · webglcontextlost 2D 폴백 · 드로우콜 경량화(병합 메시·InstancedMesh)')
        ok('도식' in _m3 and 'L3' in _sup and 'data-testid="esup-3d-notice"' in _sup,
           'E-SUPERVISION 3D: 실측 아닌 도식 고지 문구 유지')

    # SUVIOL E-SUPERVISION — 대시보드 클릭 반응 (2026-12-30)
    #   KPI 카드 12종 → 해당 분야 탭/상세 모달 · 운영 현황(상태·사유·이상) → 상세 · HUD 칩 · 미니카드 · 시각화 · 비교표 현장 전환
    _supcss = H('suviol-e-engine/css/style.css')
    _supm3 = H('suviol-e-engine/js/magok3d.js') if os.path.exists(_m3d_path) else ''
    ok(('KPI_ACTIONS' in _supapp) and ('data-kpi-act' in _supapp) and ('kpiActAttrs' in _supapp)
       and ('activateKpi' in _supapp) and ("<button type=\"button\" class=\"kpi kpi-click" in _supapp),
       'E-SUPERVISION 대시보드: KPI 카드 12종을 버튼으로 렌더하고 클릭 시 해당 탭/상세(IRP 모달·미점검·키포인트 포커스)로 이동')
    ok(('openStatusModal' in _supapp) and ('openReasonModal' in _supapp) and ('openAnomalyModal' in _supapp)
       and ('data-reason-idx' in _supapp) and ('data-status-detail' in _supapp) and ('stat-reason' in _supapp),
       'E-SUPERVISION 대시보드: 사업장 운영 현황(상태 배지·판정 사유·최근 이상 징후) 클릭 → 상세 모달')
    ok(('data-hud-act' in _supapp) and ('onHudAct' in _supapp) and ('openHudSummaryModal' in _supapp)
       and ('openIwapModal' in _supapp) and ('openLegendModal' in _supapp) and ('.hud-chip.is-click' in _supcss),
       'E-SUPERVISION 대시보드: 3D HUD 칩(상태·출처·IWAP 스냅샷·안전밸브/LOTO/설비·상태 링) 클릭 → 상세 모달')
    ok(('markDomainClickables' in _supapp) and ('openMiniModal' in _supapp) and ("querySelectorAll('.mini')" in _supapp)
       and ('data-viz-detail' in _supapp) and ('openVizModal' in _supapp) and ('data-dash-info' in _supapp)
       and ('openSourceModal' in _supapp),
       'E-SUPERVISION 대시보드: 분야 탭 미니카드·시각화 게이지/막대·데이터 배지 클릭 → 항목/추이/출처 상세 모달')
    ok(('data-site-pick' in _supapp) and ('switchSite' in _supapp) and ('closeModalAndRun' in _supapp)
       and ('modalJump' in _supapp),
       'E-SUPERVISION 대시보드: 현장 비교표 행·막대 클릭 → 해당 현장 전환, 모달 이동 버튼 → 히스토리 정리 후 탭 이동')
    ok(('apply2DFocus' in _supm3) and ('paint2DFocus' in _supm3) and ('.m3z.is-focus' in _supcss)
       and ('2D 대체 화면에서는 자동 회전이 동작하지 않습니다' in _supapp),
       'E-SUPERVISION 대시보드: 2D 대체 화면에서도 프리셋/구역 클릭 → 구역 강조+인스펙터, 자동회전·초기화 토스트 반응')

    # 결과 출력
    print('PASS %d · FAIL %d · WARN %d' % (len(passes), len(fails), len(warns)))
    for w in warns: print('  WARN', w)
    for f in fails: print('  FAIL', f)
    if fails:
        print('\nQUALITY GATE: FAILED')
        return 1
    print('\nQUALITY GATE: PASSED')
    return 0

if __name__ == '__main__':
    sys.exit(main())
