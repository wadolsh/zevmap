import { Controller, Get, Post, Body, Query, UseMiddleware } from '@vadi/core';
import { UseAop } from '@vadi/aop';
import { ApiTag, ApiOperation } from '@vadi/swagger';
import { ExceptionAspect } from '@vadi/exception';
import { CurrentUser, type AuthUser } from '../../common/decorators.js';
import { OptionalJwtMiddleware } from '../../common/jwt-auth.middleware.js';
import { EnergyService } from './energy.service.js';

@ApiTag('energy')
@Controller('/api/v1/energy')
@UseAop(ExceptionAspect)
export class EnergyController {
  constructor(private readonly energyService: EnergyService) {}

  @ApiOperation('전비·충전비 계산 및 EV 특화 신전력 플랜 연간 절감액 시뮬레이션')
  @Post('/simulate')
  async simulate(@Body() body: any) {
    return this.energyService.simulateCostAndPlans(body || {});
  }

  @ApiOperation('전력사 제휴 전환 리드 트래킹')
  @UseMiddleware(OptionalJwtMiddleware)
  @Post('/leads')
  async trackLead(@Body() body: any, @CurrentUser() user?: AuthUser) {
    return this.energyService.trackLead(body, user);
  }

  @ApiOperation('CEV 및 도도부현 지자체 보조금 가이드 조회')
  @Get('/subsidies')
  async listSubsidies(@Query('prefectureCode') prefectureCode?: string) {
    return this.energyService.listSubsidies(prefectureCode);
  }
}
