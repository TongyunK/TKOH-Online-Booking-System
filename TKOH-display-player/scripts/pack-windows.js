'use strict'

/**
 * Windows pack wrapper:
 * - sync identity
 * - clear stale NSIS intermediates under windows/dist
 * - retry on NSIS "Can't open output file" (common Windows Defender race)
 *
 * Output stays at the original path: windows/dist
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const windowsDir = path.join(root, 'windows')
const outDir = path.join(windowsDir, 'dist')
const MAX_ATTEMPTS = 3

function run (command, args, opts = {}) {
  return spawnSync(command, args, {
    cwd: opts.cwd || windowsDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: opts.env || process.env
  })
}

function runOrExit (command, args, opts = {}) {
  const result = run(command, args, opts)
  if (result.status !== 0) {
    process.exit(result.status == null ? 1 : result.status)
  }
}

function rmQuiet (target) {
  try {
    fs.rmSync(target, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 250
    })
  } catch (err) {
    console.warn(`warn: could not remove ${target}: ${err.message}`)
  }
}

function cleanPackIntermediates () {
  fs.mkdirSync(outDir, { recursive: true })
  for (const name of fs.readdirSync(outDir)) {
    const full = path.join(outDir, name)
    if (
      name === 'win-unpacked' ||
      name === 'win-unpacked.tmp' ||
      /\.nsis\.7z$/i.test(name) ||
      /\.__uninstaller\.exe$/i.test(name) ||
      name === 'builder-debug.yml' ||
      name === 'builder-effective-config.yaml' ||
      name.startsWith('.icon-ico')
    ) {
      rmQuiet(full)
    }
  }
}

function tryAddDefenderExclusion () {
  const ps = `
$p = ${JSON.stringify(outDir)}
try {
  $prefs = Get-MpPreference -ErrorAction Stop
  if ($prefs.ExclusionPath -notcontains $p) {
    Add-MpPreference -ExclusionPath $p -ErrorAction Stop
    Write-Output "added Defender exclusion: $p"
  } else {
    Write-Output "Defender exclusion already present: $p"
  }
} catch {
  Write-Output "skip Defender exclusion: $($_.Exception.Message)"
}
`
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
    { encoding: 'utf8' }
  )
  const text = `${result.stdout || ''}${result.stderr || ''}`.trim()
  if (text) console.log(text)
}

function sleep (ms) {
  spawnSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Start-Sleep -Milliseconds ${Math.max(0, Number(ms) || 0)}`
  ])
}

function packOnce (attempt) {
  console.log(`\n=== pack attempt ${attempt}/${MAX_ATTEMPTS} → ${outDir} ===`)
  cleanPackIntermediates()
  sleep(attempt === 1 ? 500 : 1500)
  return run('npx', ['electron-builder', '--win', 'nsis'], {
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false'
    }
  })
}

function findInstallerExe () {
  if (!fs.existsSync(outDir)) return null
  const exes = fs
    .readdirSync(outDir)
    .filter(
      (name) =>
        /\.exe$/i.test(name) &&
        !/\.__uninstaller\.exe$/i.test(name) &&
        !/uninstall/i.test(name)
    )
    .map((name) => {
      const full = path.join(outDir, name)
      return { full, name, size: fs.statSync(full).size, mtime: fs.statSync(full).mtimeMs }
    })
    .filter((item) => item.size > 5 * 1024 * 1024)
    .sort((a, b) => b.mtime - a.mtime)
  return exes[0] || null
}

function main () {
  console.log(`pack output → ${outDir}`)
  tryAddDefenderExclusion()
  runOrExit(process.execPath, [path.join(root, 'scripts', 'sync-app-identity.js')], {
    cwd: root
  })

  let lastStatus = 1
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const result = packOnce(attempt)
    lastStatus = result.status == null ? 1 : result.status
    const installer = findInstallerExe()
    if (lastStatus === 0 && installer) {
      console.log(`\nOK: ${installer.full}`)
      console.log(`size: ${(installer.size / (1024 * 1024)).toFixed(1)} MB`)
      return
    }
    console.warn(
      `attempt ${attempt} failed (status=${lastStatus}${installer ? '' : ', no large installer yet'})`
    )
  }

  console.error(
    `\nPack failed after ${MAX_ATTEMPTS} attempts.\n` +
      `This is usually Windows Defender locking the .exe while NSIS writes it.\n` +
      `Fix: Windows Security → Virus & threat protection → exclusions → add folder:\n  ${outDir}\n` +
      `Then run: npm run pack`
  )
  process.exit(lastStatus || 1)
}

main()
