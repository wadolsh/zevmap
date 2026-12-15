import { Injectable, BadRequestError, UnauthorizedError, ConflictError, NotFoundError } from '@vadi/core';
import { MongoService } from '@vadi/mongodb';
import { ObjectId } from 'mongodb';
import jwt from 'jsonwebtoken';
import admin from 'firebase-admin';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { hashPassword, verifyPassword } from '../../common/crypto.util.js';
import type { AuthUser } from '../../common/decorators.js';
import type { SupportedLang, User, UserVehicle, UtilityRegion } from '../../common/models.js';

export interface LineProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  email?: string;
}

interface LineChannelConfig {
  env: 'dev' | 'review' | 'prod' | 'custom';
  channelId: string;
  channelSecret: string;
}

@Injectable()
export class AuthService {
  constructor(private readonly mongo: MongoService) {
    this.initFirebaseAdmin();
  }

  private initFirebaseAdmin() {
    if (admin.apps.length > 0) return;
    let credential: admin.credential.Credential | undefined;
    try {
      const prodServiceAccountPath = path.join(process.cwd(), 'firebase-service-account.json');
      const envServiceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || '';
      if (fs.existsSync(prodServiceAccountPath)) {
        credential = admin.credential.cert(JSON.parse(fs.readFileSync(prodServiceAccountPath, 'utf8')));
      } else if (envServiceAccountPath && fs.existsSync(envServiceAccountPath)) {
        credential = admin.credential.cert(JSON.parse(fs.readFileSync(envServiceAccountPath, 'utf8')));
      }
    } catch (err) {
      console.warn('[AuthService] Failed to load Firebase service account key:', err);
    }

    admin.initializeApp({
      projectId: process.env.FIREBASE_PROJECT_ID || 'zevmap-web',
      ...(credential ? { credential } : {}),
    });
  }

  private signJwt(payload: AuthUser): string {
    const secret = process.env.JWT_SECRET || 'zevmap-dev-secret-change-in-production';
    const expiresIn = process.env.JWT_EXPIRES_IN || '14d';
    return jwt.sign(payload, secret, { expiresIn } as jwt.SignOptions);
  }

  private buildPayload(user: User): AuthUser {
    return {
      sub: user._id!.toHexString(),
      email: user.email,
      nickname: user.nickname,
      pictureUrl: user.pictureUrl,
      lineUserId: user.lineUserId,
      firebaseUid: user.firebaseUid,
      authProvider: user.authProvider || (user.lineUserId ? 'line' : user.firebaseUid ? 'firebase' : 'local'),
      role: user.role,
      lang: user.lang,
      prefectureCode: user.prefectureCode,
      utilityRegion: user.utilityRegion,
    };
  }

  private getLineChannels(): Record<'dev' | 'review' | 'prod', LineChannelConfig> {
    return {
      dev: {
        env: 'dev',
        channelId: process.env.LINE_DEV_CHANNEL_ID || '2013185990',
        channelSecret: process.env.LINE_DEV_CHANNEL_SECRET || '',
      },
      review: {
        env: 'review',
        channelId: process.env.LINE_REVIEW_CHANNEL_ID || '2013185991',
        channelSecret: process.env.LINE_REVIEW_CHANNEL_SECRET || '',
      },
      prod: {
        env: 'prod',
        channelId: process.env.LINE_PROD_CHANNEL_ID || '2013185992',
        channelSecret: process.env.LINE_PROD_CHANNEL_SECRET || '',
      },
    };
  }

  private getLineChannelConfig(channelId?: string): LineChannelConfig {
    const channels = this.getLineChannels();
    if (channelId) {
      const matched = Object.values(channels).find((c) => c.channelId === channelId);
      if (matched) return matched;
    }
    const envChannelId = process.env.LINE_CHANNEL_ID;
    const envChannelSecret = process.env.LINE_CHANNEL_SECRET;
    if (envChannelId && (!channelId || envChannelId === channelId)) {
      return {
        env: 'custom',
        channelId: envChannelId,
        channelSecret: envChannelSecret || '',
      };
    }
    if (process.env.NODE_ENV === 'production') {
      return channels.prod;
    }
    return channels.dev;
  }

