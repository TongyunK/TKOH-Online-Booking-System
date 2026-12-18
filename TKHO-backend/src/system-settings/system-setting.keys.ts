export const SystemSettingKey = {
  userInactiveAfterMonths: 'user_inactive_after_months',
  /** 无操作自动登出（分钟） */
  userAutoLogoutMinutes: 'user_auto_logout_minutes',
  /** Active 用户上限；无 Admin UI，由工程师改库。Add / Approve / Activate 时校验 */
  maxActiveUsers: 'max_active_users',
  /** CORP User ID 字符规则（默认大写字母+数字） */
  corpUserIdRule: 'corp_user_id_rule',
  /** CORP User ID 最小长度 */
  corpUserIdMinLength: 'corp_user_id_min_length',
  /** CORP User ID 最大长度 */
  corpUserIdMaxLength: 'corp_user_id_max_length',
  hkPublicHolidaysUrl: 'hk_public_holidays_url',
  /** 登录页 User Guide 链接 */
  userGuideUrl: 'user_guide_url',
  /** 登录页 Operations Manual 链接 */
  operationsManualUrl: 'operations_manual_url',
  /** 登录页底部 Points to Note 内容区宽度占比（%） */
  loginPointsToNoteWidthPercent: 'login_points_to_note_width_percent',
  evDateUpdateTime: 'EV_date_update_time',
  evWeeklyBookingLimit: 'EV_weekly_booking_limit',
  venueBookingMinGapMinutes: 'venue_booking_min_gap_minutes',
  venueMeetingEventTitleMaxLength: 'venue_meeting_event_title_max_length',
  /** Admin 预定场地是否仍需审批；关闭则 Admin 预定直接 approved，大屏立即显示标题 */
  venueAdminBookingRequireApproval: 'venue_admin_booking_require_approval',
  dataBackupReceivingEmail: 'data_backup_receiving_email',
  /** SuperAdmin 专用：备份报告额外接收邮箱，可填多个 */
  dataBackupSuperAdminReceivingEmail: 'data_backup_superadmin_receiving_email',
  dataBackupSendingEmail: 'data_backup_sending_email',
  dataBackupSendingEmailHost: 'data_backup_sending_email_host',
  dataBackupSendingEmailPassword: 'data_backup_sending_email_password',
  dataBackupTimeSpan: 'data_backup_time_span',
  dataBackupEmailInterval: 'data_backup_email_interval',
  /** Weekly 备份邮件发送的星期：1=Monday … 7=Sunday */
  dataBackupEmailWeekday: 'data_backup_email_weekday',
  /** Monthly 备份邮件发送的日期：1–31；当月天数不足时改在最后一天发送 */
  dataBackupEmailMonthDay: 'data_backup_email_month_day',
  dataBackupEmailSendTime: 'data_backup_email_send_time',
  /** 是否启用定时自动发送备份邮件（手动 Send now 不受此开关限制） */
  dataBackupEmailEnabled: 'data_backup_email_enabled',
  /** 在线数据保留月数；超龄且预约日已过的预订由月度 purge 清理（不删用户） */
  dataRetentionMonths: 'data_retention_months',
  /** 数据保留清理结果/失败通知的运维邮箱 */
  dataRetentionOpsEmail: 'data_retention_ops_email',
  /** Merge 大屏：场地/会议翻页间隔（毫秒） */
  mergeDisplayRotateIntervalMs: 'merge_display_rotate_interval_ms',
  /** Merge 大屏：底部 ticker 一整轮滚动时长（秒） */
  mergeDisplayTickerDurationSeconds: 'merge_display_ticker_duration_seconds',
  /** 大屏数据轮询兜底间隔（毫秒）；SSE 即时刷新之外的 HTTP 兜底 */
  displayDataPollIntervalMs: 'display_data_poll_interval_ms',
  /** SuperAdmin：是否在 Admin 中开放 Wise Dark / Wise Light display 类型 */
  enableWiseDisplayUi: 'enable_wise_display_ui',
  /** SuperAdmin：Login / Header 系统名称 */
  appSystemName: 'app_system_name',
  /** SuperAdmin：顶栏主色 #RRGGBB */
  appThemePrimary: 'app_theme_primary',
  /** SuperAdmin：上传 logo 路径，如 /api/uploads/branding/xxx.png；空则用前端默认图标 */
  appLogoPath: 'app_logo_path',
} as const;

