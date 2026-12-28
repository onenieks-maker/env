# JuGu 업무 포털 (env)

수비올㈜ 환경·안전 실무용 포털 — https://onenieks-maker.github.io/env/

## 구성

| 경로 | 내용 |
| --- | --- |
| `/` | 업무 포털 대문 (원클릭 입장 · JUGU 실무 4종 · BRIEFING · SUVIOL 2종) |
| `iwap/` | IWAP — Intelligent Wastewater AI Prediction (방류수 TOC 예측 · 3D 트윈) |
| `irp/` | IRP — Intelligent Risk Platform (지능형 AI 위험성평가) |
| `eco-calc/` | ECO-CALC PRO — 환경엔지니어 실무 계산기 41종 |
| `eis/` | EIS — Environmental Intelligence System (법령·Q&A·입찰·뉴스) |
| `briefing/` | IWAP Zero-Cost 10장 공식 프레젠테이션 (Zero-Cost × EWMA·LLM·IWAP · 웹 슬라이드 + PPTX) |
| `briefing/e-engine-manual/` | SUVIOL E-ENGINE 사용설명서 3장 매뉴얼 — 개요·접속·권한·17모듈 · 업로드·3D·작업통제 5단계 · 아웃풋·연계 (웹 슬라이드 3장 + PPTX) |
| `briefing/iwap-manual/` | IWAP 사용설명서 3장 매뉴얼 — 개요·16탭 · 통합 업로드·3D·TOC 예측·IES 10종 · 보고서·주의·연계 (웹 슬라이드 3장 + PPTX) |
| `briefing/irp-manual/` | IRP 사용설명서 3장 매뉴얼 — 개요·21메뉴 · 평가 15단계·3D 히트맵·15대 안전교육 · 15종 문서·아웃풋 (웹 슬라이드 3장 + PPTX) |
| `briefing/e-engine-7p/` | SUVIOL E-ENGINE 7장 프레젠테이션 — 도입·활용·편의성·확장 연계 (웹 슬라이드 7장 + PPTX) |
| `briefing/scrubber-chemical/` | 스크러버 세정 약품 1장 요약 — 현장 실증 12% 차염 10통 · 약품별 동일 산화력 환산표 · 결론·운전 원칙 (웹 슬라이드 1장 + PPTX · 3D 시연 링크) |
| `briefing/scrubber/` | 스크러버 PP 폴링 세정 사양·약품 추천 3장 상세 검토 PPT (웹 슬라이드 3장 · 클릭 확대 · PPTX 다운로드) |
| `briefing/scrubber-demo/` | 3D 스크러버 폴링 세정 약품 선정 시연 (단일 HTML · Three.js 인라인 · 오프라인) |
| `briefing/risk-2027/` | 2027 위험성 정기평가 근무자 안전교육 10장 (법정 리스크 · IRP 13개 구역 2,663건 · 5원칙 · 웹 슬라이드 10장 + PPTX) |
| `e-engine/` | SUVIOL E-ENGINE — 마곡 DP2 토탈 엔진 (0001 잠금) |
| `suviol-ai-rules/` | SUVIOL AI RULES — 사내 규정 검색 시스템 (0001 잠금) |
| `suviol-e-engine/` | SUVIOL E-SUPERVISION — 전국 통합 관제 (0001 잠금) |
| `assets/`, `tools/` | 공통 에셋 · 정적 품질 게이트(`tools/ci/verify_site.py`) |

## 운영 규칙

- 업무용 수정은 이 저장소(`env`)에 반영합니다. 게임·음악(JG STUDIO · JG:BEAT)은 `JuGu` 저장소에 둡니다.
- `suviol-ai-rules/`, `suviol-e-engine/`은 `JuGu` 저장소와 동일하게 유지합니다 (0001 잠금 포함).
- push 시 GitHub Actions(`.github/workflows/ci.yml`)가 `tools/ci/verify_site.py`로 링크·JS 문법·회귀 마커를 검사합니다.
