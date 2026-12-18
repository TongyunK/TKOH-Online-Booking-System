import { Module } from '@nestjs/common';
import { DisplayEventsModule } from '../display-events/display-events.module';
import { HkPublicHolidaysService } from './hk-public-holidays.service';
import { SystemSettingsController } from './system-settings.controller';
import { SystemSettingsService } from './system-settings.service';

@Module({
  imports: [DisplayEventsModule],
  controllers: [SystemSettingsController],
  providers: [SystemSettingsService, HkPublicHolidaysService],
  exports: [SystemSettingsService, HkPublicHolidaysService],
})
export class SystemSettingsModule {}
