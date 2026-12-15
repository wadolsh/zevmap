import { Injectable, BadRequestError, NotFoundError } from '@vadi/core';
import { MongoService } from '@vadi/mongodb';
import { ObjectId } from 'mongodb';
import type { AuthUser } from '../../common/decorators.js';
import type {
  ChargingLog,
  ChargingReport,
  EvModel,
  UserChargeCard,
  UserVehicle,
} from '../../common/models.js';

@Injectable()
export class GarageService {
  constructor(private readonly mongo: MongoService) {}

  async getOverview(user: AuthUser) {
    const userId = new ObjectId(user.sub);
    const [vehicles, cards, logs, evModels] = await Promise.all([
      this.mongo
        .getCollection<UserVehicle>('user_vehicles')
        .find({ userId })
        .sort({ isPrimary: -1, createdAt: 1 })
        .toArray(),
      this.mongo
        .getCollection<UserChargeCard>('user_charge_cards')
        .find({ userId })
        .sort({ createdAt: 1 })
        .toArray(),
      this.mongo
        .getCollection<ChargingLog>('charging_logs')
        .find({ userId })
        .sort({ chargedAt: -1 })
        .limit(100)
        .toArray(),
      this.mongo.getCollection<EvModel>('ev_models').find({}).toArray(),
    ]);

    const evMap = new Map(evModels.map((e) => [e.vehicleCode, e]));

    // 자택 vs 외부 통합 통계
    let homeKwh = 0;
    let homeCost = 0;
    let publicFastKwh = 0;
    let publicFastCost = 0;
    let publicNormalKwh = 0;
    let publicNormalCost = 0;
    let totalDurationMin = 0;
    const sohPoints: Array<{ date: string; estUsableKwh: number; vehicleCode: string }> = [];

    for (const log of logs) {
      totalDurationMin += log.durationMin || 0;
      if (log.locationType === 'home') {
        homeKwh += log.chargedKwh || 0;
        homeCost += log.costJpy || 0;
      } else if (log.locationType === 'public_fast') {
        publicFastKwh += log.chargedKwh || 0;
        publicFastCost += log.costJpy || 0;
      } else {
        publicNormalKwh += log.chargedKwh || 0;
        publicNormalCost += log.costJpy || 0;
      }

      const socDelta = (log.socEnd || 0) - (log.socStart || 0);
      if (socDelta >= 20 && log.chargedKwh > 5) {
        const estUsableKwh = Math.round(((log.chargedKwh / socDelta) * 100) * 10) / 10;
        sohPoints.push({
          date: new Date(log.chargedAt).toISOString().slice(0, 10),
          estUsableKwh,
          vehicleCode: log.vehicleCode,
        });
      }
    }

    const totalKwh = Math.round((homeKwh + publicFastKwh + publicNormalKwh) * 10) / 10;
    const totalCost = Math.round(homeCost + publicFastCost + publicNormalCost);
    const avgYenPerKwh = totalKwh > 0 ? Math.round((totalCost / totalKwh) * 10) / 10 : 0;

    // 주행거리 기반 실전비 추정 (최소~최대 ODO 차이)
    const odos = logs.map((l) => l.odometerKm).filter((v): v is number => typeof v === 'number' && v > 0);
    const drivenKm = odos.length >= 2 ? Math.max(...odos) - Math.min(...odos) : Math.round(totalKwh * 6.4);
    const realEfficiencyKmKwh = totalKwh > 0 && drivenKm > 0 ? Math.round((drivenKm / totalKwh) * 10) / 10 : 6.4;
    const yenPerKm = drivenKm > 0 ? Math.round((totalCost / drivenKm) * 10) / 10 : 0;
    const equivalentGasCost = Math.round((drivenKm / 15) * 175);
    const gasSavingJpy = Math.max(0, equivalentGasCost - totalCost);

    return {
      vehicles: vehicles.map((v) => ({
        id: v._id!.toHexString(),
        ...v,
        userId: v.userId.toHexString(),
        evSpec: evMap.get(v.vehicleCode) || null,
      })),
      chargeCards: cards.map((c) => ({
        id: c._id!.toHexString(),
        ...c,
        userId: c.userId.toHexString(),
      })),
      analytics: {
        logCount: logs.length,
        totalKwh,
        totalCostJpy: totalCost,
        avgYenPerKwh,
        homeKwh: Math.round(homeKwh * 10) / 10,
        homeCostJpy: Math.round(homeCost),
        publicFastKwh: Math.round(publicFastKwh * 10) / 10,
        publicFastCostJpy: Math.round(publicFastCost),
        publicNormalKwh: Math.round(publicNormalKwh * 10) / 10,
        publicNormalCostJpy: Math.round(publicNormalCost),
        homeRatioPct: totalKwh > 0 ? Math.round((homeKwh / totalKwh) * 100) : 0,
        totalDurationMin,
        estimatedDrivenKm: drivenKm,
        realEfficiencyKmKwh,
        yenPerKm,
        gasSavingJpy,
        sohTrend: sohPoints.slice(0, 12).reverse(),
      },
      recentLogs: logs.slice(0, 30).map((l) => ({
        id: l._id!.toHexString(),
        ...l,
        userId: l.userId.toHexString(),
        userVehicleId: l.userVehicleId ? l.userVehicleId.toHexString() : null,
        stationId: l.stationId ? l.stationId.toHexString() : null,
      })),
    };
  }

