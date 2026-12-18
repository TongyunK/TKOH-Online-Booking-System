/**
 * Sync app-identity.json into Android / Windows packaging & UI surfaces.
 *
 * Usage (from TKOH-display-player):
 *   node scripts/sync-app-identity.js
 *   npm run sync:identity
 *
 * Paths in app-identity.json are relative to TKOH-display-player/.
 * `icon` is the single source image for both EXE and APK (PNG recommended).
 * app-identity.json allows JSONC comments (line // and block comments).
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const identityPath = path.join(root, 'app-identity.json')

const ANDROID_MIPMAP_DIRS = [
  'mipmap-mdpi',
  'mipmap-hdpi',
  'mipmap-xhdpi',
  'mipmap-xxhdpi',
  'mipmap-xxxhdpi'
]

// Strip JSONC line/block comments without touching string literals.
function stripJsonComments (text) {
  let out = ''
  let i = 0
  let inString = false
  let stringQuote = ''
  let escaped = false
  while (i < text.length) {
    const ch = text[i]
    const next = text[i + 1]

    if (inString) {
      out += ch
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === stringQuote) {
        inString = false
      }
      i += 1
      continue
    }

    if (ch === '"' || ch === "'") {
      inString = true
      stringQuote = ch
      out += ch
      i += 1
      continue
    }

    if (ch === '/' && next === '/') {
      i += 2
      while (i < text.length && text[i] !== '\n') i += 1
      continue
    }

    if (ch === '/' && next === '*') {
      i += 2
      while (i + 1 < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1
      i = Math.min(i + 2, text.length)
      continue
    }

    out += ch
    i += 1
  }
  return out
}

function readJson (filePath) {
  const raw = fs.readFileSync(filePath, 'utf8')
  return JSON.parse(stripJsonComments(raw))
}

function writeText (filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content, 'utf8')
  console.log(`updated ${path.relative(root, filePath)}`)
}

function escapeXml (value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function requireField (identity, key) {
  const value = identity[key]
  if (value == null || String(value).trim() === '') {
    throw new Error(`app-identity.json missing required field: ${key}`)
  }
  return value
}

function resolveIdentityPath (relativePath, fieldName) {
  const rel = String(relativePath || '').trim()
  if (!rel) {
    throw new Error(`app-identity.json missing required field: ${fieldName}`)
  }
  const abs = path.resolve(root, rel)
  if (!abs.startsWith(root)) {
    throw new Error(`${fieldName} must stay inside TKOH-display-player/: ${rel}`)
  }
  if (!fs.existsSync(abs)) {
    throw new Error(`${fieldName} file not found: ${rel}`)
  }
  if (!fs.statSync(abs).isFile()) {
    throw new Error(`${fieldName} must be a file: ${rel}`)
  }
  return abs
}

function copyFile (srcAbs, destAbs) {
  fs.mkdirSync(path.dirname(destAbs), { recursive: true })
  if (path.resolve(srcAbs) === path.resolve(destAbs)) {
    console.log(`kept ${path.relative(root, destAbs)}`)
    return
  }
  fs.copyFileSync(srcAbs, destAbs)
  console.log(
    `copied ${path.relative(root, srcAbs)} → ${path.relative(root, destAbs)}`
  )
}

function assertExt (filePath, allowed, fieldName) {
  const ext = path.extname(filePath).toLowerCase()
  if (!allowed.includes(ext)) {
    throw new Error(
      `${fieldName} must be one of ${allowed.join(', ')} (got ${ext || '(none)'})`
    )
  }
}

function syncAndroidStrings (identity) {
  const displayName = requireField(identity, 'displayName')
  const stringsPath = path.join(
    root,
    'android',
    'app',
    'src',
    'main',
    'res',
    'values',
    'strings.xml'
  )
  writeText(
    stringsPath,
    `<resources>\n  <string name="app_name">${escapeXml(displayName)}</string>\n</resources>\n`
  )
}

function brandingAssetName (ext) {
  return `WiseSystem_icon${ext}`
}

/** Build a single-image .ico that embeds the PNG (Vista+ / NSIS compatible). */
function writeWindowsIcoFromPng (pngAbs, icoAbs) {
  const png = fs.readFileSync(pngAbs)
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type = icon
  header.writeUInt16LE(1, 4) // image count
  const entry = Buffer.alloc(16)
  entry[0] = 0 // width 0 => 256+
  entry[1] = 0 // height 0 => 256+
  entry[2] = 0 // colors
  entry[3] = 0 // reserved
  entry.writeUInt16LE(1, 4) // planes
  entry.writeUInt16LE(32, 6) // bit count
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(22, 12) // image data offset
  fs.mkdirSync(path.dirname(icoAbs), { recursive: true })
  fs.writeFileSync(icoAbs, Buffer.concat([header, entry, png]))
  console.log(
    `wrote ${path.relative(root, icoAbs)} from ${path.relative(root, pngAbs)}`
  )
}

