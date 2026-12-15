import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseMiddleware } from '@vadi/core';
import { UseAop } from '@vadi/aop';
import { ApiTag, ApiOperation } from '@vadi/swagger';
import { ExceptionAspect } from '@vadi/exception';
import { CurrentUser, type AuthUser } from '../../common/decorators.js';
import { AdminOnlyMiddleware, TrustedOrAdminMiddleware } from '../../common/jwt-auth.middleware.js';
import { AdminService } from './admin.service.js';

@ApiTag('admin')
@Controller('/api/v1/admin')
@UseAop(ExceptionAspect)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @ApiOperation('운영 대시보드 요약 통계')
  @UseMiddleware(TrustedOrAdminMiddleware)
  @Get('/stats')
  async getStats() {
    return this.adminService.getStats();
  }

  @ApiOperation('현장 제보 검수 큐 조회')
  @UseMiddleware(TrustedOrAdminMiddleware)
  @Get('/reports')
  async listReports(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.listReports({
      status,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @ApiOperation('현장 제보 승인/반려 및 모델 검증 승격')
  @UseMiddleware(TrustedOrAdminMiddleware)
  @Put('/reports/:id/moderate')
  async moderateReport(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthUser,
  ) {
    return this.adminService.moderateReport(
      id,
      body.decision === 'REJECTED' ? 'REJECTED' : 'VERIFIED',
      user,
      body.confirmedModelCode,
    );
  }

  @ApiOperation('회원 목록 조회 (서버사이드 검색·정렬·페이지네이션)')
  @UseMiddleware(AdminOnlyMiddleware)
  @Get('/users')
  async listUsers(
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.listUsers({
      search,
      sortBy,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @ApiOperation('회원 RBAC 역할 변경 (user / trusted / admin)')
  @UseMiddleware(AdminOnlyMiddleware)
  @Put('/users/:id/role')
  async updateRole(@Param('id') id: string, @Body() body: any) {
    return this.adminService.updateUserRole(id, body.role);
  }

  @ApiOperation('노코드 동적 폼 빌더 필드 스키마 조회')
  @Get('/form-schemas')
  async listFormSchemas(@Query('target') target?: string) {
    return this.adminService.listFormSchemas(target);
  }

  @ApiOperation('동적 폼 필드 추가')
  @UseMiddleware(AdminOnlyMiddleware)
  @Post('/form-schemas')
  async createFormSchema(@Body() body: any) {
    return this.adminService.createFormSchema(body);
  }

  @ApiOperation('동적 폼 필드 삭제')
  @UseMiddleware(AdminOnlyMiddleware)
  @Delete('/form-schemas/:id')
  async deleteFormSchema(@Param('id') id: string) {
    return this.adminService.deleteFormSchema(id);
  }
}