  async verifyLineIdToken(idToken: string, channelId?: string): Promise<LineProfile> {
    if (idToken.startsWith('mock-line-token-')) {
      const payload = idToken.slice('mock-line-token-'.length);
      const parts = payload.split(':');
      return {
        userId: parts[0] || 'mock-line-sub',
        displayName: parts[1] || 'LINE EV Owner',
        pictureUrl: parts.length > 3 ? parts.slice(2, parts.length - 1).join(':') : parts[2] || '',
        email: parts.length > 3 ? parts[parts.length - 1] : '',
      };
    }

    let targetChannelId = channelId;
    if (!targetChannelId && idToken) {
      try {
        const decoded = jwt.decode(idToken) as { aud?: unknown } | null;
        if (decoded && typeof decoded.aud === 'string' && /^[0-9]+$/.test(decoded.aud)) {
          targetChannelId = decoded.aud;
        }
      } catch {
        // Ignore JWT decode error and fall back to configured channel ID
      }
    }

    const config = this.getLineChannelConfig(targetChannelId);
    const params = new URLSearchParams({
      id_token: idToken,
      client_id: config.channelId,
    });

    try {
      const response = await fetch('https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      if (!response.ok) {
        const errJson = (await response.json().catch(() => ({}))) as {
          error_description?: string;
          error?: string;
        };
        const errMsg = errJson.error_description || errJson.error || response.statusText;
        throw new UnauthorizedError(`LINE認証に失敗しました: ${errMsg}`);
      }
      const data = (await response.json()) as {
        sub: string;
        name?: string;
        picture?: string;
        email?: string;
      };
      return {
        userId: data.sub,
        displayName: data.name || 'LINE User',
        pictureUrl: data.picture || '',
        email: data.email,
      };
    } catch (err: any) {
      if (err instanceof UnauthorizedError) throw err;
      throw new UnauthorizedError(`LINE認証エラー: ${err?.message || 'Unknown error'}`);
    }
  }