function syncIcons (identity) {
  const iconSrc = resolveIdentityPath(identity.icon || 'icons/app.png', 'icon')
  const brandingSrc = resolveIdentityPath(
    identity.brandingSvg || 'icons/brand.svg',
    'brandingSvg'
  )

  assertExt(iconSrc, ['.png'], 'icon')
  assertExt(brandingSrc, ['.svg', '.png'], 'brandingSvg')

  const brandingExt = path.extname(brandingSrc).toLowerCase()
  const brandingName = brandingAssetName(brandingExt)

  // Windows: PNG source + NSIS-compatible .ico (PNG wrapped in ICO).
  copyFile(iconSrc, path.join(root, 'windows', 'icon.png'))
  copyFile(iconSrc, path.join(root, 'windows', 'build', 'icon.png'))
  writeWindowsIcoFromPng(
    iconSrc,
    path.join(root, 'windows', 'icon.ico')
  )
  writeWindowsIcoFromPng(
    iconSrc,
    path.join(root, 'windows', 'build', 'icon.ico')
  )

  // Android launcher densities all share the same source PNG.
  for (const dir of ANDROID_MIPMAP_DIRS) {
    copyFile(
      iconSrc,
      path.join(
        root,
        'android',
        'app',
        'src',
        'main',
        'res',
        dir,
        'ic_launcher.png'
      )
    )
  }

  // Settings-page brand mark (SVG or PNG). Keep only the active extension.
  for (const staleExt of ['.svg', '.png']) {
    if (staleExt === brandingExt) continue
    for (const stale of [
      path.join(root, 'windows', brandingAssetName(staleExt)),
      path.join(
        root,
        'android',
        'app',
        'src',
        'main',
        'assets',
        brandingAssetName(staleExt)
      )
    ]) {
      if (fs.existsSync(stale)) {
        fs.unlinkSync(stale)
        console.log(`removed stale ${path.relative(root, stale)}`)
      }
    }
  }

  copyFile(brandingSrc, path.join(root, 'windows', brandingName))
  copyFile(
    brandingSrc,
    path.join(
      root,
      'android',
      'app',
      'src',
      'main',
      'assets',
      brandingName
    )
  )

  syncWindowsSettingsBrandSrc(brandingName)
  return brandingName
}

