import { Injectable, NotFoundError } from '@vadi/core';
import { MongoService } from '@vadi/mongodb';
import { estimateRealChargeOutput } from '../../common/real-output.engine.js';
import type {
  ChargerModel,
  ChargingNetwork,
  EvModel,
  RoadCategoryType,
  VehicleChargerCompatibility,
} from '../../common/models.js';

@Injectable()
export class CatalogService {
  constructor(private readonly mongo: MongoService) {}

  async listChargerModels(query: {
    manufacturer?: string;
    connector?: string;
    minKw?: number;
    highVoltageOnly?: boolean;
    boostOnly?: boolean;
    search?: string;
    sortBy?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, any> = {};
    if (query.manufacturer) filter.manufacturerEn = query.manufacturer;
    if (query.connector) filter.connectorStandards = query.connector;
    if (query.minKw) filter.maxSinglePortKw = { $gte: query.minKw };
    if (query.highVoltageOnly) filter.outputVoltageMaxV = { $gte: 900 };
    if (query.boostOnly) filter.hasBoostMode = true;
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { modelCode: rx },
        { displayNameJa: rx },
        { displayNameKo: rx },
        { manufacturerJa: rx },
        { manufacturerEn: rx },
        { officialModelNumbers: rx },
      ];
    }

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      kw_desc: { maxSinglePortKw: -1, totalSystemPowerKw: -1 },
      kw_asc: { maxSinglePortKw: 1 },
      voltage_desc: { outputVoltageMaxV: -1, maxSinglePortKw: -1 },
      manufacturer: { manufacturerEn: 1, maxSinglePortKw: -1 },
    };
    const sort = sortMap[query.sortBy || 'kw_desc'] || sortMap.kw_desc;

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const col = this.mongo.getCollection<ChargerModel>('charger_models');

    const [items, total, manufacturers] = await Promise.all([
      col.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
      col.countDocuments(filter),
      col.distinct('manufacturerEn'),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      manufacturers: manufacturers.sort(),
    };
  }

  async getChargerModelByCode(modelCode: string) {
    const model = await this.mongo
      .getCollection<ChargerModel>('charger_models')
      .findOne({ modelCode });
    if (!model) throw new NotFoundError('충전기 모델을 찾을 수 없습니다.');

    const compatList = await this.mongo
      .getCollection<VehicleChargerCompatibility>('vehicle_charger_compatibilities')
      .find({ chargerModelCode: modelCode })
      .toArray();

    return { ...model, compatibilities: compatList };
  }

  async listEvModels(query: {
    manufacturer?: string;
    connector?: string;
    v2hOnly?: boolean;
    search?: string;
    sortBy?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, any> = {};
    if (query.manufacturer) filter.manufacturerEn = query.manufacturer;
    if (query.connector) filter.dcConnectorStandard = query.connector;
    if (query.v2hOnly) filter.supportsV2h = true;
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { vehicleCode: rx },
        { manufacturerJa: rx },
        { manufacturerEn: rx },
        { modelNameJa: rx },
        { gradeName: rx },
      ];
    }

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      dc_desc: { maxDcChargeKw: -1 },
      range_desc: { wltcRangeKm: -1 },
      battery_desc: { batteryGrossKwh: -1 },
      voltage_desc: { batteryNominalVoltageV: -1 },
      maker: { manufacturerEn: 1, modelNameJa: 1 },
    };
    const sort = sortMap[query.sortBy || 'dc_desc'] || sortMap.dc_desc;

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const col = this.mongo.getCollection<EvModel>('ev_models');

    const [items, total, manufacturers] = await Promise.all([
      col.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
      col.countDocuments(filter),
      col.distinct('manufacturerEn'),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      manufacturers: manufacturers.sort(),
    };
  }

  async listNetworks() {
    return this.mongo
      .getCollection<ChargingNetwork>('charging_networks')
      .find({})
      .sort({ networkCode: 1 })
      .toArray();
  }

  async calculateCompatibility(params: {
    vehicleCode: string;
    chargerModelCode: string;
    simultaneousCars?: number;
    roadCategory?: RoadCategoryType;
  }) {
    const [ev, chargerModel, compat] = await Promise.all([
      this.mongo.getCollection<EvModel>('ev_models').findOne({ vehicleCode: params.vehicleCode }),
      this.mongo
        .getCollection<ChargerModel>('charger_models')
        .findOne({ modelCode: params.chargerModelCode }),
      this.mongo
        .getCollection<VehicleChargerCompatibility>('vehicle_charger_compatibilities')
        .findOne({
          vehicleCode: params.vehicleCode,
          chargerModelCode: params.chargerModelCode,
        }),
    ]);

    if (!ev) throw new NotFoundError('EV 차량 모델을 찾을 수 없습니다.');
    if (!chargerModel) throw new NotFoundError('충전기 모델을 찾을 수 없습니다.');

    const estimate = estimateRealChargeOutput({
      ev,
      chargerModel,
      compat,
      simultaneousCars: params.simultaneousCars || 1,
      roadCategory: params.roadCategory || 'HIGHWAY_SAPA',
    });

    return {
      ev,
      chargerModel,
      compatibilityRecord: compat || null,
      estimate,
    };
  }

  /**
   * 전체 EV x 대표 급속충전기 8종 실출력 히트맵 매트릭스 산출
   */
  async getCompatibilityHeatmap(mode: 'peak' | 'post' = 'peak') {
    const representativeChargerCodes = [
      'NICHICON_NQC_A502',
      'NICHICON_NQC_TC504P',
      'SHINDENGEN_SDQC2F90_S',
      'NICHICON_NQM_UCY04P',
      'SHINDENGEN_SDQC2F150_BM',
      'NICHICON_NQM_UCB04P',
      'POWERX_HC0358_HV',
      'TAKAOKA_SERA_400',
    ];

    const [evs, chargers, compats] = await Promise.all([
      this.mongo.getCollection<EvModel>('ev_models').find({}).sort({ maxDcChargeKw: -1 }).toArray(),
      this.mongo
        .getCollection<ChargerModel>('charger_models')
        .find({ modelCode: { $in: representativeChargerCodes } })
        .toArray(),
      this.mongo.getCollection<VehicleChargerCompatibility>('vehicle_charger_compatibilities').find({}).toArray(),
    ]);

    const orderedChargers = representativeChargerCodes
      .map((code) => chargers.find((c) => c.modelCode === code))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    const compatMap = new Map<string, VehicleChargerCompatibility>();
    for (const c of compats) {
      compatMap.set(`${c.vehicleCode}::${c.chargerModelCode}`, c);
    }

    const rows = evs.map((ev) => {
      const cells = orderedChargers.map((ch) => {
        const compat = compatMap.get(`${ev.vehicleCode}::${ch.modelCode}`) || null;
        const est = estimateRealChargeOutput({
          ev,
          chargerModel: ch,
          compat,
          simultaneousCars: 1,
          roadCategory: 'HIGHWAY_SAPA',
        });
        return {
          chargerModelCode: ch.modelCode,
          kw: mode === 'post' ? est.expectedPostKw : est.expectedPeakKw,
          peakKw: est.expectedPeakKw,
          postKw: est.expectedPostKw,
          estMinutes20To80: est.estMinutes20To80,
          chargingMode: est.chargingMode,
          compatStatus: est.compatStatus,
          compatibleFlag: est.compatibleFlag,
          warningMessageKo: est.warningMessageKo,
        };
      });
      return {
        vehicleCode: ev.vehicleCode,
        manufacturerEn: ev.manufacturerEn,
        modelNameJa: ev.modelNameJa,
        gradeName: ev.gradeName,
        batteryNominalVoltageV: ev.batteryNominalVoltageV,
        maxDcChargeKw: ev.maxDcChargeKw,
        dcConnectorStandard: ev.dcConnectorStandard,
        cells,
      };
    });

    return {
      mode,
      chargers: orderedChargers.map((c) => ({
        modelCode: c.modelCode,
        displayNameKo: c.displayNameKo,
        displayNameJa: c.displayNameJa,
        maxSinglePortKw: c.maxSinglePortKw,
        outputVoltageMaxV: c.outputVoltageMaxV,
        maxBoostCurrentA: c.maxBoostCurrentA,
      })),
      rows,
      knownIssues: compats,
    };
  }
}
