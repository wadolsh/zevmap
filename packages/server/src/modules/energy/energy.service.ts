import { Injectable, BadRequestError } from '@vadi/core';
import { MongoService } from '@vadi/mongodb';
import { ObjectId } from 'mongodb';
import type { AuthUser } from '../../common/decorators.js';
import type {
  BrokerageLead,
  ElectricityPlan,
  EvModel,
  SubsidyProgram,
  UtilityRegion,
} from '../../common/models.js';

@Injectable()
export class EnergyService {
  constructor(private readonly mongo: MongoService) {}

  async simulateCostAndPlans(input: {
    vehicleCode?: string;
    monthlyKm?: number;
    homeChargeRatioPct?: number; // 0~100
    nightChargeRatioPct?: number; // 0~100 (자택 충전 중 심야 비중)
    utilityRegion?: UtilityRegion;
    publicPlan?: 'emp_premium' | 'emp_light_general' | 'emp_light_highway' | 'powerx' | 'tesla_sc';
    gasolineEfficiencyKmL?: number;
    gasolineYenPerL?: number;
    customEfficiencyKmKwh?: number;
  }) {
    const monthlyKm = Math.max(50, Number(input.monthlyKm || 1000));
    const homeRatio = Math.min(100, Math.max(0, Number(input.homeChargeRatioPct ?? 75))) / 100;
    const nightRatio = Math.min(100, Math.max(0, Number(input.nightChargeRatioPct ?? 80))) / 100;
    const region: UtilityRegion = input.utilityRegion || 'tokyo';
    const gasKmL = Math.max(5, Number(input.gasolineEfficiencyKmL || 15));
    const gasYenL = Math.max(100, Number(input.gasolineYenPerL || 175));
    const publicPlan = input.publicPlan || 'emp_light_highway';

    let ev: EvModel | null = null;
    if (input.vehicleCode) {
      ev = await this.mongo.getCollection<EvModel>('ev_models').findOne({ vehicleCode: input.vehicleCode });
    }

    // WLTC Wh/km -> 실전비 (약 85% 현실화) km/kWh
    const efficiencyKmKwh = input.customEfficiencyKmKwh
      ? Number(input.customEfficiencyKmKwh)
      : ev?.wltcConsumptionWhKm
        ? Math.round((1000 / ev.wltcConsumptionWhKm) * 0.85 * 10) / 10
        : 6.5;

    const monthlyKwh = Math.round((monthlyKm / efficiencyKmKwh) * 10) / 10;
    const homeKwh = Math.round(monthlyKwh * homeRatio * 10) / 10;
    const publicKwh = Math.round(monthlyKwh * (1 - homeRatio) * 10) / 10;

    // 외부 충전 실질 kWh당 단가 (차량 평균 급속 수전력 반영)
    const avgFastKw = ev ? Math.min(ev.maxDcChargeKw * 0.72, 95) : 55;
    const publicPlanRates: Record<string, { monthlyFee: number; effectiveYenPerKwh: number; label: string }> = {
      emp_premium: {
        monthlyFee: 4180,
        effectiveYenPerKwh: Math.round(((27.5 * 60) / Math.max(avgFastKw, 20)) * 10) / 10,
        label: 'eMP プレミアム (27.5円/分)',
      },
      emp_light_general: {
        monthlyFee: 1650,
        effectiveYenPerKwh: Math.round(((46.2 * 60) / Math.max(avgFastKw, 20)) * 10) / 10,
        label: 'eMP ライト 一般道 (46.2円/分)',
      },
      emp_light_highway: {
        monthlyFee: 1650,
        effectiveYenPerKwh: Math.round(((59.4 * 60) / Math.max(avgFastKw, 20)) * 10) / 10,
        label: 'eMP ライト 高速道路 (59.4円/分)',
      },
      powerx: {
        monthlyFee: 900,
        effectiveYenPerKwh: 55.0,
        label: 'PowerX First (kWh従量)',
      },
      tesla_sc: {
        monthlyFee: 0,
        effectiveYenPerKwh: 45.0,
        label: 'Tesla スーパーチャージャー (kWh従量)',
      },
    };
    const chosenPublic = publicPlanRates[publicPlan] || publicPlanRates.emp_light_highway;
    const monthlyPublicCost =
      publicKwh > 0 ? Math.round(chosenPublic.monthlyFee + publicKwh * chosenPublic.effectiveYenPerKwh) : 0;

    // 가솔린 차량 비교
    const monthlyGasCost = Math.round((monthlyKm / gasKmL) * gasYenL);

    // 권역별 EV 전력 플랜 시뮬레이션 (일반 가정 기본 소비 300kWh + EV 자택 충전량 합산 비교)
    const baseHouseKwh = 300;
    const plans = await this.mongo
      .getCollection<ElectricityPlan>('electricity_plans')
      .find({ isActive: true, targetRegions: region })
      .toArray();

    const baselinePlan = plans.find((p) => p.planType === 'standard_baseline') || {
      planCode: 'BASELINE',
      baseFeeMonthlyJpy: 1247,
      dayRateJpyPerKwh: 36.4,
      nightRateJpyPerKwh: 36.4,
      renewableAddonJpyPerKwh: 4.18,
    };

    const calcHomeBill = (p: {
      baseFeeMonthlyJpy: number;
      dayRateJpyPerKwh: number;
      nightRateJpyPerKwh: number;
      renewableAddonJpyPerKwh: number;
    }) => {
      const evNightKwh = homeKwh * nightRatio;
      const evDayKwh = homeKwh * (1 - nightRatio);
      const houseDay = baseHouseKwh * 0.7;
      const houseNight = baseHouseKwh * 0.3;
      const totalEvCost =
        evNightKwh * (p.nightRateJpyPerKwh + p.renewableAddonJpyPerKwh) +
        evDayKwh * (p.dayRateJpyPerKwh + p.renewableAddonJpyPerKwh);
      const totalAllCost =
        p.baseFeeMonthlyJpy +
        (houseDay + evDayKwh) * (p.dayRateJpyPerKwh + p.renewableAddonJpyPerKwh) +
        (houseNight + evNightKwh) * (p.nightRateJpyPerKwh + p.renewableAddonJpyPerKwh);
      return {
        evOnlyMonthlyJpy: Math.round(totalEvCost),
        totalHouseAndEvMonthlyJpy: Math.round(totalAllCost),
      };
    };

    const baselineBill = calcHomeBill(baselinePlan);
    const monthlyEvTotalBaseline = baselineBill.evOnlyMonthlyJpy + monthlyPublicCost;
    const annualSavingVsGasJpy = (monthlyGasCost - monthlyEvTotalBaseline) * 12;

    const comparedPlans = plans
      .filter((p) => p.planType !== 'standard_baseline')
      .map((p) => {
        const bill = calcHomeBill(p);
        const annualSavingVsBaseline = (baselineBill.totalHouseAndEvMonthlyJpy - bill.totalHouseAndEvMonthlyJpy) * 12;
        return {
          planCode: p.planCode,
          providerNameJa: p.providerNameJa,
          providerNameKo: p.providerNameKo,
          planNameJa: p.planNameJa,
          planNameKo: p.planNameKo,
          planType: p.planType,
          nightWindowLabel: p.nightWindowLabel,
          dayRateJpyPerKwh: p.dayRateJpyPerKwh,
          nightRateJpyPerKwh: p.nightRateJpyPerKwh,
          evChargerPerk: p.evChargerPerk,
          englishSupport: p.englishSupport,
          cashbackJpy: p.cashbackJpy,
          affiliateUrl: p.affiliateUrl,
          isPrAffiliate: p.isPrAffiliate,
          evOnlyMonthlyJpy: bill.evOnlyMonthlyJpy,
          totalMonthlyJpy: bill.totalHouseAndEvMonthlyJpy,
          estimatedAnnualSavingJpy: annualSavingVsBaseline,
        };
      })
      .sort((a, b) => b.estimatedAnnualSavingJpy - a.estimatedAnnualSavingJpy);

    return {
      assumptions: {
        vehicleName: ev ? `${ev.manufacturerJa} ${ev.modelNameJa} ${ev.gradeName}` : '標準EV',
        efficiencyKmKwh,
        monthlyKm,
        monthlyKwh,
        homeKwh,
        publicKwh,
        region,
        publicPlanLabel: chosenPublic.label,
        publicEffectiveYenPerKwh: chosenPublic.effectiveYenPerKwh,
      },
      summary: {
        monthlyHomeEvCostJpy: baselineBill.evOnlyMonthlyJpy,
        monthlyPublicCostJpy: monthlyPublicCost,
        monthlyTotalEvCostJpy: monthlyEvTotalBaseline,
        monthlyGasolineCostJpy: monthlyGasCost,
        evYenPerKm: Math.round((monthlyEvTotalBaseline / monthlyKm) * 10) / 10,
        gasYenPerKm: Math.round((monthlyGasCost / monthlyKm) * 10) / 10,
        annualSavingVsGasJpy,
      },
      recommendedPlans: comparedPlans,
    };
  }

  async trackLead(
    body: { planCode: string; sourceTrigger?: 'calculator' | 'my_note' | 'b2b'; estimatedAnnualSavingJpy?: number },
    user?: AuthUser | null,
  ) {
    if (!body.planCode) throw new BadRequestError('planCode가 필요합니다.');
    const doc: BrokerageLead = {
      userId: user ? new ObjectId(user.sub) : null,
      planCode: body.planCode,
      sourceTrigger: body.sourceTrigger || 'calculator',
      estimatedAnnualSavingJpy: Number(body.estimatedAnnualSavingJpy || 0),
      status: 'clicked',
      createdAt: new Date(),
    };
    const res = await this.mongo.getCollection<BrokerageLead>('brokerage_leads').insertOne(doc);
    return { id: res.insertedId.toHexString(), ...doc };
  }

  async listSubsidies(prefectureCode?: string) {
    const filter: Record<string, any> = {};
    if (prefectureCode) {
      filter.$or = [{ level: 'national' }, { prefectureCode }];
    }
    return this.mongo
      .getCollection<SubsidyProgram>('subsidy_programs')
      .find(filter)
      .sort({ level: 1, maxEvGrantJpy: -1 })
      .toArray();
  }
}
