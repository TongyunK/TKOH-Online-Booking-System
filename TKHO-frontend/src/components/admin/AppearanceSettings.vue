<template>
  <div class="page-container">
    <div class="page-header">
      <h2 class="page-title">Administrator</h2>
      <div class="header-actions">
        <el-button
          type="default"
          class="submit-btn"
          :loading="saving"
          :disabled="loading"
          @click="handleSave"
        >
          <font-awesome-icon :icon="['fas', 'floppy-disk']" class="btn-icon" />
          Save Settings
        </el-button>
      </div>
    </div>

    <div v-loading="loading" class="page-content">
      <div class="admin-panel">
        <div class="admin-body">
        <aside class="admin-sidebar">
          <div class="sidebar-title">Categories</div>
          <nav class="sidebar-nav" aria-label="Administrator categories">
            <button
              v-for="item in categoryOptions"
              :key="item.id"
              type="button"
              class="nav-item"
              :class="{ 'is-active': activeCategory === item.id }"
              @click="activeCategory = item.id"
            >
              <font-awesome-icon :icon="['fas', item.icon]" class="nav-item-icon" />
              <span>{{ item.label }}</span>
            </button>
          </nav>
        </aside>

        <section class="admin-main">
          <div class="main-heading">
            <font-awesome-icon :icon="['fas', activeCategoryMeta.icon]" class="main-heading-icon" />
            <h3 class="main-heading-title">{{ activeCategoryMeta.label }}</h3>
          </div>

          <!-- Branding -->
          <div v-if="activeCategory === 'branding'" class="form-stack">
            <div class="form-group">
              <div class="form-label-row">
                <span class="form-label">
                  System Logo
                  <span class="form-label-note">(Square PNG/WebP recommended, max 2MB. Used on Login, Header and browser tab)</span>
                </span>
              </div>
              <div class="logo-block">
                <img :src="previewLogoUrl" alt="Logo preview" class="logo-preview" />
                <div class="logo-actions">
                  <el-upload
                    :show-file-list="false"
                    :auto-upload="false"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                    :on-change="onLogoSelected"
                  >
                    <el-button class="upload-outline-btn" :loading="uploadingLogo">
                      + Upload Logo
                    </el-button>
                  </el-upload>
                  <el-button
                    text
                    :disabled="!form.logoPath && !pendingClearLogo"
                    @click="clearLogo"
                  >
                    Restore default
                  </el-button>
                </div>
              </div>
            </div>

            <div class="form-group">
              <div class="form-label-row">
                <span class="form-label">
                  Header theme color
                  <span class="form-label-note">(App header primary color, #RRGGBB)</span>
                </span>
                <label v-if="isOpenable('appThemePrimary')" class="open-admin-toggle">
                  <span>Open to Admin</span>
                  <el-switch v-model="adminOpen.appThemePrimary" size="small" />
                </label>
              </div>
              <div class="color-row">
                <input
                  id="theme-primary"
                  v-model="form.appThemePrimary"
                  type="color"
                  class="color-picker"
                />
                <el-input
                  v-model="form.appThemePrimary"
                  maxlength="7"
                  placeholder="#0A3D1F"
                  class="form-input form-input--color"
                />
              </div>
            </div>

            <div class="form-group">
              <div class="form-label-row">
                <label class="form-label" for="system-name">
                  System name
                  <span class="form-label-note">(Shown on Login title and App Header)</span>
                </label>
                <label v-if="isOpenable('appSystemName')" class="open-admin-toggle">
                  <span>Open to Admin</span>
                  <el-switch v-model="adminOpen.appSystemName" size="small" />
                </label>
              </div>
              <el-input
                id="system-name"
                v-model="form.appSystemName"
                maxlength="80"
                show-word-limit
                placeholder="TKOH"
                class="form-input"
              />
            </div>
          </div>

          <!-- Display -->
          <div v-else-if="activeCategory === 'display'" class="form-stack">
            <div class="form-group">
              <div class="form-label-row">
                <span class="form-label">
                  Wise Display UI
                  <span class="form-label-note">(Shows Wise Dark / Wise Light in Display &amp; Venue. SuperAdmin only)</span>
                </span>
                <el-switch v-model="form.enableWiseDisplayUi" />
              </div>
            </div>

            <div class="form-group">
              <div class="form-label-row">
                <label class="form-label" for="merge-rotate">
                  Merge rotate interval (ms)
                  <span class="form-label-note">(Venue / meeting page rotation on Merge display)</span>
                </label>
                <label v-if="isOpenable('mergeDisplayRotateIntervalMs')" class="open-admin-toggle">
                  <span>Open to Admin</span>
                  <el-switch v-model="adminOpen.mergeDisplayRotateIntervalMs" size="small" />
                </label>
              </div>
              <el-input-number
                id="merge-rotate"
                v-model="form.mergeDisplayRotateIntervalMs"
                :min="1000"
                :max="120000"
                :step="500"
                controls-position="right"
                class="form-number"
              />
            </div>

            <div class="form-group">
              <div class="form-label-row">
                <label class="form-label" for="merge-ticker">
                  Merge ticker duration (sec)
                  <span class="form-label-note">(Footer ticker full-loop duration)</span>
                </label>
                <label v-if="isOpenable('mergeDisplayTickerDurationSeconds')" class="open-admin-toggle">
                  <span>Open to Admin</span>
                  <el-switch v-model="adminOpen.mergeDisplayTickerDurationSeconds" size="small" />
                </label>
              </div>
              <el-input-number
                id="merge-ticker"
                v-model="form.mergeDisplayTickerDurationSeconds"
                :min="5"
                :max="300"
                :step="1"
                controls-position="right"
                class="form-number"
              />
            </div>

            <div class="form-group">
              <div class="form-label-row">
                <label class="form-label" for="display-poll">
                  Display data poll (ms)
                  <span class="form-label-note">(Public display HTTP poll fallback interval with SSE)</span>
                </label>
                <label v-if="isOpenable('displayDataPollIntervalMs')" class="open-admin-toggle">
                  <span>Open to Admin</span>
                  <el-switch v-model="adminOpen.displayDataPollIntervalMs" size="small" />
                </label>
              </div>
              <el-input-number
                id="display-poll"
                v-model="form.displayDataPollIntervalMs"
                :min="10000"
                :max="300000"
                :step="1000"
                controls-position="right"
                class="form-number"
              />
            </div>
          </div>

          <!-- User Management: Users & Session / SuperAdmins tabs -->
          <div v-else-if="activeCategory === 'users'" class="users-panel">
            <el-button
              v-if="usersTab === 'superadmins'"
              type="default"
              class="submit-btn sa-add-btn"
              @click="openAddSuperAdminDialog"
            >
              <font-awesome-icon :icon="['fas', 'plus']" class="btn-icon" />
              Add SuperAdmin
            </el-button>
            <el-tabs v-model="usersTab" class="users-tabs admin-sub-tabs">
              <el-tab-pane label="Users & Session" name="session">
                <div class="form-stack users-settings">
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="inactive-months">
                        Inactive after (months)
                        <span class="form-label-note">(Auto-set Inactive after no login. Admin excluded)</span>
                      </label>
                      <label v-if="isOpenable('userInactiveAfterMonths')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.userInactiveAfterMonths" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="inactive-months"
                      v-model="form.userInactiveAfterMonths"
                      :min="1"
                      :max="120"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="auto-logout-minutes">
                        Idle timeout (minutes)
                        <span class="form-label-note">(Log out automatically after no mouse/keyboard activity)</span>
                      </label>
                      <label v-if="isOpenable('userAutoLogoutMinutes')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.userAutoLogoutMinutes" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="auto-logout-minutes"
                      v-model="form.userAutoLogoutMinutes"
                      :min="1"
                      :max="1440"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="max-active-users">
                        Max Active users
                        <span class="form-label-note">(Enforced on add / pending approve / activate. SuperAdmin excluded)</span>
                      </label>
                      <label v-if="isOpenable('maxActiveUsers')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.maxActiveUsers" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="max-active-users"
                      v-model="form.maxActiveUsers"
                      :min="1"
                      :max="100000"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="corp-user-id-rule">
                        CORP User ID rule
                        <span class="form-label-note">(Applied on register / add / approve / SuperAdmin)</span>
                      </label>
                      <label v-if="isOpenable('corpUserIdRule')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.corpUserIdRule" size="small" />
                      </label>
                    </div>
                    <el-select
                      id="corp-user-id-rule"
                      v-model="form.corpUserIdRule"
                      class="form-select"
                    >
                      <el-option
                        v-for="opt in corpUserIdRuleOptions"
                        :key="opt.value"
                        :label="opt.label"
                        :value="opt.value"
                      />
                    </el-select>
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="corp-user-id-min-length">
                        CORP User ID min length
                        <span class="form-label-note">(1–64)</span>
                      </label>
                      <label v-if="isOpenable('corpUserIdMinLength')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.corpUserIdMinLength" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="corp-user-id-min-length"
                      v-model="form.corpUserIdMinLength"
                      :min="1"
                      :max="64"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="corp-user-id-max-length">
                        CORP User ID max length
                        <span class="form-label-note">(1–64; must be ≥ min length)</span>
                      </label>
                      <label v-if="isOpenable('corpUserIdMaxLength')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.corpUserIdMaxLength" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="corp-user-id-max-length"
                      v-model="form.corpUserIdMaxLength"
                      :min="1"
                      :max="64"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                </div>
              </el-tab-pane>

              <el-tab-pane name="superadmins">
                <template #label>
                  <span class="users-tab-label">
                    SuperAdmins
                    <span class="sa-count">{{ superAdminList.length }}</span>
                  </span>
                </template>
                <div class="sa-panel">
                  <div class="table-card">
                    <div class="table-wrapper">
                      <el-table
                        v-loading="loadingSuperAdmins"
                        :data="superAdminList"
                        height="100%"
                        border
                        stripe
                        table-layout="auto"
                        style="width: 100%"
                        empty-text="No SuperAdmin accounts found."
                      >
                        <el-table-column type="index" label="#" width="58" align="center" />
                        <el-table-column
                          prop="corpId"
                          label="CORP User ID"
                          min-width="140"
                          class-name="table-nowrap-col"
                          label-class-name="table-nowrap-col"
                        />
                        <el-table-column
                          label="Name"
                          min-width="180"
                          class-name="table-nowrap-col"
                          label-class-name="table-nowrap-col"
                        >
                          <template #default="{ row }">
                            {{ formatSuperAdminName(row) }}
                          </template>
                        </el-table-column>
                        <el-table-column
                          prop="email"
                          label="Email"
                          min-width="220"
                          class-name="table-nowrap-col"
                          label-class-name="table-nowrap-col"
                        >
                          <template #default="{ row }">
                            {{ row.email || '—' }}
                          </template>
                        </el-table-column>
                        <el-table-column
                          label="Created"
                          min-width="130"
                          class-name="table-nowrap-col"
                          label-class-name="table-nowrap-col"
                        >
                          <template #default="{ row }">
                            {{ formatSaDate(row.createdAt) }}
                          </template>
                        </el-table-column>
                        <el-table-column
                          prop="status"
                          label="Status"
                          min-width="120"
                          class-name="table-nowrap-col"
                          label-class-name="table-nowrap-col"
                        >
                          <template #default="{ row }">
                            <span :class="['status-pill', `status-${superAdminStatusKey(row)}`]">
                              {{ formatSuperAdminStatus(row) }}
                            </span>
                          </template>
                        </el-table-column>
                        <el-table-column label="Actions" width="210" fixed="right" class-name="actions-col">
                          <template #default="{ row }">
                            <div class="actions-cell">
                              <el-button
                                size="small"
                                class="action-btn action-edit"
                                @click="openEditSuperAdminDialog(row)"
                              >
                                Edit
                              </el-button>
                              <el-button
                                v-if="isSuperAdminActive(row)"
                                size="small"
                                class="action-btn action-inactivate"
                                :disabled="isCurrentSuperAdmin(row)"
                                :loading="statusUpdatingId === row.id"
                                @click="handleToggleSuperAdminStatus(row, 'inactive')"
                              >
                                Inactive
                              </el-button>
                              <el-button
                                v-else
                                size="small"
                                class="action-btn action-activate"
                                :loading="statusUpdatingId === row.id"
                                @click="handleToggleSuperAdminStatus(row, 'active')"
                              >
                                Activate
                              </el-button>
                              <el-button
                                size="small"
                                class="action-btn action-delete"
                                :disabled="isCurrentSuperAdmin(row)"
                                @click="openDeleteSuperAdminDialog(row)"
                              >
                                Delete
                              </el-button>
                            </div>
                          </template>
                        </el-table-column>
                      </el-table>
                    </div>
                  </div>
                </div>
              </el-tab-pane>
            </el-tabs>
          </div>

          <!-- Other: Login Docs / Public Holidays tabs -->
          <div v-else-if="activeCategory === 'other'" class="other-panel">
            <el-tabs v-model="otherTab" class="admin-sub-tabs">
              <el-tab-pane label="Login Docs" name="login">
                <div class="form-stack other-settings">
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="user-guide-url">
                        User Guide URL
                        <span class="form-label-note">(Login page User Guide link)</span>
                      </label>
                      <label v-if="isOpenable('userGuideUrl')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.userGuideUrl" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="user-guide-url"
                      v-model.trim="form.userGuideUrl"
                      placeholder="https://..."
                      clearable
                      class="form-input"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="ops-manual-url">
                        Operations Manual URL
                        <span class="form-label-note">(Login page Operations Manual link)</span>
                      </label>
                      <label v-if="isOpenable('operationsManualUrl')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.operationsManualUrl" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="ops-manual-url"
                      v-model.trim="form.operationsManualUrl"
                      placeholder="https://..."
                      clearable
                      class="form-input"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="points-width">
                        Points to Note width (%)
                        <span class="form-label-note">(Login page content width, 40–100)</span>
                      </label>
                      <label v-if="isOpenable('loginPointsToNoteWidthPercent')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.loginPointsToNoteWidthPercent" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="points-width"
                      v-model="form.loginPointsToNoteWidthPercent"
                      :min="40"
                      :max="100"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                </div>
              </el-tab-pane>

              <el-tab-pane label="Public Holidays" name="holidays">
                <div class="form-stack other-settings">
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="hk-holidays-url">
                        Public holidays URL
                        <span class="form-label-note">(Reference link for Hong Kong public holidays)</span>
                      </label>
                      <label v-if="isOpenable('hkPublicHolidaysUrl')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.hkPublicHolidaysUrl" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="hk-holidays-url"
                      v-model.trim="form.hkPublicHolidaysUrl"
                      placeholder="https://www.1823.gov.hk/common/ical/en.json"
                      clearable
                      class="form-input"
                    />
                  </div>
                </div>
              </el-tab-pane>
            </el-tabs>
          </div>

          <!-- Booking Settings: Venue / EV tabs -->
          <div v-else-if="activeCategory === 'booking'" class="booking-panel">
            <el-tabs v-model="bookingTab" class="admin-sub-tabs">
              <el-tab-pane label="Venue Booking" name="venue">
                <div class="form-stack booking-settings">
                  <div class="form-group">
                    <div class="form-label-row">
                      <span class="form-label">
                        Booking Date Range
                        <span class="form-label-note">(Allowed venue booking dates. Saved with Save Settings)</span>
                      </span>
                      <label v-if="isOpenable('venueBookingDateRange')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.venueBookingDateRange" size="small" />
                      </label>
                    </div>
                    <div class="booking-window-form">
                      <el-date-picker
                        v-model="venueWindowForm.startDate"
                        type="date"
                        value-format="YYYY-MM-DD"
                        placeholder="Start date"
                        :teleported="false"
                      />
                      <el-date-picker
                        v-model="venueWindowForm.endDate"
                        type="date"
                        value-format="YYYY-MM-DD"
                        placeholder="End date"
                        :teleported="false"
                      />
                      <span class="window-pill">
                        <span class="window-pill-label">Current</span>
                        <span class="window-pill-range">{{ venueWindow.currentStartDate || '—' }} ~ {{ venueWindow.currentEndDate || '—' }}</span>
                      </span>
                    </div>
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="venue-booking-min-gap">
                        Minimum gap (minutes)
                        <span class="form-label-note">(Buffer between same-venue bookings. 0 = back-to-back)</span>
                      </label>
                      <label v-if="isOpenable('venueBookingMinGapMinutes')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.venueBookingMinGapMinutes" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="venue-booking-min-gap"
                      v-model="form.venueBookingMinGapMinutes"
                      :min="0"
                      :max="120"
                      :step="5"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="venue-meeting-event-title-max">
                        Meeting / Event Title max length
                        <span class="form-label-note">(Chinese character = 2 units; other characters = 1)</span>
                      </label>
                      <label v-if="isOpenable('venueMeetingEventTitleMaxLength')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.venueMeetingEventTitleMaxLength" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="venue-meeting-event-title-max"
                      v-model="form.venueMeetingEventTitleMaxLength"
                      :min="1"
                      :max="500"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <span class="form-label">
                        Admin booking requires approval
                        <span class="form-label-note">(When off, Admin venue bookings are auto-approved and the title shows on display immediately)</span>
                      </span>
                      <label v-if="isOpenable('venueAdminBookingRequireApproval')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.venueAdminBookingRequireApproval" size="small" />
                      </label>
                    </div>
                    <div class="switch-value-row">
                      <el-switch v-model="form.venueAdminBookingRequireApproval" />
                      <span class="switch-value-text">{{ form.venueAdminBookingRequireApproval ? 'On' : 'Off' }}</span>
                    </div>
                  </div>
                </div>
              </el-tab-pane>

              <el-tab-pane label="EV Booking" name="ev">
                <div class="form-stack booking-settings">
                  <div class="form-group">
                    <div class="form-label-row">
                      <span class="form-label">
                        Booking Date Range
                        <span class="form-label-note">(Allowed EV booking dates. Saved with Save Settings)</span>
                      </span>
                      <label v-if="isOpenable('evBookingDateRange')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.evBookingDateRange" size="small" />
                      </label>
                    </div>
                    <div class="booking-window-form">
                      <el-date-picker
                        v-model="evWindowForm.startDate"
                        type="date"
                        value-format="YYYY-MM-DD"
                        placeholder="Start date"
                        :teleported="false"
                      />
                      <el-date-picker
                        v-model="evWindowForm.endDate"
                        type="date"
                        value-format="YYYY-MM-DD"
                        placeholder="End date"
                        :teleported="false"
                      />
                      <span class="window-pill">
                        <span class="window-pill-label">Current</span>
                        <span class="window-pill-range">{{ evWindow.currentStartDate || '—' }} ~ {{ evWindow.currentEndDate || '—' }}</span>
                      </span>
                    </div>
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="ev-date-update-time">
                        Date update time
                        <span class="form-label-note">(HKT HH:mm. Daily calendar roll-forward time)</span>
                      </label>
                      <label v-if="isOpenable('evDateUpdateTime')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.evDateUpdateTime" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="ev-date-update-time"
                      v-model.trim="form.evDateUpdateTime"
                      placeholder="13:00"
                      maxlength="5"
                      class="form-input"
                    />
                  </div>
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="ev-weekly-booking-limit">
                        Weekly limit per user
                        <span class="form-label-note">(Max active bookings per user per week)</span>
                      </label>
                      <label v-if="isOpenable('evWeeklyBookingLimit')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.evWeeklyBookingLimit" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="ev-weekly-booking-limit"
                      v-model="form.evWeeklyBookingLimit"
                      :min="1"
                      :max="7"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                </div>
              </el-tab-pane>
            </el-tabs>
          </div>

          <!-- Data: Backup / Retention tabs -->
          <div v-else-if="activeCategory === 'data'" class="data-panel">
            <el-tabs v-model="dataTab" class="admin-sub-tabs">
              <el-tab-pane label="Data Backup" name="backup">
                <div class="form-stack data-settings">
                  <div class="form-group">
                    <div class="form-label-row">
                      <span class="form-label">
                        Auto-send email
                        <span class="form-label-note">(When on, backup reports are emailed on schedule)</span>
                      </span>
                      <label v-if="isOpenable('dataBackupEmailEnabled')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.dataBackupEmailEnabled" size="small" />
                      </label>
                    </div>
                    <div class="switch-value-row">
                      <el-switch v-model="form.dataBackupEmailEnabled" />
                      <span class="switch-value-text">{{ form.dataBackupEmailEnabled ? 'On' : 'Off' }}</span>
                    </div>
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="backup-receiving-email">
                        Admin receiving email
                        <span class="form-label-note">(Admin recipient for scheduled backup reports)</span>
                      </label>
                      <label v-if="isOpenable('dataBackupReceivingEmail')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.dataBackupReceivingEmail" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="backup-receiving-email"
                      v-model.trim="form.dataBackupReceivingEmail"
                      type="email"
                      clearable
                      placeholder="admin@example.com"
                      class="form-input"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="backup-superadmin-receiving-email">
                        SuperAdmin receiving email
                        <span class="form-label-note">(SuperAdmin recipients for scheduled backup reports. Separate multiple emails with commas)</span>
                      </label>
                    </div>
                    <el-input
                      id="backup-superadmin-receiving-email"
                      v-model.trim="form.dataBackupSuperAdminReceivingEmail"
                      type="text"
                      clearable
                      placeholder="email1@example.com, email2@example.com"
                      class="form-input"
                    />
                  </div>

                  <div
                    class="form-row"
                    :class="form.dataBackupEmailInterval === 'daily' ? 'form-row--two-col' : 'form-row--three-col'"
                  >
                    <div class="form-group">
                      <div class="form-label-row">
                        <label class="form-label" for="backup-send-time">
                          Send time
                          <span class="form-label-note">(HH:mm)</span>
                        </label>
                        <label v-if="isOpenable('dataBackupEmailSendTime')" class="open-admin-toggle">
                          <span>Open to Admin</span>
                          <el-switch v-model="adminOpen.dataBackupEmailSendTime" size="small" />
                        </label>
                      </div>
                      <el-input
                        id="backup-send-time"
                        v-model.trim="form.dataBackupEmailSendTime"
                        placeholder="09:00"
                        maxlength="5"
                        class="form-input"
                      />
                    </div>

                    <div class="form-group">
                      <div class="form-label-row">
                        <label class="form-label" for="backup-interval">
                          Email interval
                        </label>
                        <label v-if="isOpenable('dataBackupEmailInterval')" class="open-admin-toggle">
                          <span>Open to Admin</span>
                          <el-switch v-model="adminOpen.dataBackupEmailInterval" size="small" />
                        </label>
                      </div>
                      <el-select
                        id="backup-interval"
                        v-model="form.dataBackupEmailInterval"
                        class="form-select"
                      >
                        <el-option label="Daily" value="daily" />
                        <el-option label="Weekly" value="weekly" />
                        <el-option label="Monthly" value="monthly" />
                      </el-select>
                    </div>

                    <div v-if="form.dataBackupEmailInterval === 'weekly'" class="form-group">
                      <div class="form-label-row">
                        <label class="form-label" for="backup-weekday">
                          Weekday
                        </label>
                        <label v-if="isOpenable('dataBackupEmailWeekday')" class="open-admin-toggle">
                          <span>Open to Admin</span>
                          <el-switch v-model="adminOpen.dataBackupEmailWeekday" size="small" />
                        </label>
                      </div>
                      <el-select
                        id="backup-weekday"
                        v-model="form.dataBackupEmailWeekday"
                        class="form-select"
                      >
                        <el-option
                          v-for="item in backupWeekdayOptions"
                          :key="item.value"
                          :label="item.label"
                          :value="item.value"
                        />
                      </el-select>
                    </div>

                    <div v-if="form.dataBackupEmailInterval === 'monthly'" class="form-group">
                      <div class="form-label-row">
                        <label class="form-label" for="backup-month-day">
                          Day of month
                        </label>
                        <label v-if="isOpenable('dataBackupEmailMonthDay')" class="open-admin-toggle">
                          <span>Open to Admin</span>
                          <el-switch v-model="adminOpen.dataBackupEmailMonthDay" size="small" />
                        </label>
                      </div>
                      <el-select
                        id="backup-month-day"
                        v-model="form.dataBackupEmailMonthDay"
                        class="form-select"
                      >
                        <el-option
                          v-for="day in backupMonthDayOptions"
                          :key="day"
                          :label="String(day)"
                          :value="day"
                        />
                      </el-select>
                    </div>
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="backup-send-email">
                        Sending email
                        <span class="form-label-note">(From address for backup emails)</span>
                      </label>
                      <label v-if="isOpenable('dataBackupSendingEmail')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.dataBackupSendingEmail" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="backup-send-email"
                      v-model.trim="form.dataBackupSendingEmail"
                      type="email"
                      clearable
                      class="form-input"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="backup-send-host">
                        SMTP host
                        <span class="form-label-note">(SMTP server for backup sender)</span>
                      </label>
                      <label v-if="isOpenable('dataBackupSendingEmailHost')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.dataBackupSendingEmailHost" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="backup-send-host"
                      v-model.trim="form.dataBackupSendingEmailHost"
                      clearable
                      class="form-input"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="backup-send-password">
                        SMTP password
                        <span class="form-label-note">(SuperAdmin only. Click the eye icon to reveal)</span>
                      </label>
                    </div>
                    <el-input
                      id="backup-send-password"
                      v-model="form.dataBackupSendingEmailPassword"
                      type="password"
                      show-password
                      clearable
                      placeholder="SMTP password"
                      class="form-input"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="backup-span">
                        Backup time span (days)
                        <span class="form-label-note">(Future days included in each backup)</span>
                      </label>
                      <label v-if="isOpenable('dataBackupTimeSpan')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.dataBackupTimeSpan" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="backup-span"
                      v-model="form.dataBackupTimeSpan"
                      :min="1"
                      :max="365"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>
                </div>
              </el-tab-pane>

              <el-tab-pane label="Data Retention" name="retention">
                <div class="form-stack data-settings">
                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="retention-months">
                        Retention months
                        <span class="form-label-note">(Months before monthly purge. Users and plates are never purged)</span>
                      </label>
                      <label v-if="isOpenable('dataRetentionMonths')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.dataRetentionMonths" size="small" />
                      </label>
                    </div>
                    <el-input-number
                      id="retention-months"
                      v-model="form.dataRetentionMonths"
                      :min="1"
                      :max="120"
                      :step="1"
                      controls-position="right"
                      class="form-number"
                    />
                  </div>

                  <div class="form-group">
                    <div class="form-label-row">
                      <label class="form-label" for="retention-ops-email">
                        Ops notification email
                        <span class="form-label-note">(Receives monthly purge summary and failure alerts. Separate multiple emails with commas)</span>
                      </label>
                      <label v-if="isOpenable('dataRetentionOpsEmail')" class="open-admin-toggle">
                        <span>Open to Admin</span>
                        <el-switch v-model="adminOpen.dataRetentionOpsEmail" size="small" />
                      </label>
                    </div>
                    <el-input
                      id="retention-ops-email"
                      v-model.trim="form.dataRetentionOpsEmail"
                      type="text"
                      clearable
                      placeholder="email1@example.com, email2@example.com"
                      class="form-input"
                    />
                  </div>
                </div>
              </el-tab-pane>
            </el-tabs>
          </div>

        </section>
        </div>
        <footer v-if="updatedAt" class="settings-footer">
          <span class="footer-meta">
            <font-awesome-icon :icon="['fas', 'clock']" class="footer-meta-icon" />
            Last updated {{ formatUpdatedAt(updatedAt) }}
          </span>
        </footer>
      </div>
    </div>

    <BookingStyleModal
      v-model="superAdminFormVisible"
      :title="superAdminFormMode === 'edit' ? 'Edit SuperAdmin' : 'Add SuperAdmin'"
      max-width="560px"
      @close="resetSuperAdminForm"
    >
      <el-form :model="superAdminForm" label-width="140px">
        <el-form-item label="CORP User ID">
          <el-input
            :model-value="superAdminForm.corpId"
            :placeholder="corpUserIdPlaceholder"
            :maxlength="form.corpUserIdMaxLength"
            @input="onSuperAdminCorpIdInput"
          />
        </el-form-item>
        <el-form-item :label="superAdminFormMode === 'edit' ? 'Password (optional)' : 'Password'">
          <el-input
            v-model="superAdminForm.password"
            type="password"
            show-password
            clearable
            autocomplete="new-password"
            :placeholder="superAdminFormMode === 'edit' ? 'Leave blank to keep current' : 'At least 6 characters'"
          />
        </el-form-item>
        <el-form-item label="First Name">
          <el-input v-model="superAdminForm.firstName" clearable />
        </el-form-item>
        <el-form-item label="Last Name">
          <el-input v-model="superAdminForm.lastName" clearable placeholder="SuperAdmin" />
        </el-form-item>
        <el-form-item label="Email">
          <el-input v-model.trim="superAdminForm.email" type="email" clearable />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button type="default" class="cancel-btn" @click="superAdminFormVisible = false">Cancel</el-button>
        <el-button
          type="default"
          class="submit-btn"
          :loading="savingSuperAdmin"
          @click="handleSaveSuperAdmin"
        >
          {{ superAdminFormMode === 'edit' ? 'Save' : 'Add SuperAdmin' }}
        </el-button>
      </template>
    </BookingStyleModal>

    <BookingStyleModal v-model="deleteSuperAdminVisible" title="Confirm Delete" max-width="450px">
      <p class="notice-message">
        Are you sure you want to delete SuperAdmin
        <strong>{{ deleteSuperAdminTarget?.corpId || '' }}</strong>?
      </p>
      <template #footer>
        <el-button type="default" class="cancel-btn" @click="deleteSuperAdminVisible = false">Cancel</el-button>
        <el-button
          type="default"
          class="action-btn action-delete"
          :loading="deletingSuperAdmin"
          @click="confirmDeleteSuperAdmin"
        >
          Delete
        </el-button>
      </template>
    </BookingStyleModal>

    <BookingStyleModal v-model="noticeVisible" :title="noticeTitle" max-width="420px">
      <p class="notice-message">{{ noticeMessage }}</p>
      <template #footer>
        <el-button type="default" class="submit-btn" @click="noticeVisible = false">OK</el-button>
      </template>
    </BookingStyleModal>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import BookingStyleModal from '@/components/BookingStyleModal.vue'
import defaultLogoUrl from '../../assets/WiseSystem_icon.png'
import {
  getAdministratorSettings,
  saveAdministratorSettings,
  uploadAdministratorLogo
} from '../../api/systemSettings'
import { getEvBookingWindow, publishEvBookingWindow } from '../../api/evManagement'
import { getVenueBookingWindow, publishVenueBookingWindow } from '../../api/venueManagement'
import { notifyEvBookingWindowUpdated } from '../../utils/evBookingWindowSync'
import {
  createSuperAdmin,
  deleteSuperAdmin,
  listSuperAdmins,
  updateSuperAdmin,
  updateSuperAdminStatus
} from '../../api/userManagement'
import { useBrandingStore } from '../../stores/branding'
import { useUserStore } from '../../stores/user'
import { loadProtectedAssetUrl } from '../../utils/apiAsset'
import {
  adminOpenStateToKeys,
  createAdminOpenState
} from '../../utils/systemSettingsCatalog'
import {
  CORP_USER_ID_RULE_OPTIONS,
  DEFAULT_CORP_USER_ID_MAX_LENGTH,
  DEFAULT_CORP_USER_ID_MIN_LENGTH,
  DEFAULT_CORP_USER_ID_RULE,
  corpUserIdRuleMessage,
  isValidCorpUserId,
  parseCorpUserIdPolicy,
  sanitizeCorpUserId
} from '../../utils/corpUserIdRule'
import { APP_TIMEZONE } from '../../utils/appTimezone'

const brandingStore = useBrandingStore()
const userStore = useUserStore()

const loading = ref(false)
const saving = ref(false)
const updatedAt = ref(null)
const uploadingLogo = ref(false)
const pendingClearLogo = ref(false)
const previewOverrideUrl = ref('')
const activeCategory = ref('branding')
const usersTab = ref('session')
const bookingTab = ref('venue')
const dataTab = ref('backup')
const otherTab = ref('login')
const loadingSuperAdmins = ref(false)
const savingSuperAdmin = ref(false)
const deletingSuperAdmin = ref(false)
const statusUpdatingId = ref('')
const superAdminFormVisible = ref(false)
const superAdminFormMode = ref('add')
const editingSuperAdminId = ref('')
const deleteSuperAdminVisible = ref(false)
const deleteSuperAdminTarget = ref(null)
const superAdminList = ref([])
const evWindow = reactive({
  currentStartDate: '',
  currentEndDate: '',
  updatedBy: '-',
  updatedAt: null
})
const evWindowForm = reactive({
  startDate: '',
  endDate: ''
})
const venueWindow = reactive({
  currentStartDate: '',
  currentEndDate: '',
  updatedBy: '-',
  updatedAt: null
})
const venueWindowForm = reactive({
  startDate: '',
  endDate: ''
})

const superAdminForm = reactive({
  corpId: '',
  password: '',
  firstName: '',
  lastName: '',
  email: ''
})

const categoryOptions = [
  { id: 'branding', label: 'Branding', icon: 'palette' },
  { id: 'users', label: 'Users & Session', icon: 'users' },
  { id: 'booking', label: 'Booking Settings', icon: 'calendar-check' },
  { id: 'data', label: 'Data', icon: 'database' },
  { id: 'display', label: 'Display', icon: 'tv' },
  { id: 'other', label: 'Other', icon: 'ellipsis' }
]

const activeCategoryMeta = computed(() => {
  return categoryOptions.find((item) => item.id === activeCategory.value) || categoryOptions[0]
})

const noticeVisible = ref(false)
const noticeTitle = ref('Notice')
const noticeMessage = ref('')

const form = reactive({
  enableWiseDisplayUi: false,
  appSystemName: 'TKOH',
  appThemePrimary: '#0A3D1F',
  logoPath: null,
  maxActiveUsers: 400,
  corpUserIdRule: DEFAULT_CORP_USER_ID_RULE,
  corpUserIdMinLength: DEFAULT_CORP_USER_ID_MIN_LENGTH,
  corpUserIdMaxLength: DEFAULT_CORP_USER_ID_MAX_LENGTH,
  userInactiveAfterMonths: 6,
  userAutoLogoutMinutes: 30,
  hkPublicHolidaysUrl: '',
  userGuideUrl: '',
  operationsManualUrl: '',
  loginPointsToNoteWidthPercent: 85,
  evDateUpdateTime: '13:00',
  evWeeklyBookingLimit: 1,
  venueBookingMinGapMinutes: 15,
  venueMeetingEventTitleMaxLength: 80,
  venueAdminBookingRequireApproval: true,
  dataBackupReceivingEmail: '',
  dataBackupSuperAdminReceivingEmail: '',
  dataBackupSendingEmail: '',
  dataBackupSendingEmailHost: '',
  dataBackupSendingEmailPassword: '',
  dataBackupTimeSpan: 14,
  dataBackupEmailInterval: 'daily',
  dataBackupEmailWeekday: 1,
  dataBackupEmailMonthDay: 1,
  dataBackupEmailSendTime: '09:00',
  dataBackupEmailEnabled: true,
  dataRetentionMonths: 24,
  dataRetentionOpsEmail: '',
  mergeDisplayRotateIntervalMs: 8000,
  mergeDisplayTickerDurationSeconds: 40,
  displayDataPollIntervalMs: 60000
})

const adminOpen = reactive(createAdminOpenState())
const neverOpenFields = ref([])
const corpUserIdRuleOptions = CORP_USER_ID_RULE_OPTIONS

const corpUserIdLengths = computed(() => ({
  minLength: form.corpUserIdMinLength,
  maxLength: form.corpUserIdMaxLength
}))

const corpUserIdPlaceholder = computed(() =>
  corpUserIdRuleMessage(form.corpUserIdRule, corpUserIdLengths.value)
)

const backupWeekdayOptions = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' }
]

