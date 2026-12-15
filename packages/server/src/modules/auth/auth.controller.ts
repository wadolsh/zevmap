import { Controller, Get, Post, Put, Body, UseMiddleware } from '@vadi/core';
import { UseAop } from '@vadi/aop';
import { ApiTag, ApiOperation, ApiProperty } from '@vadi/swagger';
import { ExceptionAspect } from '@vadi/exception';
import { CurrentUser, type AuthUser } from '../../common/decorators.js';
import { JwtAuthMiddleware } from '../../common/jwt-auth.middleware.js';
import { AuthService } from './auth.service.js';
import type { SupportedLang, UtilityRegion } from '../../common/models.js';

export class RegisterDto {
  @ApiProperty({ required: true }) email: string = '';
  @ApiProperty({ required: true }) password: string = '';
  @ApiProperty({ required: true }) nickname: string = '';
  @ApiProperty() lang?: SupportedLang;
  @ApiProperty() prefectureCode?: string;
  @ApiProperty() utilityRegion?: UtilityRegion;
  @ApiProperty() primaryVehicleCode?: string;
}

export class LoginDto {
  @ApiProperty({ required: true }) email: string = '';
  @ApiProperty({ required: true }) password: string = '';
}

export class LineLoginDto {
  @ApiProperty() idToken?: string;
  @ApiProperty() code?: string;
  @ApiProperty() redirectUri?: string;
  @ApiProperty() channelId?: string;
  @ApiProperty() codeVerifier?: string;
  @ApiProperty() lang?: SupportedLang;
}

export class FirebaseLoginDto {
  @ApiProperty({ required: true }) idToken: string = '';
  @ApiProperty() lang?: SupportedLang;
}

@ApiTag('auth')
@Controller('/api/auth')
@UseAop(ExceptionAspect)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiOperation('서버 헬스체크')
  @Get('/health')
  health() {
    return {
      status: 'ok',
      service: 'zevmap-server',
      domain: 'zevmap.com',
      timestamp: new Date().toISOString(),
    };
  }

  @ApiOperation('회원가입')
  @Post('/register')
  async register(@Body(RegisterDto) body: RegisterDto) {
    return this.authService.register(body);
  }

  @ApiOperation('이메일/비밀번호 로그인')
  @Post('/login')
  async login(@Body(LoginDto) body: LoginDto) {
    return this.authService.login(body.email, body.password);
  }

  @ApiOperation('LINE 로그인 (OAuth 2.1 Code 또는 LIFF idToken)')
  @Post('/line')
  async loginWithLine(@Body(LineLoginDto) body: LineLoginDto) {
    return this.authService.loginWithLine(body);
  }

  @ApiOperation('Firebase 로그인 (Google / Apple / Email idToken)')
  @Post('/firebase')
  async loginWithFirebase(@Body(FirebaseLoginDto) body: FirebaseLoginDto) {
    return this.authService.loginWithFirebase(body);
  }

  @ApiOperation('내 프로필 및 보유 차량 조회')
  @UseMiddleware(JwtAuthMiddleware)
  @Get('/me')
  async getMe(@CurrentUser() user: AuthUser) {
    return this.authService.getMe(user);
  }

  @ApiOperation('프로필 수정')
  @UseMiddleware(JwtAuthMiddleware)
  @Put('/me')
  async updateProfile(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.authService.updateProfile(user, body);
  }
}
