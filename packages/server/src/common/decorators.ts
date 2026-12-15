import { METADATA_KEYS, MetadataStorage, type ParamMetadata, type Constructor } from '@vadi/common';
import type { SupportedLang, UserRole, UtilityRegion } from './models.js';

export interface AuthUser {
  sub: string;
  email: string;
  nickname: string;
  pictureUrl?: string;
  lineUserId?: string;
  firebaseUid?: string;
  authProvider?: 'local' | 'line' | 'firebase';
  role: UserRole;
  lang: SupportedLang;
  prefectureCode: string;
  utilityRegion: UtilityRegion;
}

export const CurrentUser = (): ParameterDecorator => {
  return (target, propertyKey, parameterIndex) => {
    const metadata: ParamMetadata = {
      index: parameterIndex,
      type: 'user',
      key: undefined,
      metatype: undefined,
    };
    const methodName = String(propertyKey);
    const existingParams: ParamMetadata[] =
      Reflect.getMetadata(METADATA_KEYS.PARAMS, target.constructor, methodName) || [];
    existingParams.push(metadata);
    Reflect.defineMetadata(METADATA_KEYS.PARAMS, existingParams, target.constructor, methodName);
    MetadataStorage.getInstance().addParam(
      target.constructor as Constructor,
      methodName,
      metadata,
    );
  };
};