  async addVehicle(user: AuthUser, body: any) {
    if (!body.vehicleCode) throw new BadRequestError('차종을 선택해 주세요.');
    const userId = new ObjectId(user.sub);
    const col = this.mongo.getCollection<UserVehicle>('user_vehicles');
    const existingCount = await col.countDocuments({ userId });
    const isPrimary = body.isPrimary === true || existingCount === 0;
    if (isPrimary) {
      await col.updateMany({ userId }, { $set: { isPrimary: false } });
    }
    const now = new Date();
    const doc: UserVehicle = {
      userId,
      vehicleCode: body.vehicleCode,
      nickname: (body.nickname || body.vehicleCode).trim(),
      currentOdometerKm: Number(body.currentOdometerKm || 0),
      homeElectricityPlanCode: body.homeElectricityPlanCode || 'TEPCO_STANDARD',
      isPrimary,
      createdAt: now,
      updatedAt: now,
    };
    const res = await col.insertOne(doc);
    return { id: res.insertedId.toHexString(), ...doc };
  }

  async setPrimaryVehicle(user: AuthUser, vehicleId: string) {
    if (!ObjectId.isValid(vehicleId)) throw new BadRequestError('유효하지 않은 차량 ID입니다.');
    const userId = new ObjectId(user.sub);
    const col = this.mongo.getCollection<UserVehicle>('user_vehicles');
    const found = await col.findOne({ _id: new ObjectId(vehicleId), userId });
    if (!found) throw new NotFoundError('차량을 찾을 수 없습니다.');
    await col.updateMany({ userId }, { $set: { isPrimary: false } });
    await col.updateOne({ _id: found._id }, { $set: { isPrimary: true, updatedAt: new Date() } });
    return { ok: true, primaryVehicleCode: found.vehicleCode };
  }

  async deleteVehicle(user: AuthUser, vehicleId: string) {
    if (!ObjectId.isValid(vehicleId)) throw new BadRequestError('유효하지 않은 차량 ID입니다.');
    await this.mongo
      .getCollection<UserVehicle>('user_vehicles')
      .deleteOne({ _id: new ObjectId(vehicleId), userId: new ObjectId(user.sub) });
    return { ok: true };
  }

