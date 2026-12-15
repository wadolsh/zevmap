# ZEVMAP (`zevmap.com`) 서비스 기획 및 시스템 설계서

* **도메인:** `zevmap.com`
* **기반 플랫폼:** `ikumap.com` (폴리곤 영역 관리, 단위별 정밀 추적, 노코드 동적 폼 빌더, 실시간 클라우드 동기화 및 RBAC, 다국어 지원)
* **패밀리 서비스 연동:** `Templyze` (Excel/XLSX 템플릿 기반 리포트 자동화)
* **서비스 비전:** 일본 EV 오너 및 방일 외국인 EV 렌터카 이용자를 위한 **실시간 충전소 지도 · 충전기 하드웨어 궁합 DB · 개인 전비 노트 · 전력사 요금제 중개 통합 포털**

---

## 1. IKUMAP 핵심 기능의 ZEVMAP 적용 방안

한 장소(휴게소·쇼핑몰 등)에 출력·규격·제조사가 다른 여러 대의 충전기가 혼재된 일본 EV 충전 인프라를 관리하기 위해 IKUMAP의 기존 아키텍처를 다음과 같이 매핑합니다.

| IKUMAP 기존 기능 | ZEVMAP(일본 EV 맵) 적용 방안 | 기대 효과 |
| :--- | :--- | :--- |
| **단위별 정밀 추적**<br>(Unit-Level Tracking) | **충전소 핀 내부의 개별 충전기(기종별) 관리**<br>하나의 핀 안에 `급속 90kW 1기`, `급속 50kW 2기`, `보통 6kW 5기`를 개별 유닛으로 등록 | 충전기별 고장 여부, 최근 충전 성공 기록, 특이사항을 기기 단위로 정밀 추적 |
| **노코드 동적 폼 빌더**<br>(Dynamic Form Builder) | **일본 EV 규격 맞춤형 스키마 구성**<br>규격(CHAdeMO, J1772, NACS), 출력(kW), 인증 카드(eMP, ZESP3, ENEOS 등), 주차비, 지붕 유무 등을 필드로 설정 | 코드 수정 없이 신규 충전 사업자, 요금제, 전비 노트 태그 변화에 즉각 대응 |
| **폴리곤 영역 관리**<br>(Polygon Area) | **권역·고속도로 노선별 관리**<br>도도부현별 구역 및 주요 고속도로(도메이·신도메이 등) 구간별 충전 밀도·사각지대 시각화 | 지역별 커버리지 분석, 지역 커뮤니티 필터링 및 B2B 인프라 제안 근거 활용 |
| **실시간 클라우드 동기화 및 권한 관리 (RBAC)** | **크라우드소싱 기반 데이터 검수**<br>일반 유저(충전 인증·고장 제보), 신뢰 유저(정보 수정), 관리자(최종 승인)로 역할 분리 | 일본 전역 충전소의 최신 상태(고장·철거·신설)를 유저 참여로 상시 최신화 |
| **기본 다국어 지원**<br>(JP / KO / EN / CN) | **일본 내국인 + 방일 외국인 EV 렌터카 수요 흡수**<br>일본어 기본 UI에 한국어·영어·중국어 지원 | 일본 내 EV 오너뿐만 아니라 해외 관광객의 렌터카 충전 불편 해소 |

---

## 2. 핵심 모듈 및 부가 기능 설계

### 2.1. 일본 충전기 모델 DB & 차량별 궁합(Compatibility) 시스템
일본은 같은 정격 출력(kW) 표기라도 제조사와 형번에 따라 최대 전류(A), 15분 부스트 제한, 동시 충전 분배, 특정 차종과의 통신 에러 여부가 크게 다릅니다. 이를 데이터베이스화하여 단순 지도 앱과 차별화합니다.

* **충전기 모델 DB 핵심 스펙 항목:**
  * **기기 식별:** 제조사(신덴겐, 니치콘, 도코타카오카, ABB, 델타전자, 하세텍, PowerX 등), 모델명(형번), 외관 및 명판 사진
  * **전기적 한계:** 최대 전류(A) 및 지원 전압 범위(V) — *예: 350V대 차량이 90kW(200A) 기기 연결 시 실제 출력은 약 70kW로 제한됨을 자동 계산*
  * **프로토콜:** CHAdeMO 버전(`0.9.1` / `1.2` / `2.0`)에 따른 구형 기기·800V 고전압 차량 호환성 판별
  * **부스트 제한 패턴:** 최초 15분만 최대 출력 후 200A 또는 절반 이하로 강제 저하되는 타이머 특성
  * **출력 분배(Power Sharing):** 2구 이상 기기에서 동시 충전 시 고정 반감 여부 또는 동적(Dynamic) 분배 여부
  * **특수 구조:** 축전지 내장형(PowerX 등) 연속 사용 시 출력 저하 특성, 케이블 무게·수냉 여부
