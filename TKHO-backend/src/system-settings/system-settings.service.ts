import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import {
  decryptSettingSecret,
  encryptSettingSecret,
  isEncryptedSettingSecret,
} from '../common/settings-secret.crypto';
import {
  CorpUserIdPolicy,
  CorpUserIdRule,
  parseCorpUserIdPolicy,
  parseCorpUserIdRule,
} from '../common/corp-user-id-rule';
import { getMeetingEventTitleUnitLength } from '../common/meeting-event-title-length';
import { UpdateAdministratorDto } from './dto/update-administrator.dto';
import { UpdateSystemSettingsDto } from './dto/update-system-settings.dto';
import {
  ADMIN_UI_OPEN_KEYS_META_KEY,
  ADMINISTRATOR_PAGE_UPDATED_AT_KEY,
  ADMIN_UI_VIRTUAL_OPEN_FIELDS,
  SYSTEM_SETTINGS_PAGE_UPDATED_AT_KEY,
  SYSTEM_SETTING_DEFAULT_ADMIN_OPEN_KEYS,
  SYSTEM_SETTING_DEFAULTS,
  SYSTEM_SETTING_DESCRIPTIONS,
  SYSTEM_SETTING_FIELD,
  SYSTEM_SETTING_KEY_BY_FIELD,
  SYSTEM_SETTING_NEVER_ADMIN_OPEN_KEYS,
  SYSTEM_SETTING_OPENABLE_KEYS,
  SystemSettingKey,
  SystemSettingKeyName,
} from './system-setting.keys';
import { isSuperAdminAuth } from '../auth/super-admin.util';
import { DisplayEventsService } from '../display-events/display-events.service';
import { DisplayConfigKey } from '../display-management/display-config.keys';

const DEFAULT_INACTIVE_AFTER_MONTHS = 6;
const DEFAULT_AUTO_LOGOUT_MINUTES = 30;
const DEFAULT_THEME_PRIMARY = '#0A3D1F';
const BRANDING_UPLOADS_BASE = '/api/uploads/branding/';
const WISE_DISPLAY_TYPES = new Set(['wise', 'light']);
const WISE_REVERT_KEY_PREFIX = 'wise_revert.';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SettingsMap = Map<string, string>;

