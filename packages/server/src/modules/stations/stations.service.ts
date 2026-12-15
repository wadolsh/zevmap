import { Injectable, BadRequestError, NotFoundError } from '@vadi/core';
import { MongoService } from '@vadi/mongodb';
import { ObjectId } from 'mongodb';
import { generateId } from '../../common/crypto.util.js';
import { estimateRealChargeOutput, type RealChargeEstimateResult } from '../../common/real-output.engine.js';
import type { AuthUser } from '../../common/decorators.js';
import type {
  ChargerModel,
  ChargingReport,
  ChargingStation,
  EvModel,
  PolygonZone,
  VehicleChargerCompatibility,
} from '../../common/models.js';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

@Injectable()
export class StationsService {
  constructor(private readonly mongo: MongoService) {}

  async listStations(query: {
    search?: string;
    prefectureCode?: string;
    roadCategory?: string;
    connector?: string;
    minKw?: number;
    supports1000v?: boolean;
    supportsNacs?: boolean;
    freeParkingOnly?: boolean;
    hasRoofOnly?: boolean;
    vehicleCode?: string;
    lat?: number;
    lng?: number;
    radiusKm?: number;
    sortBy?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, any> = {
      operationalStatus: { $ne: 'DECOMMISSIONED' },
    };
    if (query.prefectureCode) filter.prefectureCode = query.prefectureCode;
    if (query.roadCategory) filter.roadCategory = query.roadCategory;
    if (query.minKw) filter.maxOutputKwCached = { $gte: query.minKw };
    if (query.supports1000v) filter.supports1000vCached = true;
    if (query.supportsNacs) filter.supportsNacsCached = true;
    if (query.freeParkingOnly) filter.parkingFeeType = { $in: ['FREE', 'CONDITIONAL_FREE'] };
    if (query.hasRoofOnly) filter.hasRoof = true;
    if (query.connector) {
      filter['chargers.ports.connectorType'] = query.connector;
    }
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { nameJa: rx },
        { nameKo: rx },
        { nameEn: rx },
        { addressJa: rx },
        { municipalityJa: rx },
        { highwayNameJa: rx },
      ];
    }

    const col = this.mongo.getCollection<ChargingStation>('charging_stations');
    let stations = await col.find(filter).toArray();

    // 반경 필터 & 거리 계산
    const hasCoords = query.lat != null && query.lng != null && !Number.isNaN(query.lat) && !Number.isNaN(query.lng);
    const enrichedBase = stations.map((st) => {
      const [sLng, sLat] = st.location.coordinates;
      const distanceKm = hasCoords ? haversineKm(query.lat!, query.lng!, sLat, sLng) : null;
      return { st, distanceKm };
    });

    const filteredByRadius =
      hasCoords && query.radiusKm
        ? enrichedBase.filter((item) => item.distanceKm! <= query.radiusKm!)
        : enrichedBase;

    // 마이카 선택 시 각 충전소의 최고 실출력 포트 계산
    let ev: EvModel | null = null;
    const modelMap = new Map<string, ChargerModel>();
    const compatMap = new Map<string, VehicleChargerCompatibility>();

    if (query.vehicleCode) {
      ev = await this.mongo.getCollection<EvModel>('ev_models').findOne({ vehicleCode: query.vehicleCode });
      if (ev) {
        const [models, compats] = await Promise.all([
          this.mongo.getCollection<ChargerModel>('charger_models').find({}).toArray(),
          this.mongo
            .getCollection<VehicleChargerCompatibility>('vehicle_charger_compatibilities')
            .find({ vehicleCode: ev.vehicleCode })
            .toArray(),
        ]);
        for (const m of models) modelMap.set(m.modelCode, m);
        for (const c of compats) compatMap.set(c.chargerModelCode, c);
      }
    }

