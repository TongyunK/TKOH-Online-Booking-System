<template>
  <el-popover
    placement="right-start"
    :fallback-placements="bookingFallbackPlacements"
    :width="380"
    trigger="hover"
    :show-after="120"
    :hide-after="80"
    :teleported="resolvedTeleported"
    :popper-options="bookingPopperOptions"
    popper-class="calendar-booking-popover"
    @show="onPopoverShow"
    @hide="onPopoverHide"
  >
    <template #default>
      <!-- 固定五行结构，避免 Loading↔正文切换导致高度变化、Popper 二次定位闪烁 -->
      <div class="booking-popover-body">
        <div class="booking-popover-title" :style="popoverTitleStyle">
          {{ displayBooking.topic || displayBooking.notes || 'Booking' }}
        </div>
        <div class="booking-popover-row">
          <el-icon class="booking-popover-icon"><Clock /></el-icon>
          <span>{{ formatPopoverDateTime() }}</span>
        </div>
        <div class="booking-popover-row">
          <el-icon class="booking-popover-icon"><Location /></el-icon>
          <span>{{ formatPopoverRoomLine() }}</span>
        </div>
        <div class="booking-popover-row">
          <el-icon class="booking-popover-icon"><User /></el-icon>
          <span :class="{ 'is-placeholder': contactPending }">{{ formatPopoverReservedByLine() }}</span>
        </div>
        <div class="booking-popover-row">
          <el-icon class="booking-popover-icon"><Phone /></el-icon>
          <span :class="{ 'is-placeholder': contactPending }">{{ getBookingContact() }}</span>
        </div>
        <div class="booking-popover-row">
          <el-icon class="booking-popover-icon"><Message /></el-icon>
          <span :class="{ 'is-placeholder': contactPending }">{{ getBookingEmail() }}</span>
        </div>
      </div>
    </template>
    <template #reference>
      <!-- 不要再包一层 display:contents，Popper 会量到 0x0 导致气泡跑到左上角 -->
      <slot name="reference" />
    </template>
  </el-popover>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  getCalendarBookingPopoverTitleStyle,
  HTML_ZOOM_BREAKPOINT_MQ,
  createBrowserViewportPopperOptions
} from '@/utils/venueCalendarApi'
import { getVenueBooking } from '@/api/calendar'

/** 右侧不够时翻到左侧，避免伸出浏览器窗口 */
const bookingFallbackPlacements = [
  'left-start',
  'right-end',
  'left-end',
  'top-start',
  'bottom-start'
]
const bookingPopperOptions = createBrowserViewportPopperOptions()

/** 跨气泡复用详情，避免同月反复悬停打接口 */
const detailCache = new Map()
const detailInflight = new Map()

