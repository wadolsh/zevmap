import { Module } from '@vadi/core';
import { ExceptionModule } from '@vadi/exception';
import { ConfigModule } from '@vadi/config';
import { CommonModule } from './common/common.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { StationsModule } from './modules/stations/stations.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { EnergyModule } from './modules/energy/energy.module.js';
import { GarageModule } from './modules/garage/garage.module.js';
import { CommunityModule } from './modules/community/community.module.js';
import { AdminModule } from './modules/admin/admin.module.js';

@Module({
  imports: [
    ExceptionModule,
    ConfigModule,
    CommonModule,
    AuthModule,
    StationsModule,
    CatalogModule,
    EnergyModule,
    GarageModule,
    CommunityModule,
    AdminModule,
  ],
  controllers: [],
  providers: [],
  middlewares: [],
})
export class AppModule {}