    const itemsWithEstimate = filteredByRadius.map(({ st, distanceKm }) => {
      let bestEstimate: (RealChargeEstimateResult & { bestPortLabel?: string; bestModelCode?: string }) | null = null;
      let hasCompatWarning = st.hasCompatWarningCached;

      if (ev) {
        for (const unit of st.chargers || []) {
          if (unit.operationalStatus !== 'OPERATIONAL') continue;
          const model = modelMap.get(unit.chargerModelCode);
          if (!model) continue;
          const compat = compatMap.get(unit.chargerModelCode) || null;
          if (compat && (compat.compatibilityStatus === 'KNOWN_ERROR' || compat.compatibilityStatus === 'INCOMPATIBLE')) {
            hasCompatWarning = true;
          }
          for (const port of unit.ports || []) {
            const est = estimateRealChargeOutput({
              ev,
              chargerModel: model,
              unit,
              port,
              compat,
              simultaneousCars: 1,
              roadCategory: st.roadCategory,
            });
            if (
              !bestEstimate ||
              (est.compatibleFlag && !bestEstimate.compatibleFlag) ||
              (est.compatibleFlag === bestEstimate.compatibleFlag && est.expectedPeakKw > bestEstimate.expectedPeakKw)
            ) {
              bestEstimate = {
                ...est,
                bestPortLabel: port.portLabel,
                bestModelCode: model.modelCode,
              };
            }
          }
        }
      }

      return {
        id: st._id!.toHexString(),
        externalSourceId: st.externalSourceId,
        nameJa: st.nameJa,
        nameKo: st.nameKo,
        nameEn: st.nameEn || st.nameJa,
        prefectureCode: st.prefectureCode,
        municipalityJa: st.municipalityJa,
        addressJa: st.addressJa,
        lat: st.location.coordinates[1],
        lng: st.location.coordinates[0],
        roadCategory: st.roadCategory,
        highwayNameJa: st.highwayNameJa,
        highwayDirection: st.highwayDirection,
        primaryNetworkCode: st.primaryNetworkCode,
        is24h: st.is24h,
        parkingFeeType: st.parkingFeeType,
        hasRoof: st.hasRoof,
        reservationSupported: st.reservationSupported,
        maxOutputKwCached: st.maxOutputKwCached,
        fastPortCountCached: st.fastPortCountCached,
        normalPortCountCached: st.normalPortCountCached,
        supports1000vCached: st.supports1000vCached,
        supportsNacsCached: st.supportsNacsCached,
        hasCompatWarning,
        operationalStatus: st.operationalStatus,
        unitCount: (st.chargers || []).length,
        distanceKm,
        vehicleEstimate: bestEstimate,
      };
    });

    // 정렬
    const sortBy = query.sortBy || (ev ? 'real_kw_desc' : 'kw_desc');
    itemsWithEstimate.sort((a, b) => {
      if (sortBy === 'real_kw_desc' && ev) {
        const aCompat = a.vehicleEstimate?.compatibleFlag ? 1 : 0;
        const bCompat = b.vehicleEstimate?.compatibleFlag ? 1 : 0;
        if (bCompat !== aCompat) return bCompat - aCompat;
        const diff = (b.vehicleEstimate?.expectedPeakKw || 0) - (a.vehicleEstimate?.expectedPeakKw || 0);
        if (diff !== 0) return diff;
      }
      if (sortBy === 'distance_asc' && hasCoords) {
        return (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999);
      }
      if (sortBy === 'ports_desc') {
        return b.fastPortCountCached - a.fastPortCountCached;
      }
      return b.maxOutputKwCached - a.maxOutputKwCached;
    });

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(200, Math.max(1, query.limit || 50));
    const total = itemsWithEstimate.length;
    const paged = itemsWithEstimate.slice((page - 1) * limit, page * limit);

