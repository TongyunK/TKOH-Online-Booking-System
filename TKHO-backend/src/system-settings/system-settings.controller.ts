import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { Public } from '../auth/decorators/public.decorator';
import { AdminRoleGuard } from '../auth/guards/admin-role.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { UpdateAdministratorDto } from './dto/update-administrator.dto';
import { UpdateSystemSettingsDto } from './dto/update-system-settings.dto';
import { HkPublicHolidaysService } from './hk-public-holidays.service';
import { SystemSettingsService } from './system-settings.service';

@ApiTags('system-settings')
@ApiBearerAuth()
@Controller('api/system-settings')
export class SystemSettingsController {
  constructor(
    private readonly systemSettingsService: SystemSettingsService,
    private readonly hkPublicHolidaysService: HkPublicHolidaysService,
  ) {}

  /** 任意已登录用户可读：会话空闲自动登出策略 */
  @Get('session-policy')
  async getSessionPolicy() {
    return {
      userAutoLogoutMinutes:
        await this.systemSettingsService.getUserAutoLogoutMinutes(),
    };
  }

  /** 登录页：文档链接与 Points to Note 宽度等布局参数（无需登录） */
  @Public()
  @Get('login-docs')
  getLoginDocs() {
    return this.systemSettingsService.getLoginDocs();
  }

  /** 公开：Login / Header 品牌（名称、主题色、logo） */
  @Public()
  @Get('branding')
  getBranding() {
    return this.systemSettingsService.getBranding();
  }

  /** Admin：Display / Venue 功能开关 */
  @Get('features')
  @UseGuards(AdminRoleGuard)
  getFeatures() {
    return this.systemSettingsService.getFeatureFlags();
  }

  /** SuperAdmin：Administrator 设置 */
  @Get('administrator')
  @UseGuards(SuperAdminGuard)
  getAdministrator() {
    return this.systemSettingsService.getAdministrator();
  }

  @Put('administrator')
  @UseGuards(SuperAdminGuard)
  saveAdministrator(@Body() dto: UpdateAdministratorDto) {
    return this.systemSettingsService.saveAdministrator(dto);
  }

  @Post('administrator/logo')
  @UseGuards(SuperAdminGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: join(process.cwd(), 'uploads', 'branding'),
        filename: (_, file, cb) => {
          const ext = extname(file.originalname || '').toLowerCase();
          const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(
            ext,
          )
            ? ext
            : '.png';
          cb(
            null,
            `logo-${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExt}`,
          );
        },
      }),
      limits: { fileSize: 2 * 1024 * 1024 },
      fileFilter: (_, file, cb) => {
        const ok = [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
          'image/svg+xml',
        ].includes(file.mimetype);
        cb(
          ok ? null : new BadRequestException('Only jpg/png/webp/gif/svg allowed'),
          ok,
        );
      },
    }),
  )
  uploadAdministratorLogo(@UploadedFile() file: any) {
    if (!file) throw new BadRequestException('Image file is required');
    return this.systemSettingsService.saveAdministratorLogo(file.filename);
  }

  @Get()
  @UseGuards(AdminRoleGuard)
  async getSettings() {
    const settings = await this.systemSettingsService.getSettings();
    const { dataBackupSuperAdminReceivingEmail: _superAdminReceivingEmail, ...adminSettings } =
      settings;
    return {
      ...adminSettings,
      dataBackupReceivingEmail:
        this.systemSettingsService.primaryDataBackupReceivingEmail(
          settings.dataBackupReceivingEmail,
        ),
      hkPublicHolidaysSyncedAt:
        await this.hkPublicHolidaysService.getLatestSyncedAt(),
    };
  }

  @Put()
  @UseGuards(AdminRoleGuard)
  async saveSettings(@Body() dto: UpdateSystemSettingsDto) {
    const settings = await this.systemSettingsService.saveSettings(dto);
    if (dto.hkPublicHolidaysUrl != null) {
      await this.hkPublicHolidaysService.syncFromRemote('manual');
    }
    const { dataBackupSuperAdminReceivingEmail: _superAdminReceivingEmail, ...adminSettings } =
      settings;
    return {
      ...adminSettings,
      dataBackupReceivingEmail:
        this.systemSettingsService.primaryDataBackupReceivingEmail(
          settings.dataBackupReceivingEmail,
        ),
      hkPublicHolidaysSyncedAt:
        await this.hkPublicHolidaysService.getLatestSyncedAt(),
    };
  }

  @Post('sync-hk-holidays')
  @UseGuards(AdminRoleGuard)
  syncHkHolidays() {
    return this.hkPublicHolidaysService.syncFromRemote('manual');
  }
}
