<!-- 这个文件负责提供切换昼夜主题风格开关组件，不会复用在其他组件中 -->
<template>
  <label
    class="theme-switch"
    :class="{
      'theme-switch--disabled': props.disabled,
    }"
  >
    <input
      class="theme-switch__input"
      type="checkbox"
      :checked="props.value"
      :disabled="props.disabled"
      :aria-label="props.ariaLabel"
      @change="handleChange"
    />

    <span class="theme-switch__slider">
      <span class="theme-switch__sun-moon">
        <svg class="theme-switch__light-ray theme-switch__light-ray--1" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="50" />
        </svg>
        <svg class="theme-switch__light-ray theme-switch__light-ray--2" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="50" />
        </svg>
        <svg class="theme-switch__light-ray theme-switch__light-ray--3" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="50" />
        </svg>

        <span class="theme-switch__sun-moon-body">
          <svg class="theme-switch__moon-dot theme-switch__moon-dot--1" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg class="theme-switch__moon-dot theme-switch__moon-dot--2" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg class="theme-switch__moon-dot theme-switch__moon-dot--3" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>

          <svg class="theme-switch__cloud theme-switch__cloud--dark theme-switch__cloud--1" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg class="theme-switch__cloud theme-switch__cloud--dark theme-switch__cloud--2" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg class="theme-switch__cloud theme-switch__cloud--dark theme-switch__cloud--3" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg class="theme-switch__cloud theme-switch__cloud--light theme-switch__cloud--4" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg class="theme-switch__cloud theme-switch__cloud--light theme-switch__cloud--5" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg class="theme-switch__cloud theme-switch__cloud--light theme-switch__cloud--6" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" />
          </svg>
        </span>
      </span>

      <span class="theme-switch__stars">
        <svg class="theme-switch__star theme-switch__star--1" viewBox="0 0 20 20">
          <path
            d="M 0 10 C 10 10,10 10 ,0 10 C 10 10 , 10 10 , 10 20 C 10 10 , 10 10 , 20 10 C 10 10 , 10 10 , 10 0 C 10 10,10 10 ,0 10 Z"
          />
        </svg>
        <svg class="theme-switch__star theme-switch__star--2" viewBox="0 0 20 20">
          <path
            d="M 0 10 C 10 10,10 10 ,0 10 C 10 10 , 10 10 , 10 20 C 10 10 , 10 10 , 20 10 C 10 10 , 10 10 , 10 0 C 10 10,10 10 ,0 10 Z"
          />
        </svg>
        <svg class="theme-switch__star theme-switch__star--3" viewBox="0 0 20 20">
          <path
            d="M 0 10 C 10 10,10 10 ,0 10 C 10 10 , 10 10 , 10 20 C 10 10 , 10 10 , 20 10 C 10 10 , 10 10 , 10 0 C 10 10,10 10 ,0 10 Z"
          />
        </svg>
        <svg class="theme-switch__star theme-switch__star--4" viewBox="0 0 20 20">
          <path
            d="M 0 10 C 10 10,10 10 ,0 10 C 10 10 , 10 10 , 10 20 C 10 10 , 10 10 , 20 10 C 10 10 , 10 10 , 10 0 C 10 10,10 10 ,0 10 Z"
          />
        </svg>
      </span>
    </span>
  </label>
</template>

<script setup lang="ts">
defineOptions({
  name: 'AppDayNightThemeSwitchLocal',
})

const props = withDefaults(
  defineProps<{
    value: boolean
    disabled?: boolean
    ariaLabel?: string
  }>(),
  {
    disabled: false,
    ariaLabel: '切换开关',
  },
)

const emit = defineEmits<{
  'update:value': [value: boolean]
  change: [value: boolean]
}>()

function handleChange(event: Event) {
  const nextValue = (event.target as HTMLInputElement).checked

  emit('update:value', nextValue)
  emit('change', nextValue)
}
</script>

<style scoped>
.theme-switch {
  position: relative;
  display: inline-block;
  width: 60px;
  height: 34px;
}

.theme-switch__input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.theme-switch__slider {
  position: absolute;
  inset: 0;
  overflow: hidden;
  cursor: pointer;
  border-radius: 34px;
  background-color: #2196f3;
  transition: 0.4s;
}

.theme-switch__sun-moon {
  position: absolute;
  left: 4px;
  bottom: 4px;
  width: 26px;
  height: 26px;
  transition: 0.4s;
  overflow: visible;
  z-index: 1;
}

