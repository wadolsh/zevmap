import { Module } from '@vadi/core';
import { CommonModule } from '../../common/common.module.js';
import { EnergyController } from './energy.controller.js';
import { EnergyService } from './energy.service.js';

@Module({
  imports: [CommonModule],
  controllers: [EnergyController],
  providers: [EnergyService],
  exports: [EnergyService],
})
export class EnergyModule {}