  async addChargeCard(user: AuthUser, body: any) {
    const userId = new ObjectId(user.sub);
    const now = new Date();
    const monthlyFreeMin = Number(body.monthlyFreeMin || 0);
    const doc: UserChargeCard = {
      userId,
      cardProvider: body.cardProvider || 'ZESP3',
      planName: (body.planName || 'ZESP3 プレミアム100').trim(),
      monthlyFeeJpy: Number(body.monthlyFeeJpy || 4400),
      monthlyFreeMin,
      remainingMin: body.remainingMin != null ? Number(body.remainingMin) : monthlyFreeMin,
      rolloverMin: Number(body.rolloverMin || 0),
      billingCycleDay: Number(body.billingCycleDay || 1),
      createdAt: now,
      updatedAt: now,
    };
    const res = await this.mongo.getCollection<UserChargeCard>('user_charge_cards').insertOne(doc);
    return { id: res.insertedId.toHexString(), ...doc };
  }

  async deleteChargeCard(user: AuthUser, cardId: string) {
    if (!ObjectId.isValid(cardId)) throw new BadRequestError('유효하지 않은 카드 ID입니다.');
    await this.mongo
      .getCollection<UserChargeCard>('user_charge_cards')
      .deleteOne({ _id: new ObjectId(cardId), userId: new ObjectId(user.sub) });
    return { ok: true };
  }

  async addChargingLog(user: AuthUser, body: any) {
    const userId = new ObjectId(user.sub);
    const now = new Date();
    const durationMin = Math.max(1, Number(body.durationMin || 30));
    const locationType = body.locationType || 'public_fast';
    const isSharedTelemetry = body.isSharedTelemetry !== false && locationType !== 'home';

    const doc: ChargingLog = {
      userId,
      userVehicleId: body.userVehicleId && ObjectId.isValid(body.userVehicleId) ? new ObjectId(body.userVehicleId) : null,
      vehicleCode: body.vehicleCode || 'HYUNDAI_IONIQ5_84',
      stationId: body.stationId && ObjectId.isValid(body.stationId) ? new ObjectId(body.stationId) : null,
      stationName: (body.stationName || (locationType === 'home' ? '自宅充電 (Home)' : '外部充電')).trim(),
      unitId: body.unitId || null,
      chargerModelCode: body.chargerModelCode || null,
      locationType,
      socStart: Number(body.socStart ?? 20),
      socEnd: Number(body.socEnd ?? 80),
      chargedKwh: Number(body.chargedKwh || 0),
      durationMin,
      costJpy: Number(body.costJpy || 0),
      odometerKm: body.odometerKm != null && body.odometerKm !== '' ? Number(body.odometerKm) : null,
      actualPeakKw: body.actualPeakKw != null && body.actualPeakKw !== '' ? Number(body.actualPeakKw) : null,
      ambientTempC: body.ambientTempC != null && body.ambientTempC !== '' ? Number(body.ambientTempC) : null,
      weatherTags: Array.isArray(body.weatherTags)
        ? body.weatherTags
        : typeof body.weatherTags === 'string' && body.weatherTags.trim()
          ? body.weatherTags.split(',').map((s: string) => s.trim()).filter(Boolean)
          : [],
      isBusinessTrip: Boolean(body.isBusinessTrip),
      isSuccess: body.isSuccess !== false,
      errorCode: body.errorCode || null,
      memo: (body.memo || '').trim(),
      isSharedTelemetry,
      chargedAt: body.chargedAt ? new Date(body.chargedAt) : now,
      createdAt: now,
    };

    const res = await this.mongo.getCollection<ChargingLog>('charging_logs').insertOne(doc);

    // 외부 급속 충전 시 충전 카드 무료 분수 자동 차감
    if (locationType === 'public_fast' && body.deductCardId && ObjectId.isValid(body.deductCardId)) {
      const cardCol = this.mongo.getCollection<UserChargeCard>('user_charge_cards');
      const card = await cardCol.findOne({ _id: new ObjectId(body.deductCardId), userId });
      if (card) {
        let toDeduct = durationMin;
        let newRollover = card.rolloverMin;
        let newRemaining = card.remainingMin;
        if (newRollover >= toDeduct) {
          newRollover -= toDeduct;
          toDeduct = 0;
        } else {
          toDeduct -= newRollover;
          newRollover = 0;
          newRemaining = Math.max(0, newRemaining - toDeduct);
        }
        await cardCol.updateOne(
          { _id: card._id },
          { $set: { rolloverMin: newRollover, remainingMin: newRemaining, updatedAt: now } },
        );
      }
    }

    // 데이터 플라이휠: 익명 실측 공유 동의 + 충전소 연동 시 공용 charging_reports 자동 적재
    if (isSharedTelemetry && doc.stationId) {
      const reportDoc: ChargingReport = {
        stationId: doc.stationId,
        stationNameJa: doc.stationName,
        unitId: doc.unitId || undefined,
        chargerModelCode: doc.chargerModelCode || undefined,
        vehicleCode: doc.vehicleCode,
        reporterUserId: userId,
        reporterName: 'Anonymous Telemetry',
        reportType: doc.isSuccess ? 'CHARGE_SUCCESS' : 'CHARGE_FAILURE',
        observedPeakKw: doc.actualPeakKw,
        observedPostBoostKw: null,
        observedMaxCurrentA: null,
        startSocPct: doc.socStart,
        endSocPct: doc.socEnd,
        sessionDurationMin: doc.durationMin,
        ambientTempC: doc.ambientTempC,
        simultaneousCarsCount: 1,
        commentText: doc.memo || 'My Note 익명 텔레메트리 공유',
        photoUrls: [],
        moderationStatus: 'VERIFIED',
        reportedAt: doc.chargedAt,
        createdAt: now,
      };
      await this.mongo.getCollection<ChargingReport>('charging_reports').insertOne(reportDoc);
    }

    return { id: res.insertedId.toHexString(), ...doc };
  }

