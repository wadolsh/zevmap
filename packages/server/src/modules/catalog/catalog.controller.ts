import { Controller, Get, Query, Param } from '@vadi/core';
import { UseAop } from '@vadi/aop';
import { ApiTag, ApiOperation } from '@vadi/swagger';
import { ExceptionAspect } from '@vadi/exception';
import { CatalogService } from './catalog.service.js';
import type { RoadCategoryType } from '../../common/models.js';

@ApiTag('catalog')
@Controller('/api/v1/catalog')
@UseAop(ExceptionAspect)
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @ApiOperation('일본 급속충전기 모델 도감 목록 조회')
  @Get('/chargers')
  async listChargers(
    @Query('manufacturer') manufacturer?: string,
    @Query('connector') connector?: string,
    @Query('minKw') minKw?: string,
    @Query('highVoltageOnly') highVoltageOnly?: string,
    @Query('boostOnly') boostOnly?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.catalogService.listChargerModels({
      manufacturer,
      connector,
      minKw: minKw ? Number(minKw) : undefined,
      highVoltageOnly: highVoltageOnly === 'true',
      boostOnly: boostOnly === 'true',
      search,
      sortBy,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @ApiOperation('충전기 모델 상세 및 호환성 이슈 조회')
  @Get('/chargers/:modelCode')
  async getCharger(@Param('modelCode') modelCode: string) {
    return this.catalogService.getChargerModelByCode(modelCode);
  }

  @ApiOperation('일본 시판 EV 차량 DB 목록 조회')
  @Get('/vehicles')
  async listVehicles(
    @Query('manufacturer') manufacturer?: string,
    @Query('connector') connector?: string,
    @Query('v2hOnly') v2hOnly?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.catalogService.listEvModels({
      manufacturer,
      connector,
      v2hOnly: v2hOnly === 'true',
      search,
      sortBy,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @ApiOperation('일본 충전 네트워크 및 요금 마스터 조회')
  @Get('/networks')
  async listNetworks() {
    return this.catalogService.listNetworks();
  }

  @ApiOperation('차종 x 충전기 실출력 및 궁합 계산기')
  @Get('/compatibility/calculate')
  async calculateCompatibility(
    @Query('vehicleCode') vehicleCode: string,
    @Query('chargerModelCode') chargerModelCode: string,
    @Query('simultaneousCars') simultaneousCars?: string,
    @Query('roadCategory') roadCategory?: RoadCategoryType,
  ) {
    return this.catalogService.calculateCompatibility({
      vehicleCode,
      chargerModelCode,
      simultaneousCars: simultaneousCars ? Number(simultaneousCars) : 1,
      roadCategory: roadCategory || 'HIGHWAY_SAPA',
    });
  }

  @ApiOperation('전체 EV x 대표 급속충전기 실출력 히트맵 매트릭스')
  @Get('/compatibility/heatmap')
  async getHeatmap(@Query('mode') mode?: 'peak' | 'post') {
    return this.catalogService.getCompatibilityHeatmap(mode === 'post' ? 'post' : 'peak');
  }
}