export type SystemSettingKeyName =
  (typeof SystemSettingKey)[keyof typeof SystemSettingKey];

/** Keys not exposed to admin UI / GET settings API */
export const SYSTEM_SETTING_HIDDEN_KEYS: SystemSettingKeyName[] = [
  SystemSettingKey.maxActiveUsers,
  SystemSettingKey.corpUserIdRule,
  SystemSettingKey.corpUserIdMinLength,
  SystemSettingKey.corpUserIdMaxLength,
  SystemSettingKey.userGuideUrl,
  SystemSettingKey.operationsManualUrl,
  SystemSettingKey.loginPointsToNoteWidthPercent,
  SystemSettingKey.dataBackupSendingEmail,
  SystemSettingKey.dataBackupSendingEmailHost,
  SystemSettingKey.dataBackupSendingEmailPassword,
  SystemSettingKey.dataBackupTimeSpan,
  SystemSettingKey.dataBackupEmailInterval,
  SystemSettingKey.dataBackupEmailWeekday,
  SystemSettingKey.dataBackupEmailMonthDay,
  SystemSettingKey.dataRetentionMonths,
  SystemSettingKey.dataRetentionOpsEmail,
  SystemSettingKey.mergeDisplayRotateIntervalMs,
  SystemSettingKey.mergeDisplayTickerDurationSeconds,
  SystemSettingKey.displayDataPollIntervalMs,
  SystemSettingKey.enableWiseDisplayUi,
  SystemSettingKey.appSystemName,
  SystemSettingKey.appThemePrimary,
  SystemSettingKey.appLogoPath,
];

/** Keys editable on Admin System Settings UI (Save payload); used by backup Excel sheet filter */
export const SYSTEM_SETTING_UI_EDITABLE_KEYS: SystemSettingKeyName[] = [
  SystemSettingKey.userInactiveAfterMonths,
  SystemSettingKey.userAutoLogoutMinutes,
  SystemSettingKey.hkPublicHolidaysUrl,
  SystemSettingKey.evDateUpdateTime,
  SystemSettingKey.evWeeklyBookingLimit,
  SystemSettingKey.venueBookingMinGapMinutes,
  SystemSettingKey.venueMeetingEventTitleMaxLength,
  SystemSettingKey.dataBackupReceivingEmail,
  SystemSettingKey.dataBackupEmailSendTime,
  SystemSettingKey.dataBackupEmailEnabled,
];

/**
 * Keys managed on SuperAdmin Administrator page
 * (= all keys not shown/editable on System Settings UI by default)
 */
export const SYSTEM_SETTING_ADMINISTRATOR_KEYS: SystemSettingKeyName[] = (
  Object.values(SystemSettingKey) as SystemSettingKeyName[]
).filter((key) => !SYSTEM_SETTING_UI_EDITABLE_KEYS.includes(key));

/**
 * Meta key (not a business setting): JSON array of SystemSettingKey values
 * that are open for Admin to view/edit on System Settings.
 */
export const ADMIN_UI_OPEN_KEYS_META_KEY = 'admin_ui_open_keys';

/** SuperAdmin Administrator 页 Last updated（与 System Settings 分开） */
export const ADMINISTRATOR_PAGE_UPDATED_AT_KEY = 'administrator_page_updated_at';

/** Admin System Settings 页 Last updated（与 Administrator 分开） */
export const SYSTEM_SETTINGS_PAGE_UPDATED_AT_KEY =
  'system_settings_page_updated_at';

