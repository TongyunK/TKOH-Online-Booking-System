/** Fields SuperAdmin can mark open to Admin (excludes password / logo / Wise gate). */
export const OPENABLE_SETTING_FIELDS = [
  'userInactiveAfterMonths',
  'userAutoLogoutMinutes',
  'maxActiveUsers',
  'corpUserIdRule',
  'corpUserIdMinLength',
  'corpUserIdMaxLength',
  'hkPublicHolidaysUrl',
  'userGuideUrl',
  'operationsManualUrl',
  'loginPointsToNoteWidthPercent',
  'evDateUpdateTime',
  'evWeeklyBookingLimit',
  'evBookingDateRange',
  'venueBookingDateRange',
  'venueBookingMinGapMinutes',
  'venueMeetingEventTitleMaxLength',
  'venueAdminBookingRequireApproval',
  'dataBackupReceivingEmail',
  'dataBackupSendingEmail',
  'dataBackupSendingEmailHost',
  'dataBackupTimeSpan',
  'dataBackupEmailInterval',
  'dataBackupEmailWeekday',
  'dataBackupEmailMonthDay',
  'dataBackupEmailSendTime',
  'dataBackupEmailEnabled',
  'dataRetentionMonths',
  'dataRetentionOpsEmail',
  'mergeDisplayRotateIntervalMs',
  'mergeDisplayTickerDurationSeconds',
  'displayDataPollIntervalMs',
  'appSystemName',
  'appThemePrimary'
]

/** Default open set (= legacy System Settings UI) */
export const DEFAULT_ADMIN_OPEN_FIELDS = [
  'userInactiveAfterMonths',
  'userAutoLogoutMinutes',
  'hkPublicHolidaysUrl',
  'evDateUpdateTime',
  'evWeeklyBookingLimit',
  'evBookingDateRange',
  'venueBookingDateRange',
  'venueBookingMinGapMinutes',
  'venueMeetingEventTitleMaxLength',
  'dataBackupReceivingEmail',
  'dataBackupEmailSendTime',
  'dataBackupEmailEnabled'
]

export function createAdminOpenState (openKeys = DEFAULT_ADMIN_OPEN_FIELDS) {
  const openSet = new Set(
    (Array.isArray(openKeys) ? openKeys : DEFAULT_ADMIN_OPEN_FIELDS).map(String)
  )
  const state = {}
  for (const field of OPENABLE_SETTING_FIELDS) {
    state[field] = openSet.has(field)
  }
  return state
}

export function adminOpenStateToKeys (adminOpen) {
  return OPENABLE_SETTING_FIELDS.filter((field) => adminOpen?.[field] === true)
}
