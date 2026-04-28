<!-- 这个文件用于渲染应用关于模块和作者联系信息。 -->
<template>
  <section class="about-page">
    <div class="about-hero">
      <div class="hero-copy">
        <h2>Upan</h2>
        <p>
          一个面向考研学习的本地AI工作台，深度融合学习+AI辅助，专注节奏和效率，助您上岸！
        </p>
      </div>

      <div class="hero-mark" aria-hidden="true">
        <img :src="appIconUrl" alt="">
      </div>
    </div>

    <div class="about-grid">
      <article class="profile-panel">
        <img class="profile-avatar" :src="avatarUrl" alt="emmm1245 的头像">
        <div class="profile-main">
          <span class="panel-label">作者</span>
          <strong>emmm1245</strong>
          <p>持续打磨 Upan中，让学习工作流更集中、更智能、更顺手。</p>
        </div>
      </article>

      <article class="contact-panel github-panel">
        <div class="panel-head">
          <n-icon :size="24">
            <LogoGithub />
          </n-icon>
          <span>GitHub</span>
        </div>
        <p>{{ githubUrl }}</p>
        <n-button type="primary" secondary @click="handleOpenGithub">
          <template #icon>
            <n-icon>
              <OpenOutline />
            </n-icon>
          </template>
          打开仓库
        </n-button>
      </article>

      <article class="contact-panel qq-panel">
        <div class="panel-head">
          <n-icon :size="24">
            <ChatbubbleEllipsesOutline />
          </n-icon>
          <span>联系方式</span>
        </div>
        <p>QQ: {{ qqNumber }}</p>
        <n-button secondary @click="handleCopyQq">
          <template #icon>
            <n-icon>
              <CopyOutline />
            </n-icon>
          </template>
          复制 QQ
        </n-button>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { NButton, NIcon, useMessage } from 'naive-ui'
import {
  ChatbubbleEllipsesOutline,
  CopyOutline,
  LogoGithub,
  OpenOutline,
} from '@vicons/ionicons5'

import avatarUrl from '../../assets/emmm1245.png'
import appIconUrl from '../../assets/upan-icon.png'

const githubUrl = 'https://github.com/emmm1245/Upan'
const qqNumber = '1327804084'
const message = useMessage()

function handleOpenGithub() {
  window.open(githubUrl, '_blank', 'noopener,noreferrer')
}

async function handleCopyQq() {
  await navigator.clipboard.writeText(qqNumber)
  message.success('QQ 已复制。')
}
</script>

<style scoped>
.about-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-height: 100%;
}

.about-hero {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 220px;
  gap: 28px;
  min-height: 260px;
  padding: 36px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 24px;
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--upan-panel-bg) 92%, #c9b37e 8%), var(--upan-panel-bg)),
    var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
  overflow: hidden;
}

.about-hero::after {
  content: '';
  position: absolute;
  right: 32px;
  bottom: 26px;
  left: 36px;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--upan-strong-text), transparent);
  opacity: 0.22;
}

.hero-copy {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  max-width: 680px;
}

.hero-copy h2 {
  margin: 18px 0 0;
  color: var(--upan-strong-text);
  font-size: clamp(48px, 9vw, 104px);
  line-height: 0.92;
  font-weight: 800;
  letter-spacing: 0;
}

.hero-copy p {
  max-width: 56ch;
  margin: 22px 0 0;
  color: var(--upan-muted-text);
  font-size: 16px;
  line-height: 1.8;
}

.hero-mark {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  align-self: center;
  aspect-ratio: 1;
  border-radius: 30px;
  overflow: hidden;
}

.hero-mark img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.about-grid {
  display: grid;
  grid-template-columns: 1.25fr 1fr 1fr;
  gap: 18px;
}

.profile-panel,
.contact-panel {
  min-height: 190px;
  padding: 24px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.profile-panel {
  display: flex;
  align-items: center;
  gap: 20px;
}

.profile-avatar {
  flex: 0 0 74px;
  width: 74px;
  height: 74px;
  border: 2px solid color-mix(in srgb, var(--upan-panel-border) 72%, var(--upan-strong-text));
  border-radius: 50%;
  background: #000000;
  object-fit: cover;
  object-position: center;
  box-shadow:
    0 0 0 6px color-mix(in srgb, var(--upan-surface-bg) 82%, transparent),
    0 12px 28px rgba(17, 17, 17, 0.12);
}

.profile-main {
  min-width: 0;
}

.panel-label {
  display: block;
  color: var(--upan-soft-text);
  font-size: 12px;
}

.profile-main strong {
  display: block;
  margin-top: 6px;
  color: var(--upan-strong-text);
  font-size: 28px;
  line-height: 1.1;
}

.profile-main p,
.contact-panel p {
  margin: 12px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.contact-panel {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 20px;
}

.panel-head {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--upan-strong-text);
  font-size: 18px;
  font-weight: 700;
}

.github-panel {
  background:
    linear-gradient(145deg, var(--upan-panel-bg), color-mix(in srgb, var(--upan-panel-bg) 86%, #5b7c63 14%));
}

.qq-panel {
  background:
    linear-gradient(145deg, var(--upan-panel-bg), color-mix(in srgb, var(--upan-panel-bg) 86%, #b28a4a 14%));
}

@media (max-width: 1120px) {
  .about-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .about-hero {
    grid-template-columns: 1fr;
    padding: 26px;
  }

  .hero-mark {
    display: none;
  }

  .profile-panel {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