* **차량 × 충전기 궁합 기능:**
  * **내 차 기준 '실제 예상 최대 출력' 표시:** 유저가 등록한 차량의 시스템 전압과 최대 입력(kW)을 대입해 지도 핀마다 명목 출력이 아닌 **실제 기대 출력(kW)과 80% 도달 시간** 표시
  * **차종 × 기기 트러블(相性) 매트릭스:** 특정 수입차·신형 EV와 특정 충전기 형번 간의 통신 에러율, 충전 중단, 커넥터 락 이슈 및 실측 성공률(%) 제공

### 2.2. 개인용 '전비 노트(My Note)' 및 데이터 선순환 (Flywheel)
유저가 충전할 때마다 앱을 열게 만드는 핵심 리텐션 기능이며, 개인 기록이 공용 지도 데이터와 수익화로 직결되도록 설계합니다.

* **주요 기능:**
  * **원탭 충전 기록:** 지도에서 충전소·유닛 선택 시 기종·출력·요금 단가가 자동 입력되며, 유저는 SoC(%), 충전량(kWh), 시간(분), 주행거리(ODO)만 기록
  * **충전 카드 무료 분수 트래커:** ZESP3 등 월정액 플랜의 이번 달 잔여 무료 급속충전 분수 및 이월 잔여량 자동 차감
  * **자택 vs 외부 비용 통합 분석:** 자택(보통)과 외부(급속·보통) 충전 비중, 월별 실전비(km/kWh), 1km당 주행 단가(엔/km), 동급 가솔린차 대비 절감액 시각화
  * **계절 전비 & 배터리 상태(SoH) 추정:** 외기 온도, 냉난방, 타이어 태그 기록 및 `충전량(kWh) ÷ 상승 SoC(%)` 누적 데이터를 통한 실질 배터리 가용 용량 변화 추이 제공
  * **SNS 공유용 리포트 카드:** 월간 전비 요약 및 장거리 주행 로그를 X(트위터)·커뮤니티 공유용 이미지 카드로 원클릭 생성
  * **경비 정산·확정신고용 엑셀 출력 (Templyze 연동):** 개인사업자 및 법인 EV 운전자를 위해 업무용 주행·충전 내역을 세무 신고(確定申告) 및 경비 정산(経費精算)용 Excel/XLSX 양식으로 자동 생성
* **데이터 선순환 구조:**
  * 유저가 전비 노트에 외부 충전 기록을 저장할 때 `[충전소 실측 데이터 익명 공유]`를 활성화하면 별도 리뷰 작성 없이도 차종별 실측 출력과 성공률이 지도·충전기 DB에 자동 누적됩니다.

### 2.3. 전비·충전비 계산기 & 전력판매 회사 중개 (핵심 수익 모델)
일본 전력 소매 자유화 시장과 EV 오너의 높은 전력 소비량을 결합한 고단가 수익화 퍼널입니다.

* **전비·충전비 계산기:**
  * 일본 특유의 **분당 과금(e-Mobility Power 등)**과 자택 전기요금(권역별 기본요금 + 단계별 단가 + 연료비조정액 + 재에네부과금)을 반영해 가솔린차 대비 연간 유지비 절감액 산출
* **전력사 중개 전환 퍼널 (Funnel):**
  1. **데이터 파악:** 전비 계산기 시뮬레이션 또는 **전비 노트에 누적된 2~3개월치 실제 자택 충전량(kWh)과 주 충전 시간대** 분석
  2. **맞춤형 플랜 매칭:**
     * *심야 집중 할인형:* ENEOSでんき(EV夜とくプラン), 도큐でんき(EV応援プラン) 등
     * *주·야간 복합 & 친환경형:* Octopus Energy(EVオクトパス — 영어 지원으로 외국인 오너 소구력 높음)
     * *시장연동(JEPX)형:* Looopでんき(スマートタイムONE — 태양광·타이머 충전 최적화)
     * *EV 보유 할인형:* 닛산でんき 등
  3. **절감액 제시 및 전환:** *"지난 3개월 자택 충전 기록 기준, OOO 전력 전환 시 연간 28,000엔 절감"* 리포트와 함께 제휴 링크로 원클릭 전환 유도
