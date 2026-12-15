import { Module } from '@vadi/core';
import {
  JwtAuthMiddleware,
  OptionalJwtMiddleware,
  TrustedOrAdminMiddleware,
  AdminOnlyMiddleware,
} from './jwt-auth.middleware.js';

@Module({
  providers: [
    JwtAuthMiddleware,
    OptionalJwtMiddleware,
    TrustedOrAdminMiddleware,
    AdminOnlyMiddleware,
  ],
  exports: [
    JwtAuthMiddleware,
    OptionalJwtMiddleware,
    TrustedOrAdminMiddleware,
    AdminOnlyMiddleware,
  ],
})
export class CommonModule {}
