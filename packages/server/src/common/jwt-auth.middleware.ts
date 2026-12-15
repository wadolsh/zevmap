import { Injectable, VadiContext, UnauthorizedError, ForbiddenError } from '@vadi/core';
import type { IMiddleware, NextFn, VadiRequest, VadiResponse } from '@vadi/core';
import jwt from 'jsonwebtoken';
import type { AuthUser } from './decorators.js';

function extractBearerToken(req: VadiRequest): string | undefined {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const queryToken = req.query?.token;
  if (queryToken && typeof queryToken === 'string') {
    return queryToken.trim();
  }
  return undefined;
}

export function verifyJwtToken(token: string): AuthUser {
  const secret = process.env.JWT_SECRET || 'zevmap-dev-secret-change-in-production';
  const decoded = jwt.verify(token, secret) as AuthUser;
  if (!decoded || !decoded.sub) {
    throw new UnauthorizedError('유효하지 않은 토큰입니다.');
  }
  return decoded;
}

@Injectable()
export class JwtAuthMiddleware implements IMiddleware {
  async use(req: VadiRequest, _res: VadiResponse, next: NextFn): Promise<void> {
    const token = extractBearerToken(req);
    if (!token) {
      throw new UnauthorizedError('로그인이 필요합니다.');
    }
    try {
      const user = verifyJwtToken(token);
      const ctx = VadiContext.current();
      if (ctx) ctx.extras.set('user', user);
    } catch {
      throw new UnauthorizedError('인증 토큰이 유효하지 않거나 만료되었습니다.');
    }
    await next();
  }
}

@Injectable()
export class OptionalJwtMiddleware implements IMiddleware {
  async use(req: VadiRequest, _res: VadiResponse, next: NextFn): Promise<void> {
    const token = extractBearerToken(req);
    if (token) {
      try {
        const user = verifyJwtToken(token);
        const ctx = VadiContext.current();
        if (ctx) ctx.extras.set('user', user);
      } catch {
        // Optional auth ignores expired/invalid token
      }
    }
    await next();
  }
}

@Injectable()
export class TrustedOrAdminMiddleware implements IMiddleware {
  async use(req: VadiRequest, _res: VadiResponse, next: NextFn): Promise<void> {
    const token = extractBearerToken(req);
    if (!token) {
      throw new UnauthorizedError('인증이 필요합니다.');
    }
    let user: AuthUser;
    try {
      user = verifyJwtToken(token);
    } catch {
      throw new UnauthorizedError('인증 토큰이 유효하지 않거나 만료되었습니다.');
    }
    if (user.role !== 'trusted' && user.role !== 'admin') {
      throw new ForbiddenError('신뢰 유저(trusted) 또는 관리자(admin) 권한이 필요합니다.');
    }
    const ctx = VadiContext.current();
    if (ctx) ctx.extras.set('user', user);
    await next();
  }
}

@Injectable()
export class AdminOnlyMiddleware implements IMiddleware {
  async use(req: VadiRequest, _res: VadiResponse, next: NextFn): Promise<void> {
    const token = extractBearerToken(req);
    if (!token) {
      throw new UnauthorizedError('관리자 인증이 필요합니다.');
    }
    let user: AuthUser;
    try {
      user = verifyJwtToken(token);
    } catch {
      throw new UnauthorizedError('인증 토큰이 유효하지 않거나 만료되었습니다.');
    }
    if (user.role !== 'admin') {
      throw new ForbiddenError('관리자 권한이 필요합니다.');
    }
    const ctx = VadiContext.current();
    if (ctx) ctx.extras.set('user', user);
    await next();
  }
}