* **B2B 확장 모델:** IKUMAP 폴리곤 분석으로 파악한 충전 사각지대(호텔, 료칸, 골프장, 상업시설)를 대상으로 `[충전기 설치 + 보조금 신청 + 시설 전체 법인 전력 계약 전환]` 패키지 리드 중개

### 2.4. 일본 EV 차량 DB 및 커뮤니티
* **EV 차량 DB:** 경형 EV(닛산 사쿠라, 미쓰비시 eK크로스 EV), 닛산 리프/아리야, 토요타 bZ4X, 테슬라 모델 3/Y, BYD(ATTO 3, 돌핀, 씰), 현대 아이오닉 5 등 일본 시판 전 차종의 배터리 용량, WLTC 전비, 최대 입력 출력, V2H 지원 여부, 오너 평균 실전비 제공
* **커뮤니티 게시판:** 차종별 오너 라운지, 충전소 현장 속보(대기 줄·고장·진입로 팁), CEV 및 지자체별 보조금 잔액·신청 기간 안내, 공지사항 및 Q&A

---

## 3. 전체 메뉴 구조 (Information Architecture)

```text
zevmap.com
├── 1. 충전소 맵 (EV Map) [IKUMAP 코어 엔진]
│   ├── 실시간 충전소 지도 (규격, 정격 출력, 내 차 기준 실측 기대 출력, 주차비·지붕 필터)
│   ├── 충전소 상세 드로어 (개별 충전기 유닛 상태, 기종 스펙, 최근 성공률·실측 로그)
│   ├── 권역·노선별 분석 뷰 (도도부현 및 고속도로 SA/PA 폴리곤 커버리지)
│   └── 현장 제보 및 명판 등록 (신규 충전소, 고장 제보, 명판 스티커 업로드)
│
├── 2. 충전기 & 차량 DB (Specs & Compatibility)
│   ├── 일본 충전기 모델 도감 (제조사별 최대 전류, 15분 부스트 제한, 분배 방식, 트러블)
│   ├── 일본 시판 EV 차량 DB (배터리, 최대 입력 kW, V2H, 오너 실전비 벤치마크)
│   └── 차종 × 충전기 궁합(相性) 계산기 (실제 예상 출력, 80% 도달 시간, 통신 에러 이력)
│
├── 3. 전비 & 전력 플랜 (Tools & Energy)
│   ├── 전비·충전비 계산기 (분당 과금 vs kWh 과금, 가솔린차 대비 연간 절감액)
│   ├── EV 특화 전력사 비교·중개 (권역·충전 시간대별 신전력 플랜 추천 및 제휴 전환)
│   └── CEV·지자체 보조금 가이드 (국가 및 도도부현별 보조금 잔액·조건 안내)
│
├── 4. 커뮤니티 (Community)
│   ├── 차종별 오너 라운지 (실전비 인증, 계절별 주행 후기, 정비·리콜)
│   ├── 충전소 현장 속보 (휴게소 대기 줄, 고장·복구 공유, 진입로 팁)
│   └── 공지사항 및 Q&A
│
└── 5. 마이 개러지 & 전비 노트 (My Garage)
    ├── 내 차 & 충전 카드 관리 (보유 차량 설정, ZESP3 등 월정액 무료·이월 분수 트래커)
    ├── 전비 노트 (원탭 충전 기록, 자택/외부 비용 대시보드, 계절·SoH 추이, SNS 카드)
    └── 경비 정산·확정신고 리포트 출력 (Templyze 연동 Excel/XLSX 자동 생성)
```

---

## 4. 핵심 데이터베이스 설계 (ERD & 테이블 명세)

### 4.1. 엔티티 관계 구조 (ERD 개요)

