// 这个文件负责创建 Vue 应用并挂载路由。
import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './app/router'
import './styles/global.css'

createApp(App).use(createPinia()).use(router).mount('#app')
