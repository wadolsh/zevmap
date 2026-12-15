import { Controller, Get, Post, Body, Query, Param, UseMiddleware } from '@vadi/core';
import { UseAop } from '@vadi/aop';
import { ApiTag, ApiOperation } from '@vadi/swagger';
import { ExceptionAspect } from '@vadi/exception';
import { CurrentUser, type AuthUser } from '../../common/decorators.js';
import { JwtAuthMiddleware, OptionalJwtMiddleware } from '../../common/jwt-auth.middleware.js';
import { StationsService } from './stations.service.js';

@ApiTag('stations')
@Controller('/api/v1/stations')
@UseAop(ExceptionAspect)
export class StationsController {
  constructor(private readonly stationsService: StationsService) {}

  @ApiOperation('실시간 충전소 지도 조회 및 마이카 기준 실출력 랭킹')
  @Get('/')
  async listStations(
    @Query('search') search?: string,
    @Query('prefectureCode') prefectureCode?: string,
    @Query('roadCategory') roadCategory?: string,
    @Query('connector') connector?: string,
    @Query('minKw') minKw?: string,
    @Query('supports1000v') supports1000v?: string,
    @Query('supportsNacs') supportsNacs?: string,
    @Query('freeParkingOnly') freeParkingOnly?: string,
    @Query('hasRoofOnly') hasRoofOnly?: string,
    @Query('vehicleCode') vehicleCode?: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('radiusKm') radiusKm?: string,
    @Query('sortBy') sortBy?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.stationsService.listStations({
      search,
      prefectureCode,
      roadCategory,
      connector,
      minKw: minKw ? Number(minKw) : undefined,
      supports1000v: supports1000v === 'true',
      supportsNacs: supportsNacs === 'true',
      freeParkingOnly: freeParkingOnly === 'true',
      hasRoofOnly: hasRoofOnly === 'true',
      vehicleCode,
      lat: lat ? Number(lat) : undefined,
      lng: lng ? Number(lng) : undefined,
      radiusKm: radiusKm ? Number(radiusKm) : undefined,
      sortBy,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @ApiOperation('IKUMAP 폴리곤 존(도도부현·고속도로 노선) 및 충전 밀도 분석')
  @Get('/zones')
  async listZones() {
    return this.stationsService.listZones();
  }

  @ApiOperation('충전소 상세(본체·포트 3계층 및 내 차 기준 실출력 계산)')
  @Get('/:id')
  async getStation(@Param('id') id: string, @Query('vehicleCode') vehicleCode?: string) {
    return this.stationsService.getStationDetail(id, vehicleCode);
  }

  @ApiOperation('신규 충전소 등록 (동적 폼 필드 포함)')
  @UseMiddleware(JwtAuthMiddleware)
  @Post('/')
  async createStation(@Body() body: any, @CurrentUser() user: AuthUser) {
    return this.stationsService.createStation(body, user);
  }

  @ApiOperation('현장 실측·고장·명판 제보 등록')
  @UseMiddleware(OptionalJwtMiddleware)
  @Post('/:id/reports')
  async createReport(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.stationsService.createReport(id, body, user);
  }
}
