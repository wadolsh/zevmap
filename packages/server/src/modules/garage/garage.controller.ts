import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseMiddleware } from '@vadi/core';
import { UseAop } from '@vadi/aop';
import { ApiTag, ApiOperation } from '@vadi/swagger';
import { ExceptionAspect } from '@vadi/exception';
import { CurrentUser, type AuthUser } from '../../common/decorators.js';
import { JwtAuthMiddleware } from '../../common/jwt-auth.middleware.js';
import { GarageService } from './garage.service.js';

@ApiTag('garage')
@Controller('/api/v1/garage')
@UseAop(ExceptionAspect)
@UseMiddleware(JwtAuthMiddleware)
export class GarageController {
  constructor(private readonly garageService: GarageService) {}

  @ApiOperation('마이 개러지 & 전비 노트 통합 대시보드 조회')
  @Get('/overview')
  async getOverview(@CurrentUser() user: AuthUser) {
    return this.garageService.getOverview(user);
  }

  @ApiOperation('보유 EV 차량 등록')
  @Post('/vehicles')
  async addVehicle(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.garageService.addVehicle(user, body);
  }

  @ApiOperation('대표 차량 설정')
  @Put('/vehicles/:id/primary')
  async setPrimary(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.garageService.setPrimaryVehicle(user, id);
  }

  @ApiOperation('보유 차량 삭제')
  @Delete('/vehicles/:id')
  async deleteVehicle(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.garageService.deleteVehicle(user, id);
  }

  @ApiOperation('충전 카드(ZESP3/eMP 등) 등록')
  @Post('/cards')
  async addCard(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.garageService.addChargeCard(user, body);
  }

  @ApiOperation('충전 카드 삭제')
  @Delete('/cards/:id')
  async deleteCard(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.garageService.deleteChargeCard(user, id);
  }

  @ApiOperation('전비 노트 충전 기록 추가 (익명 텔레메트리 공유 지원)')
  @Post('/logs')
  async addLog(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.garageService.addChargingLog(user, body);
  }

  @ApiOperation('전비 노트 기록 삭제')
  @Delete('/logs/:id')
  async deleteLog(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.garageService.deleteChargingLog(user, id);
  }

  @ApiOperation('경비 정산·확정신고용 CSV/Excel 리포트 생성 (Templyze 연동)')
  @Get('/export')
  async exportReport(@CurrentUser() user: AuthUser, @Query('businessOnly') businessOnly?: string) {
    return this.garageService.buildExpenseExport(user, businessOnly === 'true');
  }
}