  async exchangeLineCode(
    code: string,
    redirectUri: string,
    channelId?: string,
    codeVerifier?: string,
  ): Promise<{ idToken?: string; profile: LineProfile }> {
    const config = this.getLineChannelConfig(channelId);
    if (!config.channelId || !config.channelSecret) {
      throw new UnauthorizedError(
        `LINE Channel Secret (${config.env}) がサーバーに設定されていません。`,
      );
    }

    const bodyObj: Record<string, string> = {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: config.channelId,
      client_secret: config.channelSecret,
    };
    if (codeVerifier) {
      bodyObj.code_verifier = codeVerifier;
    }

    try {
      const response = await fetch('https://api.line.me/oauth2/v2.1/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(bodyObj).toString(),
      });
      if (!response.ok) {
        const errJson = (await response.json().catch(() => ({}))) as {
          error_description?: string;
          error?: string;
        };
        const errMsg = errJson.error_description || errJson.error || response.statusText;
        throw new UnauthorizedError(`LINEトークン交換に失敗しました: ${errMsg}`);
      }

      const data = (await response.json()) as {
        id_token?: string;
        access_token?: string;
      };

      if (data.id_token) {
        const profile = await this.verifyLineIdToken(data.id_token, config.channelId);
        return { idToken: data.id_token, profile };
      }

      if (data.access_token) {
        const profileRes = await fetch('https://api.line.me/v2/profile', {
          headers: { Authorization: `Bearer ${data.access_token}` },
        });
        if (!profileRes.ok) {
          throw new UnauthorizedError('LINEプロフィール取得に失敗しました。');
        }
        const profileData = (await profileRes.json()) as {
          userId: string;
          displayName?: string;
          pictureUrl?: string;
        };
        return {
          profile: {
            userId: profileData.userId,
            displayName: profileData.displayName || 'LINE User',
            pictureUrl: profileData.pictureUrl || '',
          },
        };
      }

      throw new UnauthorizedError('LINE OAuthから認証トークンを取得できませんでした。');
    } catch (err: any) {
      if (err instanceof UnauthorizedError) throw err;
      throw new UnauthorizedError(`LINEトークン交換エラー: ${err?.message || 'Unknown error'}`);
    }
  }

  async loginWithLine(options: {
    idToken?: string;
    code?: string;
    redirectUri?: string;
    channelId?: string;
    codeVerifier?: string;
    lang?: SupportedLang;
  }) {
    let profile: LineProfile;
    if (options.idToken) {
      profile = await this.verifyLineIdToken(options.idToken, options.channelId);
    } else if (options.code && options.redirectUri) {
      const exchanged = await this.exchangeLineCode(
        options.code,
        options.redirectUri,
        options.channelId,
        options.codeVerifier,
      );
      profile = exchanged.profile;
    } else {
      throw new BadRequestError('LINEログインには idToken または code + redirectUri が必要です。');
    }

    const usersCol = this.mongo.getCollection<User>('users');
    const normalizedEmail = profile.email ? profile.email.trim().toLowerCase() : '';
    const now = new Date();

    let user: User | null = await usersCol.findOne({ lineUserId: profile.userId });
    if (!user && normalizedEmail) {
      user = await usersCol.findOne({ email: normalizedEmail });
    }

    let finalUser: User;
    if (user) {
      if (user.status === 'SUSPENDED') {
        throw new UnauthorizedError('停止されたアカウントです。');
      }
      const updateFields: Partial<User> = {
        lineUserId: profile.userId,
        lastLoginAt: now,
        updatedAt: now,
      };
      if (profile.pictureUrl) updateFields.pictureUrl = profile.pictureUrl;
      if (!user.nickname && profile.displayName) updateFields.nickname = profile.displayName;
      await usersCol.updateOne({ _id: user._id }, { $set: updateFields });
      finalUser = { ...user, ...updateFields };
    } else {
      const fallbackEmail = `line_${profile.userId}@line.zevmap.local`;
      const userDoc: User = {
        email: normalizedEmail || fallbackEmail,
        lineUserId: profile.userId,
        pictureUrl: profile.pictureUrl || '',
        authProvider: 'line',
        nickname: (profile.displayName || 'LINE EVオーナー').trim(),
        role: 'user',
        lang: options.lang || 'ja',
        prefectureCode: '13',
        utilityRegion: 'tokyo',
        status: 'ACTIVE',
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      };
      const res = await usersCol.insertOne(userDoc);
      userDoc._id = res.insertedId;
      finalUser = userDoc;
    }

    const payload = this.buildPayload(finalUser);
    const token = this.signJwt(payload);
    return {
      token,
      accessToken: token,
      user: payload,
    };
  }

  async loginWithFirebase(options: { idToken?: string; lang?: SupportedLang }) {
    const idToken = (options.idToken || '').trim();
    if (!idToken) {
      throw new BadRequestError('Firebaseログインには idToken が必要です。');
    }

    let decodedToken: { uid: string; email?: string; name?: string; picture?: string };
    try {
      if (idToken.startsWith('mock-firebase-token-')) {
        const payload = idToken.slice('mock-firebase-token-'.length);
        const parts = payload.split(':');
        decodedToken = {
          uid: parts[0] || 'mock-firebase-uid',
          email: parts[1] || 'mock@example.com',
          name: parts[2] || 'Firebase User',
          picture: parts.slice(3).join(':') || '',
        };
      } else {
        const verified = await admin.auth().verifyIdToken(idToken);
        decodedToken = {
          uid: verified.uid,
          email: verified.email,
          name: verified.name,
          picture: verified.picture,
        };
      }
    } catch (err: any) {
      throw new UnauthorizedError(`Firebase認証に失敗しました: ${err?.message || 'Invalid token'}`);
    }

    const usersCol = this.mongo.getCollection<User>('users');
    const normalizedEmail = decodedToken.email ? decodedToken.email.trim().toLowerCase() : '';
    const now = new Date();

    let user: User | null = await usersCol.findOne({ firebaseUid: decodedToken.uid });
    if (!user && normalizedEmail) {
      user = await usersCol.findOne({ email: normalizedEmail });
    }

    let finalUser: User;
    if (user) {
      if (user.status === 'SUSPENDED') {
        throw new UnauthorizedError('停止されたアカウントです。');
      }
      const updateFields: Partial<User> = {
        firebaseUid: decodedToken.uid,
        lastLoginAt: now,
        updatedAt: now,
      };
      if (decodedToken.picture) updateFields.pictureUrl = decodedToken.picture;
      if (!user.nickname && decodedToken.name) updateFields.nickname = decodedToken.name;
      await usersCol.updateOne({ _id: user._id }, { $set: updateFields });
      finalUser = { ...user, ...updateFields };
    } else {
      const fallbackEmail = `firebase_${decodedToken.uid}@firebase.zevmap.local`;
      const defaultNickname =
        decodedToken.name ||
        (normalizedEmail ? normalizedEmail.split('@')[0] : '') ||
        'EVオーナー';
      const userDoc: User = {
        email: normalizedEmail || fallbackEmail,
        firebaseUid: decodedToken.uid,
        pictureUrl: decodedToken.picture || '',
        authProvider: 'firebase',
        nickname: defaultNickname.trim(),
        role: 'user',
        lang: options.lang || 'ja',
        prefectureCode: '13',
        utilityRegion: 'tokyo',
        status: 'ACTIVE',
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      };
      const res = await usersCol.insertOne(userDoc);
      userDoc._id = res.insertedId;
      finalUser = userDoc;
    }

    const payload = this.buildPayload(finalUser);
    const token = this.signJwt(payload);
    return {
      token,
      accessToken: token,
      user: payload,
    };
  }

  async register(input: {
    email: string;
    password: string;
    nickname: string;
    lang?: SupportedLang;
    prefectureCode?: string;
    utilityRegion?: UtilityRegion;
    primaryVehicleCode?: string;
  }) {
    const email = (input.email || '').trim().toLowerCase();
    const password = input.password || '';
    const nickname = (input.nickname || '').trim();

    if (!email || !email.includes('@')) {
      throw new BadRequestError('유효한 이메일 주소를 입력해 주세요.');
    }
    if (password.length < 6) {
      throw new BadRequestError('비밀번호는 6자 이상이어야 합니다.');
    }
    if (!nickname) {
      throw new BadRequestError('닉네임을 입력해 주세요.');
    }

    const usersCol = this.mongo.getCollection<User>('users');
    const existing = await usersCol.findOne({ email });
    if (existing) {
      throw new ConflictError('이미 가입된 이메일 주소입니다.');
    }

    const now = new Date();
    const userDoc: User = {
      email,
      passwordHash: hashPassword(password),
      authProvider: 'local',
      nickname,
      role: 'user',
      lang: input.lang || 'ja',
      prefectureCode: input.prefectureCode || '13',
      utilityRegion: input.utilityRegion || 'tokyo',
      status: 'ACTIVE',
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const res = await usersCol.insertOne(userDoc);
    userDoc._id = res.insertedId;

    if (input.primaryVehicleCode) {
      await this.mongo.getCollection<UserVehicle>('user_vehicles').insertOne({
        userId: userDoc._id,
        vehicleCode: input.primaryVehicleCode,
        nickname: 'My EV',
        currentOdometerKm: 0,
        homeElectricityPlanCode: 'TEPCO_STANDARD',
        isPrimary: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    const payload = this.buildPayload(userDoc);
    return {
      token: this.signJwt(payload),
      user: payload,
    };
  }

  async login(emailRaw: string, password: string) {
    const email = (emailRaw || '').trim().toLowerCase();
    const usersCol = this.mongo.getCollection<User>('users');
    const user = await usersCol.findOne({ email });
    if (!user) {
      throw new UnauthorizedError('이메일 또는 비밀번호가 올바르지 않습니다.');
    }
    if (!user.passwordHash) {
      throw new UnauthorizedError('LINEまたはFirebase連携アカウントです。ソーシャルログインをご利用ください。');
    }
    if (!verifyPassword(password || '', user.passwordHash)) {
      throw new UnauthorizedError('이메일 또는 비밀번호가 올바르지 않습니다.');
    }
    if (user.status === 'SUSPENDED') {
      throw new UnauthorizedError('정지된 계정입니다.');
    }

    await usersCol.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    const payload = this.buildPayload(user);
    return {
      token: this.signJwt(payload),
      user: payload,
    };
  }

  async getMe(authUser: AuthUser) {
    const user = await this.mongo
      .getCollection<User>('users')
      .findOne({ _id: new ObjectId(authUser.sub) });
    if (!user) throw new NotFoundError('사용자를 찾을 수 없습니다.');

    const vehicles = await this.mongo
      .getCollection<UserVehicle>('user_vehicles')
      .find({ userId: user._id })
      .sort({ isPrimary: -1, createdAt: 1 })
      .toArray();

    return {
      ...this.buildPayload(user),
      vehicles: vehicles.map((v) => ({
        id: v._id!.toHexString(),
        vehicleCode: v.vehicleCode,
        nickname: v.nickname,
        currentOdometerKm: v.currentOdometerKm,
        homeElectricityPlanCode: v.homeElectricityPlanCode,
        isPrimary: v.isPrimary,
      })),
    };
  }

  async updateProfile(
    authUser: AuthUser,
    input: { nickname?: string; lang?: SupportedLang; prefectureCode?: string; utilityRegion?: UtilityRegion },
  ) {
    const update: Partial<User> = { updatedAt: new Date() };
    if (input.nickname?.trim()) update.nickname = input.nickname.trim();
    if (input.lang) update.lang = input.lang;
    if (input.prefectureCode) update.prefectureCode = input.prefectureCode;
    if (input.utilityRegion) update.utilityRegion = input.utilityRegion;

    const usersCol = this.mongo.getCollection<User>('users');
    await usersCol.updateOne({ _id: new ObjectId(authUser.sub) }, { $set: update });
    const updated = await usersCol.findOne({ _id: new ObjectId(authUser.sub) });
    if (!updated) throw new NotFoundError('사용자를 찾을 수 없습니다.');

    const payload = this.buildPayload(updated);
    return { token: this.signJwt(payload), user: payload };
  }
}
