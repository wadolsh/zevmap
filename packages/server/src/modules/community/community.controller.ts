import { Controller, Get, Post, Delete, Body, Param, Query, UseMiddleware } from '@vadi/core';
import { UseAop } from '@vadi/aop';
import { ApiTag, ApiOperation } from '@vadi/swagger';
import { ExceptionAspect } from '@vadi/exception';
import { CurrentUser, type AuthUser } from '../../common/decorators.js';
import { JwtAuthMiddleware } from '../../common/jwt-auth.middleware.js';
import { CommunityService } from './community.service.js';

@ApiTag('community')
@Controller('/api/v1/community')
@UseAop(ExceptionAspect)
export class CommunityController {
  constructor(private readonly communityService: CommunityService) {}

  @ApiOperation('커뮤니티 게시글 목록 조회 (페이지네이션·정렬·검색)')
  @Get('/posts')
  async listPosts(
    @Query('boardType') boardType?: string,
    @Query('vehicleCode') vehicleCode?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.communityService.listPosts({
      boardType,
      vehicleCode,
      search,
      sortBy,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 12,
    });
  }

  @ApiOperation('게시글 상세 조회')
  @Get('/posts/:id')
  async getPost(@Param('id') id: string) {
    return this.communityService.getPost(id);
  }

  @ApiOperation('게시글 작성')
  @UseMiddleware(JwtAuthMiddleware)
  @Post('/posts')
  async createPost(@Body() body: any, @CurrentUser() user: AuthUser) {
    return this.communityService.createPost(body, user);
  }

  @ApiOperation('게시글 삭제')
  @UseMiddleware(JwtAuthMiddleware)
  @Delete('/posts/:id')
  async deletePost(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.communityService.deletePost(id, user);
  }

  @ApiOperation('게시글 좋아요 토글')
  @UseMiddleware(JwtAuthMiddleware)
  @Post('/posts/:id/like')
  async toggleLike(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.communityService.toggleLike(id, user);
  }

  @ApiOperation('게시글 댓글 목록 (페이지네이션·정렬)')
  @Get('/posts/:id/comments')
  async listComments(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sortBy') sortBy?: string,
  ) {
    return this.communityService.listComments(
      id,
      page ? Number(page) : 1,
      limit ? Number(limit) : 10,
      sortBy || 'oldest',
    );
  }

  @ApiOperation('댓글 작성')
  @UseMiddleware(JwtAuthMiddleware)
  @Post('/posts/:id/comments')
  async createComment(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthUser,
  ) {
    return this.communityService.createComment(id, body?.content || '', user);
  }
}