```text
[polygon_zones] 1 ──< N [charging_stations] 1 ──< N [charger_units] N >── 1 [charger_models]
                                 │                         │                        │
                                 │                         │                        │
                                 ▼                         ▼                        ▼
[users] 1 ──< N [user_vehicles] ──< N [charging_logs] ──(telemetry)──> [compatibility_matrix]
   │                   │                    │                                       ▲
   │                   │                    └───────> [Templyze XLSX Export]        │
   ├──< N [user_charge_cards]                                                       │
   ├──< N [community_posts]                                       [ev_models] 1 ────┘
   └──< N [brokerage_leads] N >── 1 [electricity_plans]
```

### 4.2. 도메인별 테이블 상세 명세

#### A. 충전소 맵 & 충전기 모델 DB (IKUMAP 코어 + 하드웨어 마스터)

| 테이블명 | 주요 컬럼 (PK / FK / 핵심 속성) | 설명 및 설계 의도 |
| :--- | :--- | :--- |
| **`polygon_zones`** | `zone_id` (PK), `parent_zone_id` (FK), `zone_type` (`prefecture` / `highway`), `geojson_boundary`, `utility_region` | IKUMAP 폴리곤 영역 관리. 도도부현 및 고속도로 노선별 구역·전력 권역 매핑 |
| **`charging_stations`** | `station_id` (PK), `zone_id` (FK), `name_ja`, `name_en`, `lat`, `lng`, `facility_type` (`SA_PA` / `mall` / `dealer`), `parking_fee_info`, `has_roof`, `custom_fields_json` | 충전소 장소 핀. 동적 폼 빌더로 추가되는 시설 특이사항은 `custom_fields_json`에 유연하게 저장 |
| **`charger_models`** | `model_id` (PK), `manufacturer`, `model_code`, `rated_kw`, `max_current_a`, `voltage_range`, `chademo_ver`, `boost_limit_min`, `derated_current_a`, `power_sharing_type`, `has_battery_buffer`, `known_issues_json` | **충전기 하드웨어 마스터 DB.** 15분 부스트 제한 시간, 제한 후 저하 전류(A), 동시 충전 분배 방식 등 핵심 특성 관리 |
| **`charger_units`** | `unit_id` (PK), `station_id` (FK), `model_id` (FK), `connector_type` (`CHAdeMO` / `J1772` / `NACS`), `auth_networks_json`, `status` (`active` / `broken` / `maintenance`), `last_verified_at` | **IKUMAP 단위별 정밀 추적 유닛.** 한 충전소 핀 내부의 개별 충전기 기기별 상태 및 인증 카드(eMP, ZESP3, ENEOS 등) 관리 |

#### B. EV 차량 DB & 차종별 궁합 매트릭스

| 테이블명 | 주요 컬럼 (PK / FK / 핵심 속성) | 설명 및 설계 의도 |
| :--- | :--- | :--- |
| **`ev_models`** | `ev_model_id` (PK), `maker`, `model_name`, `grade_year`, `battery_kwh`, `system_voltage`, `max_chademo_kw`, `max_ac_kw`, `wltc_efficiency_km_kwh`, `v2h_supported` | 일본 시판 EV 스펙 DB. 350V/400V/800V 시스템 전압 정보로 충전기 최대 전류(A) 기반 실제 기대 kW 역산 |
| **`compatibility_matrix`** | `matrix_id` (PK), `ev_model_id` (FK), `model_id` (FK), `expected_peak_kw`, `avg_measured_kw`, `success_rate_pct`, `sample_count`, `issue_summary` | **차종 × 충전기 모델 궁합 집계 테이블.** 유저 실측 로그가 쌓일수록 실제 출력과 통신 에러율을 자동 갱신 |

#### C. 사용자, 마이 개러지 & 전비 노트

