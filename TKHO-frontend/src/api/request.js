import axios from 'axios'
import { useUserStore } from '../stores/user'
import { useStatusDialogStore } from '../stores/statusDialog'
import router from '../router'

import { getApiBaseURL, shouldAttachNgrokHeader } from '@/utils/apiConfig'
import { isPublicRoute } from '@/utils/publicRoutes'

const apiBaseURL = getApiBaseURL()

const showStatusDialog = (message, type = 'error') => {
  useStatusDialogStore().show(message, type)
}

const NETWORK_ERROR_MESSAGE = 'Network error, please check your connection'
const NETWORK_ERROR_DEBOUNCE_MS = 8000
/** 后端 watch 重启 / 代理瞬时不可达：对安全方法自动重试后再提示 */
const TRANSIENT_RETRY_MAX = 2
const TRANSIENT_RETRY_BASE_MS = 450
let lastNetworkErrorAt = 0

/** 关页/刷新瞬间浏览器会掐请求，常变成 ERR_NETWORK 而非 cancel */
let suppressNetworkDialogUntil = 0
if (typeof window !== 'undefined') {
  const bumpSuppress = () => {
    suppressNetworkDialogUntil = Date.now() + 2500
  }
  window.addEventListener('pagehide', bumpSuppress)
  window.addEventListener('beforeunload', bumpSuppress)
}

const showNetworkErrorDebounced = () => {
  const now = Date.now()
  if (now < suppressNetworkDialogUntil) return
  if (now - lastNetworkErrorAt < NETWORK_ERROR_DEBOUNCE_MS) return
  lastNetworkErrorAt = now
  showStatusDialog(NETWORK_ERROR_MESSAGE, 'error')
}

const showTimeoutErrorDebounced = () => {
  const now = Date.now()
  if (now - lastNetworkErrorAt < NETWORK_ERROR_DEBOUNCE_MS) return
  lastNetworkErrorAt = now
  showStatusDialog('Request timed out, please try again', 'error')
}

// 创建 axios 实例
const request = axios.create({
  baseURL: apiBaseURL,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json'
  }
})

function isCanceledRequest (error, config) {
  const code = error?.code
  const name = error?.name
  const message = String(error?.message || '')
  return (
    Boolean(config?.signal?.aborted) ||
    axios.isCancel?.(error) ||
    code === 'ERR_CANCELED' ||
    name === 'CanceledError' ||
    name === 'AbortError' ||
    /abort|cancel/i.test(message)
  )
}

function isTimeoutError (error) {
  const code = error?.code
  const message = String(error?.message || '')
  return code === 'ECONNABORTED' || /timeout/i.test(message)
}

/** 瞬时断连：无响应、空响应、或代理在后端重启时返回的网关错误 */
function isTransientConnectivityError (error) {
  if (isCanceledRequest(error, error?.config)) return false
  if (isTimeoutError(error)) return false
  const status = error?.response?.status
  if (status === 502 || status === 503 || status === 504) return true
  if (error?.response) return false
  const code = error?.code
  return (
    code === 'ERR_NETWORK' ||
    code === 'ERR_EMPTY_RESPONSE' ||
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    !code
  )
}

function canRetryTransient (config) {
  if (!config || config.disableTransientRetry) return false
  const method = String(config.method || 'get').toLowerCase()
  if (method !== 'get' && method !== 'head') return false
  const count = Number(config.__transientRetryCount || 0)
  return count < TRANSIENT_RETRY_MAX
}