    return {
      items: paged,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      selectedVehicle: ev
        ? {
            vehicleCode: ev.vehicleCode,
            manufacturerEn: ev.manufacturerEn,
            modelNameJa: ev.modelNameJa,
            gradeName: ev.gradeName,
            batteryNominalVoltageV: ev.batteryNominalVoltageV,
            maxDcChargeKw: ev.maxDcChargeKw,
          }
        : null,
    };
  }

  async getStationDetail(id: string, vehicleCode?: string) {
    if (!ObjectId.isValid(id)) throw new BadRequestError('유효하지 않은 충전소 ID입니다.');
    const st = await this.mongo
      .getCollection<ChargingStation>('charging_stations')
      .findOne({ _id: new ObjectId(id) });
    if (!st) throw new NotFoundError('충전소를 찾을 수 없습니다.');

    const modelCodes = Array.from(new Set((st.chargers || []).map((u) => u.chargerModelCode)));
    const [models, reports, ev] = await Promise.all([
      this.mongo.getCollection<ChargerModel>('charger_models').find({ modelCode: { $in: modelCodes } }).toArray(),
      this.mongo
        .getCollection<ChargingReport>('charging_reports')
        .find({ stationId: st._id })
        .sort({ reportedAt: -1 })
        .limit(20)
        .toArray(),
      vehicleCode
        ? this.mongo.getCollection<EvModel>('ev_models').findOne({ vehicleCode })
        : Promise.resolve(null),
    ]);

    const modelMap = new Map(models.map((m) => [m.modelCode, m]));
    const compatMap = new Map<string, VehicleChargerCompatibility>();
    if (ev) {
      const compats = await this.mongo
        .getCollection<VehicleChargerCompatibility>('vehicle_charger_compatibilities')
        .find({ vehicleCode: ev.vehicleCode, chargerModelCode: { $in: modelCodes } })
        .toArray();
      for (const c of compats) compatMap.set(c.chargerModelCode, c);
    }

    const detailedChargers = (st.chargers || []).map((unit) => {
      const model = modelMap.get(unit.chargerModelCode) || null;
      const compat = compatMap.get(unit.chargerModelCode) || null;
      const portsWithEst = (unit.ports || []).map((port) => {
        const estimate =
          ev && model
            ? estimateRealChargeOutput({
                ev,
                chargerModel: model,
                unit,
                port,
                compat,
                simultaneousCars: 1,
                roadCategory: st.roadCategory,
              })
            : null;
        return { ...port, estimate };
      });
      return {
        ...unit,
        chargerModel: model
          ? {
              modelCode: model.modelCode,
              manufacturerJa: model.manufacturerJa,
              manufacturerEn: model.manufacturerEn,
              displayNameJa: model.displayNameJa,
              displayNameKo: model.displayNameKo,
              maxSinglePortKw: model.maxSinglePortKw,
              continuousSinglePortKw: model.continuousSinglePortKw,
              outputVoltageMinV: model.outputVoltageMinV,
              outputVoltageMaxV: model.outputVoltageMaxV,
              maxBoostCurrentA: model.maxBoostCurrentA,
              continuousCurrentA: model.continuousCurrentA,
              hasBoostMode: model.hasBoostMode,
              boostDurationMin: model.boostDurationMin,
              powerSharingMode: model.powerSharingMode,
              hasBuiltInBattery: model.hasBuiltInBattery,
              batteryCapacityKwh: model.batteryCapacityKwh,
              chademoProtocolRev: model.chademoProtocolRev,
              notesKo: model.notesKo,
            }
          : null,
        compatRecord: compat,
        ports: portsWithEst,
      };
    });

    const verifiedReports = reports.filter((r) => r.reportType === 'CHARGE_SUCCESS' || r.reportType === 'CHARGE_FAILURE');
    const successCount = verifiedReports.filter((r) => r.reportType === 'CHARGE_SUCCESS').length;
    const successRatePct =
      verifiedReports.length > 0 ? Math.round((successCount / verifiedReports.length) * 100) : null;

    return {
      id: st._id!.toHexString(),
      ...st,
      lat: st.location.coordinates[1],
      lng: st.location.coordinates[0],
      chargers: detailedChargers,
      reports: reports.map((r) => ({
        id: r._id!.toHexString(),
        ...r,
        stationId: r.stationId.toHexString(),
      })),
      telemetrySummary: {
        reportCount: reports.length,
        successRatePct,
      },
    };
  }

  async createStation(body: any, user: AuthUser) {
    const nameJa = (body.nameJa || '').trim();
    const municipalityJa = (body.municipalityJa || '').trim();
    const addressJa = (body.addressJa || '').trim();
    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (!nameJa || !addressJa || Number.isNaN(lat) || Number.isNaN(lng)) {
      throw new BadRequestError('충전소명, 주소, 위도/경도를 올바르게 입력해 주세요.');
    }

    const chargerModelCode = body.chargerModelCode || 'SHINDENGEN_SDQC2F90_S';
    const model = await this.mongo
      .getCollection<ChargerModel>('charger_models')
      .findOne({ modelCode: chargerModelCode });
    const portCount = Math.max(1, Number(body.portCount || model?.portCount || 1));
    const maxKw = model?.maxSinglePortKw || Number(body.ratedKw || 50);

    const ports = Array.from({ length: portCount }).map((_, idx) => ({
      portNumber: idx + 1,
      portLabel: `Port #${idx + 1}`,
      powerCabinetGroup: portCount > 1 ? 'SHARED' : 'INDEPENDENT',
      connectorType: (body.connectorType || model?.connectorStandards?.[0] || 'CHADEMO') as any,
      portMaxKw: maxKw,
      portContinuousKw: model?.continuousSinglePortKw ?? maxKw,
      portVoltageMinV: model?.outputVoltageMinV ?? 150,
      portVoltageMaxV: model?.outputVoltageMaxV ?? 450,
      portMaxCurrentA: model?.maxBoostCurrentA ?? 125,
      portContinuousCurrentA: model?.continuousCurrentA ?? 125,
      portBoostDurationMin: model?.boostDurationMin ?? null,
      realtimeStatus: 'AVAILABLE' as const,
      statusUpdatedAt: new Date(),
    }));

    const now = new Date();
    const doc: ChargingStation = {
      externalSource: 'USER_CONTRIB',
      externalSourceId: `USR-${Date.now().toString(36).toUpperCase()}`,
      nameJa,
      nameKo: (body.nameKo || nameJa).trim(),
      nameEn: (body.nameEn || nameJa).trim(),
      prefectureCode: body.prefectureCode || '13',
      municipalityJa: municipalityJa || '東京都',
      addressJa,
      postalCode: body.postalCode || '',
      location: { type: 'Point', coordinates: [lng, lat] },
      roadCategory: body.roadCategory || 'GENERAL_ROAD',
      highwayNameJa: body.highwayNameJa || null,
      highwayDirection: body.highwayDirection || 'NONE',
      primaryNetworkCode: body.primaryNetworkCode || 'EMP',
      is24h: body.is24h !== false,
      operatingHoursJson: {},
      parkingFeeType: body.parkingFeeType || 'FREE',
      parkingNotesJa: body.parkingNotesJa || '',
      hasRoof: Boolean(body.hasRoof),
      reservationSupported: Boolean(body.reservationSupported),
      customFieldsJson: body.customFieldsJson || {},
      maxOutputKwCached: maxKw,
      fastPortCountCached: portCount,
      normalPortCountCached: 0,
      supports1000vCached: (model?.outputVoltageMaxV || 0) >= 900,
      supportsNacsCached: ports.some((p) => p.connectorType === 'NACS'),
      hasCompatWarningCached: false,
      operationalStatus: 'OPERATIONAL',
      chargers: [
        {
          unitId: generateId('unit'),
          chargerModelCode,
          networkCode: body.primaryNetworkCode || 'EMP',
          unitLabel: body.unitLabel || `Unit-1 (${model?.seriesName || chargerModelCode})`,
          installedDate: null,
          firmwareOrUpgradeTag: null,
          overrideMaxKw: null,
          overrideVoltageMaxV: null,
          billingMode: 'PER_MINUTE',
          operationalStatus: 'OPERATIONAL',
          modelVerified: user.role === 'admin' || user.role === 'trusted',
          notesKo: body.notesKo || `${user.nickname} 등록`,
          ports,
        },
      ],
      lastVerifiedAt: user.role === 'admin' || user.role === 'trusted' ? now : null,
      createdAt: now,
      updatedAt: now,
    };

    const res = await this.mongo.getCollection<ChargingStation>('charging_stations').insertOne(doc);
    return { id: res.insertedId.toHexString(), ...doc };
  }

  async createReport(stationId: string, body: any, user?: AuthUser | null) {
    if (!ObjectId.isValid(stationId)) throw new BadRequestError('유효하지 않은 충전소 ID입니다.');
    const st = await this.mongo
      .getCollection<ChargingStation>('charging_stations')
      .findOne({ _id: new ObjectId(stationId) });
    if (!st) throw new NotFoundError('충전소를 찾을 수 없습니다.');

    const now = new Date();
    const report: ChargingReport = {
      stationId: st._id!,
      stationNameJa: st.nameJa,
      unitId: body.unitId || undefined,
      portNumber: body.portNumber ? Number(body.portNumber) : undefined,
      chargerModelCode: body.chargerModelCode || undefined,
      vehicleCode: body.vehicleCode || undefined,
      reporterUserId: user ? new ObjectId(user.sub) : null,
      reporterName: user?.nickname || (body.reporterName || 'Guest EV Owner'),
      reportType: body.reportType || 'CHARGE_SUCCESS',
      observedPeakKw: body.observedPeakKw != null && body.observedPeakKw !== '' ? Number(body.observedPeakKw) : null,
      observedPostBoostKw:
        body.observedPostBoostKw != null && body.observedPostBoostKw !== ''
          ? Number(body.observedPostBoostKw)
          : null,
      observedMaxCurrentA:
        body.observedMaxCurrentA != null && body.observedMaxCurrentA !== ''
          ? Number(body.observedMaxCurrentA)
          : null,
      startSocPct: body.startSocPct != null && body.startSocPct !== '' ? Number(body.startSocPct) : null,
      endSocPct: body.endSocPct != null && body.endSocPct !== '' ? Number(body.endSocPct) : null,
      sessionDurationMin:
        body.sessionDurationMin != null && body.sessionDurationMin !== '' ? Number(body.sessionDurationMin) : null,
      ambientTempC: body.ambientTempC != null && body.ambientTempC !== '' ? Number(body.ambientTempC) : null,
      simultaneousCarsCount: body.simultaneousCarsCount ? Number(body.simultaneousCarsCount) : 1,
      commentText: (body.commentText || '').trim(),
      photoUrls: Array.isArray(body.photoUrls) ? body.photoUrls : [],
      moderationStatus: user && (user.role === 'admin' || user.role === 'trusted') ? 'VERIFIED' : 'PENDING',
      reportedAt: now,
      createdAt: now,
    };

    const res = await this.mongo.getCollection<ChargingReport>('charging_reports').insertOne(report);
    return { id: res.insertedId.toHexString(), ...report, stationId };
  }

  async listZones() {
    const [zones, stations] = await Promise.all([
      this.mongo.getCollection<PolygonZone>('polygon_zones').find({}).sort({ zoneType: 1, zoneCode: 1 }).toArray(),
      this.mongo.getCollection<ChargingStation>('charging_stations').find({}).toArray(),
    ]);

    return zones.map((z) => {
      const matched = stations.filter(
        (s) =>
          s.zoneCode === z.zoneCode ||
          (z.zoneType === 'prefecture' && s.prefectureCode === z.zoneCode.replace('PREF-', '')),
      );
      const totalFastPorts = matched.reduce((acc, s) => acc + (s.fastPortCountCached || 0), 0);
      const has1000vCount = matched.filter((s) => s.supports1000vCached).length;
      return {
        id: z._id!.toHexString(),
        ...z,
        stationCount: matched.length,
        totalFastPorts,
        has1000vCount,
      };
    });
  }
}