const backupMonthDayOptions = Array.from({ length: 31 }, (_, index) => index + 1)

function isOpenable (field) {
  return !neverOpenFields.value.includes(field)
}

const previewLogoUrl = computed(() => {
  if (pendingClearLogo.value) return defaultLogoUrl
  if (previewOverrideUrl.value) return previewOverrideUrl.value
  if (form.logoPath) return brandingStore.logoUrl || defaultLogoUrl
  return defaultLogoUrl
})

function showNotice (message, title = 'Notice') {
  noticeTitle.value = title
  noticeMessage.value = message
  noticeVisible.value = true
}

async function refreshPreviewFromPath (path) {
  if (!path || pendingClearLogo.value) {
    previewOverrideUrl.value = ''
    return
  }
  previewOverrideUrl.value = (await loadProtectedAssetUrl(path)) || ''
}

function applyAdministrator (data) {
  form.enableWiseDisplayUi = data?.enableWiseDisplayUi === true
  form.appSystemName = String(data?.systemName || data?.appSystemName || 'TKOH').trim() || 'TKOH'
  form.appThemePrimary = String(data?.themePrimary || data?.appThemePrimary || '#0A3D1F').trim().toUpperCase()
  form.logoPath = data?.logoPath ? String(data.logoPath).trim() : null
  form.maxActiveUsers = Number(data?.maxActiveUsers ?? 400)
  {
    const policy = parseCorpUserIdPolicy({
      rule: data?.corpUserIdRule,
      minLength: data?.corpUserIdMinLength,
      maxLength: data?.corpUserIdMaxLength
    })
    form.corpUserIdRule = policy.rule
    form.corpUserIdMinLength = policy.minLength
    form.corpUserIdMaxLength = policy.maxLength
  }
  form.userInactiveAfterMonths = Number(data?.userInactiveAfterMonths ?? 6)
  form.userAutoLogoutMinutes = Number(data?.userAutoLogoutMinutes ?? 30)
  form.hkPublicHolidaysUrl = String(data?.hkPublicHolidaysUrl ?? '')
  form.userGuideUrl = String(data?.userGuideUrl ?? '')
  form.operationsManualUrl = String(data?.operationsManualUrl ?? '')
  form.loginPointsToNoteWidthPercent = Number(data?.loginPointsToNoteWidthPercent ?? 85)
  form.evDateUpdateTime = String(data?.evDateUpdateTime ?? '13:00')
  form.evWeeklyBookingLimit = Number(data?.evWeeklyBookingLimit ?? 1)
  form.venueBookingMinGapMinutes = Number(data?.venueBookingMinGapMinutes ?? 15)
  form.venueMeetingEventTitleMaxLength = Number(data?.venueMeetingEventTitleMaxLength ?? 80)
  form.venueAdminBookingRequireApproval = data?.venueAdminBookingRequireApproval !== false
  form.dataBackupReceivingEmail = String(data?.dataBackupReceivingEmail ?? '')
  form.dataBackupSuperAdminReceivingEmail = String(data?.dataBackupSuperAdminReceivingEmail ?? '')
  form.dataBackupSendingEmail = String(data?.dataBackupSendingEmail ?? '')
  form.dataBackupSendingEmailHost = String(data?.dataBackupSendingEmailHost ?? '')
  form.dataBackupSendingEmailPassword = String(
    data?.dataBackupSendingEmailPassword ?? ''
  )
  form.dataBackupTimeSpan = Number(data?.dataBackupTimeSpan ?? 14)
  form.dataBackupEmailInterval = String(data?.dataBackupEmailInterval ?? 'daily')
  form.dataBackupEmailWeekday = Number(data?.dataBackupEmailWeekday ?? 1)
  form.dataBackupEmailMonthDay = Number(data?.dataBackupEmailMonthDay ?? 1)
  form.dataBackupEmailSendTime = String(data?.dataBackupEmailSendTime ?? '09:00')
  form.dataBackupEmailEnabled = data?.dataBackupEmailEnabled !== false
  form.dataRetentionMonths = Number(data?.dataRetentionMonths ?? 24)
  form.dataRetentionOpsEmail = String(data?.dataRetentionOpsEmail ?? '')
  form.mergeDisplayRotateIntervalMs = Number(data?.mergeDisplayRotateIntervalMs ?? 8000)
  form.mergeDisplayTickerDurationSeconds = Number(data?.mergeDisplayTickerDurationSeconds ?? 40)
  form.displayDataPollIntervalMs = Number(data?.displayDataPollIntervalMs ?? 60000)
  neverOpenFields.value = Array.isArray(data?.neverOpenFields) ? data.neverOpenFields : []
  Object.assign(adminOpen, createAdminOpenState(data?.adminOpenKeys))
  pendingClearLogo.value = false
  updatedAt.value = data?.updatedAt ?? updatedAt.value
}