/** API / frontend camelCase field name for each setting key */
export const SYSTEM_SETTING_FIELD: Record<SystemSettingKeyName, string> = {
  [SystemSettingKey.userInactiveAfterMonths]: 'userInactiveAfterMonths',
  [SystemSettingKey.userAutoLogoutMinutes]: 'userAutoLogoutMinutes',
  [SystemSettingKey.maxActiveUsers]: 'maxActiveUsers',
  [SystemSettingKey.corpUserIdRule]: 'corpUserIdRule',
  [SystemSettingKey.corpUserIdMinLength]: 'corpUserIdMinLength',
  [SystemSettingKey.corpUserIdMaxLength]: 'corpUserIdMaxLength',
  [SystemSettingKey.hkPublicHolidaysUrl]: 'hkPublicHolidaysUrl',
  [SystemSettingKey.userGuideUrl]: 'userGuideUrl',
  [SystemSettingKey.operationsManualUrl]: 'operationsManualUrl',
  [SystemSettingKey.loginPointsToNoteWidthPercent]:
    'loginPointsToNoteWidthPercent',
  [SystemSettingKey.evDateUpdateTime]: 'evDateUpdateTime',
  [SystemSettingKey.evWeeklyBookingLimit]: 'evWeeklyBookingLimit',
  [SystemSettingKey.venueBookingMinGapMinutes]: 'venueBookingMinGapMinutes',
  [SystemSettingKey.venueMeetingEventTitleMaxLength]:
    'venueMeetingEventTitleMaxLength',
  [SystemSettingKey.venueAdminBookingRequireApproval]:
    'venueAdminBookingRequireApproval',
  [SystemSettingKey.dataBackupReceivingEmail]: 'dataBackupReceivingEmail',
  [SystemSettingKey.dataBackupSuperAdminReceivingEmail]:
    'dataBackupSuperAdminReceivingEmail',
  [SystemSettingKey.dataBackupSendingEmail]: 'dataBackupSendingEmail',
  [SystemSettingKey.dataBackupSendingEmailHost]: 'dataBackupSendingEmailHost',
  [SystemSettingKey.dataBackupSendingEmailPassword]:
    'dataBackupSendingEmailPassword',
  [SystemSettingKey.dataBackupTimeSpan]: 'dataBackupTimeSpan',
  [SystemSettingKey.dataBackupEmailInterval]: 'dataBackupEmailInterval',
  [SystemSettingKey.dataBackupEmailWeekday]: 'dataBackupEmailWeekday',
  [SystemSettingKey.dataBackupEmailMonthDay]: 'dataBackupEmailMonthDay',
  [SystemSettingKey.dataBackupEmailSendTime]: 'dataBackupEmailSendTime',
  [SystemSettingKey.dataBackupEmailEnabled]: 'dataBackupEmailEnabled',
  [SystemSettingKey.dataRetentionMonths]: 'dataRetentionMonths',
  [SystemSettingKey.dataRetentionOpsEmail]: 'dataRetentionOpsEmail',
  [SystemSettingKey.mergeDisplayRotateIntervalMs]:
    'mergeDisplayRotateIntervalMs',
  [SystemSettingKey.mergeDisplayTickerDurationSeconds]:
    'mergeDisplayTickerDurationSeconds',
  [SystemSettingKey.displayDataPollIntervalMs]: 'displayDataPollIntervalMs',
  [SystemSettingKey.enableWiseDisplayUi]: 'enableWiseDisplayUi',
  [SystemSettingKey.appSystemName]: 'appSystemName',
  [SystemSettingKey.appThemePrimary]: 'appThemePrimary',
  [SystemSettingKey.appLogoPath]: 'appLogoPath',
};

export const SYSTEM_SETTING_KEY_BY_FIELD: Record<string, SystemSettingKeyName> =
  Object.fromEntries(
    (Object.entries(SYSTEM_SETTING_FIELD) as [SystemSettingKeyName, string][]).map(
      ([key, field]) => [field, key],
    ),
  ) as Record<string, SystemSettingKeyName>;

/**
 * Keys that must stay SuperAdmin-only (no "Open to Admin"):
 * credentials / upload-only / product gates without Admin UI.
 */
export const SYSTEM_SETTING_NEVER_ADMIN_OPEN_KEYS: SystemSettingKeyName[] = [
  SystemSettingKey.dataBackupSendingEmailPassword,
  SystemSettingKey.dataBackupSuperAdminReceivingEmail,
  SystemSettingKey.appLogoPath,
  SystemSettingKey.enableWiseDisplayUi,
];

/** Keys SuperAdmin may mark as open to Admin System Settings */
export const SYSTEM_SETTING_OPENABLE_KEYS: SystemSettingKeyName[] = (
  Object.values(SystemSettingKey) as SystemSettingKeyName[]
).filter((key) => !SYSTEM_SETTING_NEVER_ADMIN_OPEN_KEYS.includes(key));

/**
 * Booking Date Range lives in booking_windows, not system_settings.
 * SuperAdmin can still mark these virtual fields open to Admin.
 */
export const ADMIN_UI_VIRTUAL_OPEN_FIELDS = [
  'evBookingDateRange',
  'venueBookingDateRange',
] as const;

export type AdminUiVirtualOpenField =
  (typeof ADMIN_UI_VIRTUAL_OPEN_FIELDS)[number];

