# JuGu 업무 포털 — 시연용 (env)

환경안전 AI 실무 **시연용** 공개 포털 — https://onenieks-maker.github.io/env/

> **시연용 3종 · 비밀번호 없이 바로 열람**: `E-ENGINE` · `IWAP` · `IRP`
> 로그인(ADMIN / ADMIN1)이 필요한 전체본(`SUVIOL E-SUPERVISION` · `AI RULES` · `ECO-CALC` · `EIS` · `briefing/` 포함)은
> **`onenieks-maker/env7`** 저장소(https://onenieks-maker.github.io/env7/)에 그대로 보존되어 있습니다.

## 구성

| 경로 | 내용 |
| --- | --- |
| `/` | 시연용 대문 — `E-ENGINE · IWAP · IRP` 3개 카드, 로그인 없음 |
| `e-engine/` | E-ENGINE — 마곡 토탈 엔진 (0001 잠금 화면 제거 · 비번 없이 바로 열림 · 중립 브랜드) |
| `iwap/` | IWAP — 폐수처리장 AI 이상예지시스템 (딥 포레스트 & 틸 · 16:9 HMI · 3D 디지털 트윈 · TOC 예측) |
| `irp/` | IRP — 지능형 AI 위험성평가 |
| `assets/env-auth-guard.js` | 시연용 no-op 가드(오프라인·상대경로 참조 호환용, 차단 없음) |
| `tools/ci/verify_site.py` | 시연용 정적 품질 게이트 |

## 운영 규칙

- 이 저장소(`env`)는 **시연용 3종 전용**입니다. 다른 앱·브리핑 폴더는 추가하지 않습니다(전체본은 `env7`).
- `E-ENGINE · IWAP · IRP` 는 `env7` 과 같은 최신본을 유지합니다(공통 앱 수정 시 양쪽 동기화).
- push 시 GitHub Actions(`.github/workflows/ci.yml`)가 `tools/ci/verify_site.py`로 링크·JS 문법·시연용 마커를 검사합니다.