  async deleteChargingLog(user: AuthUser, logId: string) {
    if (!ObjectId.isValid(logId)) throw new BadRequestError('유효하지 않은 로그 ID입니다.');
    await this.mongo
      .getCollection<ChargingLog>('charging_logs')
      .deleteOne({ _id: new ObjectId(logId), userId: new ObjectId(user.sub) });
    return { ok: true };
  }

  /**
   * Templyze 호환 경비 정산·확정신고(確定申告)용 리포트 JSON/CSV 생성
   */
  async buildExpenseExport(user: AuthUser, businessOnly = false) {
    const filter: Record<string, any> = { userId: new ObjectId(user.sub) };
    if (businessOnly) filter.isBusinessTrip = true;
    const logs = await this.mongo
      .getCollection<ChargingLog>('charging_logs')
      .find(filter)
      .sort({ chargedAt: 1 })
      .toArray();

    const headers = [
      'Date',
      'Vehicle',
      'LocationType',
      'StationName',
      'SoC_Start_%',
      'SoC_End_%',
      'Charged_kWh',
      'Duration_Min',
      'Cost_JPY',
      'Odometer_km',
      'Peak_kW',
      'Business_Expense',
      'Memo',
    ];
    const escapeCsv = (v: any) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = logs.map((l) =>
      [
        new Date(l.chargedAt).toISOString().slice(0, 10),
        l.vehicleCode,
        l.locationType,
        l.stationName,
        l.socStart,
        l.socEnd,
        l.chargedKwh,
        l.durationMin,
        l.costJpy,
        l.odometerKm ?? '',
        l.actualPeakKw ?? '',
        l.isBusinessTrip ? 'YES' : 'NO',
        l.memo,
      ]
        .map(escapeCsv)
        .join(','),
    );

    const totalJpy = logs.reduce((acc, l) => acc + (l.costJpy || 0), 0);
    const totalKwh = Math.round(logs.reduce((acc, l) => acc + (l.chargedKwh || 0), 0) * 10) / 10;

    return {
      templateProvider: 'Templyze (確定申告・経費精算フォーマット)',
      generatedAt: new Date().toISOString(),
      recordCount: logs.length,
      totalCostJpy: totalJpy,
      totalKwh,
      csvContent: '\uFEFF' + [headers.join(','), ...rows].join('\n'),
    };
  }
}
