<!-- 这个文件用于提供可复用的书本翻页加载状态组件。 -->
<template>
  <div class="book-loader" :class="containerClass">
    <div class="book-loader__scene" :style="sceneStyle">
      <div class="book-loader__book" aria-hidden="true">
        <div class="book-loader__shadow"></div>
        <div class="book-loader__page"></div>
        <div class="book-loader__page book-loader__page--2"></div>
        <div class="book-loader__page book-loader__page--3"></div>
        <div class="book-loader__page book-loader__page--4"></div>
        <div class="book-loader__page book-loader__page--5"></div>
      </div>
    </div>

    <div class="book-loader__copy">
      <p class="book-loader__title">{{ title }}</p>
      <p v-if="description" class="book-loader__description">{{ description }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  overlay?: boolean
  fullPage?: boolean
  size?: string
}>(), {
  title: '正在加载 PDF',
  description: '正在准备阅读器。',
  overlay: false,
  fullPage: false,
  size: '1rem',
})

const containerClass = computed(() => ({
  'book-loader--overlay': props.overlay,
  'book-loader--full-page': props.fullPage,
}))

const sceneStyle = computed(() => ({
  '--book-loader-size': props.size,
}))
</script>

<style scoped>
.book-loader {
  --book-loader-cover-light: #ff6b6b;
  --book-loader-cover-dark: #c92a2a;
  --book-loader-cover-edge: #e03131;
  --book-loader-page: #fff;
  --book-loader-page-shadow: #6d7280;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 20px;
  text-align: center;
}

.book-loader--full-page {
  min-height: 100vh;
}

.book-loader--overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgba(241, 239, 232, 0.88);
  backdrop-filter: blur(10px);
}

.book-loader__scene {
  font-size: var(--book-loader-size);
  line-height: 1;
}

.book-loader__book,
.book-loader__shadow,
.book-loader__page {
  animation: book-loader-cover 5s ease-in-out infinite;
}

.book-loader__book {
  position: relative;
  width: 8em;
  height: 6em;
  padding: 0.25em;
  border-radius: 0.25em;
  background-color: var(--book-loader-cover-light);
  box-shadow:
    0 0.25em 0.5em rgba(0, 0, 0, 0.3),
    0 0 0 0.25em var(--book-loader-cover-edge) inset;
  perspective: 37.5em;
  transform: translate3d(0, 0, 0);
  transform-style: preserve-3d;
}

.book-loader__shadow,
.book-loader__page {
  position: absolute;
  left: 0.25em;
  width: calc(50% - 0.25em);
}

.book-loader__shadow {
  top: calc(100% - 0.25em);
  height: 3.75em;
  background-image: linear-gradient(-45deg, transparent 50%, rgba(0, 0, 0, 0.3) 50%);
  filter: blur(0.25em);
  transform: scaleY(0);
  transform-origin: 100% 0%;
  animation-name: book-loader-shadow;
}

.book-loader__page {
  height: calc(100% - 0.5em);
  background-color: var(--book-loader-page);
  background-image: linear-gradient(90deg, rgba(232, 236, 242, 0) 87.5%, #e8ecf2);
  transform-origin: 100% 50%;
  animation-name: book-loader-page-1;
}

.book-loader__page--2,
.book-loader__page--3,
.book-loader__page--4 {
  background-image:
    repeating-linear-gradient(#1d2430 0 0.125em, rgba(29, 36, 48, 0) 0.125em 0.5em),
    linear-gradient(90deg, rgba(232, 236, 242, 0) 87.5%, #e8ecf2);
  background-repeat: no-repeat;
  background-position: center;
  background-size:
    2.5em 4.125em,
    100% 100%;
}

.book-loader__page--2 {
  animation-name: book-loader-page-2;
}

.book-loader__page--3 {
  animation-name: book-loader-page-3;
}

.book-loader__page--4 {
  animation-name: book-loader-page-4;
}

.book-loader__page--5 {
  animation-name: book-loader-page-5;
}

.book-loader__copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.book-loader__title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: #2f2a24;
}

.book-loader__description {
  margin: 0;
  color: #69665d;
}

@keyframes book-loader-cover {
  from,
  5%,
  45%,
  55%,
  95%,
  to {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-cover-light);
  }
  10%,
  40%,
  60%,
  90% {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-cover-dark);
  }
}

@keyframes book-loader-shadow {
  from,
  10.01%,
  20.01%,
  30.01%,
  40.01% {
    animation-timing-function: ease-in;
    transform: translate3d(0, 0, 1px) scaleY(0) rotateY(0);
  }
  5%,
  15%,
  25%,
  35%,
  45%,
  55%,
  65%,
  75%,
  85%,
  95% {
    animation-timing-function: ease-out;
    transform: translate3d(0, 0, 1px) scaleY(0.2) rotateY(90deg);
  }
  10%,
  20%,
  30%,
  40%,
  50%,
  to {
    animation-timing-function: ease-out;
    transform: translate3d(0, 0, 1px) scaleY(0) rotateY(180deg);
  }
  50.01%,
  60.01%,
  70.01%,
  80.01%,
  90.01% {
    animation-timing-function: ease-in;
    transform: translate3d(0, 0, 1px) scaleY(0) rotateY(180deg);
  }
  60%,
  70%,
  80%,
  90%,
  to {
    animation-timing-function: ease-out;
    transform: translate3d(0, 0, 1px) scaleY(0) rotateY(0);
  }
}

@keyframes book-loader-page-1 {
  from,
  to {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0.4deg);
  }
  10%,
  15% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(180deg);
  }
  20%,
  80% {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(180deg);
  }
  85%,
  90% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(180deg);
  }
}

@keyframes book-loader-page-2 {
  from,
  to {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(0.3deg);
  }
  5%,
  10% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0.3deg);
  }
  20%,
  25% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(179.9deg);
  }
  30%,
  70% {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(179.9deg);
  }
  75%,
  80% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(179.9deg);
  }
  90%,
  95% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0.3deg);
  }
}

@keyframes book-loader-page-3 {
  from,
  10%,
  90%,
  to {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(0.2deg);
  }
  15%,
  20% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0.2deg);
  }
  30%,
  35% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(179.8deg);
  }
  40%,
  60% {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(179.8deg);
  }
  65%,
  70% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(179.8deg);
  }
  80%,
  85% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0.2deg);
  }
}

@keyframes book-loader-page-4 {
  from,
  20%,
  80%,
  to {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(0.1deg);
  }
  25%,
  30% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0.1deg);
  }
  40%,
  45% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(179.7deg);
  }
  50% {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(179.7deg);
  }
  55%,
  60% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(179.7deg);
  }
  70%,
  75% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0.1deg);
  }
}

@keyframes book-loader-page-5 {
  from,
  30%,
  70%,
  to {
    animation-timing-function: ease-in;
    background-color: var(--book-loader-page-shadow);
    transform: translate3d(0, 0, 1px) rotateY(0);
  }
  35%,
  40% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0);
  }
  50% {
    animation-timing-function: ease-in-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(179.6deg);
  }
  60%,
  65% {
    animation-timing-function: ease-out;
    background-color: var(--book-loader-page);
    transform: translate3d(0, 0, 1px) rotateY(0);
  }
}

@media (max-width: 640px) {
  .book-loader {
    gap: 16px;
    padding: 24px;
  }

  .book-loader__title {
    font-size: 18px;
  }

  .book-loader__description {
    font-size: 14px;
  }
}
</style>
