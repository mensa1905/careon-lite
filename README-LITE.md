# 케어온 실무 간략판 (careon-lite)

2026-12-31 실서버 오픈에 맞춰 **당장 실무에 쓰는 핵심 기록만** 먼저 올린 판입니다.
평가 서류(77종)·공단 평가자 열람 모드·조리실(4)·본인부담금(6)·기초설정(7)·직원급여(8)·본사(#hq)는 이 판에서 보이지 않습니다.

- 라이브: https://mensa1905.github.io/careon-lite/
- 본진: https://mensa1905.github.io/careon/ (저장소 `mensa1905/careon`)
- 코드·데이터 구조는 본진과 **100% 같습니다**. `origin` = 이 저장소, `upstream` = 본진 `careon`.

## 열어 둔 메뉴 (`src/config/appMode.ts`)

| 대분류 | 화면 |
|---|---|
| 홈 | 일일 현황판 |
| 1 수급자 | 1-1 어르신 개인 편철(정보관리) + 1-1-1~1-1-6 + 기본정보, 1-2 대기, 1-3 입·퇴소 |
| 2 요양급여 기록 | 2-1~2-8 (요양급여 제공기록·식이·구강·배설·목욕·체위·야간순찰·하루 마감) |
| 3 간호급여 기록 | 3-1~3-9 (간호일지·투약·의료서비스·욕창·도뇨·감염병·의료서류·간호통합사정) |
| 5 직원/근무 | 5-1 직원 정보관리(가입·계정·전자서명) · 5-2 근무일정표 · 5-3 출퇴근 · 5-4 권한 설정 · 5-5 자가 문진 |
| (숨은 화면) | 10-12 전자서명·보호자 서명 |

## 메뉴를 켜고 끄는 법

`src/config/appMode.ts` 의 세 목록만 고친다. 본진(full)에서는 이 파일이 아무 일도 하지 않는다.

- `LITE_ENABLED_GROUPS` — 좌측 대분류('1'·'2'·'3'·'5')
- `LITE_ENABLED_MENUS` — 화면 키(예: `'binder'`, `'care'`, `'nurse-med'`). 메뉴에 안 보이는 하위 화면도 넣어야 그 버튼이 열린다.
- `LITE_ENABLED_FEATURES` — 기능 스위치(`'evalPrep'`을 넣으면 평가 서류가 켜진다)

## 빌드

```bash
npm ci                 # 처음 한 번
npm run build -- --mode lite   # .env.lite 를 읽어 base=/careon-lite/, docs/ 로 빌드
```

`--mode lite` 를 빠뜨리면 본진과 같은 `/careon/` 주소로 빌드되어 이 저장소 페이지가 깨진다.

## 본진 수정사항 가져오기

```bash
git fetch upstream
git merge upstream/main        # 충돌은 대부분 docs/ 빌드 산출물뿐이다
npm run build -- --mode lite   # docs/ 를 간략판 기준으로 다시 만든다
git add -A && git commit -m "본진 반영" && git push origin main
```

코드에서 부딪히는 충돌은 `src/config/appMode.ts`(이 저장소에만 있는 파일)와 `.env.lite` 뿐이고, 둘 다 본진에 없는 파일이라 실제로는 거의 나지 않는다.
