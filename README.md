# ZEVMAP (`zevmap.com`)

일본 EV 오너 및 방일 외국인 EV 렌터카 이용자를 위한 **실시간 충전소 지도 · 충전기 하드웨어 궁합 DB · 개인 전비 노트 · EV 전력 플랜 비교 중개 통합 포털**.

## 아키텍처 및 기술 스택

- **Backend (`packages/server`)**: Node.js + **VADI Server Framework** (`@vadi/core`, `@vadi/aop`, `@vadi/mongodb`, `@vadi/swagger`, `@vadi/exception`)
  - **물리 공식 실출력 엔진** (`src/common/real-output.engine.ts`): 차량 공칭전압·차재 400V 승압기·CHAdeMO 어댑터 × 포트 전압/전류/15분 부스트/파워 셰어링 × eMP 공식 호환성 매트릭스 결합 계산 + 2026년 12월 eMP 프리미엄/라이트 실질 엔/kWh 단가 시산
  - **3계층 충전소 모델 & IKUMAP 코어**: `charging_stations` → `station_chargers` → `charger_ports` + `polygon_zones` (도도부현·고속도로 노선 밀도) + 노코드 동적 폼 빌더 + RBAC 3단계 (`user` / `trusted` / `admin`)
  - **일본 8개 제조사 32종+ 급속충전기 마스터 & 13종 EV 시드** (`scripts/seed.mjs`) + **PostgreSQL 16 + PostGIS DDL** (`sql/001_init_zevmap_mvp.sql`)
- **Frontend (`packages/frontend`)**: **Compomint** + Tailwind CSS + Leaflet + Vite
  - 4개국어 다국어 지원: 일본어(`ja`) · 한국어(`ko`) · 영어(`en`) · 중국어(`zh`)
  - 5대 핵심 모듈 + 운영 콘솔: 실시간 충전소 맵(`/map`), 충전기 도감·EV DB·궁합 히트맵(`/specs`), 전비·충전비 계산기·EV 신전력 비교(PR)·CEV 보조금(`/energy`), 커뮤니티(`/community`), 마이 개러지·전비 노트·충전카드 분수 트래커·SNS 카드·Templyze CSV(`/garage`), 크라우드소싱 검수 콘솔(`/admin`)

## 빠른 시작

```bash
# 1. 의존성 설치
npm install

# 2. 서버 환경변수 설정
cp packages/server/.env.example packages/server/.env

# 3. MongoDB 인덱스 초기화 및 일본 EV 시드 적재
npm run init:db
npm run seed:db

# 4. 서버 + 프론트엔드 빌드
npm run build

# 5. 개발 서버 실행
npm run dev:server    # http://localhost:3200 (Swagger: /api-docs)
npm run dev:frontend  # http://localhost:5175
```

## 로컬 데모 계정 (`npm run seed:db` 실행 후)

- **Trusted EV Owner**: `owner@zevmap.com` / `zevmap1234!`
- **Admin**: `admin@zevmap.com` / `admin1234!`
