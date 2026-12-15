import type {
  ChargerModel,
  ChargerPort,
  EvModel,
  RoadCategoryType,
  StationChargerUnit,
  VehicleChargerCompatibility,
} from './models.js';

export interface RealChargeEstimateResult {
  compatibleFlag: boolean;
  compatStatus: string;
  chargingMode: string;
  expectedPeakKw: number;
  expectedPostKw: number;
  energy20To80Kwh: number;
  estMinutes20To80: number | null;
  warningMessageKo: string | null;
  est30MinEnergyKwh: number;
  estCost30MinEmpPremiumJpy: number;
  estCost30MinEmpLightJpy: number;
  effectiveYenPerKwhPremium: number | null;
  effectiveYenPerKwhLight: number | null;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * ZEVMAP Phase 1 MVP 물리 공식 실출력 계산 엔진
 * (PostgreSQL fn_estimate_real_charge_output 와 100% 동일한 수학 모델)
 *
 * 차량(전압/승압기/어댑터) x 포트(전압/전류/부스트/동시사용) x 호환성 매트릭스를 결합하여
 * 기대 피크 출력(kW), 부스트 종료 후 출력(kW), 20%->80% 예상 소요 시간 및
 * 일본 분당 과금(2026년 12월 eMP 프리미엄/라이트) 기준 실질 엔/kWh 단가를 산출한다.
 */
export function estimateRealChargeOutput(params: {
  ev: EvModel;
  chargerModel: ChargerModel;
  unit?: Partial<StationChargerUnit> | null;
  port?: Partial<ChargerPort> | null;
  compat?: VehicleChargerCompatibility | null;
  simultaneousCars?: number;
  taperFactor?: number;
  roadCategory?: RoadCategoryType;
}): RealChargeEstimateResult {
  const {
    ev,
    chargerModel,
    unit,
    port,
    compat,
    simultaneousCars = 1,
    taperFactor = 0.85,
    roadCategory = 'GENERAL_ROAD',
  } = params;

  const energy20To80 = round1(ev.batteryGrossKwh * ev.batteryUsableRatio * 0.6);

  // 1. 호환성 오류 선제 체크
  if (compat && (compat.compatibilityStatus === 'KNOWN_ERROR' || compat.compatibilityStatus === 'INCOMPATIBLE')) {
    return {
      compatibleFlag: false,
      compatStatus: compat.compatibilityStatus,
      chargingMode: 'blocked_by_compatibility',
      expectedPeakKw: 0,
      expectedPostKw: 0,
      energy20To80Kwh: energy20To80,
      estMinutes20To80: null,
      warningMessageKo: compat.resolutionNoteKo,
      est30MinEnergyKwh: 0,
      estCost30MinEmpPremiumJpy: 0,
      estCost30MinEmpLightJpy: 0,
      effectiveYenPerKwhPremium: null,
      effectiveYenPerKwhLight: null,
    };
  }

  // 포트 대표 커넥터 결정 (미지정 시 충전기 모델의 첫 번째 커넥터, 차량 매칭 우선)
  const portConnector =
    port?.connectorType ||
    (chargerModel.connectorStandards.includes(ev.dcConnectorStandard)
      ? ev.dcConnectorStandard
      : chargerModel.connectorStandards[0]);

  let evKwCap = ev.maxDcChargeKw;
  let evACap = 9999.0;
  let warn: string | null = null;

  // 2. 커넥터 매칭 및 어댑터 체크 (NACS 차량이 CHAdeMO 이용 시 어댑터 스펙 적용)
  if (ev.dcConnectorStandard === portConnector) {
    evKwCap = ev.maxDcChargeKw;
  } else if (ev.dcConnectorStandard === 'NACS' && portConnector === 'CHADEMO' && ev.chademoAdapterMaxKw != null) {
    evKwCap = Math.min(ev.maxDcChargeKw, ev.chademoAdapterMaxKw);
    evACap = ev.chademoAdapterMaxA ?? 125.0;
    warn = 'CHAdeMOアダプター出力制限適用';
  } else {
    return {
      compatibleFlag: false,
      compatStatus: 'CONNECTOR_MISMATCH',
      chargingMode: 'incompatible_connector',
      expectedPeakKw: 0,
      expectedPostKw: 0,
      energy20To80Kwh: energy20To80,
      estMinutes20To80: null,
      warningMessageKo: 'コネクタ規格不一致（アダプター非対応）',
      est30MinEnergyKwh: 0,
      estCost30MinEmpPremiumJpy: 0,
      estCost30MinEmpLightJpy: 0,
      effectiveYenPerKwhPremium: null,
      effectiveYenPerKwhLight: null,
    };
  }

  // 비대칭 듀얼포트 (예: ABB Terra 184 JN) 프로파일 자동 해석
  const asymmetric = chargerModel.boostProfileJson?.per_connector_asymmetric
    ? chargerModel.boostProfileJson[portConnector]
    : null;

  // 3. 포트 및 본체 오버라이드 기준 유효 전압·전류·출력 결정
  const chVMin = port?.portVoltageMinV ?? asymmetric?.v_min ?? chargerModel.outputVoltageMinV ?? 150;
  const chVMax =
    unit?.overrideVoltageMaxV ?? port?.portVoltageMaxV ?? asymmetric?.v_max ?? chargerModel.outputVoltageMaxV ?? 450;

  const basePortMaxKw = port?.portMaxKw ?? asymmetric?.max_kw ?? chargerModel.maxSinglePortKw;
  let chPeakKw = Math.min(basePortMaxKw, unit?.overrideMaxKw ?? basePortMaxKw);
  let chContKw = Math.min(
    chPeakKw,
    port?.portContinuousKw ?? asymmetric?.cont_kw ?? chargerModel.continuousSinglePortKw ?? chPeakKw,
  );

  const chPeakA = port?.portMaxCurrentA ?? asymmetric?.boost_a ?? chargerModel.maxBoostCurrentA ?? 9999.0;
  const chContA = port?.portContinuousCurrentA ?? asymmetric?.cont_a ?? chargerModel.continuousCurrentA ?? chPeakA;
  const boostMin =
    port?.portBoostDurationMin ??
    (asymmetric ? asymmetric.boost_duration_min : chargerModel.boostDurationMin);

  // 동시 충전 대수 반영 (멀티 포트 파워 셰어링 보수적 근사)
  if (simultaneousCars > 1 && chargerModel.portCount > 1) {
    const shareLimit = chargerModel.totalSystemPowerKw / simultaneousCars;
    if (chargerModel.simultaneousPerPortKw != null) {
      chPeakKw = Math.min(chPeakKw, chargerModel.simultaneousPerPortKw, shareLimit);
      chContKw = Math.min(chContKw, chargerModel.simultaneousPerPortKw, shareLimit);
    } else {
      chPeakKw = Math.min(chPeakKw, shareLimit);
      chContKw = Math.min(chContKw, shareLimit);
    }
  }

  // 4. 차량 전압 vs 충전기 출력 전압 범위 매칭 (800V 직결 vs 차재 400V 승압기)
  let effV: number;
  let mode: string;

  if (ev.batteryNominalVoltageV >= chVMin && ev.batteryNominalVoltageV <= chVMax) {
    effV = ev.batteryNominalVoltageV;
    mode = 'native_direct';
  } else if (
    ev.hasOnboard400vBooster &&
    ev.boosterInputVoltageV != null &&
    ev.boosterInputVoltageV >= chVMin &&
    ev.boosterInputVoltageV <= chVMax
  ) {
    effV = ev.boosterInputVoltageV;
    if (ev.boosterMaxKw != null) evKwCap = Math.min(evKwCap, ev.boosterMaxKw);
    if (ev.boosterMaxCurrentA != null) evACap = Math.min(evACap, ev.boosterMaxCurrentA);
    mode = 'onboard_400v_boost';
    warn = warn ? `${warn} / 車載400V昇圧器経由のため出力制限` : '車載400V昇圧器経由のため出力制限';
  } else {
    return {
      compatibleFlag: false,
      compatStatus: 'VOLTAGE_INCOMPATIBLE',
      chargingMode: 'voltage_out_of_range',
      expectedPeakKw: 0,
      expectedPostKw: 0,
      energy20To80Kwh: energy20To80,
      estMinutes20To80: null,
      warningMessageKo: '車両バッテリー電圧が充電器の対応範囲を超えています。',
      est30MinEnergyKwh: 0,
      estCost30MinEmpPremiumJpy: 0,
      estCost30MinEmpLightJpy: 0,
      effectiveYenPerKwhPremium: null,
      effectiveYenPerKwhLight: null,
    };
  }

  // 5. 호환성 제한치(출력/전류 캡) 반영
  if (compat) {
    if (compat.maxEffectiveKwCap != null) {
      evKwCap = Math.min(evKwCap, compat.maxEffectiveKwCap);
    }
    if (compat.maxEffectiveCurrentCapA != null) {
      evACap = Math.min(evACap, compat.maxEffectiveCurrentCapA);
    }
    if (compat.compatibilityStatus === 'LIMITED_OUTPUT' || compat.compatibilityStatus === 'RESOLVED_BY_SW_UPDATE') {
      warn = warn ? `${warn} / ${compat.resolutionNoteKo}` : compat.resolutionNoteKo;
    }
  }

  // 6. 피크 출력 및 부스트 종료 후 출력 산출: min(EV상한, 충전기상한, V * I / 1000)
  const peakKw = Math.min(evKwCap, chPeakKw, (effV * Math.min(chPeakA, evACap)) / 1000.0);
  const postKw = Math.min(evKwCap, chContKw, (effV * Math.min(chContA, evACap)) / 1000.0);

  // 7. 20% -> 80% 충전량 및 부스트 타이머 반영 예상 소요 시간 계산
  const effPeak = Math.max(peakKw * taperFactor, 0.1);
  const effPost = Math.max(postKw * taperFactor, 0.1);

  let estMin: number;
  if (!boostMin || boostMin <= 0 || Math.abs(effPeak - effPost) < 0.1) {
    estMin = (energy20To80 / effPeak) * 60.0;
  } else {
    const boostKwh = effPeak * (boostMin / 60.0);
    if (energy20To80 <= boostKwh) {
      estMin = (energy20To80 / effPeak) * 60.0;
    } else {
      estMin = boostMin + ((energy20To80 - boostKwh) / effPost) * 60.0;
    }
  }

  // 8. 30분 충전 시 예상 수전량(kWh) 및 eMP 분당 과금 실질 단가 계산
  let energy30Min: number;
  if (!boostMin || boostMin <= 0 || boostMin >= 30 || Math.abs(effPeak - effPost) < 0.1) {
    energy30Min = effPeak * 0.5;
  } else {
    energy30Min = effPeak * (boostMin / 60.0) + effPost * ((30 - boostMin) / 60.0);
  }
  const maxReceivable = ev.batteryGrossKwh * ev.batteryUsableRatio * 0.85;
  energy30Min = Math.min(energy30Min, maxReceivable);

  const isHighway = roadCategory === 'HIGHWAY_SAPA';
  const ratedKw = chargerModel.maxSinglePortKw;
  let lightYenPerMin: number;
  if (ratedKw <= 50) {
    lightYenPerMin = isHighway ? 46.2 : 33.0;
  } else if (ratedKw <= 100) {
    lightYenPerMin = isHighway ? 59.4 : 46.2;
  } else {
    lightYenPerMin = isHighway ? 72.6 : 59.4;
  }

  const cost30Premium = Math.round(27.5 * 30); // 825 JPY
  const cost30Light = Math.round(lightYenPerMin * 30);

  return {
    compatibleFlag: true,
    compatStatus: compat?.compatibilityStatus || 'COMPATIBLE',
    chargingMode: mode,
    expectedPeakKw: round1(peakKw),
    expectedPostKw: round1(postKw),
    energy20To80Kwh: energy20To80,
    estMinutes20To80: round1(estMin),
    warningMessageKo: warn,
    est30MinEnergyKwh: round1(energy30Min),
    estCost30MinEmpPremiumJpy: cost30Premium,
    estCost30MinEmpLightJpy: cost30Light,
    effectiveYenPerKwhPremium: energy30Min > 0.1 ? round1(cost30Premium / energy30Min) : null,
    effectiveYenPerKwhLight: energy30Min > 0.1 ? round1(cost30Light / energy30Min) : null,
  };
}
