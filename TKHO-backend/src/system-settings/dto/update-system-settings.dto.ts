import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CORP_USER_ID_RULES,
  DATA_BACKUP_EMAIL_INTERVALS,
} from '../system-setting.keys';

export class UpdateSystemSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  userInactiveAfterMonths?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  userAutoLogoutMinutes?: number;

  @IsOptional()
  @IsString()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  hkPublicHolidaysUrl?: string;

  @IsOptional()
  @ValidateIf((_, value) => value != null && String(value).trim() !== '')
  @IsString()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  userGuideUrl?: string;

  @IsOptional()
  @ValidateIf((_, value) => value != null && String(value).trim() !== '')
  @IsString()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  operationsManualUrl?: string;

  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(100)
  loginPointsToNoteWidthPercent?: number;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'evDateUpdateTime must be HH:mm in 24-hour format',
  })
  evDateUpdateTime?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  evWeeklyBookingLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  venueBookingMinGapMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  venueMeetingEventTitleMaxLength?: number;

  @IsOptional()
  @IsBoolean()
  venueAdminBookingRequireApproval?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value != null && String(value).trim() !== '')
  @IsEmail()
  dataBackupReceivingEmail?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  dataBackupTimeSpan?: number;

  @IsOptional()
  @IsIn([...DATA_BACKUP_EMAIL_INTERVALS])
  dataBackupEmailInterval?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  dataBackupEmailWeekday?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dataBackupEmailMonthDay?: number;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'dataBackupEmailSendTime must be HH:mm in 24-hour format',
  })
  dataBackupEmailSendTime?: string;

  @IsOptional()
  @IsBoolean()
  dataBackupEmailEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  maxActiveUsers?: number;

  @IsOptional()
  @IsIn([...CORP_USER_ID_RULES])
  corpUserIdRule?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(64)
  corpUserIdMinLength?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(64)
  corpUserIdMaxLength?: number;

  @IsOptional()
  @ValidateIf((_, value) => value != null && String(value).trim() !== '')
  @IsEmail()
  dataBackupSendingEmail?: string;

  @IsOptional()
  @IsString()
  dataBackupSendingEmailHost?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  dataRetentionMonths?: number;

  @IsOptional()
  @ValidateIf((_, value) => value != null && String(value).trim() !== '')
  @IsEmail()
  dataRetentionOpsEmail?: string;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(120_000)
  mergeDisplayRotateIntervalMs?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(300)
  mergeDisplayTickerDurationSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(10_000)
  @Max(300_000)
  displayDataPollIntervalMs?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  appSystemName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#([0-9A-Fa-f]{6})$/, {
    message: 'appThemePrimary must be a hex color like #0A3D1F',
  })
  appThemePrimary?: string;
}