.theme-switch__sun-moon-body {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  z-index: 1;
  border-radius: 50%;
  background-color: yellow;
  transition: background-color 0.4s;
}

.theme-switch__moon-dot {
  position: absolute;
  z-index: 4;
  opacity: 0;
  fill: gray;
  transition: 0.4s;
}

.theme-switch__moon-dot--1 {
  top: 3px;
  left: 10px;
  width: 6px;
  height: 6px;
}

.theme-switch__moon-dot--2 {
  top: 10px;
  left: 2px;
  width: 10px;
  height: 10px;
}

.theme-switch__moon-dot--3 {
  top: 18px;
  left: 16px;
  width: 3px;
  height: 3px;
}

.theme-switch__light-ray {
  position: absolute;
  z-index: 0;
  fill: white;
  opacity: 0.1;
}

.theme-switch__light-ray--1 {
  top: -8px;
  left: -8px;
  width: 43px;
  height: 43px;
}

.theme-switch__light-ray--2 {
  top: -50%;
  left: -50%;
  width: 55px;
  height: 55px;
}

.theme-switch__light-ray--3 {
  top: -18px;
  left: -18px;
  width: 60px;
  height: 60px;
}

.theme-switch__cloud {
  position: absolute;
  animation: theme-switch-cloud-move 6s infinite;
}

.theme-switch__cloud--light {
  fill: #eee;
}

.theme-switch__cloud--dark {
  fill: #ccc;
  animation-delay: 1s;
}

.theme-switch__cloud--1 {
  top: 15px;
  left: 30px;
  width: 40px;
}

.theme-switch__cloud--2 {
  top: 10px;
  left: 44px;
  width: 20px;
}

.theme-switch__cloud--3 {
  top: 24px;
  left: 18px;
  width: 30px;
}

.theme-switch__cloud--4 {
  top: 18px;
  left: 36px;
  width: 40px;
}

.theme-switch__cloud--5 {
  top: 14px;
  left: 48px;
  width: 20px;
}

.theme-switch__cloud--6 {
  top: 26px;
  left: 22px;
  width: 30px;
}

.theme-switch__stars {
  opacity: 0;
  transform: translateY(-32px);
  transition: 0.4s;
}

.theme-switch__star {
  position: absolute;
  fill: white;
  transition: 0.4s;
  animation: theme-switch-star-twinkle 2s infinite;
}

.theme-switch__star--1 {
  top: 2px;
  left: 3px;
  width: 20px;
  animation-delay: 0.3s;
}

.theme-switch__star--2 {
  top: 16px;
  left: 3px;
  width: 6px;
}

.theme-switch__star--3 {
  top: 20px;
  left: 10px;
  width: 12px;
  animation-delay: 0.6s;
}

.theme-switch__star--4 {
  top: 0;
  left: 18px;
  width: 18px;
  animation-delay: 1.3s;
}

.theme-switch__input:checked + .theme-switch__slider {
  background-color: #111111;
}

.theme-switch__input:focus + .theme-switch__slider {
  box-shadow: 0 0 1px #2196f3;
}

.theme-switch__input:checked + .theme-switch__slider .theme-switch__sun-moon {
  transform: translateX(26px);
}

.theme-switch__input:checked + .theme-switch__slider .theme-switch__sun-moon-body {
  background-color: white;
  animation: theme-switch-rotate-center 0.6s ease-in-out both;
}

.theme-switch__input:checked + .theme-switch__slider .theme-switch__moon-dot {
  opacity: 1;
}

.theme-switch__input:checked + .theme-switch__slider .theme-switch__stars {
  opacity: 1;
  transform: translateY(0);
}

.theme-switch--disabled {
  opacity: 0.6;
}

.theme-switch--disabled .theme-switch__slider {
  cursor: not-allowed;
}

@keyframes theme-switch-cloud-move {
  0% {
    transform: translateX(0);
  }

  40% {
    transform: translateX(4px);
  }

  80% {
    transform: translateX(-4px);
  }

  100% {
    transform: translateX(0);
  }
}

@keyframes theme-switch-star-twinkle {
  0% {
    transform: scale(1);
  }

  40% {
    transform: scale(1.2);
  }

  80% {
    transform: scale(0.8);
  }

  100% {
    transform: scale(1);
  }
}

@keyframes theme-switch-rotate-center {
  0% {
    transform: rotate(0);
  }

  100% {
    transform: rotate(360deg);
  }
}
</style>