| 테이블명 | 주요 컬럼 (PK / FK / 핵심 속성) | 설명 및 설계 의도 |
| :--- | :--- | :--- |
| **`users`** | `user_id` (PK), `email`, `nickname`, `role` (`user` / `trusted` / `admin`), `lang` (`ja` / `ko` / `en` / `zh`), `prefecture_code`, `utility_region` | IKUMAP 다국어 및 크라우드소싱 검수용 역할 기반 권한(RBAC) 체계 연동 |
| **`user_vehicles`** | `user_vehicle_id` (PK), `user_id` (FK), `ev_model_id` (FK), `nickname`, `current_odometer_km`, `home_electricity_plan_id` (FK), `is_primary` | 유저 보유 차량. 등록 시 지도에서 내 차 맞춤 출력 필터 자동 활성화 |
| **`user_charge_cards`** | `card_id` (PK), `user_id` (FK), `card_provider` (`ZESP3` / `eMP` / `Tesla`), `plan_name`, `monthly_free_min`, `remaining_min`, `rollover_min`, `billing_cycle_day` | 일본 분당 과금제 특화 무료 충전 분수 및 이월 잔여량 트래커 |
| **`charging_logs`** | `log_id` (PK), `user_id` (FK), `user_vehicle_id` (FK), `station_id` (FK, Nullable), `unit_id` (FK, Nullable), `location_type` (`home` / `public_fast` / `public_normal`), `soc_start`, `soc_end`, `charged_kwh`, `duration_min`, `cost_jpy`, `actual_peak_kw`, `ambient_temp_c`, `weather_tags_json`, `is_success`, `error_code`, `is_shared_telemetry`, `created_at` | **전비 노트 핵심 테이블.** 자택 충전(`station_id = NULL`)과 외부 충전을 통합 기록하며, `is_shared_telemetry` 동의 시 지도·궁합 DB에 익명 실측치 공급 |

#### D. 전력사 중개 & 커뮤니티

| 테이블명 | 주요 컬럼 (PK / FK / 핵심 속성) | 설명 및 설계 의도 |
| :--- | :--- | :--- |
| **`electricity_plans`** | `plan_id` (PK), `provider_name`, `plan_name`, `target_regions_json`, `plan_type` (`night_discount` / `day_night` / `market_linked`), `rate_schedule_json`, `ev_charger_perk`, `affiliate_url`, `is_active` | 신전력 EV 특화 요금제 마스터. 시간대별 단가 JSON을 이용해 전비 계산기·전비 노트에서 연간 절감액 자동 시뮬레이션 |
| **`brokerage_leads`** | `lead_id` (PK), `user_id` (FK), `plan_id` (FK), `source_trigger` (`calculator` / `my_note` / `b2b`), `estimated_annual_saving_jpy`, `status` (`clicked` / `applied` / `approved`), `created_at` | 전력사 제휴 전환 및 리드 트래킹. 전환 유입 경로별 성과 측정 |
| **`community_posts`** | `post_id` (PK), `user_id` (FK), `board_type` (`notice` / `qna` / `vehicle_lounge` / `station_report`), `ev_model_id` (FK, Nullable), `station_id` (FK, Nullable), `title`, `content`, `attachments_json`, `created_at` | IKUMAP 기존 게시판(Notices, Q&A, Community)을 차종별·충전소별 태그 구조로 확장 |

---

## 5. 단계별 구축 로드맵 및 수익화 실행 전략

### 1단계: MVP 구축 (지도 코어 + 검색 유입 툴)
* `ikumap.com` 코어 엔진을 `zevmap.com`에 연동하고 도쿄·가나가와 등 수도권 주요 충전소 및 대표 급속충전기 모델 시드 데이터(신덴겐·니치콘·도코타카오카 등) 구축
* SEO 유입 확보를 위한 **전비·충전비 계산기** 우선 오픈 (초기 수익화는 일본 대형 ASP 어필리에이트 제휴 링크로 즉시 시작, 경품표시법상 `PR` 표기 준수)

### 2단계: 차량 DB, 전비 노트 & 크라우드소싱 활성화
* 일본 시판 EV 차량 DB 오픈 및 **차종 × 충전기 궁합(실제 예상 출력·트러블) 매트릭스** 가동
* **전비 노트(충전·주행 기록장)** 출시로 유저 리텐션 확보 및 `is_shared_telemetry`를 통한 충전소 실측 데이터 자동 수집 파이프라인 가동
* `Templyze` 연동을 통한 **확정신고·경비 정산서 Excel 자동 생성** 기능 오픈 (구독/유료 부가 기능)

### 3단계: 커뮤니티 확장 & 전력사 직접 중개 고도화
* 차종별 오너 라운지 및 CEV·지자체 보조금 가이드 활성화
* 누적된 유저 트래픽과 자택 충전 데이터(kWh)를 바탕으로 신전력 회사와 **직접 매개·대리점 계약** 체결 (고단가 CPA 또는 스톡형 수수료 모델 전환)
* 폴리곤 영역 데이터 기반 숙박·상업시설 대상 **B2B 충전기 + 법인 전력 패키지** 중개 확장