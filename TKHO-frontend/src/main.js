import { createApp } from 'vue'
import { createPinia } from 'pinia'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import { library } from '@fortawesome/fontawesome-svg-core'
import { fas } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import router from './router'
import App from './App.vue'
import { useBrandingStore } from './stores/branding'
import './style.css'
import './assets/breakpoints.css'
import './assets/datepicker-theme.css'
import './assets/admin-styles.css'
import './assets/admin-responsive.css'

// 注册 Font Awesome 图标
library.add(fas)

async function bootstrap () {
  // 创建应用实例
  const app = createApp(App)

  // 注册 Element Plus 图标
  for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(key, component)
  }

  // 注册 Font Awesome 组件
  app.component('font-awesome-icon', FontAwesomeIcon)

  const pinia = createPinia()
  app.use(pinia)

  const brandingStore = useBrandingStore()
  brandingStore.hydrateFromCache()
  await brandingStore.fetchBranding()

  app.use(router)

  // 挂载应用：等 System Logo 就绪后再首屏渲染，避免先闪默认占位图
  app.mount('#app')
}

void bootstrap()