function formatUpdatedAt (value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('en-GB', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

function applyEvWindowFromApi (win) {
  evWindow.currentStartDate = win?.currentStartDate || ''
  evWindow.currentEndDate = win?.currentEndDate || ''
  evWindow.updatedBy = win?.updatedBy || '-'
  evWindow.updatedAt = win?.updatedAt ?? null
  evWindowForm.startDate = evWindow.currentStartDate
  evWindowForm.endDate = evWindow.currentEndDate
}

function applyVenueWindowFromApi (win) {
  venueWindow.currentStartDate = win?.currentStartDate || ''
  venueWindow.currentEndDate = win?.currentEndDate || ''
  venueWindow.updatedBy = win?.updatedBy || '-'
  venueWindow.updatedAt = win?.updatedAt ?? null
  venueWindowForm.startDate = venueWindow.currentStartDate
  venueWindowForm.endDate = venueWindow.currentEndDate
}

function apiErrorMessage (err, fallback) {
  return err?.response?.data?.message || err?.message || fallback
}

async function loadBookingWindows () {
  const [evWin, venueWin] = await Promise.all([
    getEvBookingWindow(),
    getVenueBookingWindow()
  ])
  applyEvWindowFromApi(evWin)
  applyVenueWindowFromApi(venueWin)
}

function windowRangeChanged (formRange, savedRange) {
  return formRange.startDate !== savedRange.currentStartDate
    || formRange.endDate !== savedRange.currentEndDate
}

function parseReceivingEmails (raw) {
  return String(raw || '')
    .split(/[,;，；\n\r]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function validateEmailList (raw, fieldLabel) {
  const emails = parseReceivingEmails(raw)
  const invalid = emails.find((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  if (invalid) {
    showNotice(`${fieldLabel} is invalid: ${invalid}`, 'Warning')
    return null
  }
  return emails.join(', ')
}

function validateReceivingEmails () {
  const adminEmails = parseReceivingEmails(form.dataBackupReceivingEmail)
  if (adminEmails.length > 1) {
    showNotice('Admin receiving email must be a single email address', 'Warning')
    return false
  }
  const receiving = validateEmailList(form.dataBackupReceivingEmail, 'Admin receiving email')
  if (receiving == null) return false
  form.dataBackupReceivingEmail = receiving
  const superAdminReceiving = validateEmailList(
    form.dataBackupSuperAdminReceivingEmail,
    'SuperAdmin receiving email'
  )
  if (superAdminReceiving == null) return false
  form.dataBackupSuperAdminReceivingEmail = superAdminReceiving
  const ops = validateEmailList(form.dataRetentionOpsEmail, 'Ops notification email')
  if (ops == null) return false
  form.dataRetentionOpsEmail = ops
  return true
}

function validateBookingWindows () {
  if (!evWindowForm.startDate || !evWindowForm.endDate) {
    showNotice('Please select EV booking start and end date', 'Warning')
    return false
  }
  if (evWindowForm.endDate < evWindowForm.startDate) {
    showNotice('EV booking end date must be later than start date', 'Warning')
    return false
  }
  if (!venueWindowForm.startDate || !venueWindowForm.endDate) {
    showNotice('Please select venue booking start and end date', 'Warning')
    return false
  }
  if (venueWindowForm.endDate < venueWindowForm.startDate) {
    showNotice('Venue booking end date must be later than start date', 'Warning')
    return false
  }
  return true
}

async function saveBookingWindowsIfChanged () {
  if (windowRangeChanged(evWindowForm, evWindow)) {
    const data = await publishEvBookingWindow({
      startDate: evWindowForm.startDate,
      endDate: evWindowForm.endDate
    })
    applyEvWindowFromApi(data)
    notifyEvBookingWindowUpdated({
      currentStartDate: data?.currentStartDate,
      currentEndDate: data?.currentEndDate
    })
  }
  if (windowRangeChanged(venueWindowForm, venueWindow)) {
    const published = await publishVenueBookingWindow({
      startDate: venueWindowForm.startDate,
      endDate: venueWindowForm.endDate
    })
    applyVenueWindowFromApi(published || {
      currentStartDate: venueWindowForm.startDate,
      currentEndDate: venueWindowForm.endDate,
      updatedBy: venueWindow.updatedBy,
      updatedAt: new Date().toISOString()
    })
  }
}

async function loadAdministrator () {
  loading.value = true
  try {
    const data = await getAdministratorSettings()
    applyAdministrator(data)
    await refreshPreviewFromPath(form.logoPath)
    try {
      await loadBookingWindows()
    } catch (err) {
      showNotice(apiErrorMessage(err, 'Failed to load booking date range'), 'Error')
    }
  } catch (err) {
    showNotice(
      err?.response?.data?.message || err?.message || 'Failed to load administrator settings',
      'Error'
    )
  } finally {
    loading.value = false
  }
}

async function onLogoSelected (uploadFile) {
  const file = uploadFile?.raw
  if (!file) return
  uploadingLogo.value = true
  try {
    const data = await uploadAdministratorLogo(file)
    applyAdministrator(data)
    await brandingStore.applyPayload(data)
    await refreshPreviewFromPath(form.logoPath)
    showNotice('Logo uploaded', 'Success')
  } catch (err) {
    showNotice(
      err?.response?.data?.message || err?.message || 'Failed to upload logo',
      'Error'
    )
  } finally {
    uploadingLogo.value = false
  }
}

function clearLogo () {
  pendingClearLogo.value = true
  previewOverrideUrl.value = ''
}

async function handleSave () {
  if (!/^#([0-9A-Fa-f]{6})$/.test(form.appThemePrimary)) {
    showNotice('Theme color must be a hex value like #0A3D1F', 'Warning')
    return
  }
  if (Number(form.corpUserIdMinLength) > Number(form.corpUserIdMaxLength)) {
    showNotice('CORP User ID min length cannot exceed max length', 'Warning')
    return
  }
  if (!validateReceivingEmails()) return
  if (!validateBookingWindows()) return

  saving.value = true
  try {
    const payload = {
      enableWiseDisplayUi: form.enableWiseDisplayUi,
      appSystemName: form.appSystemName,
      appThemePrimary: form.appThemePrimary,
      clearLogo: pendingClearLogo.value || undefined,
      maxActiveUsers: form.maxActiveUsers,
      corpUserIdRule: form.corpUserIdRule,
      corpUserIdMinLength: form.corpUserIdMinLength,
      corpUserIdMaxLength: form.corpUserIdMaxLength,
      userInactiveAfterMonths: form.userInactiveAfterMonths,
      userAutoLogoutMinutes: form.userAutoLogoutMinutes,
      hkPublicHolidaysUrl: form.hkPublicHolidaysUrl,
      userGuideUrl: form.userGuideUrl,
      operationsManualUrl: form.operationsManualUrl,
      loginPointsToNoteWidthPercent: form.loginPointsToNoteWidthPercent,
      evDateUpdateTime: form.evDateUpdateTime,
      evWeeklyBookingLimit: form.evWeeklyBookingLimit,
      venueBookingMinGapMinutes: form.venueBookingMinGapMinutes,
      venueMeetingEventTitleMaxLength: form.venueMeetingEventTitleMaxLength,
      venueAdminBookingRequireApproval: form.venueAdminBookingRequireApproval,
      dataBackupReceivingEmail: form.dataBackupReceivingEmail,
      dataBackupSuperAdminReceivingEmail: form.dataBackupSuperAdminReceivingEmail,
      dataBackupSendingEmail: form.dataBackupSendingEmail,
      dataBackupSendingEmailHost: form.dataBackupSendingEmailHost,
      dataBackupSendingEmailPassword: form.dataBackupSendingEmailPassword,
      dataBackupTimeSpan: form.dataBackupTimeSpan,
      dataBackupEmailInterval: form.dataBackupEmailInterval,
      dataBackupEmailWeekday: Number(form.dataBackupEmailWeekday),
      dataBackupEmailMonthDay: Number(form.dataBackupEmailMonthDay),
      dataBackupEmailSendTime: form.dataBackupEmailSendTime,
      dataBackupEmailEnabled: form.dataBackupEmailEnabled,
      dataRetentionMonths: form.dataRetentionMonths,
      dataRetentionOpsEmail: form.dataRetentionOpsEmail,
      mergeDisplayRotateIntervalMs: form.mergeDisplayRotateIntervalMs,
      mergeDisplayTickerDurationSeconds: form.mergeDisplayTickerDurationSeconds,
      displayDataPollIntervalMs: form.displayDataPollIntervalMs,
      adminOpenKeys: adminOpenStateToKeys(adminOpen)
    }

    const data = await saveAdministratorSettings(payload)
    applyAdministrator(data)
    await brandingStore.applyPayload(data)
    await refreshPreviewFromPath(form.logoPath)
    await saveBookingWindowsIfChanged()
    const refreshed = await getAdministratorSettings()
    updatedAt.value = refreshed?.updatedAt ?? updatedAt.value
    showNotice('Administrator settings saved', 'Success')
  } catch (err) {
    showNotice(
      err?.response?.data?.message || err?.message || 'Failed to save administrator settings',
      'Error'
    )
  } finally {
    saving.value = false
  }
}

function formatSuperAdminName (row) {
  const display = String(row?.displayName || '').trim()
  if (display) return display
  const combined = `${row?.firstName || ''} ${row?.lastName || ''}`.trim()
  return combined || '—'
}

function superAdminStatusKey (row) {
  const status = String(row?.status || '').trim().toLowerCase()
  if (status === 'inactive') return 'inactive'
  if (status === 'expired') return 'expired'
  return 'active'
}

function formatSuperAdminStatus (row) {
  const key = superAdminStatusKey(row)
  if (key === 'inactive') return 'Inactive'
  if (key === 'expired') return 'Expired'
  return 'Active'
}

function isSuperAdminActive (row) {
  return superAdminStatusKey(row) === 'active'
}

function isCurrentSuperAdmin (row) {
  const currentId = String(userStore.userInfo?.id || '')
  return Boolean(currentId) && currentId === String(row?.id || '')
}

function formatSaDate (value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

function resetSuperAdminForm () {
  superAdminForm.corpId = ''
  superAdminForm.password = ''
  superAdminForm.firstName = ''
  superAdminForm.lastName = ''
  superAdminForm.email = ''
  editingSuperAdminId.value = ''
  superAdminFormMode.value = 'add'
}

function openAddSuperAdminDialog () {
  resetSuperAdminForm()
  superAdminFormMode.value = 'add'
  superAdminFormVisible.value = true
}

function openEditSuperAdminDialog (row) {
  resetSuperAdminForm()
  superAdminFormMode.value = 'edit'
  editingSuperAdminId.value = String(row?.id || '')
  superAdminForm.corpId = String(row?.corpId || '')
  superAdminForm.firstName = String(row?.firstName || '')
  superAdminForm.lastName = String(row?.lastName || '')
  superAdminForm.email = String(row?.email || '')
  superAdminForm.password = ''
  superAdminFormVisible.value = true
}

function openDeleteSuperAdminDialog (row) {
  if (isCurrentSuperAdmin(row)) {
    showNotice('You cannot delete your own SuperAdmin account', 'Warning')
    return
  }
  deleteSuperAdminTarget.value = row
  deleteSuperAdminVisible.value = true
}

function onSuperAdminCorpIdInput (value) {
  superAdminForm.corpId = sanitizeCorpUserId(
    value,
    form.corpUserIdRule,
    corpUserIdLengths.value
  )
}

async function loadSuperAdminList () {
  loadingSuperAdmins.value = true
  try {
    const data = await listSuperAdmins()
    superAdminList.value = Array.isArray(data) ? data : []
  } catch (err) {
    showNotice(
      err?.response?.data?.message || err?.message || 'Failed to load SuperAdmin list',
      'Error'
    )
  } finally {
    loadingSuperAdmins.value = false
  }
}

async function handleSaveSuperAdmin () {
  const corpId = sanitizeCorpUserId(
    superAdminForm.corpId,
    form.corpUserIdRule,
    corpUserIdLengths.value
  )
  const password = String(superAdminForm.password || '')
  if (!corpId) {
    showNotice('CORP User ID is required', 'Warning')
    return
  }
  if (!isValidCorpUserId(corpId, form.corpUserIdRule, corpUserIdLengths.value)) {
    showNotice(corpUserIdPlaceholder.value, 'Warning')
    return
  }
  if (superAdminFormMode.value === 'add' && password.length < 6) {
    showNotice('Password must be at least 6 characters', 'Warning')
    return
  }
  if (superAdminFormMode.value === 'edit' && password && password.length < 6) {
    showNotice('Password must be at least 6 characters', 'Warning')
    return
  }

  const payload = {
    corpId,
    firstName: String(superAdminForm.firstName || '').trim(),
    lastName: String(superAdminForm.lastName || '').trim(),
    email: String(superAdminForm.email || '').trim()
  }
  if (password) payload.password = password

  savingSuperAdmin.value = true
  try {
    if (superAdminFormMode.value === 'edit') {
      await updateSuperAdmin(editingSuperAdminId.value, payload)
      showNotice('SuperAdmin account updated', 'Success')
    } else {
      await createSuperAdmin(payload)
      showNotice('SuperAdmin account created', 'Success')
    }
    superAdminFormVisible.value = false
    resetSuperAdminForm()
    await loadSuperAdminList()
  } catch (err) {
    showNotice(
      err?.response?.data?.message ||
        err?.message ||
        (superAdminFormMode.value === 'edit'
          ? 'Failed to update SuperAdmin'
          : 'Failed to create SuperAdmin'),
      'Error'
    )
  } finally {
    savingSuperAdmin.value = false
  }
}

async function handleToggleSuperAdminStatus (row, status) {
  if (status === 'inactive' && isCurrentSuperAdmin(row)) {
    showNotice('You cannot deactivate your own SuperAdmin account', 'Warning')
    return
  }
  statusUpdatingId.value = String(row.id)
  try {
    await updateSuperAdminStatus(row.id, status)
    await loadSuperAdminList()
    showNotice(
      status === 'inactive' ? 'SuperAdmin deactivated' : 'SuperAdmin activated',
      'Success'
    )
  } catch (err) {
    showNotice(
      err?.response?.data?.message || err?.message || 'Failed to update status',
      'Error'
    )
  } finally {
    statusUpdatingId.value = ''
  }
}

async function confirmDeleteSuperAdmin () {
  const target = deleteSuperAdminTarget.value
  if (!target?.id) return
  deletingSuperAdmin.value = true
  try {
    await deleteSuperAdmin(target.id)
    deleteSuperAdminVisible.value = false
    deleteSuperAdminTarget.value = null
    await loadSuperAdminList()
    showNotice('SuperAdmin deleted', 'Success')
  } catch (err) {
    showNotice(
      err?.response?.data?.message || err?.message || 'Failed to delete SuperAdmin',
      'Error'
    )
  } finally {
    deletingSuperAdmin.value = false
  }
}

watch(activeCategory, (value) => {
  if (value === 'users') {
    loadSuperAdminList()
  }
})

watch(usersTab, (value) => {
  if (activeCategory.value === 'users' && value === 'superadmins') {
    loadSuperAdminList()
  }
})

onMounted(loadAdministrator)
</script>

<style scoped>
.page-container {
  height: 100%;
  min-height: 100%;
  min-width: 0;
  max-width: 100%;
  display: flex;
  flex-direction: column;
}

.page-header {
  background: #ffffff;
  color: #111827;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border: 1px solid #e5e7eb;
  border-radius: 0.5rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  padding: 0.75rem;
  margin: 0.45rem 0.6rem 0.25rem;
  min-height: 3.625rem;
  box-sizing: border-box;
}

.page-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.header-actions {
  display: flex;
  gap: 0.4rem;
}

.btn-icon {
  margin-right: 0.375rem;
}

.page-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  padding: 0.25rem 0.6rem 0.6rem;
  display: flex;
  flex-direction: column;
}

.admin-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 0.5rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.admin-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
}

.settings-footer {
  flex-shrink: 0;
  padding: 0.65rem 1rem;
  border-top: 1px solid #e5e7eb;
  background: #ffffff;
  display: flex;
  justify-content: center;
}

.footer-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8125rem;
  color: #6b7280;
}

.footer-meta-icon {
  color: #9ca3af;
  font-size: 0.75rem;
}

.admin-sidebar {
  padding: 0.8rem 0.7rem;
  border-right: 1px solid #e5e7eb;
  background: #ffffff;
  overflow: auto;
}

.sidebar-title {
  margin: 0 0 0.55rem;
  padding: 0 0.25rem;
  font-size: 0.6875rem;
  font-weight: 700;
  color: #6b7280;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.nav-item {
  width: 100%;
  appearance: none;
  border: 1px solid #e5e7eb;
  background: #ffffff;
  color: #374151;
  border-radius: 0.5rem;
  padding: 0.5rem 0.7rem;
  font-size: 0.75rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  line-height: 1.25;
  white-space: nowrap;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.nav-item-icon {
  width: 0.8rem;
  font-size: 0.75rem;
  color: #6b7280;
  flex-shrink: 0;
}

.nav-item:hover {
  border-color: #cbd5e1;
  background: #f8fafc;
}

.nav-item.is-active {
  background: #dbeafe;
  border-color: #2563eb;
  color: #1e3a8a;
}

.nav-item.is-active .nav-item-icon {
  color: #1e3a8a;
}

.admin-main {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding: 0.85rem 1.75rem 1.1rem;
  background: #ffffff;
  display: flex;
  flex-direction: column;
  scrollbar-gutter: stable;
}

.main-heading {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.4rem;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid #e5e7eb;
  flex-shrink: 0;
}

.main-heading-icon {
  color: #0a3d1f;
  font-size: 0.875rem;
}

.main-heading-title {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 700;
  color: #111827;
}

.form-stack {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  max-width: none;
}

.form-row--two-col,
.form-row--three-col {
  display: grid;
  gap: 0.75rem 1rem;
  align-items: stretch;
  width: 100%;
}

.form-row--two-col {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.form-row--three-col {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.form-row--two-col .form-group,
.form-row--three-col .form-group {
  min-width: 0;
}

.form-row--two-col .form-group > :last-child,
.form-row--three-col .form-group > :last-child {
  margin-top: auto;
}

.form-row--two-col .form-label-row,
.form-row--three-col .form-label-row {
  flex-wrap: wrap;
  align-items: flex-start;
}

.form-row--two-col .form-label,
.form-row--three-col .form-label {
  min-width: 0;
  flex: 1 1 6rem;
}

.form-section-title {
  margin: 0.15rem 0 0;
  padding-top: 0.35rem;
  font-size: 0.75rem;
  font-weight: 700;
  color: #4b5563;
  letter-spacing: 0.02em;
}

.form-section-title:first-child {
  padding-top: 0;
}

.booking-window-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.window-pill {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 999px;
  background: linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%);
  border: 1px solid #86efac;
  white-space: nowrap;
}

.window-pill-label {
  background: #166534;
  color: #ffffff;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 0.6875rem;
  font-weight: 700;
}

.window-pill-range {
  color: #14532d;
  font-size: 0.75rem;
  font-weight: 700;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.form-group .form-number,
.form-group .form-input,
.form-group .form-select {
  position: relative;
  z-index: 0;
}

.form-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.form-label {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 600;
  color: #111827;
}

.form-label-note {
  margin-left: 0.25rem;
  font-size: 0.6875rem;
  font-weight: 500;
  color: #6b7280;
}

.switch-value-row {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2rem;
}

.switch-value-text {
  font-size: 0.8125rem;
  font-weight: 600;
  color: #374151;
}

.open-admin-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex-shrink: 0;
  margin: 0;
  font-size: 0.75rem;
  font-weight: 600;
  color: #2563eb;
  cursor: pointer;
  user-select: none;
}

.open-admin-toggle :deep(.el-switch) {
  transform: scale(1.08);
  transform-origin: center right;
}

.form-input {
  width: 100%;
}

.form-input--color {
  flex: 1;
  min-width: 0;
  max-width: none;
}

.form-number {
  width: 100%;
}

.form-select {
  width: 100%;
}

.logo-block {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.logo-preview {
  width: 56px;
  height: 56px;
  object-fit: contain;
  border: 1px solid #e5e7eb;
  border-radius: 0.5rem;
  background: #fff;
  padding: 0.25rem;
}

.logo-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.upload-outline-btn {
  border-color: #0a3d1f !important;
  color: #0a3d1f !important;
  background: #fff !important;
  font-weight: 600 !important;
  font-size: 0.75rem !important;
  padding: 0.35rem 0.7rem !important;
}

.upload-outline-btn:hover {
  background: #ecfdf5 !important;
}

.color-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.color-picker {
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 1px solid #d1d5db;
  border-radius: 0.375rem;
  background: transparent;
  cursor: pointer;
  flex-shrink: 0;
}

.notice-message {
  margin: 0;
  font-size: 15px;
  color: #374151;
  line-height: 1.6;
}

.users-panel {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.sa-add-btn {
  position: absolute;
  top: -6px;
  right: 0;
  z-index: 2;
  height: 36px;
}

.admin-sub-tabs,
.users-tabs {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.admin-sub-tabs :deep(.el-tabs__header),
.users-tabs :deep(.el-tabs__header) {
  margin: 0 0 0.35rem;
  flex-shrink: 0;
}

.users-tabs :deep(.el-tabs__header) {
  padding-right: 10.5rem;
}

.admin-sub-tabs :deep(.el-tabs__content),
.users-tabs :deep(.el-tabs__content) {
  flex: 1;
  min-height: 0;
  /* Scroll outside tab panes; align with admin-main right edge */
  overflow: auto;
  margin-right: -1.75rem;
  padding-right: 1.75rem;
  scrollbar-gutter: stable;
}

.admin-sub-tabs :deep(.el-tab-pane),
.users-tabs :deep(.el-tab-pane) {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.admin-sub-tabs :deep(.el-tabs__item),
.users-tabs :deep(.el-tabs__item) {
  font-size: 15px;
  font-weight: 500;
  padding: 0 24px;
  height: 36px;
  line-height: 36px;
}

.admin-sub-tabs :deep(.el-tabs__item.is-active),
.users-tabs :deep(.el-tabs__item.is-active) {
  color: #00723a;
  font-weight: 600;
}

.admin-sub-tabs :deep(.el-tabs__active-bar),
.users-tabs :deep(.el-tabs__active-bar) {
  background-color: #00723a;
  height: 3px;
}

.data-panel,
.other-panel,
.booking-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.data-settings,
.users-settings,
.other-settings,
.booking-settings {
  flex: 1;
  min-height: 0;
}

.users-tab-label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.sa-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #0a3d1f;
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1;
}

.sa-panel {
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.table-card {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 0.5rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  padding: 0.3rem;
  height: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.table-wrapper {
  flex: 1;
  min-height: 0;
  overflow-x: auto;
  overflow-y: auto;
  width: 100%;
}

.table-wrapper::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.table-wrapper::-webkit-scrollbar-track {
  background: #f3f4f6;
  border-radius: 4px;
}

.table-wrapper::-webkit-scrollbar-thumb {
  background: #d1d5db;
  border-radius: 4px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 76px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.status-pill.status-active {
  background: #dcfce7;
  color: #166534;
}

.status-pill.status-inactive {
  background: #fee2e2;
  color: #991b1b;
}

.status-pill.status-expired {
  background: #fef3c7;
  color: #92400e;
}

.actions-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: nowrap;
  gap: 6px;
}

.actions-cell :deep(.el-button) {
  margin-left: 0 !important;
  white-space: nowrap;
}

.action-btn :deep(span) {
  white-space: nowrap;
}

.action-btn {
  border: none !important;
  padding: 0.25rem 0.5rem !important;
  border-radius: 0.25rem !important;
  font-size: 0.6875rem !important;
  font-weight: 600 !important;
  line-height: 1.2 !important;
  color: #ffffff !important;
  transition: all 0.2s !important;
}

.action-edit {
  background-color: #f97316 !important;
}

.action-edit:hover {
  background-color: #ea580c !important;
}

.action-activate {
  background-color: #22c55e !important;
}

.action-activate:hover {
  background-color: #16a34a !important;
}

.action-inactivate {
  background-color: #f59e0b !important;
}

.action-inactivate:hover {
  background-color: #d97706 !important;
}

.action-delete {
  background-color: #ef4444 !important;
}

.action-delete:hover {
  background-color: #dc2626 !important;
}

.page-content :deep(.el-table) {
  border-radius: 0;
  overflow: hidden;
  box-shadow: none;
  font-size: 0.8125rem;
}

.page-content :deep(.el-table th) {
  background: #f3f4f6;
  color: #374151;
  font-weight: 600;
  font-size: 0.8125rem;
  padding: 0.5rem;
  border-bottom: 2px solid #d1d5db;
  white-space: nowrap;
}

.page-content :deep(.el-table td) {
  padding: 0.5rem;
  font-size: 0.8125rem;
  border-bottom: 1px solid #e5e7eb;
}

.page-content :deep(.el-table th .cell),
.page-content :deep(.el-table td .cell) {
  white-space: nowrap;
  overflow: visible;
  text-overflow: clip;
  font-size: 0.8125rem;
}

:deep(.table-nowrap-col .cell) {
  white-space: nowrap;
}

.admin-main :deep(.el-input__wrapper) {
  border-radius: 0.375rem;
  min-height: 2rem;
  box-shadow: 0 0 0 1px #d1d5db inset;
}

.admin-main :deep(.el-input__inner) {
  font-size: 0.8125rem;
}

.admin-main :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px #9ca3af inset;
}

.admin-main :deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px #0a3d1f inset;
}

.admin-main :deep(.el-input-number) {
  width: 100%;
  overflow: visible;
}

.admin-main :deep(.el-input-number .el-input__wrapper) {
  padding-left: 0.35rem;
  border-radius: 0.375rem;
}

.admin-main :deep(.el-input-number.is-controls-right .el-input__wrapper) {
  padding-right: 42px;
}

.admin-main :deep(.el-select) {
  width: 100%;
}

.admin-main :deep(.el-button) {
  font-size: 0.75rem;
}

@media (max-width: 900px) {
  .admin-body {
    grid-template-columns: 1fr;
  }

  .admin-sidebar {
    border-right: none;
    border-bottom: 1px solid #e5e7eb;
  }

  .sidebar-nav {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .nav-item {
    width: auto;
  }
}

@media (max-width: 767px) {
  .page-header {
    flex-direction: column;
    align-items: stretch;
    gap: 0.5rem;
  }

  .header-actions,
  .header-actions :deep(.el-button) {
    width: 100%;
  }

  .form-row--two-col,
  .form-row--three-col {
    grid-template-columns: 1fr;
  }
}
</style>
