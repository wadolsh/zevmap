import { Module } from '@vadi/core';
import { CommonModule } from '../../common/common.module.js';
import { GarageController } from './garage.controller.js';
import { GarageService } from './garage.service.js';

@Module({
  imports: [CommonModule],
  controllers: [GarageController],
  providers: [GarageService],
  exports: [GarageService],
})
export class GarageModule {}
