# TKOH Display Player

大屏不走用户浏览器，由播放器全屏打开现有 display 网页。

## 应用名称 / 版本 / 图标（统一配置）

APK 与 Windows EXE 的**显示名、版本号、安装包文件名、appId、图标、默认 Link、快捷按钮** 都只改这一处：

`app-identity.json`（支持 `//` 行注释与块注释）

```json
{
  "displayName": "Room Display Player Demo",
  "version": "2.0.2",
  "versionCode": 202,
  "appId": "hk.org.ha.tkoh.displayplayer",
  "artifactBaseName": "Room Display Player Demo",
  "icon": "icons/app.png",
  "brandingSvg": "icons/brand.svg",
  "defaultLink": "https://103.68.62.241:3243/VenueBooking/Display/Merge",
  "reloadHours": 12,
  "shortcutButtons": [
    { "name": "Venue Merge Screen", "link": "/VenueBooking/Display/Merge" },
    { "name": "EV Display", "link": "/evBooking/Display" }
  ]
}
```

| 字段 | 作用 |
|---|---|
| `displayName` | 系统应用名、快捷方式名、启动遮罩标题；Windows 安装目录把空格换成 `-`（如 `TKOH Display Player` → `%LOCALAPPDATA%\Programs\TKOH-Display-Player`）。要并存请用不同 `displayName`（并配合不同 `appId`） |
| `version` | Android `versionName` + Windows `package.json` version |
| `versionCode` | 仅 Android（必须随版本递增） |
| `appId` | Android `applicationId` + Windows 卸载/升级身份（GUID）。同 `appId` = 覆盖升级 |
| `artifactBaseName` | APK / EXE 文件名前缀（可与 displayName 相同） |
| `icon` | **EXE + APK 共用**的一张源图（`.png`，相对本目录；建议 ≥ 512×512） |
| `brandingSvg` | 设置页品牌图（`.svg` 或 `.png`，可选独立于桌面图标） |
| `defaultLink` | 首次启动默认大屏地址（同步到 Windows / Android 的 `config.json`） |
| `reloadHours` | 默认定时软刷新间隔（小时；`0` = 关闭） |
| `shortcutButtons` | 设置页快捷按钮列表：`{ "name": "显示名", "link": "/path 或完整URL" }` |

换图标：只替换 `icons/app.png`，或改 `icon` 指向别的 PNG：

```json
"icon": "icons/my-app.png",
"brandingSvg": "icons/my-brand.png"
```

`mipmap-*`、`windows/icon.png`、`*/config.json` 等是同步生成的产物，不要当配置源去改。安装后设备上仍可在设置面板改 Link；那只影响该设备，不会写回 `app-identity.json`。

改完后：

- **Windows**：`npm run pack` / `npm start` 会自动 `sync:identity`
- **Android**：Gradle 构建时自动同步名称 / 版本 / 图标 / 默认 Link
- 也可手动：`npm run sync:identity`

正式 TKOH 包示例：把 `displayName` / `artifactBaseName` 改成 `TKOH Display Player`，`version` 改成 `1.0.14`，`versionCode` 改成 `14`（需大于已安装设备上的 code），并指向正式图标与正式 `defaultLink`。

播放器会自动给 `defaultLink` 带上 `player=1`，页面不再弹出全屏遮罩。

### 24 小时常开建议

- **Reload hours = 12～24**：定时**软刷新**回收 WebView/Chromium 内存；不要设 0（长跑更容易卡死/黑屏）。
- 播放器内置**心跳看门狗**：页面无根节点、JS 假死、`scale` 异常过小时会自动软恢复。
- **WebView / 渲染进程崩溃**会自动重建并重新加载。
- 系统侧：关闭系统屏保与休眠；Android 保持「永不休眠」；Windows 电源设为从不关闭显示器/从不睡眠；有线网络优先。
- 服务器前端保持可访问；设备勿装省电策略杀掉后台。

## Windows

1. 编辑 `windows/config.json` 的 `link`、`reloadHours`
2. 在 `TKOH-display-player` 或 `windows` 目录执行（`package.json` 在 `windows` 里）：

```
cd TKOH-display-player
npm install
npm start
```

或：

```
cd TKOH-display-player\windows
npm install
npm start
```

若出现 `Electron failed to install correctly`，说明 Chromium 二进制没下完（常见于网络）。在 `windows` 目录执行：

```
.\install.ps1
npm start
```

或手动：

```
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
Remove-Item -Recurse -Force .\node_modules\electron -ErrorAction SilentlyContinue
npm install
npm start
```

退出：`Ctrl+Shift+Q`

打包安装包：

```
npm run pack
```

安装包输出到：`windows/dist/`。若反复出现 NSIS `Can't open output file`，把该文件夹加入 Windows 安全中心排除项后再打包。

安装后可改安装目录旁的 `config.json`，不必重装。也可在播放器里 **连续点击右上角 5 次**（2 秒内）打开设置面板修改 `link`；Windows 另支持 **Ctrl+Shift+P**。开机启动请在 Windows「启动」文件夹放快捷方式。

## Android

Android 用 Android Studio 打包（不能用 `npm run pack`）。

### 打包 APK

1. 安装 [Android Studio](https://developer.android.com/studio)
2. 先改大屏地址：`android/app/src/main/assets/config.json`

```json
{
  "link": "https://103.68.62.241:3243/VenueBooking/Display/Merge",
  "reloadHours": 12
}
```

3. 打开 Android Studio → **Open** → 选本仓库的 `TKOH-display-player/android` 目录  
4. 第一次打开会自动下载 Gradle / SDK，等右下角同步完成  
5. 菜单 **Build → Build Bundle(s) / APK(s) → Build APK(s)**  
6. 完成后点 **locate**，或到这个路径找安装包：

```
android/app/build/outputs/apk/debug/app-debug.apk
```

若要正式包：**Build → Generate Signed Bundle / APK**，选 APK，签名后得到 `app-release.apk`。

### 安装到安卓大屏

- USB 连设备后，Android Studio 点绿色 Run，或  
- 把 `app-debug.apk` 拷到大屏，用文件管理器安装（需允许「未知来源」）

### 开机全屏 / 设为桌面

视机型在系统设置里把本 App（名称见 `app-identity.json` 的 `displayName`）设为默认启动器，或加入开机自启。  
App 已声明 `HOME`，部分设备首次按 Home 键时可选「始终」用本 App。

HTTP 内网地址已允许（cleartext）。首次启动会把 `assets/config.json` 复制到 App 私有目录；之后可在设备上 **连续点击右上角 5 次** 打开设置面板修改 `link`，无需重装 APK。

屏幕方向跟随设备（`fullSensor`）：单场地请装竖屏机，Merge / Tea / EV 请装横屏机。

## 注意

- 内容仍由现有前端服务器更新，播放器只负责全屏和锁引擎（Windows 锁 Electron 自带 Chromium；Android 仍用系统 WebView，需统一机型）
- 不要把登录页、Admin 配进播放器