function syncWindowsSettingsBrandSrc (brandingName) {
  const settingsPath = path.join(root, 'windows', 'settings.html')
  const html = fs.readFileSync(settingsPath, 'utf8')
  const badgeRe =
    /(<img\s+class=["']badge["']\s+src=["'])[^"']+(["'])/i
  if (!badgeRe.test(html)) {
    throw new Error(
      'windows/settings.html: could not find <img class="badge" src="…">'
    )
  }
  writeText(settingsPath, html.replace(badgeRe, `$1${brandingName}$2`))
}

/**
 * Windows one-click install folder:
 * %LOCALAPPDATA%\Programs\<name>
 * Spaces in displayName become "-" for the path (shortcuts still use displayName as-is).
 */
function windowsInstallDirName (displayName) {
  const name = String(displayName || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/\.+$/g, '')
  if (!name) {
    throw new Error('displayName produced empty Windows install directory name')
  }
  return name
}

function syncWindowsPackageJson (identity) {
  const packagePath = path.join(root, 'windows', 'package.json')
  const pkg = readJson(packagePath)
  const displayName = String(requireField(identity, 'displayName')).trim()
  const version = String(requireField(identity, 'version')).trim()
  const appId = String(requireField(identity, 'appId')).trim()
  const artifactBaseName = String(
    identity.artifactBaseName || displayName
  ).trim()
  const installDirName = windowsInstallDirName(displayName)

  // electron-builder one-click NSIS uses package.json "name" as
  // %LOCALAPPDATA%\Programs\<name>\
  pkg.name = installDirName
  pkg.version = version
  pkg.build = pkg.build || {}
  pkg.build.appId = appId
  pkg.build.productName = displayName
  pkg.build.executableName = displayName
  pkg.build.win = pkg.build.win || {}
  // NSIS requires a real .ico for installer/uninstaller chrome.
  // Artifact file name: avoid spaces (NSIS + AV locks are flakier with spaced paths).
  const artifactFileBase = artifactBaseName.replace(/\s+/g, '-').replace(/[<>:"/\\|?*]/g, '')
  pkg.build.win.icon = 'icon.ico'
  pkg.build.win.artifactName = `${artifactFileBase}-\${version}.\${ext}`
  pkg.build.win.signAndEditExecutable = true
  pkg.build.win.signExecutable = false
  pkg.build.nsis = pkg.build.nsis || {}
  pkg.build.nsis.shortcutName = displayName
  pkg.build.nsis.uninstallDisplayName = displayName
  pkg.build.nsis.installerIcon = 'icon.ico'
  pkg.build.nsis.uninstallerIcon = 'icon.ico'

  const brandingRel = String(identity.brandingSvg || 'icons/brand.svg').trim()
  const brandingExt = path.extname(brandingRel).toLowerCase() || '.svg'
  const brandingName = brandingAssetName(brandingExt)

  const files = new Set(Array.isArray(pkg.build.files) ? pkg.build.files : [])
  files.delete('icon.ico')
  files.delete('WiseSystem_icon.svg')
  files.delete('WiseSystem_icon.png')
  files.add('icon.png')
  files.add(brandingName)
  files.add('shortcut-buttons.json')
  pkg.build.files = [...files]

  const extraFiles = Array.isArray(pkg.build.extraFiles) ? [...pkg.build.extraFiles] : []
  const cleanedExtra = extraFiles.filter(
    (item) =>
      !(item && (item.to === 'WiseSystem.ico' || item.from === 'icon.ico' || item.from === 'icon.png'))
  )
  // Install-dir copy for desktop shortcuts (NSIS CreateShortCut).
  cleanedExtra.push({ from: 'icon.png', to: 'app-icon.png' })
  pkg.build.extraFiles = cleanedExtra

  writeText(packagePath, `${JSON.stringify(pkg, null, 2)}\n`)
  console.log(
    `windows install dir → %LOCALAPPDATA%\\Programs\\${installDirName}`
  )
}

function syncWindowsInstallerNsh (identity) {
  const displayName = String(requireField(identity, 'displayName')).trim()
  const nshPath = path.join(root, 'windows', 'installer.nsh')
  // Shortcuts use displayName so Demo / 正式版桌面图标可并存（勿用相同 displayName）。
  writeText(
    nshPath,
    `!macro customInstall
  CreateShortCut "$DESKTOP\\${displayName}.lnk" "$INSTDIR\\\${APP_EXECUTABLE_FILENAME}"
  CreateShortCut "$SMPROGRAMS\\${displayName}.lnk" "$INSTDIR\\\${APP_EXECUTABLE_FILENAME}"
!macroend
`
  )
}

function syncWindowsLoadingHtml (identity) {
  const displayName = String(requireField(identity, 'displayName')).trim()
  const loadingPath = path.join(root, 'windows', 'loading.html')
  const html = fs.readFileSync(loadingPath, 'utf8')
  const titleRe = /(<div\s+class=["']title["']\s*>)[^<]*(<\/div>)/i
  if (!titleRe.test(html)) {
    throw new Error('windows/loading.html: could not find <div class="title">…</div>')
  }
  const next = html.replace(titleRe, `$1${displayName}$2`)
  writeText(loadingPath, next)
}

function normalizeReloadHours (value) {
  const n = Number.parseInt(String(value ?? '12'), 10)
  if (!Number.isFinite(n) || n < 0 || n > 168) {
    throw new Error('reloadHours must be an integer between 0 and 168')
  }
  return n
}

function syncDefaultConfig (identity) {
  const link = String(requireField(identity, 'defaultLink')).trim()
  if (!/^https?:\/\//i.test(link)) {
    throw new Error('defaultLink must be an http(s) URL')
  }
  const reloadHours = normalizeReloadHours(identity.reloadHours)
  const config = {
    link,
    reloadHours
  }
  const body = `${JSON.stringify(config, null, 2)}\n`
  writeText(path.join(root, 'windows', 'config.json'), body)
  writeText(
    path.join(root, 'android', 'app', 'src', 'main', 'assets', 'config.json'),
    body
  )
}

function originFromUrl (url) {
  try {
    return new URL(String(url || '').trim()).origin
  } catch {
    return ''
  }
}

function normalizeShortcutButtons (identity) {
  const raw = identity.shortcutButtons
  if (raw == null) return []
  if (!Array.isArray(raw)) {
    throw new Error('shortcutButtons must be an array of { name, link }')
  }
  return raw.map((item, index) => {
    const name = String(item?.name ?? item?.label ?? '').trim()
    const link = String(item?.link ?? item?.path ?? '').trim()
    if (!name || !link) {
      throw new Error(
        `shortcutButtons[${index}] requires non-empty name and link`
      )
    }
    return { name, link }
  })
}

function syncShortcutButtons (identity) {
  const defaultLink = String(requireField(identity, 'defaultLink')).trim()
  const defaultOrigin = originFromUrl(defaultLink)
  if (!defaultOrigin) {
    throw new Error('defaultLink must include a valid origin for shortcutButtons')
  }
  const payload = {
    defaultOrigin,
    buttons: normalizeShortcutButtons(identity)
  }
  const body = `${JSON.stringify(payload, null, 2)}\n`
  writeText(path.join(root, 'windows', 'shortcut-buttons.json'), body)
  writeText(
    path.join(
      root,
      'android',
      'app',
      'src',
      'main',
      'assets',
      'shortcut-buttons.json'
    ),
    body
  )
}

function main () {
  if (!fs.existsSync(identityPath)) {
    throw new Error(`Missing ${identityPath}`)
  }
  const identity = readJson(identityPath)
  requireField(identity, 'displayName')
  requireField(identity, 'version')
  requireField(identity, 'versionCode')
  requireField(identity, 'appId')
  requireField(identity, 'icon')
  requireField(identity, 'defaultLink')

  const brandingName = syncIcons(identity)
  syncAndroidStrings(identity)
  syncDefaultConfig(identity)
  syncShortcutButtons(identity)
  syncWindowsPackageJson(identity)
  syncWindowsInstallerNsh(identity)
  syncWindowsLoadingHtml(identity)

  const buttonCount = normalizeShortcutButtons(identity).length
  console.log(
    `synced identity: ${identity.displayName} v${identity.version} (${identity.versionCode}) icon=${identity.icon} branding=${brandingName} shortcuts=${buttonCount}`
  )
}

main()