const props = defineProps({
  booking: {
    type: Object,
    required: true
  },
  currentDate: {
    type: Date,
    required: true
  },
  fallbackDay: {
    type: Number,
    default: null
  },
  defaultColor: {
    type: String,
    default: '#f97316'
  },
  /**
   * 未传时：14" html zoom 断点内 false（留在缩放 DOM），断点外 true。
   * 显式传入 true/false 时以传入为准（Week/Day 固定 false）。
   */
  teleported: {
    type: Boolean,
    default: undefined
  },
  /** 场地列表，用于 Block 等无 color 时按 roomName 取 venue 色 */
  rooms: {
    type: Array,
    default: () => []
  },
  /** 月/周视图 lite 列表：悬停再拉预订人/联系方式 */
  lazyDetail: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['visible-change'])

const autoTeleported = ref(true)
const detail = ref(null)
let zoomBreakpointMq = null
let detailSeq = 0

const displayBooking = computed(() => {
  if (!detail.value) return props.booking
  return { ...props.booking, ...detail.value, lite: false }
})

const contactPending = computed(() => {
  if (!needsLazyDetail()) return false
  return !detail.value
})

function syncAutoTeleported () {
  if (typeof window === 'undefined') return
  // 与 style.css 中宽屏 html zoom 断点一致：挂 body 的 fixed 浮层会坐标偏移，故断点内 teleported=false
  autoTeleported.value = !window.matchMedia(HTML_ZOOM_BREAKPOINT_MQ).matches
}

const resolvedTeleported = computed(() => {
  if (typeof props.teleported === 'boolean') return props.teleported
  return autoTeleported.value
})

const popoverTitleStyle = computed(() =>
  getCalendarBookingPopoverTitleStyle(displayBooking.value, props.rooms)
)

function needsLazyDetail () {
  if (!props.lazyDetail) return false
  if (props.booking?.isBlocked) return false
  const id = String(props.booking?.id ?? '')
  if (!/^\d+$/.test(id)) return false
  return Boolean(props.booking?.lite) || !String(props.booking?.reservedBy || '').trim()
}

function applyCachedDetailSync () {
  if (!needsLazyDetail()) return
  const id = String(props.booking.id)
  if (!detailCache.has(id)) return
  detail.value = detailCache.get(id)
}

async function loadDetail () {
  if (!needsLazyDetail()) return
  const id = String(props.booking.id)
  if (detailCache.has(id)) {
    detail.value = detailCache.get(id)
    return
  }
  if (detailInflight.has(id)) {
    try {
      detail.value = await detailInflight.get(id)
    } catch {
      /* ignore */
    }
    return
  }
  const seq = ++detailSeq
  const promise = getVenueBooking(id, { silentError: true })
    .then((data) => {
      detailCache.set(id, data)
      return data
    })
    .finally(() => {
      detailInflight.delete(id)
    })
  detailInflight.set(id, promise)
  try {
    const data = await promise
    if (seq !== detailSeq) return
    detail.value = data
  } catch (error) {
    if (seq !== detailSeq) return
    console.error('Failed to load booking detail:', error)
  }
}

function onPopoverShow () {
  // 缓存命中时先同步灌入，首帧就是完整信息，避免先空后填的二次闪动
  applyCachedDetailSync()
  emit('visible-change', true)
  void loadDetail()
}

function onPopoverHide () {
  emit('visible-change', false)
}

onMounted(() => {
  syncAutoTeleported()
  zoomBreakpointMq = window.matchMedia(HTML_ZOOM_BREAKPOINT_MQ)
  zoomBreakpointMq.addEventListener('change', syncAutoTeleported)
})

onUnmounted(() => {
  detailSeq += 1
  zoomBreakpointMq?.removeEventListener('change', syncAutoTeleported)
  zoomBreakpointMq = null
  emit('visible-change', false)
})

function getBookingContact() {
  if (contactPending.value) return '…'
  const b = displayBooking.value
  return b.contact ?? b.contactNumber ?? b.phone ?? b.tel ?? 'N/A'
}

function getBookingEmail() {
  if (contactPending.value) return '…'
  const b = displayBooking.value
  const email = b.email ?? b.contactEmail ?? b.reservedByEmail
  const text = email == null ? '' : String(email).trim()
  return text || 'N/A'
}

function resolveBookingDate() {
  const b = displayBooking.value
  if (b.date) {
    const raw = String(b.date).trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(`${raw}T12:00:00`)
    return new Date(b.date)
  }
  if (typeof props.fallbackDay === 'number') {
    return new Date(
      props.currentDate.getFullYear(),
      props.currentDate.getMonth(),
      props.fallbackDay
    )
  }
  return new Date(props.currentDate)
}

function formatPopoverDateTime() {
  const date = resolveBookingDate()
  const dateStr = date.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
  const b = displayBooking.value
  return `${dateStr} ${b.startTime || ''}-${b.endTime || ''}`.trim()
}

function formatPopoverRoomLine() {
  const b = displayBooking.value
  const name = b.roomName?.trim()
  if (!name) return '—'
  if (b.roomCode) return `${name} (${b.roomCode})`
  return name
}

function formatPopoverReservedByLine() {
  if (contactPending.value) return '…'
  const b = displayBooking.value
  const name = String(b.reservedBy ?? '').trim() || 'N/A'
  const department = String(b.department ?? '').trim()
  if (department) return `${name} (${department})`
  return name
}
</script>

<style>
.calendar-booking-popover.el-popover.el-popper {
  padding: 0 !important;
  border: 1px solid #1f2937 !important;
  border-radius: 8px !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12) !important;
}

.calendar-booking-popover .booking-popover-body {
  padding: 12px 14px 14px;
  min-width: 340px;
  max-width: 420px;
}

.calendar-booking-popover .booking-popover-title {
  font-weight: 700;
  font-size: 0.9375rem;
  color: #111827;
  line-height: 1.35;
  padding: 10px 12px 10px 14px;
  border-radius: 6px;
  /* 色条与背景由 getCalendarBookingPopoverTitleStyle 内联设置 */
  margin-bottom: 12px;
}

.calendar-booking-popover .booking-popover-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 0.875rem;
  color: #374151;
  line-height: 1.4;
  margin-bottom: 8px;
}

.calendar-booking-popover .booking-popover-row:last-child {
  margin-bottom: 0;
}

.calendar-booking-popover .booking-popover-icon {
  flex-shrink: 0;
  margin-top: 2px;
  font-size: 16px;
  color: #6b7280;
}

.calendar-booking-popover .is-placeholder {
  color: #9ca3af;
}
</style>