@Injectable()
export class SystemSettingsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly displayEvents: DisplayEventsService,
  ) {}

  async onModuleInit() {
    await this.revertWiseDisplayTypesIfDisabled();
    await this.migrateCombinedReceivingEmailsIfNeeded();
  }

  private resolveInactiveAfterMonthsFromEnv(): number {
    const raw = Number.parseInt(
      String(process.env.USER_INACTIVE_AFTER_MONTHS ?? '').trim(),
      10,
    );
    if (Number.isFinite(raw) && raw > 0) return raw;
    return DEFAULT_INACTIVE_AFTER_MONTHS;
  }

  private async loadSettingsMap(): Promise<SettingsMap> {
    const rows = await this.prisma.system_settings.findMany();
    return new Map(rows.map((r) => [r.setting_key, r.setting_value ?? '']));
  }

  private getSetting(map: SettingsMap, key: SystemSettingKeyName): string {
    const value = map.get(key);
    if (value !== undefined && value !== '') return value;
    return SYSTEM_SETTING_DEFAULTS[key] ?? '';
  }

  private toAdminOpenField(key: string): string {
    return SYSTEM_SETTING_FIELD[key as SystemSettingKeyName] ?? key;
  }

  private normalizeAdminOpenKeys(raw: unknown): string[] {
    const allowed = new Set<string>(SYSTEM_SETTING_OPENABLE_KEYS);
    const never = new Set<string>(SYSTEM_SETTING_NEVER_ADMIN_OPEN_KEYS);
    const virtual = new Set<string>(ADMIN_UI_VIRTUAL_OPEN_FIELDS);
    const input = Array.isArray(raw) ? raw : [];
    const resolved: string[] = [];
    for (const item of input) {
      const text = String(item ?? '').trim();
      if (!text) continue;
      if (virtual.has(text)) {
        if (!resolved.includes(text)) resolved.push(text);
        continue;
      }
      const asKey =
        (SYSTEM_SETTING_KEY_BY_FIELD[text] as SystemSettingKeyName | undefined) ||
        (allowed.has(text) ? (text as SystemSettingKeyName) : undefined);
      if (!asKey || never.has(asKey) || !allowed.has(asKey)) continue;
      if (!resolved.includes(asKey)) resolved.push(asKey);
    }
    return resolved;
  }

  private parseAdminOpenKeysFromMap(map: SettingsMap): string[] {
    const raw = map.get(ADMIN_UI_OPEN_KEYS_META_KEY);
    if (raw == null || String(raw).trim() === '') {
      return [
        ...SYSTEM_SETTING_DEFAULT_ADMIN_OPEN_KEYS,
        ...ADMIN_UI_VIRTUAL_OPEN_FIELDS,
      ];
    }
    try {
      const parsed = JSON.parse(String(raw));
      const normalized = this.normalizeAdminOpenKeys(parsed);
      return normalized.length
        ? normalized
        : [
            ...SYSTEM_SETTING_DEFAULT_ADMIN_OPEN_KEYS,
            ...ADMIN_UI_VIRTUAL_OPEN_FIELDS,
          ];
    } catch {
      return [
        ...SYSTEM_SETTING_DEFAULT_ADMIN_OPEN_KEYS,
        ...ADMIN_UI_VIRTUAL_OPEN_FIELDS,
      ];
    }
  }

  async getAdminOpenKeys(): Promise<string[]> {
    const map = await this.ensureDefaultSettings();
    return this.parseAdminOpenKeysFromMap(map);
  }

  async getAdminOpenFields(): Promise<string[]> {
    const keys = await this.getAdminOpenKeys();
    return keys.map((key) => this.toAdminOpenField(key));
  }

  async assertCanEditBookingDateRange(
    auth: { isSuperAdmin?: boolean; role?: string } | null | undefined,
    field: 'evBookingDateRange' | 'venueBookingDateRange',
  ) {
    if (isSuperAdminAuth(auth)) return;
    const openFields = await this.getAdminOpenFields();
    if (!openFields.includes(field)) {
      throw new ForbiddenException(
        'Booking Date Range is not open to Admin. Ask a SuperAdmin to enable it in Administrator.',
      );
    }
  }

  private async upsertAdminOpenKeys(keys: string[]) {
    const normalized = this.normalizeAdminOpenKeys(keys);
    await this.prisma.system_settings.upsert({
      where: { setting_key: ADMIN_UI_OPEN_KEYS_META_KEY },
      create: {
        setting_key: ADMIN_UI_OPEN_KEYS_META_KEY,
        setting_value: JSON.stringify(normalized),
        description:
          'JSON array of system_settings keys open to Admin System Settings UI',
        updated_at: new Date(),
      },
      update: {
        setting_value: JSON.stringify(normalized),
        updated_at: new Date(),
      },
    });
  }

  private assertAdminCanEditField(field: string, openKeys: Set<string>) {
    const key = SYSTEM_SETTING_KEY_BY_FIELD[field];
    if (!key || !openKeys.has(key)) {
      throw new BadRequestException(
        `Setting "${field}" is not open to Admin. Ask a SuperAdmin to enable it in Administrator.`,
      );
    }
  }

  private async ensureDefaultSettings(): Promise<SettingsMap> {
    const map = await this.loadSettingsMap();
    const missing = (
      Object.keys(SYSTEM_SETTING_DEFAULTS) as SystemSettingKeyName[]
    ).filter((key) => !map.has(key));
    if (!missing.length) {
      await this.migratePlaintextEncryptedSettings(map);
      return map;
    }

    const now = new Date();
    await this.prisma.$transaction(
      missing.map((key) =>
        this.prisma.system_settings.upsert({
          where: { setting_key: key },
          create: {
            setting_key: key,
            setting_value: SYSTEM_SETTING_DEFAULTS[key],
            description: SYSTEM_SETTING_DESCRIPTIONS[key],
            updated_at: now,
          },
          update: {},
        }),
      ),
    );
    const refreshed = await this.loadSettingsMap();
    await this.migratePlaintextEncryptedSettings(refreshed);
    return refreshed;
  }

  private parseInactiveAfterMonths(raw: string): number | null {
    const months = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(months) && months > 0) return months;
    return null;
  }

  private parseAutoLogoutMinutes(raw: string): number | null {
    const minutes = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(minutes) && minutes >= 1 && minutes <= 1440) {
      return minutes;
    }
    return null;
  }

  private parseMaxActiveUsers(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1 && value <= 100000) {
      return value;
    }
    return null;
  }

  private parseEvDateUpdateTime(raw: string): string | null {
    const value = String(raw ?? '').trim();
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return value;
    return null;
  }

  private parseEvWeeklyBookingLimit(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1 && value <= 7) return value;
    return null;
  }

  private parseLoginPointsToNoteWidthPercent(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 40 && value <= 100) return value;
    return null;
  }

  private parseVenueBookingMinGapMinutes(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 0 && value <= 120) return value;
    return null;
  }

  private parseVenueMeetingEventTitleMaxLength(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1 && value <= 500) return value;
    return null;
  }

  private parseMergeDisplayRotateIntervalMs(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1000 && value <= 120_000) return value;
    return null;
  }

  private parseMergeDisplayTickerDurationSeconds(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 5 && value <= 300) return value;
    return null;
  }

  private parseDisplayDataPollIntervalMs(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 10_000 && value <= 300_000) {
      return value;
    }
    return null;
  }

  private parseDataBackupTimeSpan(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1 && value <= 365) return value;
    return null;
  }

  private parseDataBackupEmailInterval(raw: string): string | null {
    const value = String(raw ?? '').trim().toLowerCase();
    if (value === 'daily' || value === 'weekly' || value === 'monthly') {
      return value;
    }
    return null;
  }

  private parseDataBackupEmailWeekday(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1 && value <= 7) return value;
    return null;
  }

  private parseDataBackupEmailMonthDay(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1 && value <= 31) return value;
    return null;
  }

  private parseDataBackupEmailSendTime(raw: string): string | null {
    const value = String(raw ?? '').trim();
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return value;
    return null;
  }

  private parseDataBackupEmailEnabled(raw: string): boolean | null {
    const value = String(raw ?? '').trim().toLowerCase();
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return null;
  }

  private parseDataRetentionMonths(raw: string): number | null {
    const value = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(value) && value >= 1 && value <= 120) return value;
    return null;
  }

  private parseBooleanFlag(raw: string): boolean | null {
    const value = String(raw ?? '').trim().toLowerCase();
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return null;
  }

  private parseThemePrimary(raw: string): string | null {
    const value = String(raw ?? '').trim();
    if (/^#([0-9A-Fa-f]{6})$/.test(value)) return value.toUpperCase();
    return null;
  }

  private async upsertPlainSetting(
    key: SystemSettingKeyName,
    value: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.system_settings.upsert({
      where: { setting_key: key },
      create: {
        setting_key: key,
        setting_value: value,
        description: SYSTEM_SETTING_DESCRIPTIONS[key],
        updated_at: now,
      },
      update: {
        setting_value: value,
        updated_at: now,
      },
    });
  }

  private async unlinkBrandingUpload(imagePath: string | null | undefined) {
    const path = String(imagePath || '').trim();
    if (!path.startsWith(BRANDING_UPLOADS_BASE)) return;
    const filename = path.replace(BRANDING_UPLOADS_BASE, '');
    if (
      !filename ||
      filename.includes('..') ||
      filename.includes('/') ||
      filename.includes('\\')
    ) {
      return;
    }
    const abs = join(process.cwd(), 'uploads', 'branding', filename);
    await fs.unlink(abs).catch(() => null);
  }

  private resolveHiddenSettingFromEnv(
    key: SystemSettingKeyName,
    envKey: string,
  ): string {
    const fromEnv = String(process.env[envKey] ?? '').trim();
    if (fromEnv) return fromEnv;
    return SYSTEM_SETTING_DEFAULTS[key] ?? '';
  }

  private async upsertEncryptedSetting(
    key: SystemSettingKeyName,
    plaintext: string,
  ): Promise<void> {
    const value = String(plaintext ?? '').trim();
    if (!value) return;
    const encrypted = encryptSettingSecret(value);
    const now = new Date();
    await this.prisma.system_settings.upsert({
      where: { setting_key: key },
      create: {
        setting_key: key,
        setting_value: encrypted,
        description: SYSTEM_SETTING_DESCRIPTIONS[key],
        updated_at: now,
      },
      update: {
        setting_value: encrypted,
        updated_at: now,
      },
    });
  }

  private async migratePlaintextEncryptedSettings(
    map: SettingsMap,
  ): Promise<void> {
    const passwordKey = SystemSettingKey.dataBackupSendingEmailPassword;
    const storedPassword = String(map.get(passwordKey) ?? '').trim();
    if (storedPassword && !isEncryptedSettingSecret(storedPassword)) {
      await this.upsertEncryptedSetting(passwordKey, storedPassword);
      map.set(passwordKey, encryptSettingSecret(storedPassword));
    }
  }

  private decryptStoredSettingSecret(stored: string): string {
    const value = String(stored ?? '').trim();
    if (!value) return '';
    if (!isEncryptedSettingSecret(value)) return value;
    try {
      return decryptSettingSecret(value);
    } catch {
      throw new Error(
        'Failed to decrypt data backup sending email password. Verify SETTINGS_ENCRYPTION_KEY or JWT_SECRET matches the value used when the secret was encrypted.',
      );
    }
  }

  async getDataBackupSendingEmail(): Promise<string> {
    const map = await this.ensureDefaultSettings();
    const fromDb = String(
      map.get(SystemSettingKey.dataBackupSendingEmail) ?? '',
    ).trim();
    if (fromDb) return fromDb;
    return this.resolveHiddenSettingFromEnv(
      SystemSettingKey.dataBackupSendingEmail,
      'DATA_BACKUP_SENDING_EMAIL',
    );
  }

  async getDataBackupSendingEmailHost(): Promise<string> {
    const map = await this.ensureDefaultSettings();
    const fromDb = String(
      map.get(SystemSettingKey.dataBackupSendingEmailHost) ?? '',
    ).trim();
    if (fromDb) return fromDb;
    return this.resolveHiddenSettingFromEnv(
      SystemSettingKey.dataBackupSendingEmailHost,
      'DATA_BACKUP_SENDING_EMAIL_HOST',
    );
  }

  async getDataBackupSendingEmailPassword(): Promise<string> {
    const map = await this.ensureDefaultSettings();
    const fromDb = String(
      map.get(SystemSettingKey.dataBackupSendingEmailPassword) ?? '',
    ).trim();
    if (fromDb) {
      try {
        return this.decryptStoredSettingSecret(fromDb);
      } catch (err) {
        const fromEnv = this.resolveHiddenSettingFromEnv(
          SystemSettingKey.dataBackupSendingEmailPassword,
          'DATA_BACKUP_SENDING_EMAIL_PASSWORD',
        );
        if (fromEnv) return fromEnv;
        throw err;
      }
    }
    return this.resolveHiddenSettingFromEnv(
      SystemSettingKey.dataBackupSendingEmailPassword,
      'DATA_BACKUP_SENDING_EMAIL_PASSWORD',
    );
  }

  async getEvDateUpdateTime(): Promise<string> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseEvDateUpdateTime(
        this.getSetting(map, SystemSettingKey.evDateUpdateTime),
      ) ?? SYSTEM_SETTING_DEFAULTS[SystemSettingKey.evDateUpdateTime]
    );
  }

  async getEvWeeklyBookingLimit(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseEvWeeklyBookingLimit(
        this.getSetting(map, SystemSettingKey.evWeeklyBookingLimit),
      ) ?? Number.parseInt(SYSTEM_SETTING_DEFAULTS[SystemSettingKey.evWeeklyBookingLimit], 10)
    );
  }

  async getVenueBookingMinGapMinutes(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseVenueBookingMinGapMinutes(
        this.getSetting(map, SystemSettingKey.venueBookingMinGapMinutes),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.venueBookingMinGapMinutes],
        10,
      )
    );
  }

  async getVenueMeetingEventTitleMaxLength(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseVenueMeetingEventTitleMaxLength(
        this.getSetting(map, SystemSettingKey.venueMeetingEventTitleMaxLength),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[
          SystemSettingKey.venueMeetingEventTitleMaxLength
        ],
        10,
      )
    );
  }

  async getVenueAdminBookingRequireApproval(): Promise<boolean> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseBooleanFlag(
        this.getSetting(
          map,
          SystemSettingKey.venueAdminBookingRequireApproval,
        ),
      ) ??
      SYSTEM_SETTING_DEFAULTS[
        SystemSettingKey.venueAdminBookingRequireApproval
      ] === 'true'
    );
  }

  async getMergeDisplayRotateIntervalMs(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseMergeDisplayRotateIntervalMs(
        this.getSetting(map, SystemSettingKey.mergeDisplayRotateIntervalMs),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.mergeDisplayRotateIntervalMs],
        10,
      )
    );
  }

  async getMergeDisplayTickerDurationSeconds(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseMergeDisplayTickerDurationSeconds(
        this.getSetting(
          map,
          SystemSettingKey.mergeDisplayTickerDurationSeconds,
        ),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[
          SystemSettingKey.mergeDisplayTickerDurationSeconds
        ],
        10,
      )
    );
  }

  async getDisplayDataPollIntervalMs(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseDisplayDataPollIntervalMs(
        this.getSetting(map, SystemSettingKey.displayDataPollIntervalMs),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.displayDataPollIntervalMs],
        10,
      )
    );
  }

  async assertMeetingEventTitleLength(
    title: string | null | undefined,
  ): Promise<void> {
    const value = String(title ?? '').trim();
    if (!value) return;
    const maxLength = await this.getVenueMeetingEventTitleMaxLength();
    const unitLength = getMeetingEventTitleUnitLength(value);
    if (unitLength > maxLength) {
      throw new BadRequestException(
        `Meeting / Event Title must be at most ${maxLength} units (each Chinese character counts as 2)`,
      );
    }
  }

  async getUserInactiveAfterMonths(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    const fromDb = this.parseInactiveAfterMonths(
      this.getSetting(map, SystemSettingKey.userInactiveAfterMonths),
    );
    if (fromDb != null) return fromDb;
    return this.resolveInactiveAfterMonthsFromEnv();
  }

  async getUserAutoLogoutMinutes(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseAutoLogoutMinutes(
        this.getSetting(map, SystemSettingKey.userAutoLogoutMinutes),
      ) ?? DEFAULT_AUTO_LOGOUT_MINUTES
    );
  }

  async getMaxActiveUsers(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseMaxActiveUsers(
        this.getSetting(map, SystemSettingKey.maxActiveUsers),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.maxActiveUsers],
        10,
      )
    );
  }

  async getDataRetentionMonths(): Promise<number> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseDataRetentionMonths(
        this.getSetting(map, SystemSettingKey.dataRetentionMonths),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataRetentionMonths],
        10,
      )
    );
  }

  async getDataRetentionOpsEmail(): Promise<string> {
    const map = await this.ensureDefaultSettings();
    return String(
      this.getSetting(map, SystemSettingKey.dataRetentionOpsEmail),
    ).trim();
  }

  async getHkPublicHolidaysUrl(): Promise<string> {
    const map = await this.ensureDefaultSettings();
    return this.getSetting(map, SystemSettingKey.hkPublicHolidaysUrl);
  }

  parseDataBackupReceivingEmails(raw: string | null | undefined): string[] {
    const parts = String(raw ?? '')
      .split(/[,;，；\n\r]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    const emails: string[] = [];
    for (const email of parts) {
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      emails.push(email);
    }
    return emails;
  }

  normalizeEmailList(
    raw: string | null | undefined,
    options?: { allowMultiple?: boolean; fieldLabel?: string },
  ): string {
    const emails = this.parseDataBackupReceivingEmails(raw);
    if (emails.length === 0) return '';
    const allowMultiple = options?.allowMultiple !== false;
    const fieldLabel = options?.fieldLabel || 'Email';
    if (!allowMultiple && emails.length > 1) {
      throw new BadRequestException(
        `${fieldLabel} must be a single email address`,
      );
    }
    const invalid = emails.find((email) => !EMAIL_PATTERN.test(email));
    if (invalid) {
      throw new BadRequestException(
        allowMultiple
          ? `Invalid ${fieldLabel.toLowerCase()}: ${invalid}`
          : `${fieldLabel} must be a valid email address`,
      );
    }
    return (allowMultiple ? emails : emails.slice(0, 1)).join(', ');
  }

  normalizeDataBackupReceivingEmails(
    raw: string | null | undefined,
    options?: { allowMultiple?: boolean },
  ): string {
    return this.normalizeEmailList(raw, {
      allowMultiple: options?.allowMultiple,
      fieldLabel: 'Data backup receiving email',
    });
  }

  primaryDataBackupReceivingEmail(raw: string | null | undefined): string {
    return this.parseDataBackupReceivingEmails(raw)[0] ?? '';
  }

  combineDataBackupRecipientEmails(
    adminRaw: string | null | undefined,
    superAdminRaw: string | null | undefined,
  ): string {
    return this.parseDataBackupReceivingEmails(
      [adminRaw, superAdminRaw].filter(Boolean).join(', '),
    ).join(', ');
  }

  async migrateCombinedReceivingEmailsIfNeeded(): Promise<void> {
    const map = await this.ensureDefaultSettings();
    const adminEmails = this.parseDataBackupReceivingEmails(
      this.getSetting(map, SystemSettingKey.dataBackupReceivingEmail),
    );
    if (adminEmails.length <= 1) return;
    const superAdminEmails = this.parseDataBackupReceivingEmails(
      [
        this.getSetting(map, SystemSettingKey.dataBackupSuperAdminReceivingEmail),
        ...adminEmails.slice(1),
      ].join(', '),
    );
    await this.upsertPlainSetting(
      SystemSettingKey.dataBackupReceivingEmail,
      adminEmails[0],
    );
    await this.upsertPlainSetting(
      SystemSettingKey.dataBackupSuperAdminReceivingEmail,
      superAdminEmails.join(', '),
    );
  }

  async getSettings() {
    await this.migrateCombinedReceivingEmailsIfNeeded();
    const map = await this.ensureDefaultSettings();
    const userInactiveAfterMonths =
      this.parseInactiveAfterMonths(
        this.getSetting(map, SystemSettingKey.userInactiveAfterMonths),
      ) ?? this.resolveInactiveAfterMonthsFromEnv();
    const userAutoLogoutMinutes =
      this.parseAutoLogoutMinutes(
        this.getSetting(map, SystemSettingKey.userAutoLogoutMinutes),
      ) ?? DEFAULT_AUTO_LOGOUT_MINUTES;
    const hkPublicHolidaysUrl = this.getSetting(
      map,
      SystemSettingKey.hkPublicHolidaysUrl,
    );
    const userGuideUrl = String(
      this.getSetting(map, SystemSettingKey.userGuideUrl),
    ).trim();
    const operationsManualUrl = String(
      this.getSetting(map, SystemSettingKey.operationsManualUrl),
    ).trim();
    const loginPointsToNoteWidthPercent =
      this.parseLoginPointsToNoteWidthPercent(
        this.getSetting(map, SystemSettingKey.loginPointsToNoteWidthPercent),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[
          SystemSettingKey.loginPointsToNoteWidthPercent
        ],
        10,
      );
    const evDateUpdateTime =
      this.parseEvDateUpdateTime(
        this.getSetting(map, SystemSettingKey.evDateUpdateTime),
      ) ?? SYSTEM_SETTING_DEFAULTS[SystemSettingKey.evDateUpdateTime];
    const evWeeklyBookingLimit =
      this.parseEvWeeklyBookingLimit(
        this.getSetting(map, SystemSettingKey.evWeeklyBookingLimit),
      ) ??
      Number.parseInt(SYSTEM_SETTING_DEFAULTS[SystemSettingKey.evWeeklyBookingLimit], 10);
    const venueBookingMinGapMinutes =
      this.parseVenueBookingMinGapMinutes(
        this.getSetting(map, SystemSettingKey.venueBookingMinGapMinutes),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.venueBookingMinGapMinutes],
        10,
      );
    const venueMeetingEventTitleMaxLength =
      this.parseVenueMeetingEventTitleMaxLength(
        this.getSetting(
          map,
          SystemSettingKey.venueMeetingEventTitleMaxLength,
        ),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[
          SystemSettingKey.venueMeetingEventTitleMaxLength
        ],
        10,
      );
    const venueAdminBookingRequireApproval =
      this.parseBooleanFlag(
        this.getSetting(
          map,
          SystemSettingKey.venueAdminBookingRequireApproval,
        ),
      ) ??
      SYSTEM_SETTING_DEFAULTS[
        SystemSettingKey.venueAdminBookingRequireApproval
      ] === 'true';
    const dataBackupReceivingEmail = this.primaryDataBackupReceivingEmail(
      this.getSetting(map, SystemSettingKey.dataBackupReceivingEmail),
    );
    const dataBackupSuperAdminReceivingEmail = this.parseDataBackupReceivingEmails(
      this.getSetting(map, SystemSettingKey.dataBackupSuperAdminReceivingEmail),
    ).join(', ');
    const dataBackupTimeSpan =
      this.parseDataBackupTimeSpan(
        this.getSetting(map, SystemSettingKey.dataBackupTimeSpan),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupTimeSpan],
        10,
      );
    const dataBackupEmailInterval =
      this.parseDataBackupEmailInterval(
        this.getSetting(map, SystemSettingKey.dataBackupEmailInterval),
      ) ?? SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailInterval];
    const dataBackupEmailWeekday =
      this.parseDataBackupEmailWeekday(
        this.getSetting(map, SystemSettingKey.dataBackupEmailWeekday),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailWeekday],
        10,
      );
    const dataBackupEmailMonthDay =
      this.parseDataBackupEmailMonthDay(
        this.getSetting(map, SystemSettingKey.dataBackupEmailMonthDay),
      ) ??
      Number.parseInt(
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailMonthDay],
        10,
      );
    const dataBackupEmailSendTime =
      this.parseDataBackupEmailSendTime(
        this.getSetting(map, SystemSettingKey.dataBackupEmailSendTime),
      ) ?? SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailSendTime];
    const dataBackupEmailEnabled =
      this.parseDataBackupEmailEnabled(
        this.getSetting(map, SystemSettingKey.dataBackupEmailEnabled),
      ) ??
      SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailEnabled] ===
        'true';

    const allKeys = Object.values(SystemSettingKey);
    const rows = await this.prisma.system_settings.findMany({
      where: {
        setting_key: {
          in: allKeys,
        },
      },
      select: { updated_at: true },
      orderBy: { updated_at: 'desc' },
    });
    const latestUpdatedAt = await this.resolveSystemSettingsPageUpdatedAt(
      rows[0]?.updated_at?.toISOString() ?? null,
    );
    const adminOpenKeys = this.parseAdminOpenKeysFromMap(map).map((key) =>
      this.toAdminOpenField(key),
    );
    const branding = await this.getBranding();

    return {
      adminOpenKeys,
      userInactiveAfterMonths,
      userAutoLogoutMinutes,
      maxActiveUsers:
        this.parseMaxActiveUsers(
          this.getSetting(map, SystemSettingKey.maxActiveUsers),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[SystemSettingKey.maxActiveUsers],
          10,
        ),
      corpUserIdRule: branding.corpUserIdRule,
      corpUserIdMinLength: branding.corpUserIdMinLength,
      corpUserIdMaxLength: branding.corpUserIdMaxLength,
      hkPublicHolidaysUrl,
      userGuideUrl,
      operationsManualUrl,
      loginPointsToNoteWidthPercent,
      evDateUpdateTime,
      evWeeklyBookingLimit,
      venueBookingMinGapMinutes,
      venueMeetingEventTitleMaxLength,
      venueAdminBookingRequireApproval,
      dataBackupReceivingEmail,
      dataBackupSuperAdminReceivingEmail,
      dataBackupSendingEmail: String(
        this.getSetting(map, SystemSettingKey.dataBackupSendingEmail),
      ).trim(),
      dataBackupSendingEmailHost: String(
        this.getSetting(map, SystemSettingKey.dataBackupSendingEmailHost),
      ).trim(),
      dataBackupTimeSpan,
      dataBackupEmailInterval,
      dataBackupEmailWeekday,
      dataBackupEmailMonthDay,
      dataBackupEmailSendTime,
      dataBackupEmailEnabled,
      dataRetentionMonths: await this.getDataRetentionMonths(),
      dataRetentionOpsEmail: await this.getDataRetentionOpsEmail(),
      mergeDisplayRotateIntervalMs:
        await this.getMergeDisplayRotateIntervalMs(),
      mergeDisplayTickerDurationSeconds:
        await this.getMergeDisplayTickerDurationSeconds(),
      displayDataPollIntervalMs: await this.getDisplayDataPollIntervalMs(),
      appSystemName: branding.systemName,
      appThemePrimary: branding.themePrimary,
      updatedAt: latestUpdatedAt,
    };
  }

  /** 登录页文档链接与布局参数（无需登录） */
  async getLoginDocs() {
    const map = await this.ensureDefaultSettings();
    return {
      userGuideUrl: String(
        this.getSetting(map, SystemSettingKey.userGuideUrl),
      ).trim(),
      operationsManualUrl: String(
        this.getSetting(map, SystemSettingKey.operationsManualUrl),
      ).trim(),
      loginPointsToNoteWidthPercent:
        this.parseLoginPointsToNoteWidthPercent(
          this.getSetting(map, SystemSettingKey.loginPointsToNoteWidthPercent),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[
            SystemSettingKey.loginPointsToNoteWidthPercent
          ],
          10,
        ),
    };
  }

  async isWiseDisplayUiEnabled(): Promise<boolean> {
    const map = await this.ensureDefaultSettings();
    return (
      this.parseBooleanFlag(
        this.getSetting(map, SystemSettingKey.enableWiseDisplayUi),
      ) ?? false
    );
  }

  /** Admin：仅返回功能开关（Display / Venue 门控） */
  async getFeatureFlags() {
    await this.revertWiseDisplayTypesIfDisabled();
    return {
      enableWiseDisplayUi: await this.isWiseDisplayUiEnabled(),
    };
  }

  async getCorpUserIdRule(): Promise<CorpUserIdRule> {
    const map = await this.ensureDefaultSettings();
    return parseCorpUserIdRule(
      this.getSetting(map, SystemSettingKey.corpUserIdRule),
    );
  }

  async getCorpUserIdPolicy(): Promise<CorpUserIdPolicy> {
    const map = await this.ensureDefaultSettings();
    return parseCorpUserIdPolicy({
      rule: this.getSetting(map, SystemSettingKey.corpUserIdRule),
      minLength: this.getSetting(map, SystemSettingKey.corpUserIdMinLength),
      maxLength: this.getSetting(map, SystemSettingKey.corpUserIdMaxLength),
    });
  }

  private async upsertCorpUserIdLengthSettings(input: {
    minLength?: number;
    maxLength?: number;
  }) {
    if (input.minLength == null && input.maxLength == null) return;
    const map = await this.ensureDefaultSettings();
    const current = parseCorpUserIdPolicy({
      rule: this.getSetting(map, SystemSettingKey.corpUserIdRule),
      minLength: this.getSetting(map, SystemSettingKey.corpUserIdMinLength),
      maxLength: this.getSetting(map, SystemSettingKey.corpUserIdMaxLength),
    });
    const next = parseCorpUserIdPolicy({
      rule: current.rule,
      minLength: input.minLength ?? current.minLength,
      maxLength: input.maxLength ?? current.maxLength,
    });
    await this.upsertPlainSetting(
      SystemSettingKey.corpUserIdMinLength,
      String(next.minLength),
    );
    await this.upsertPlainSetting(
      SystemSettingKey.corpUserIdMaxLength,
      String(next.maxLength),
    );
  }

  /** 公开：Login / Header 品牌信息 */
  async getBranding() {
    const map = await this.ensureDefaultSettings();
    const systemName =
      String(this.getSetting(map, SystemSettingKey.appSystemName)).trim() ||
      SYSTEM_SETTING_DEFAULTS[SystemSettingKey.appSystemName];
    const themePrimary =
      this.parseThemePrimary(
        this.getSetting(map, SystemSettingKey.appThemePrimary),
      ) ?? DEFAULT_THEME_PRIMARY;
    const logoPath = String(
      this.getSetting(map, SystemSettingKey.appLogoPath),
    ).trim();
    const corpUserIdPolicy = parseCorpUserIdPolicy({
      rule: this.getSetting(map, SystemSettingKey.corpUserIdRule),
      minLength: this.getSetting(map, SystemSettingKey.corpUserIdMinLength),
      maxLength: this.getSetting(map, SystemSettingKey.corpUserIdMaxLength),
    });
    return {
      systemName,
      themePrimary,
      logoPath: logoPath || null,
      corpUserIdRule: corpUserIdPolicy.rule,
      corpUserIdMinLength: corpUserIdPolicy.minLength,
      corpUserIdMaxLength: corpUserIdPolicy.maxLength,
    };
  }

  /** SuperAdmin Administrator 页：全部系统设置 + 是否开放给 Admin */
  async getAdministrator() {
    await this.migrateCombinedReceivingEmailsIfNeeded();
    const map = await this.ensureDefaultSettings();
    const branding = await this.getBranding();
    let dataBackupSendingEmailPassword = '';
    try {
      dataBackupSendingEmailPassword =
        await this.getDataBackupSendingEmailPassword();
    } catch {
      dataBackupSendingEmailPassword = '';
    }

    const adminOpenKeys = this.parseAdminOpenKeysFromMap(map).map((key) =>
      this.toAdminOpenField(key),
    );
    const neverOpenFields = SYSTEM_SETTING_NEVER_ADMIN_OPEN_KEYS.map(
      (key) => SYSTEM_SETTING_FIELD[key],
    );
    const openableFields = [
      ...SYSTEM_SETTING_OPENABLE_KEYS.map((key) => SYSTEM_SETTING_FIELD[key]),
      ...ADMIN_UI_VIRTUAL_OPEN_FIELDS,
    ];

    return {
      enableWiseDisplayUi: await this.isWiseDisplayUiEnabled(),
      ...branding,
      maxActiveUsers:
        this.parseMaxActiveUsers(
          this.getSetting(map, SystemSettingKey.maxActiveUsers),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[SystemSettingKey.maxActiveUsers],
          10,
        ),
      userInactiveAfterMonths:
        this.parseInactiveAfterMonths(
          this.getSetting(map, SystemSettingKey.userInactiveAfterMonths),
        ) ?? this.resolveInactiveAfterMonthsFromEnv(),
      userAutoLogoutMinutes:
        this.parseAutoLogoutMinutes(
          this.getSetting(map, SystemSettingKey.userAutoLogoutMinutes),
        ) ?? DEFAULT_AUTO_LOGOUT_MINUTES,
      hkPublicHolidaysUrl: this.getSetting(
        map,
        SystemSettingKey.hkPublicHolidaysUrl,
      ),
      userGuideUrl: String(
        this.getSetting(map, SystemSettingKey.userGuideUrl),
      ).trim(),
      operationsManualUrl: String(
        this.getSetting(map, SystemSettingKey.operationsManualUrl),
      ).trim(),
      loginPointsToNoteWidthPercent:
        this.parseLoginPointsToNoteWidthPercent(
          this.getSetting(map, SystemSettingKey.loginPointsToNoteWidthPercent),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[
            SystemSettingKey.loginPointsToNoteWidthPercent
          ],
          10,
        ),
      evDateUpdateTime:
        this.parseEvDateUpdateTime(
          this.getSetting(map, SystemSettingKey.evDateUpdateTime),
        ) ?? SYSTEM_SETTING_DEFAULTS[SystemSettingKey.evDateUpdateTime],
      evWeeklyBookingLimit:
        this.parseEvWeeklyBookingLimit(
          this.getSetting(map, SystemSettingKey.evWeeklyBookingLimit),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[SystemSettingKey.evWeeklyBookingLimit],
          10,
        ),
      venueBookingMinGapMinutes:
        this.parseVenueBookingMinGapMinutes(
          this.getSetting(map, SystemSettingKey.venueBookingMinGapMinutes),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[SystemSettingKey.venueBookingMinGapMinutes],
          10,
        ),
      venueMeetingEventTitleMaxLength:
        this.parseVenueMeetingEventTitleMaxLength(
          this.getSetting(
            map,
            SystemSettingKey.venueMeetingEventTitleMaxLength,
          ),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[
            SystemSettingKey.venueMeetingEventTitleMaxLength
          ],
          10,
        ),
      venueAdminBookingRequireApproval:
        this.parseBooleanFlag(
          this.getSetting(
            map,
            SystemSettingKey.venueAdminBookingRequireApproval,
          ),
        ) ??
        SYSTEM_SETTING_DEFAULTS[
          SystemSettingKey.venueAdminBookingRequireApproval
        ] === 'true',
      dataBackupReceivingEmail: this.primaryDataBackupReceivingEmail(
        this.getSetting(map, SystemSettingKey.dataBackupReceivingEmail),
      ),
      dataBackupSuperAdminReceivingEmail: this.parseDataBackupReceivingEmails(
        this.getSetting(
          map,
          SystemSettingKey.dataBackupSuperAdminReceivingEmail,
        ),
      ).join(', '),
      dataBackupSendingEmail: String(
        this.getSetting(map, SystemSettingKey.dataBackupSendingEmail),
      ).trim(),
      dataBackupSendingEmailHost: String(
        this.getSetting(map, SystemSettingKey.dataBackupSendingEmailHost),
      ).trim(),
      dataBackupSendingEmailPassword,
      dataBackupTimeSpan:
        this.parseDataBackupTimeSpan(
          this.getSetting(map, SystemSettingKey.dataBackupTimeSpan),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupTimeSpan],
          10,
        ),
      dataBackupEmailInterval:
        this.parseDataBackupEmailInterval(
          this.getSetting(map, SystemSettingKey.dataBackupEmailInterval),
        ) ?? SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailInterval],
      dataBackupEmailWeekday:
        this.parseDataBackupEmailWeekday(
          this.getSetting(map, SystemSettingKey.dataBackupEmailWeekday),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailWeekday],
          10,
        ),
      dataBackupEmailMonthDay:
        this.parseDataBackupEmailMonthDay(
          this.getSetting(map, SystemSettingKey.dataBackupEmailMonthDay),
        ) ??
        Number.parseInt(
          SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailMonthDay],
          10,
        ),
      dataBackupEmailSendTime:
        this.parseDataBackupEmailSendTime(
          this.getSetting(map, SystemSettingKey.dataBackupEmailSendTime),
        ) ?? SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailSendTime],
      dataBackupEmailEnabled:
        this.parseDataBackupEmailEnabled(
          this.getSetting(map, SystemSettingKey.dataBackupEmailEnabled),
        ) ??
        SYSTEM_SETTING_DEFAULTS[SystemSettingKey.dataBackupEmailEnabled] ===
          'true',
      dataRetentionMonths: await this.getDataRetentionMonths(),
      dataRetentionOpsEmail: await this.getDataRetentionOpsEmail(),
      mergeDisplayRotateIntervalMs:
        await this.getMergeDisplayRotateIntervalMs(),
      mergeDisplayTickerDurationSeconds:
        await this.getMergeDisplayTickerDurationSeconds(),
      displayDataPollIntervalMs: await this.getDisplayDataPollIntervalMs(),
      adminOpenKeys,
      openableFields,
      neverOpenFields,
      updatedAt: await this.resolveAdministratorPageUpdatedAt(),
    };
  }

  private parsePageUpdatedAt(raw: string | undefined): string | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
  }

  private async upsertPageUpdatedAt(key: string, iso: string, description: string) {
    const now = new Date(iso);
    await this.prisma.system_settings.upsert({
      where: { setting_key: key },
      create: {
        setting_key: key,
        setting_value: iso,
        description,
        updated_at: now,
      },
      update: {
        setting_value: iso,
        updated_at: now,
      },
    });
  }

  private async touchPageUpdatedAt(key: string, description: string): Promise<string> {
    const iso = new Date().toISOString();
    await this.upsertPageUpdatedAt(key, iso, description);
    return iso;
  }

  private async computeAdministratorFallbackUpdatedAt(): Promise<string | null> {
    const [settingRow, windowRow] = await Promise.all([
      this.prisma.system_settings.findFirst({
        where: {
          setting_key: {
            notIn: [
              ADMINISTRATOR_PAGE_UPDATED_AT_KEY,
              SYSTEM_SETTINGS_PAGE_UPDATED_AT_KEY,
            ],
          },
        },
        select: { updated_at: true },
        orderBy: { updated_at: 'desc' },
      }),
      this.prisma.booking_windows.findFirst({
        select: { updated_at: true },
        orderBy: { updated_at: 'desc' },
      }),
    ]);
    const stamps = [settingRow?.updated_at, windowRow?.updated_at].filter(
      (value): value is Date => value instanceof Date,
    );
    if (!stamps.length) return null;
    return new Date(Math.max(...stamps.map((value) => value.getTime()))).toISOString();
  }

  private async resolveStoredPageUpdatedAt(
    key: string,
    description: string,
    fallback: string | null,
  ): Promise<string | null> {
    const map = await this.loadSettingsMap();
    const stored = this.parsePageUpdatedAt(map.get(key));
    if (stored) return stored;
    if (!fallback) return null;
    await this.upsertPageUpdatedAt(key, fallback, description);
    return fallback;
  }

  private async resolveSystemSettingsPageUpdatedAt(
    fallback: string | null,
  ): Promise<string | null> {
    return this.resolveStoredPageUpdatedAt(
      SYSTEM_SETTINGS_PAGE_UPDATED_AT_KEY,
      'Last updated timestamp for the System Settings page',
      fallback,
    );
  }

  private async resolveAdministratorPageUpdatedAt(): Promise<string | null> {
    return this.resolveStoredPageUpdatedAt(
      ADMINISTRATOR_PAGE_UPDATED_AT_KEY,
      'Last updated timestamp for the Administrator page',
      await this.computeAdministratorFallbackUpdatedAt(),
    );
  }

  async saveAdministrator(dto: UpdateAdministratorDto) {
    if (dto.enableWiseDisplayUi != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.enableWiseDisplayUi,
        dto.enableWiseDisplayUi ? 'true' : 'false',
      );
    }

    if (dto.appSystemName != null) {
      const name = String(dto.appSystemName).trim() || 'TKOH';
      await this.upsertPlainSetting(SystemSettingKey.appSystemName, name);
    }

    if (dto.appThemePrimary != null) {
      const color =
        this.parseThemePrimary(dto.appThemePrimary) ?? DEFAULT_THEME_PRIMARY;
      await this.upsertPlainSetting(SystemSettingKey.appThemePrimary, color);
    }

    if (dto.clearLogo === true) {
      const map = await this.ensureDefaultSettings();
      const prev = String(
        this.getSetting(map, SystemSettingKey.appLogoPath),
      ).trim();
      await this.unlinkBrandingUpload(prev);
      await this.upsertPlainSetting(SystemSettingKey.appLogoPath, '');
    }

    if (dto.maxActiveUsers != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.maxActiveUsers,
        String(dto.maxActiveUsers),
      );
    }

    if (dto.corpUserIdRule != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.corpUserIdRule,
        parseCorpUserIdRule(dto.corpUserIdRule),
      );
    }

    if (dto.corpUserIdMinLength != null || dto.corpUserIdMaxLength != null) {
      await this.upsertCorpUserIdLengthSettings({
        minLength: dto.corpUserIdMinLength,
        maxLength: dto.corpUserIdMaxLength,
      });
    }

    if (dto.userGuideUrl != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.userGuideUrl,
        String(dto.userGuideUrl).trim(),
      );
    }

    if (dto.operationsManualUrl != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.operationsManualUrl,
        String(dto.operationsManualUrl).trim(),
      );
    }

    if (dto.loginPointsToNoteWidthPercent != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.loginPointsToNoteWidthPercent,
        String(dto.loginPointsToNoteWidthPercent),
      );
    }

    if (dto.dataBackupSendingEmail != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupSendingEmail,
        String(dto.dataBackupSendingEmail).trim(),
      );
    }

    if (dto.dataBackupSendingEmailHost != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupSendingEmailHost,
        String(dto.dataBackupSendingEmailHost).trim(),
      );
    }

    if (dto.dataBackupSendingEmailPassword != null) {
      const password = String(dto.dataBackupSendingEmailPassword);
      if (password.trim()) {
        await this.upsertEncryptedSetting(
          SystemSettingKey.dataBackupSendingEmailPassword,
          password,
        );
      }
    }

    if (dto.dataBackupTimeSpan != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupTimeSpan,
        String(dto.dataBackupTimeSpan),
      );
    }

    if (dto.dataBackupEmailInterval != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupEmailInterval,
        String(dto.dataBackupEmailInterval).trim().toLowerCase(),
      );
    }

    if (dto.dataBackupEmailWeekday != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupEmailWeekday,
        String(dto.dataBackupEmailWeekday),
      );
    }

    if (dto.dataBackupEmailMonthDay != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupEmailMonthDay,
        String(dto.dataBackupEmailMonthDay),
      );
    }

    if (dto.dataRetentionMonths != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataRetentionMonths,
        String(dto.dataRetentionMonths),
      );
    }

    if (dto.dataRetentionOpsEmail != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataRetentionOpsEmail,
        this.normalizeEmailList(dto.dataRetentionOpsEmail, {
          allowMultiple: true,
          fieldLabel: 'Ops notification email',
        }),
      );
    }

    if (dto.mergeDisplayRotateIntervalMs != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.mergeDisplayRotateIntervalMs,
        String(dto.mergeDisplayRotateIntervalMs),
      );
    }

    if (dto.mergeDisplayTickerDurationSeconds != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.mergeDisplayTickerDurationSeconds,
        String(dto.mergeDisplayTickerDurationSeconds),
      );
    }

    if (dto.displayDataPollIntervalMs != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.displayDataPollIntervalMs,
        String(dto.displayDataPollIntervalMs),
      );
    }

    if (dto.userInactiveAfterMonths != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.userInactiveAfterMonths,
        String(dto.userInactiveAfterMonths),
      );
    }
    if (dto.userAutoLogoutMinutes != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.userAutoLogoutMinutes,
        String(dto.userAutoLogoutMinutes),
      );
    }
    if (dto.hkPublicHolidaysUrl != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.hkPublicHolidaysUrl,
        String(dto.hkPublicHolidaysUrl).trim(),
      );
    }
    if (dto.evDateUpdateTime != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.evDateUpdateTime,
        String(dto.evDateUpdateTime).trim(),
      );
    }
    if (dto.evWeeklyBookingLimit != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.evWeeklyBookingLimit,
        String(dto.evWeeklyBookingLimit),
      );
    }
    if (dto.venueBookingMinGapMinutes != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.venueBookingMinGapMinutes,
        String(dto.venueBookingMinGapMinutes),
      );
    }
    if (dto.venueMeetingEventTitleMaxLength != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.venueMeetingEventTitleMaxLength,
        String(dto.venueMeetingEventTitleMaxLength),
      );
    }
    if (dto.venueAdminBookingRequireApproval != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.venueAdminBookingRequireApproval,
        dto.venueAdminBookingRequireApproval ? 'true' : 'false',
      );
    }
    if (dto.dataBackupReceivingEmail != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupReceivingEmail,
        this.normalizeDataBackupReceivingEmails(dto.dataBackupReceivingEmail, {
          allowMultiple: false,
        }),
      );
    }
    if (dto.dataBackupSuperAdminReceivingEmail != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupSuperAdminReceivingEmail,
        this.normalizeEmailList(dto.dataBackupSuperAdminReceivingEmail, {
          allowMultiple: true,
          fieldLabel: 'SuperAdmin receiving email',
        }),
      );
    }
    if (dto.dataBackupEmailSendTime != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupEmailSendTime,
        String(dto.dataBackupEmailSendTime).trim(),
      );
    }
    if (dto.dataBackupEmailEnabled != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupEmailEnabled,
        dto.dataBackupEmailEnabled ? 'true' : 'false',
      );
    }

    if (dto.adminOpenKeys != null) {
      await this.upsertAdminOpenKeys(
        this.normalizeAdminOpenKeys(dto.adminOpenKeys),
      );
    }

    if (dto.enableWiseDisplayUi === false || !(await this.isWiseDisplayUiEnabled())) {
      await this.revertWiseDisplayTypesIfDisabled();
    }

    await this.touchPageUpdatedAt(
      ADMINISTRATOR_PAGE_UPDATED_AT_KEY,
      'Last updated timestamp for the Administrator page',
    );
    return this.getAdministrator();
  }

  async saveAdministratorLogo(filename: string) {
    const safeName = String(filename || '').trim();
    if (!safeName || safeName.includes('..') || safeName.includes('/') || safeName.includes('\\')) {
      throw new BadRequestException('Invalid logo filename');
    }
    const nextPath = `${BRANDING_UPLOADS_BASE}${safeName}`;
    const map = await this.ensureDefaultSettings();
    const prev = String(
      this.getSetting(map, SystemSettingKey.appLogoPath),
    ).trim();
    if (prev && prev !== nextPath) {
      await this.unlinkBrandingUpload(prev);
    }
    await this.upsertPlainSetting(SystemSettingKey.appLogoPath, nextPath);
    await this.touchPageUpdatedAt(
      ADMINISTRATOR_PAGE_UPDATED_AT_KEY,
      'Last updated timestamp for the Administrator page',
    );
    return this.getAdministrator();
  }

  /**
   * 关闭 Wise UI 时禁止写入 wise / light。
   */
  async assertWiseDisplayTypeAllowed(
    displayType: string | null | undefined,
    _previousDisplayType?: string | null,
  ): Promise<void> {
    const normalized = String(displayType ?? '')
      .trim()
      .toLowerCase();
    if (!WISE_DISPLAY_TYPES.has(normalized)) return;
    const enabled = await this.isWiseDisplayUiEnabled();
    if (!enabled) {
      throw new BadRequestException(
        'Wise Dark / Wise Light display types are disabled. Enable them in Administrator settings (SuperAdmin).',
      );
    }
  }

  async rememberDisplayTypeBeforeWise(
    venueId: string,
    previousDisplayType: string | null | undefined,
    nextDisplayType: string | null | undefined,
  ): Promise<void> {
    const next = String(nextDisplayType ?? '')
      .trim()
      .toLowerCase();
    if (!WISE_DISPLAY_TYPES.has(next)) return;
    const prev = String(previousDisplayType ?? '')
      .trim()
      .toLowerCase();
    if (prev !== 'single' && prev !== 'merge') return;
    const key = `${WISE_REVERT_KEY_PREFIX}${String(venueId).trim()}`;
    await this.prisma.display_config_settings.upsert({
      where: { config_key: key },
      create: {
        config_key: key,
        config_value: prev,
        updated_at: new Date(),
      },
      update: {
        config_value: prev,
        updated_at: new Date(),
      },
    });
  }

  /**
   * Wise UI 关闭后，把仍为 Wise Dark / Wise Light 的场地改回 Single 或 Merge。
   */
  async revertWiseDisplayTypesIfDisabled(): Promise<boolean> {
    if (await this.isWiseDisplayUiEnabled()) return false;

    const venues = await this.prisma.venues.findMany({
      select: { id: true, displayType: true, venueType: true },
    });
    const revertRows = await this.prisma.display_config_settings.findMany({
      where: { config_key: { startsWith: WISE_REVERT_KEY_PREFIX } },
    });
    const storedByVenueId = new Map(
      revertRows.map((row) => [
        row.config_key.slice(WISE_REVERT_KEY_PREFIX.length),
        String(row.config_value || '')
          .trim()
          .toLowerCase(),
      ]),
    );

    let changed = false;
    for (const venue of venues) {
      const current = String(venue.displayType || '')
        .trim()
        .toLowerCase();
      if (!WISE_DISPLAY_TYPES.has(current)) continue;
      const venueId = venue.id.toString();
      const stored = storedByVenueId.get(venueId);
      const fallback =
        stored === 'single' || stored === 'merge'
          ? stored
          : String(venue.venueType || '')
                .trim()
                .toLowerCase() === 'conference'
            ? 'merge'
            : 'single';
      await this.prisma.venues.update({
        where: { id: venue.id },
        data: { displayType: fallback },
      });
      changed = true;
    }

    if (revertRows.length > 0) {
      await this.prisma.display_config_settings.deleteMany({
        where: { config_key: { startsWith: WISE_REVERT_KEY_PREFIX } },
      });
    }

    const evModeRow = await this.prisma.display_config_settings.findUnique({
      where: { config_key: DisplayConfigKey.evDisplayMode },
    });
    const evMode = String(evModeRow?.config_value || '')
      .trim()
      .toLowerCase();
    if (WISE_DISPLAY_TYPES.has(evMode)) {
      await this.prisma.display_config_settings.upsert({
        where: { config_key: DisplayConfigKey.evDisplayMode },
        create: {
          config_key: DisplayConfigKey.evDisplayMode,
          config_value: 'single',
          updated_at: new Date(),
        },
        update: {
          config_value: 'single',
          updated_at: new Date(),
        },
      });
      changed = true;
    }

    if (!changed) return false;

    const refreshed = await this.prisma.venues.findMany({
      select: { displayType: true },
    });
    const hasIndependent = refreshed.some((venue) => {
      const type = String(venue.displayType || '')
        .trim()
        .toLowerCase();
      return type === 'single' || type === '' || WISE_DISPLAY_TYPES.has(type);
    });
    const hasMerge = refreshed.some(
      (venue) =>
        String(venue.displayType || '')
          .trim()
          .toLowerCase() === 'merge',
    );
    const venueDisplayMode =
      hasIndependent && hasMerge ? 'mixed' : hasMerge ? 'merge' : 'single';
    await this.prisma.display_config_settings.upsert({
      where: { config_key: DisplayConfigKey.venueDisplayMode },
      create: {
        config_key: DisplayConfigKey.venueDisplayMode,
        config_value: venueDisplayMode,
        updated_at: new Date(),
      },
      update: {
        config_value: venueDisplayMode,
        updated_at: new Date(),
      },
    });

    this.displayEvents.notify(
      ['venue', 'venue-merge', 'ev'],
      'wise-display-ui-disabled',
    );
    return true;
  }

  async saveSettings(dto: UpdateSystemSettingsDto) {
    const openKeys = new Set(await this.getAdminOpenKeys());
    const now = new Date();

    const fieldPresent = (field: keyof UpdateSystemSettingsDto) =>
      dto[field] !== undefined && dto[field] !== null;

    const guard = (field: string) => this.assertAdminCanEditField(field, openKeys);

    if (fieldPresent('userInactiveAfterMonths')) {
      guard('userInactiveAfterMonths');
    }
    if (fieldPresent('userAutoLogoutMinutes')) {
      guard('userAutoLogoutMinutes');
    }
    if (fieldPresent('hkPublicHolidaysUrl')) {
      guard('hkPublicHolidaysUrl');
    }
    if (fieldPresent('userGuideUrl')) {
      guard('userGuideUrl');
    }
    if (fieldPresent('operationsManualUrl')) {
      guard('operationsManualUrl');
    }
    if (fieldPresent('loginPointsToNoteWidthPercent')) {
      guard('loginPointsToNoteWidthPercent');
    }
    if (fieldPresent('evDateUpdateTime')) {
      guard('evDateUpdateTime');
    }
    if (fieldPresent('evWeeklyBookingLimit')) {
      guard('evWeeklyBookingLimit');
    }
    if (fieldPresent('venueBookingMinGapMinutes')) {
      guard('venueBookingMinGapMinutes');
    }
    if (fieldPresent('venueMeetingEventTitleMaxLength')) {
      guard('venueMeetingEventTitleMaxLength');
    }
    if (fieldPresent('venueAdminBookingRequireApproval')) {
      guard('venueAdminBookingRequireApproval');
    }
    if (fieldPresent('dataBackupReceivingEmail')) {
      guard('dataBackupReceivingEmail');
    }
    if (fieldPresent('dataBackupSendingEmail')) {
      guard('dataBackupSendingEmail');
    }
    if (fieldPresent('dataBackupSendingEmailHost')) {
      guard('dataBackupSendingEmailHost');
    }
    if (fieldPresent('dataBackupTimeSpan')) {
      guard('dataBackupTimeSpan');
    }
    if (fieldPresent('dataBackupEmailInterval')) {
      guard('dataBackupEmailInterval');
    }
    if (fieldPresent('dataBackupEmailWeekday')) {
      guard('dataBackupEmailWeekday');
    }
    if (fieldPresent('dataBackupEmailMonthDay')) {
      guard('dataBackupEmailMonthDay');
    }
    if (fieldPresent('dataBackupEmailSendTime')) {
      guard('dataBackupEmailSendTime');
    }
    if (fieldPresent('dataBackupEmailEnabled')) {
      guard('dataBackupEmailEnabled');
    }
    if (fieldPresent('maxActiveUsers')) {
      guard('maxActiveUsers');
    }
    if (fieldPresent('corpUserIdRule')) {
      guard('corpUserIdRule');
    }
    if (fieldPresent('corpUserIdMinLength')) {
      guard('corpUserIdMinLength');
    }
    if (fieldPresent('corpUserIdMaxLength')) {
      guard('corpUserIdMaxLength');
    }
    if (fieldPresent('dataRetentionMonths')) {
      guard('dataRetentionMonths');
    }
    if (fieldPresent('dataRetentionOpsEmail')) {
      guard('dataRetentionOpsEmail');
    }
    if (fieldPresent('mergeDisplayRotateIntervalMs')) {
      guard('mergeDisplayRotateIntervalMs');
    }
    if (fieldPresent('mergeDisplayTickerDurationSeconds')) {
      guard('mergeDisplayTickerDurationSeconds');
    }
    if (fieldPresent('displayDataPollIntervalMs')) {
      guard('displayDataPollIntervalMs');
    }
    if (fieldPresent('appSystemName')) {
      guard('appSystemName');
    }
    if (fieldPresent('appThemePrimary')) {
      guard('appThemePrimary');
    }

    if (dto.userInactiveAfterMonths != null) {
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.userInactiveAfterMonths },
        create: {
          setting_key: SystemSettingKey.userInactiveAfterMonths,
          setting_value: String(dto.userInactiveAfterMonths),
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.userInactiveAfterMonths
            ],
          updated_at: now,
        },
        update: {
          setting_value: String(dto.userInactiveAfterMonths),
          updated_at: now,
        },
      });
    }

    if (dto.userAutoLogoutMinutes != null) {
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.userAutoLogoutMinutes },
        create: {
          setting_key: SystemSettingKey.userAutoLogoutMinutes,
          setting_value: String(dto.userAutoLogoutMinutes),
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.userAutoLogoutMinutes
            ],
          updated_at: now,
        },
        update: {
          setting_value: String(dto.userAutoLogoutMinutes),
          updated_at: now,
        },
      });
    }

    if (dto.hkPublicHolidaysUrl != null) {
      const url = String(dto.hkPublicHolidaysUrl).trim();
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.hkPublicHolidaysUrl },
        create: {
          setting_key: SystemSettingKey.hkPublicHolidaysUrl,
          setting_value: url,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[SystemSettingKey.hkPublicHolidaysUrl],
          updated_at: now,
        },
        update: {
          setting_value: url,
          updated_at: now,
        },
      });
    }

    if (dto.userGuideUrl != null) {
      const url = String(dto.userGuideUrl).trim();
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.userGuideUrl },
        create: {
          setting_key: SystemSettingKey.userGuideUrl,
          setting_value: url,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[SystemSettingKey.userGuideUrl],
          updated_at: now,
        },
        update: {
          setting_value: url,
          updated_at: now,
        },
      });
    }

    if (dto.operationsManualUrl != null) {
      const url = String(dto.operationsManualUrl).trim();
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.operationsManualUrl },
        create: {
          setting_key: SystemSettingKey.operationsManualUrl,
          setting_value: url,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[SystemSettingKey.operationsManualUrl],
          updated_at: now,
        },
        update: {
          setting_value: url,
          updated_at: now,
        },
      });
    }

    if (dto.loginPointsToNoteWidthPercent != null) {
      await this.prisma.system_settings.upsert({
        where: {
          setting_key: SystemSettingKey.loginPointsToNoteWidthPercent,
        },
        create: {
          setting_key: SystemSettingKey.loginPointsToNoteWidthPercent,
          setting_value: String(dto.loginPointsToNoteWidthPercent),
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.loginPointsToNoteWidthPercent
            ],
          updated_at: now,
        },
        update: {
          setting_value: String(dto.loginPointsToNoteWidthPercent),
          updated_at: now,
        },
      });
    }

    if (dto.evDateUpdateTime != null) {
      const time = String(dto.evDateUpdateTime).trim();
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.evDateUpdateTime },
        create: {
          setting_key: SystemSettingKey.evDateUpdateTime,
          setting_value: time,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[SystemSettingKey.evDateUpdateTime],
          updated_at: now,
        },
        update: {
          setting_value: time,
          updated_at: now,
        },
      });
    }

    if (dto.evWeeklyBookingLimit != null) {
      const limit = String(dto.evWeeklyBookingLimit);
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.evWeeklyBookingLimit },
        create: {
          setting_key: SystemSettingKey.evWeeklyBookingLimit,
          setting_value: limit,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[SystemSettingKey.evWeeklyBookingLimit],
          updated_at: now,
        },
        update: {
          setting_value: limit,
          updated_at: now,
        },
      });
    }

    if (dto.venueBookingMinGapMinutes != null) {
      const gap = String(dto.venueBookingMinGapMinutes);
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.venueBookingMinGapMinutes },
        create: {
          setting_key: SystemSettingKey.venueBookingMinGapMinutes,
          setting_value: gap,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.venueBookingMinGapMinutes
            ],
          updated_at: now,
        },
        update: {
          setting_value: gap,
          updated_at: now,
        },
      });
    }

    if (dto.venueMeetingEventTitleMaxLength != null) {
      const maxLength = String(dto.venueMeetingEventTitleMaxLength);
      await this.prisma.system_settings.upsert({
        where: {
          setting_key: SystemSettingKey.venueMeetingEventTitleMaxLength,
        },
        create: {
          setting_key: SystemSettingKey.venueMeetingEventTitleMaxLength,
          setting_value: maxLength,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.venueMeetingEventTitleMaxLength
            ],
          updated_at: now,
        },
        update: {
          setting_value: maxLength,
          updated_at: now,
        },
      });
    }

    if (dto.venueAdminBookingRequireApproval != null) {
      const enabled = dto.venueAdminBookingRequireApproval ? 'true' : 'false';
      await this.prisma.system_settings.upsert({
        where: {
          setting_key: SystemSettingKey.venueAdminBookingRequireApproval,
        },
        create: {
          setting_key: SystemSettingKey.venueAdminBookingRequireApproval,
          setting_value: enabled,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.venueAdminBookingRequireApproval
            ],
          updated_at: now,
        },
        update: {
          setting_value: enabled,
          updated_at: now,
        },
      });
    }

    if (dto.dataBackupReceivingEmail != null) {
      const email = this.normalizeDataBackupReceivingEmails(
        dto.dataBackupReceivingEmail,
        { allowMultiple: false },
      );
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.dataBackupReceivingEmail },
        create: {
          setting_key: SystemSettingKey.dataBackupReceivingEmail,
          setting_value: email,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.dataBackupReceivingEmail
            ],
          updated_at: now,
        },
        update: {
          setting_value: email,
          updated_at: now,
        },
      });
    }

    if (dto.dataBackupTimeSpan != null) {
      const span = String(dto.dataBackupTimeSpan);
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.dataBackupTimeSpan },
        create: {
          setting_key: SystemSettingKey.dataBackupTimeSpan,
          setting_value: span,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[SystemSettingKey.dataBackupTimeSpan],
          updated_at: now,
        },
        update: {
          setting_value: span,
          updated_at: now,
        },
      });
    }

    if (dto.dataBackupEmailInterval != null) {
      const interval = String(dto.dataBackupEmailInterval).trim().toLowerCase();
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.dataBackupEmailInterval },
        create: {
          setting_key: SystemSettingKey.dataBackupEmailInterval,
          setting_value: interval,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.dataBackupEmailInterval
            ],
          updated_at: now,
        },
        update: {
          setting_value: interval,
          updated_at: now,
        },
      });
    }

    if (dto.dataBackupEmailWeekday != null) {
      const weekday = String(dto.dataBackupEmailWeekday);
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.dataBackupEmailWeekday },
        create: {
          setting_key: SystemSettingKey.dataBackupEmailWeekday,
          setting_value: weekday,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[SystemSettingKey.dataBackupEmailWeekday],
          updated_at: now,
        },
        update: {
          setting_value: weekday,
          updated_at: now,
        },
      });
    }

    if (dto.dataBackupEmailMonthDay != null) {
      const monthDay = String(dto.dataBackupEmailMonthDay);
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.dataBackupEmailMonthDay },
        create: {
          setting_key: SystemSettingKey.dataBackupEmailMonthDay,
          setting_value: monthDay,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.dataBackupEmailMonthDay
            ],
          updated_at: now,
        },
        update: {
          setting_value: monthDay,
          updated_at: now,
        },
      });
    }

    if (dto.dataBackupEmailSendTime != null) {
      const sendTime = String(dto.dataBackupEmailSendTime).trim();
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.dataBackupEmailSendTime },
        create: {
          setting_key: SystemSettingKey.dataBackupEmailSendTime,
          setting_value: sendTime,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.dataBackupEmailSendTime
            ],
          updated_at: now,
        },
        update: {
          setting_value: sendTime,
          updated_at: now,
        },
      });
    }

    if (dto.dataBackupEmailEnabled != null) {
      const enabled = dto.dataBackupEmailEnabled ? 'true' : 'false';
      await this.prisma.system_settings.upsert({
        where: { setting_key: SystemSettingKey.dataBackupEmailEnabled },
        create: {
          setting_key: SystemSettingKey.dataBackupEmailEnabled,
          setting_value: enabled,
          description:
            SYSTEM_SETTING_DESCRIPTIONS[
              SystemSettingKey.dataBackupEmailEnabled
            ],
          updated_at: now,
        },
        update: {
          setting_value: enabled,
          updated_at: now,
        },
      });
    }

    if (dto.maxActiveUsers != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.maxActiveUsers,
        String(dto.maxActiveUsers),
      );
    }
    if (dto.corpUserIdRule != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.corpUserIdRule,
        parseCorpUserIdRule(dto.corpUserIdRule),
      );
    }
    if (dto.corpUserIdMinLength != null || dto.corpUserIdMaxLength != null) {
      await this.upsertCorpUserIdLengthSettings({
        minLength: dto.corpUserIdMinLength,
        maxLength: dto.corpUserIdMaxLength,
      });
    }
    if (dto.dataBackupSendingEmail != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupSendingEmail,
        String(dto.dataBackupSendingEmail).trim(),
      );
    }
    if (dto.dataBackupSendingEmailHost != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataBackupSendingEmailHost,
        String(dto.dataBackupSendingEmailHost).trim(),
      );
    }
    if (dto.dataRetentionMonths != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataRetentionMonths,
        String(dto.dataRetentionMonths),
      );
    }
    if (dto.dataRetentionOpsEmail != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.dataRetentionOpsEmail,
        this.normalizeEmailList(dto.dataRetentionOpsEmail, {
          allowMultiple: false,
          fieldLabel: 'Ops notification email',
        }),
      );
    }
    if (dto.mergeDisplayRotateIntervalMs != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.mergeDisplayRotateIntervalMs,
        String(dto.mergeDisplayRotateIntervalMs),
      );
    }
    if (dto.mergeDisplayTickerDurationSeconds != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.mergeDisplayTickerDurationSeconds,
        String(dto.mergeDisplayTickerDurationSeconds),
      );
    }
    if (dto.displayDataPollIntervalMs != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.displayDataPollIntervalMs,
        String(dto.displayDataPollIntervalMs),
      );
    }
    if (dto.appSystemName != null) {
      await this.upsertPlainSetting(
        SystemSettingKey.appSystemName,
        String(dto.appSystemName).trim() || 'TKOH',
      );
    }
    if (dto.appThemePrimary != null) {
      const color =
        this.parseThemePrimary(dto.appThemePrimary) ?? DEFAULT_THEME_PRIMARY;
      await this.upsertPlainSetting(SystemSettingKey.appThemePrimary, color);
    }

    await this.touchPageUpdatedAt(
      SYSTEM_SETTINGS_PAGE_UPDATED_AT_KEY,
      'Last updated timestamp for the System Settings page',
    );
    return this.getSettings();
  }
}