/** Default open set (= historical System Settings UI) */
export const SYSTEM_SETTING_DEFAULT_ADMIN_OPEN_KEYS: SystemSettingKeyName[] = [
  ...SYSTEM_SETTING_UI_EDITABLE_KEYS,
];

export const SYSTEM_SETTING_DEFAULTS: Record<SystemSettingKeyName, string> = {
  [SystemSettingKey.userInactiveAfterMonths]: '6',
  [SystemSettingKey.userAutoLogoutMinutes]: '30',
  [SystemSettingKey.maxActiveUsers]: '400',
  [SystemSettingKey.corpUserIdRule]: 'uppercase_alnum',
  [SystemSettingKey.corpUserIdMinLength]: '1',
  [SystemSettingKey.corpUserIdMaxLength]: '64',
  [SystemSettingKey.hkPublicHolidaysUrl]:
    'https://www.1823.gov.hk/common/ical/en.json',
  [SystemSettingKey.userGuideUrl]: '',
  [SystemSettingKey.operationsManualUrl]: '',
  [SystemSettingKey.loginPointsToNoteWidthPercent]: '85',
  [SystemSettingKey.evDateUpdateTime]: '13:00',
  [SystemSettingKey.evWeeklyBookingLimit]: '1',
  [SystemSettingKey.venueBookingMinGapMinutes]: '15',
  [SystemSettingKey.venueMeetingEventTitleMaxLength]: '80',
  [SystemSettingKey.venueAdminBookingRequireApproval]: 'true',
  [SystemSettingKey.dataBackupReceivingEmail]: '',
  [SystemSettingKey.dataBackupSuperAdminReceivingEmail]: '',
  [SystemSettingKey.dataBackupSendingEmail]: '',
  [SystemSettingKey.dataBackupSendingEmailHost]: 'mail.wisesystemtech.com',
  [SystemSettingKey.dataBackupSendingEmailPassword]: '',
  [SystemSettingKey.dataBackupTimeSpan]: '14',
  [SystemSettingKey.dataBackupEmailInterval]: 'daily',
  [SystemSettingKey.dataBackupEmailWeekday]: '1',
  [SystemSettingKey.dataBackupEmailMonthDay]: '1',
  [SystemSettingKey.dataBackupEmailSendTime]: '09:00',
  [SystemSettingKey.dataBackupEmailEnabled]: 'true',
  [SystemSettingKey.dataRetentionMonths]: '24',
  [SystemSettingKey.dataRetentionOpsEmail]: '',
  [SystemSettingKey.mergeDisplayRotateIntervalMs]: '8000',
  [SystemSettingKey.mergeDisplayTickerDurationSeconds]: '40',
  [SystemSettingKey.displayDataPollIntervalMs]: '60000',
  [SystemSettingKey.enableWiseDisplayUi]: 'false',
  [SystemSettingKey.appSystemName]: 'TKOH',
  [SystemSettingKey.appThemePrimary]: '#0A3D1F',
  [SystemSettingKey.appLogoPath]: '',
};

