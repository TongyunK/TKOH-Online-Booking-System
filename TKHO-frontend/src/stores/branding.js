import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getBranding } from '../api/systemSettings'
import defaultLogoUrl from '../assets/WiseSystem_icon.png'
import { loadProtectedAssetUrl, revokeProtectedAssetUrl } from '../utils/apiAsset'
import {
  DEFAULT_CORP_USER_ID_MAX_LENGTH,
  DEFAULT_CORP_USER_ID_MIN_LENGTH,
  DEFAULT_CORP_USER_ID_RULE,
  parseCorpUserIdPolicy
} from '../utils/corpUserIdRule'

const DEFAULT_THEME = '#0A3D1F'
const DEFAULT_NAME = 'TKOH'

function normalizeTheme (raw) {
  const value = String(raw || '').trim()
  if (/^#([0-9A-Fa-f]{6})$/.test(value)) return value.toUpperCase()
  return DEFAULT_THEME
}

export const useBrandingStore = defineStore('branding', () => {
  const systemName = ref(DEFAULT_NAME)
  const themePrimary = ref(DEFAULT_THEME)
  const logoPath = ref(null)
  const logoDisplayUrl = ref(defaultLogoUrl)
  const corpUserIdRule = ref(DEFAULT_CORP_USER_ID_RULE)
  const corpUserIdMinLength = ref(DEFAULT_CORP_USER_ID_MIN_LENGTH)
  const corpUserIdMaxLength = ref(DEFAULT_CORP_USER_ID_MAX_LENGTH)
  const loaded = ref(false)
  const loading = ref(false)

  const logoUrl = computed(() => logoDisplayUrl.value || defaultLogoUrl)

  function applyThemeToDocument () {
    if (typeof document === 'undefined') return
    document.documentElement.style.setProperty(
      '--app-header-bg',
      themePrimary.value || DEFAULT_THEME
    )
  }

  async function resolveLogo (path) {
    const trimmed = String(path || '').trim()
    if (!trimmed) {
      logoDisplayUrl.value = defaultLogoUrl
      return
    }
    const url = await loadProtectedAssetUrl(trimmed)
    logoDisplayUrl.value = url || defaultLogoUrl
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
    loaded.value = true
  }

  async function fetchBranding (force = false) {
    if (loading.value) return
    if (loaded.value && !force) return
    loading.value = true
    try {
      const data = await getBranding()
      await applyPayload(data)
    } catch {
      systemName.value = DEFAULT_NAME
      themePrimary.value = DEFAULT_THEME
      logoPath.value = null
      logoDisplayUrl.value = defaultLogoUrl
      corpUserIdRule.value = DEFAULT_CORP_USER_ID_RULE
      corpUserIdMinLength.value = DEFAULT_CORP_USER_ID_MIN_LENGTH
      corpUserIdMaxLength.value = DEFAULT_CORP_USER_ID_MAX_LENGTH
      applyThemeToDocument()
    } finally {
      loading.value = false
    }
  }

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
    applyThemeToDocument
  }
})
