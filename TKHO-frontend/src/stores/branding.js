import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getBranding } from '../api/systemSettings'
import defaultLogoUrl from '../assets/WiseSystem_icon.png'
import { loadProtectedAssetUrl, resolveApiAssetUrl, revokeProtectedAssetUrl } from '../utils/apiAsset'
import {
  DEFAULT_CORP_USER_ID_MAX_LENGTH,
  DEFAULT_CORP_USER_ID_MIN_LENGTH,
  DEFAULT_CORP_USER_ID_RULE,
  parseCorpUserIdPolicy
} from '../utils/corpUserIdRule'

const DEFAULT_THEME = '#0A3D1F'
const DEFAULT_NAME = 'TKOH'
export const BRANDING_CACHE_KEY = 'tkoh_branding_cache'

function normalizeTheme (raw) {
  const value = String(raw || '').trim()
  if (/^#([0-9A-Fa-f]{6})$/.test(value)) return value.toUpperCase()
  return DEFAULT_THEME
}

function readBrandingCache () {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(BRANDING_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function writeBrandingCache (payload) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(payload))
  } catch {
    /* ignore quota / private mode */
  }
}

function resolveCachedLogoUrl (cache) {
  const path = String(cache?.logoPath || '').trim()
  if (path) {
    return resolveApiAssetUrl(path) || path
  }
  return defaultLogoUrl
}

export function applyFavicon (url) {
  if (typeof document === 'undefined') return
  const href = String(url || '').trim() || defaultLogoUrl
  let link = document.querySelector('link[rel="icon"]')
  if (!link) {
    link = document.createElement('link')
    link.setAttribute('rel', 'icon')
    document.head.appendChild(link)
  }
  const type = href.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
  link.setAttribute('type', type)
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href)
  }
}

export const useBrandingStore = defineStore('branding', () => {
  const cached = readBrandingCache()
  const systemName = ref(String(cached?.systemName || '').trim() || DEFAULT_NAME)
  const themePrimary = ref(normalizeTheme(cached?.themePrimary || DEFAULT_THEME))
  const logoPath = ref(cached?.logoPath ? String(cached.logoPath).trim() : null)
  const logoDisplayUrl = ref(cached ? resolveCachedLogoUrl(cached) : defaultLogoUrl)
  const corpUserIdRule = ref(DEFAULT_CORP_USER_ID_RULE)
  const corpUserIdMinLength = ref(DEFAULT_CORP_USER_ID_MIN_LENGTH)
  const corpUserIdMaxLength = ref(DEFAULT_CORP_USER_ID_MAX_LENGTH)
  const loaded = ref(false)
  const loading = ref(false)
  let inflight = null

  const logoUrl = computed(() => logoDisplayUrl.value || defaultLogoUrl)

  function applyThemeToDocument () {
    if (typeof document === 'undefined') return
    document.documentElement.style.setProperty(
      '--app-header-bg',
      themePrimary.value || DEFAULT_THEME
    )
  }

  function persistCache () {
    writeBrandingCache({
      systemName: systemName.value,
      themePrimary: themePrimary.value,
      logoPath: logoPath.value,
      logoUrl: logoPath.value
        ? (resolveApiAssetUrl(logoPath.value) || logoPath.value)
        : defaultLogoUrl
    })
  }

  function hydrateFromCache () {
    const cache = readBrandingCache()
    if (!cache) {
      applyFavicon(logoUrl.value)
      applyThemeToDocument()
      return false
    }
    systemName.value = String(cache.systemName || '').trim() || DEFAULT_NAME
    themePrimary.value = normalizeTheme(cache.themePrimary || DEFAULT_THEME)
    logoPath.value = cache.logoPath ? String(cache.logoPath).trim() : null
    logoDisplayUrl.value = resolveCachedLogoUrl(cache)
    if (cache.corpUserIdRule || cache.corpUserIdMinLength || cache.corpUserIdMaxLength) {
      const policy = parseCorpUserIdPolicy({
        rule: cache.corpUserIdRule ?? corpUserIdRule.value,
        minLength: cache.corpUserIdMinLength ?? corpUserIdMinLength.value,
        maxLength: cache.corpUserIdMaxLength ?? corpUserIdMaxLength.value
      })
      corpUserIdRule.value = policy.rule
      corpUserIdMinLength.value = policy.minLength
      corpUserIdMaxLength.value = policy.maxLength
    }
    applyThemeToDocument()
    applyFavicon(logoUrl.value)
    return true
  }

  async function resolveLogo (path) {
    const trimmed = String(path || '').trim()
    if (!trimmed) {
      logoDisplayUrl.value = defaultLogoUrl
      applyFavicon(logoDisplayUrl.value)
      return
    }
    const url = await loadProtectedAssetUrl(trimmed)
    logoDisplayUrl.value = url || defaultLogoUrl
    applyFavicon(logoDisplayUrl.value)
  }

  async function applyPayload (data) {
    const prevPath = logoPath.value
    systemName.value = String(data?.systemName || '').trim() || DEFAULT_NAME
    themePrimary.value = normalizeTheme(data?.themePrimary)
    logoPath.value = data?.logoPath ? String(data.logoPath).trim() : null
    const policy = parseCorpUserIdPolicy({
      rule: data?.corpUserIdRule ?? corpUserIdRule.value,
      minLength: data?.corpUserIdMinLength ?? corpUserIdMinLength.value,
      maxLength: data?.corpUserIdMaxLength ?? corpUserIdMaxLength.value
    })
    corpUserIdRule.value = policy.rule
    corpUserIdMinLength.value = policy.minLength
    corpUserIdMaxLength.value = policy.maxLength
    if (prevPath && prevPath !== logoPath.value) {
      revokeProtectedAssetUrl(prevPath)
    }
    await resolveLogo(logoPath.value)
    applyThemeToDocument()
    persistCache()
    loaded.value = true
  }

  async function fetchBranding (force = false) {
    if (inflight) return inflight
    if (loaded.value && !force) return
    loading.value = true
    inflight = (async () => {
      try {
        const data = await getBranding()
        await applyPayload(data)
      } catch {
        if (!hydrateFromCache()) {
          systemName.value = DEFAULT_NAME
          themePrimary.value = DEFAULT_THEME
          logoPath.value = null
          logoDisplayUrl.value = defaultLogoUrl
          corpUserIdRule.value = DEFAULT_CORP_USER_ID_RULE
          corpUserIdMinLength.value = DEFAULT_CORP_USER_ID_MIN_LENGTH
          corpUserIdMaxLength.value = DEFAULT_CORP_USER_ID_MAX_LENGTH
          applyThemeToDocument()
          applyFavicon(defaultLogoUrl)
        }
      } finally {
        loading.value = false
        inflight = null
      }
    })()
    return inflight
  }

  hydrateFromCache()

  return {
    systemName,
    themePrimary,
    logoPath,
    logoUrl,
    corpUserIdRule,
    corpUserIdMinLength,
    corpUserIdMaxLength,
    loaded,
    loading,
    fetchBranding,
    applyPayload,
    applyThemeToDocument,
    hydrateFromCache
  }
})