export const SYSTEM_SETTING_DESCRIPTIONS: Record<SystemSettingKeyName, string> =
  {
    [SystemSettingKey.userInactiveAfterMonths]:
      'Months without login before user status becomes Inactive',
    [SystemSettingKey.userAutoLogoutMinutes]:
      'Minutes of idle time without user activity before automatic logout',
    [SystemSettingKey.maxActiveUsers]:
      'Maximum number of Active users (admin UI hidden; enforced on add / pending approve / activate)',
    [SystemSettingKey.corpUserIdRule]:
      'CORP User ID character rule: uppercase_alnum | alnum | uppercase | digits | alnum_hyphen_underscore',
    [SystemSettingKey.corpUserIdMinLength]:
      'Minimum CORP User ID length (1–64)',
    [SystemSettingKey.corpUserIdMaxLength]:
      'Maximum CORP User ID length (1–64)',
    [SystemSettingKey.hkPublicHolidaysUrl]:
      'Hong Kong public holidays reference URL',
    [SystemSettingKey.userGuideUrl]:
      'Login page User Guide link URL (http/https)',
    [SystemSettingKey.operationsManualUrl]:
      'Login page Operations Manual link URL (http/https)',
    [SystemSettingKey.loginPointsToNoteWidthPercent]:
      'Login page Points to Note content width as percent of page (40–100)',
    [SystemSettingKey.evDateUpdateTime]:
      'Daily time (HH:mm, Hong Kong) when EV booking calendar rolls forward to release the next day quota',
    [SystemSettingKey.evWeeklyBookingLimit]:
      'Maximum active EV bookings per user per week (Monday to Sunday) for non-admin users',
    [SystemSettingKey.venueBookingMinGapMinutes]:
      'Minimum gap in minutes between consecutive bookings of the same venue (for cleaning turnaround)',
    [SystemSettingKey.venueMeetingEventTitleMaxLength]:
      'Maximum units for Venue Meeting / Event Title (each Chinese character counts as 2; other characters count as 1)',
    [SystemSettingKey.venueAdminBookingRequireApproval]:
      'When true, Admin venue bookings still require Meeting Approval before the title shows on display; when false, Admin bookings are auto-approved and the title shows immediately',
    [SystemSettingKey.dataBackupReceivingEmail]:
      'Admin email address that receives scheduled data backup reports',
    [SystemSettingKey.dataBackupSuperAdminReceivingEmail]:
      'SuperAdmin email address(es) that also receive scheduled data backup reports. Separate multiple emails with commas',
    [SystemSettingKey.dataBackupSendingEmail]:
      'SMTP sender email for data backup notifications (admin UI hidden)',
    [SystemSettingKey.dataBackupSendingEmailHost]:
      'SMTP host for data backup sender email (admin UI hidden)',
    [SystemSettingKey.dataBackupSendingEmailPassword]:
      'SMTP password for data backup sender email (admin UI hidden)',
    [SystemSettingKey.dataBackupTimeSpan]:
      'Number of future days included in each data backup',
    [SystemSettingKey.dataBackupEmailInterval]:
      'How often backup emails are sent (daily, weekly, monthly)',
    [SystemSettingKey.dataBackupEmailWeekday]:
      'Weekday for weekly backup emails (1=Monday … 7=Sunday, Hong Kong)',
    [SystemSettingKey.dataBackupEmailMonthDay]:
      'Day of month for monthly backup emails (1–31, Hong Kong). If the month is shorter, send on the last day',
    [SystemSettingKey.dataBackupEmailSendTime]:
      'Time of day (HH:mm, Hong Kong) to send backup emails',
    [SystemSettingKey.dataBackupEmailEnabled]:
      'Whether scheduled data backup emails are sent automatically',
    [SystemSettingKey.dataRetentionMonths]:
      'Months to retain online booking data before monthly purge (admin UI hidden; bookings when created_at older than N months AND (booking_date before today HKT, or null for venue); users and plates are never purged)',
    [SystemSettingKey.dataRetentionOpsEmail]:
      'Ops email(s) for monthly data retention purge summary and failure alerts (admin UI hidden). Separate multiple emails with commas',
    [SystemSettingKey.mergeDisplayRotateIntervalMs]:
      'Venue Merge display: interval in ms between venue/meeting page rotations (admin UI hidden)',
    [SystemSettingKey.mergeDisplayTickerDurationSeconds]:
      'Venue Merge display: footer ticker full-loop duration in seconds (admin UI hidden)',
    [SystemSettingKey.displayDataPollIntervalMs]:
      'Public display screens: HTTP data poll fallback interval in ms (admin UI hidden; used with SSE live refresh)',
    [SystemSettingKey.enableWiseDisplayUi]:
      'When true, Admin Display/Venue Management can select Wise Dark and Wise Light (SuperAdmin Administrator only)',
    [SystemSettingKey.appSystemName]:
      'System display name shown on Login and App Header (SuperAdmin Administrator only)',
    [SystemSettingKey.appThemePrimary]:
      'App header primary background color as #RRGGBB (SuperAdmin Administrator only)',
    [SystemSettingKey.appLogoPath]:
      'Uploaded logo path under /api/uploads/branding/ (empty = frontend default icon; SuperAdmin Administrator only)',
  };

export const DATA_BACKUP_EMAIL_INTERVALS = ['daily', 'weekly', 'monthly'] as const;
export type DataBackupEmailInterval =
  (typeof DATA_BACKUP_EMAIL_INTERVALS)[number];

export {
  CORP_USER_ID_RULES,
  DEFAULT_CORP_USER_ID_RULE,
  DEFAULT_CORP_USER_ID_MIN_LENGTH,
  DEFAULT_CORP_USER_ID_MAX_LENGTH,
  type CorpUserIdRule,
} from '../common/corp-user-id-rule';
