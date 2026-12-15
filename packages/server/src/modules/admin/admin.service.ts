import { Injectable, BadRequestError, NotFoundError } from '@vadi/core';
import { MongoService } from '@vadi/mongodb';
import { ObjectId } from 'mongodb';
import type { AuthUser } from '../../common/decorators.js';
import type {
  BrokerageLead,
  ChargingReport,
  ChargingStation,
  CustomFormFieldSchema,
  User,
  UserRole,
} from '../../common/models.js';

@Injectable()
export class AdminService {
  constructor(private readonly mongo: MongoService) {}

  async getStats() {
    const [
      stationsCount,
      chargerModelsCount,
      evModelsCount,
      usersCount,
      pendingReportsCount,
      leadsCount,
    ] = await Promise.all([
      this.mongo.getCollection('charging_stations').countDocuments(),
      this.mongo.getCollection('charger_models').countDocuments(),
      this.mongo.getCollection('ev_models').countDocuments(),
      this.mongo.getCollection('users').countDocuments(),
      this.mongo.getCollection('charging_reports').countDocuments({ moderationStatus: 'PENDING' }),
      this.mongo.getCollection<BrokerageLead>('brokerage_leads').countDocuments(),
    ]);

    return {
      stationsCount,
      chargerModelsCount,
      evModelsCount,
      usersCount,
      pendingReportsCount,
      leadsCount,
    };
  }

  async listReports(query: { status?: string; page?: number; limit?: number }) {
    const filter: Record<string, any> = {};
    if (query.status && query.status !== 'ALL') filter.moderationStatus = query.status;
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(50, Math.max(1, query.limit || 20));
    const col = this.mongo.getCollection<ChargingReport>('charging_reports');

    const [items, total] = await Promise.all([
      col.find(filter).sort({ reportedAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
      col.countDocuments(filter),
    ]);
    return {
      items: items.map((r) => ({
        id: r._id!.toHexString(),
        ...r,
        stationId: r.stationId.toHexString(),
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async moderateReport(
    reportId: string,
    decision: 'VERIFIED' | 'REJECTED',
    user: AuthUser,
    confirmedModelCode?: string,
  ) {
    if (!ObjectId.isValid(reportId)) throw new BadRequestError('유효하지 않은 제보 ID입니다.');
    const col = this.mongo.getCollection<ChargingReport>('charging_reports');
    const report = await col.findOne({ _id: new ObjectId(reportId) });
    if (!report) throw new NotFoundError('제보를 찾을 수 없습니다.');

    const now = new Date();
    await col.updateOne(
      { _id: report._id },
      {
        $set: {
          moderationStatus: decision,
          moderatedBy: new ObjectId(user.sub),
          moderatedAt: now,
        },
      },
    );

    // 모델 확인 제보 승인 시 충전소 본체 modelVerified=true 승격
    if (decision === 'VERIFIED' && report.unitId) {
      const updateSet: Record<string, any> = {
        'chargers.$.modelVerified': true,
        lastVerifiedAt: now,
        updatedAt: now,
      };
      if (confirmedModelCode) {
        updateSet['chargers.$.chargerModelCode'] = confirmedModelCode;
      }
      await this.mongo
        .getCollection<ChargingStation>('charging_stations')
        .updateOne({ _id: report.stationId, 'chargers.unitId': report.unitId }, { $set: updateSet });
    }

    return { ok: true, reportId, moderationStatus: decision };
  }

  async listUsers(query: { search?: string; sortBy?: string; page?: number; limit?: number }) {
    const filter: Record<string, any> = {};
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ email: rx }, { nickname: rx }];
    }
    const sortMap: Record<string, Record<string, 1 | -1>> = {
      newest: { createdAt: -1 },
      email: { email: 1 },
      role: { role: 1, createdAt: -1 },
    };
    const sort = sortMap[query.sortBy || 'newest'] || sortMap.newest;
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(50, Math.max(1, query.limit || 20));
    const col = this.mongo.getCollection<User>('users');

    const [items, total] = await Promise.all([
      col
        .find(filter, { projection: { passwordHash: 0 } })
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      col.countDocuments(filter),
    ]);

    return {
      items: items.map((u) => ({ id: u._id!.toHexString(), ...u })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async updateUserRole(targetUserId: string, role: UserRole) {
    if (!ObjectId.isValid(targetUserId)) throw new BadRequestError('유효하지 않은 유저 ID입니다.');
    if (!['user', 'trusted', 'admin'].includes(role)) {
      throw new BadRequestError('유효하지 않은 역할입니다.');
    }
    await this.mongo
      .getCollection<User>('users')
      .updateOne({ _id: new ObjectId(targetUserId) }, { $set: { role, updatedAt: new Date() } });
    return { ok: true, userId: targetUserId, role };
  }

  async listFormSchemas(target?: string) {
    const filter: Record<string, any> = {};
    if (target) filter.target = target;
    const items = await this.mongo
      .getCollection<CustomFormFieldSchema>('custom_form_schemas')
      .find(filter)
      .sort({ target: 1, order: 1 })
      .toArray();
    return items.map((s) => ({ id: s._id!.toHexString(), ...s }));
  }

  async createFormSchema(body: any) {
    const fieldKey = (body.fieldKey || '').trim().replace(/[^a-zA-Z0-9_]/g, '_');
    if (!fieldKey || !body.labelKo) {
      throw new BadRequestError('필드 키와 라벨을 입력해 주세요.');
    }
    const doc: CustomFormFieldSchema = {
      target: body.target || 'station',
      fieldKey,
      labelJa: (body.labelJa || body.labelKo).trim(),
      labelKo: body.labelKo.trim(),
      labelEn: (body.labelEn || body.labelKo).trim(),
      fieldType: body.fieldType || 'text',
      options: Array.isArray(body.options)
        ? body.options
        : typeof body.options === 'string' && body.options.trim()
          ? body.options.split(',').map((s: string) => s.trim()).filter(Boolean)
          : [],
      required: Boolean(body.required),
      order: Number(body.order || 10),
      createdAt: new Date(),
    };
    const res = await this.mongo.getCollection<CustomFormFieldSchema>('custom_form_schemas').insertOne(doc);
    return { id: res.insertedId.toHexString(), ...doc };
  }

  async deleteFormSchema(id: string) {
    if (!ObjectId.isValid(id)) throw new BadRequestError('유효하지 않은 스키마 ID입니다.');
    await this.mongo.getCollection<CustomFormFieldSchema>('custom_form_schemas').deleteOne({ _id: new ObjectId(id) });
    return { ok: true };
  }
}