function delay (ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function retryTransientRequest (error) {
  const config = error.config
  config.__transientRetryCount = Number(config.__transientRetryCount || 0) + 1
  await delay(TRANSIENT_RETRY_BASE_MS * config.__transientRetryCount)
  return request(config)
}

// 请求拦截器
request.interceptors.request.use(
  (config) => {
    const userStore = useUserStore()
    if (shouldAttachNgrokHeader(config.baseURL)) {
      config.headers['ngrok-skip-browser-warning'] = 'true'
    }
    if (userStore.token) {
      config.headers.Authorization = `Bearer ${userStore.token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// 登录页 catch 会再弹一次；拦截器里跳过登录请求的提示，避免重复
const isLoginRequest = (config) => (config?.url || '').includes('/auth/login')
const isPublicPointsToNoteRequest = (config) =>
  (config?.url || '').includes('/prompt-management/public/points-to-note')

const isLoginDocsRequest = (config) =>
  (config?.url || '').includes('/system-settings/login-docs')

const isBrandingRequest = (config) =>
  (config?.url || '').includes('/system-settings/branding')

const isPublicBookingNoticesRequest = (config) =>
  (config?.url || '').includes('/prompt-management/public/booking-notices')

const isPublicTeaServiceDisplayRequest = (config) =>
  (config?.url || '').includes('/venue-management/public/tea-service-display')

const isPublicVenueDisplayRequest = (config) =>
  (config?.url || '').includes('/venue-management/public/venue-display') ||
  (config?.url || '').includes('/venue-management/public/venue-merge-display')

const isPublicEvDisplayRequest = (config) =>
  (config?.url || '').includes('/ev-management/public/display')

const isOnPublicRoute = () => {
  const path = router.currentRoute.value?.path || ''
  return isPublicRoute(path)
}
/** 公开注册页自行用 ElMessageBox 提示，避免与全局 status 弹窗重复 */
const isRegistrationSubmitRequest = (config) =>
  (config?.url || '').includes('/user-management/registration/submit')
const isRegistrationOptionsRequest = (config) =>
  (config?.url || '').includes('/user-management/registration/options')
/** EV 订课页在 catch 里用本页 Reminder 弹窗，避免与 GlobalStatusDialog 重复 */
const isEvBookingCreateRequest = (config) => {
  const method = String(config?.method || 'get').toLowerCase()
  const url = config?.url || ''
  return method === 'post' && url.includes('/parking/bookings')
}
/** EV 管理预订页自行弹 Reminder，避免与全局弹窗重复 */
const isEvManageBookingRequest = (config) => {
  const url = config?.url || ''
  return url.includes('/ev-management/bookings')
}
/** Admin 角标轮询：失败时 store 静默处理，勿弹「网络错误」 */
const isAdminPendingCountsRequest = (config) =>
  (config?.url || '').includes('/admin/pending-counts')

const isSilentRequest = (config) => config?.silentError === true

const skipsGlobalErrorDialog = (config) =>
  isSilentRequest(config) ||
  isLoginRequest(config) ||
  isPublicPointsToNoteRequest(config) ||
  isLoginDocsRequest(config) ||
  isBrandingRequest(config) ||
  isPublicBookingNoticesRequest(config) ||
  isPublicTeaServiceDisplayRequest(config) ||
  isPublicVenueDisplayRequest(config) ||
  isPublicEvDisplayRequest(config) ||
  isRegistrationSubmitRequest(config) ||
  isRegistrationOptionsRequest(config) ||
  isEvBookingCreateRequest(config) ||
  isEvManageBookingRequest(config) ||
  isAdminPendingCountsRequest(config)

// 响应拦截器
request.interceptors.response.use(
  (response) => {
    const res = response.data
    // 仅当后端显式返回 { code } 信封时按 code 判错（如 200 业务码）
    if (res && typeof res === 'object' && 'code' in res && res.code !== 200) {
      if (!skipsGlobalErrorDialog(response.config)) {
        showStatusDialog(res.message || 'Request failed', 'error')
      }
      return Promise.reject(new Error(res.message || 'Request failed'))
    }
    return res
  },
  async (error) => {
    const normalizeMessage = (payload, fallback = 'Request failed') => {
      const raw = payload?.message
      if (Array.isArray(raw)) return raw[0] || fallback
      if (typeof raw === 'string') return raw
      return fallback
    }
    const { response, config } = error

    // 主动取消：不是故障，不提示、不重试
    if (isCanceledRequest(error, config)) {
      return Promise.reject(error)
    }

    // 瞬时断连：先自动重试（解决 Nest watch 重启窗口），失败后再提示
    if (canRetryTransient(config) && isTransientConnectivityError(error)) {
      try {
        return await retryTransientRequest(error)
      } catch (retryError) {
        error = retryError
      }
    }

    const skipGlobalDialog = skipsGlobalErrorDialog(error.config || config)
    const finalResponse = error.response

    if (finalResponse) {
      switch (finalResponse.status) {
        case 401: {
          const url = finalResponse.config?.url || ''
          const isLoginAttempt = url.includes('/auth/login')
          const userStore = useUserStore()
          if (
            !isLoginAttempt &&
            !isPublicPointsToNoteRequest(error.config || config) &&
            !isPublicBookingNoticesRequest(error.config || config) &&
            !isPublicTeaServiceDisplayRequest(error.config || config) &&
            !isPublicVenueDisplayRequest(error.config || config) &&
            !isPublicEvDisplayRequest(error.config || config)
          ) {
            userStore.logout()
            if (!isOnPublicRoute()) {
              showStatusDialog('Unauthorized, please log in again', 'error')
              router.push('/login')
            }
          }
          break
        }
        case 403:
          if (!skipGlobalDialog) {
            showStatusDialog(normalizeMessage(finalResponse.data, 'Access denied'), 'error')
          }
          break
        case 404:
          if (!skipGlobalDialog) {
            showStatusDialog('Requested resource not found', 'error')
          }
          break
        case 500:
        case 502:
        case 503:
        case 504:
          if (!skipGlobalDialog) {
            showStatusDialog(
              normalizeMessage(
                finalResponse.data,
                finalResponse.status === 500 ? 'Server error' : 'Service temporarily unavailable'
              ),
              'error'
            )
          }
          break
        default:
          if (!skipGlobalDialog) {
            showStatusDialog(normalizeMessage(finalResponse.data), 'error')
          }
      }
    } else if (!skipGlobalDialog) {
      if (isTimeoutError(error)) {
        showTimeoutErrorDebounced()
      } else {
        showNetworkErrorDebounced()
      }
    }
    return Promise.reject(error)
  }
)

export default request
