<!-- 这个文件用于渲染日历模块的月历、日程列表和日程编辑弹窗。 -->
<template>
  <section class="calendar-page">
    <header class="calendar-toolbar">
      <div class="month-controls">
        <h2>{{ currentMonthTitle }}</h2>
        <div class="month-actions">
          <n-button secondary size="small" @click="shiftMonth(-1)">上个月</n-button>
          <n-button secondary size="small" @click="shiftMonth(1)">下个月</n-button>
          <n-button secondary size="small" @click="goToday">今天</n-button>
        </div>
      </div>

      <div class="toolbar-actions">
        <n-input
          v-model:value="keyword"
          clearable
          placeholder="搜索日程标题或备注"
          class="search-input"
        />
        <n-button type="primary" @click="openCreateModal(selectedDate)">+</n-button>
      </div>
    </header>

    <section class="calendar-grid-shell">
      <div class="weekday-grid">
        <span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span>
      </div>

      <div class="month-grid">
        <button
          v-for="day in monthDays"
          :key="day.date"
          type="button"
          class="day-cell"
          :class="{
            'day-cell--muted': !day.inCurrentMonth,
            'day-cell--today': day.date === todayDate,
            'day-cell--selected': day.date === selectedDate,
            'day-cell--hit': searchHitDates.has(day.date),
          }"
          @click="selectDate(day.date)"
          @dblclick="handleDayDoubleClick($event, day.date)"
        >
          <span class="day-number">{{ Number(day.date.slice(8, 10)) }}</span>
          <div class="day-events">
            <div
              v-for="item in day.occurrences.slice(0, 2)"
              :key="`${item.id}-${item.occurrenceDate}`"
              class="event-chip"
              :class="{ 'event-chip--completed': item.completed }"
              @click.stop="openEditModal(item)"
            >
              <span v-if="!item.isAllDay" class="event-time">{{ item.startTime }}</span>
              <span class="event-title">{{ item.title }}</span>
              <span v-if="item.repeatType !== 'none'" class="repeat-mark">{{ repeatLabel(item.repeatType) }}</span>
            </div>
            <span v-if="day.occurrences.length > 2" class="more-count">+{{ day.occurrences.length - 2 }}</span>
          </div>
        </button>
      </div>
    </section>

    <section class="day-panel">
      <template v-if="isSearching">
        <div class="panel-heading">
          <div>
            <h3>搜索结果</h3>
            <span>{{ searchResults.length }} 条匹配</span>
          </div>
        </div>

        <n-empty v-if="!loadingSearch && searchResults.length === 0" description="没有匹配的日程" />
        <div v-else class="schedule-list">
          <article
            v-for="item in searchResults"
            :key="`${item.id}-${item.occurrenceDate}`"
            class="schedule-item"
            :class="item.completed ? 'schedule-item--completed' : 'schedule-item--pending'"
            @click="openSearchResult(item)"
          >
            <div class="schedule-main">
              <span class="schedule-date">{{ formatMonthDay(item.occurrenceDate) }}</span>
              <strong>{{ item.title }}</strong>
              <p v-if="item.note">{{ summarizeNote(item.note) }}</p>
            </div>
            <div class="schedule-meta">
              <n-tag size="small" round>{{ formatTimeRange(item) }}</n-tag>
              <n-tag v-if="item.repeatType !== 'none'" size="small" round type="info">{{ repeatLabel(item.repeatType) }}</n-tag>
              <n-button size="small" secondary @click.stop="openEditModal(item)">编辑</n-button>
              <n-popconfirm @positive-click="handleDelete(item)">
                <template #trigger>
                  <n-button size="small" tertiary type="error" @click.stop>删除</n-button>
                </template>
                删除后，这条日程的所有重复实例都会移除。确认继续？
              </n-popconfirm>
            </div>
          </article>
        </div>
      </template>

      <template v-else>
        <div class="panel-heading">
          <div>
            <h3>{{ selectedDateTitle }}</h3>
            <span>{{ selectedOccurrences.length }} 条日程</span>
          </div>
          <n-button secondary size="small" @click="openCreateModal(selectedDate)">快速新建</n-button>
        </div>

        <n-empty v-if="selectedOccurrences.length === 0" description="这天暂无安排" />
        <div v-else class="schedule-groups">
          <section v-if="allDayOccurrences.length" class="schedule-group">
            <h4>全天日程</h4>
            <div class="schedule-list">
              <CalendarScheduleRow
                v-for="item in allDayOccurrences"
                :key="`${item.id}-${item.occurrenceDate}`"
                :item="item"
                @toggle-completed="toggleCompleted"
                @edit="openEditModal"
                @delete="handleDelete"
              />
            </div>
          </section>

          <section v-if="timedOccurrences.length" class="schedule-group">
            <h4>定时日程</h4>
            <div class="schedule-list">
              <CalendarScheduleRow
                v-for="item in timedOccurrences"
                :key="`${item.id}-${item.occurrenceDate}`"
                :item="item"
                @toggle-completed="toggleCompleted"
                @edit="openEditModal"
                @delete="handleDelete"
              />
            </div>
          </section>
        </div>
      </template>
    </section>

    <n-modal v-model:show="showEditor" preset="card" :title="editingItem ? '编辑日程' : '新建日程'" class="calendar-modal">
      <n-form label-placement="top" class="event-form">
        <n-form-item label="标题" required>
          <n-input v-model:value="draft.title" placeholder="输入事件标题" />
        </n-form-item>

        <n-form-item label="标签">
          <n-select v-model:value="draft.tag" :options="tagOptions" />
        </n-form-item>

        <div class="form-row form-row--switch">
          <span>全天事件</span>
          <n-switch v-model:value="draft.isAllDay" />
        </div>

        <n-form-item label="日期" required>
          <n-date-picker v-model:value="draftDateValue" type="date" />
        </n-form-item>

        <div v-if="!draft.isAllDay" class="form-grid">
          <n-form-item label="开始时间" required>
            <n-time-picker v-model:formatted-value="draft.startTime" format="HH:mm" value-format="HH:mm" :actions="['confirm']" clearable />
          </n-form-item>
          <n-form-item label="结束时间">
            <n-time-picker v-model:formatted-value="draft.endTime" format="HH:mm" value-format="HH:mm" clearable :actions="['clear', 'confirm']" />
          </n-form-item>
        </div>

        <div class="form-grid">
          <n-form-item label="重复">
            <n-select v-model:value="draft.repeatType" :options="repeatOptions" />
          </n-form-item>
          <n-form-item label="结束重复">
            <n-select v-model:value="draft.repeatEndType" :options="repeatEndOptions" :disabled="draft.repeatType === 'none'" />
          </n-form-item>
        </div>

        <div v-if="draft.repeatType !== 'none' && draft.repeatEndType !== 'never'" class="form-grid">
          <n-form-item v-if="draft.repeatEndType === 'date'" label="结束日期" required>
            <n-date-picker v-model:value="draftRepeatEndDateValue" type="date" />
          </n-form-item>
          <n-form-item v-else label="重复次数" required>
            <n-input-number v-model:value="draft.repeatCount" :min="1" :max="999" />
          </n-form-item>
        </div>

        <div class="form-grid">
          <n-form-item label="提醒">
            <n-select v-model:value="draft.reminderType" :options="reminderOptions" />
          </n-form-item>
          <div class="form-row form-row--switch form-row--inside">
            <span>弹窗提醒</span>
            <n-switch v-model:value="draft.reminderEnabled" />
          </div>
        </div>

        <div v-if="draft.reminderType === 'custom'" class="form-grid">
          <n-form-item label="提前小时">
            <n-input-number v-model:value="draft.reminderCustomHours" :min="0" :max="72" placeholder="小时" />
          </n-form-item>
          <n-form-item label="提前分钟">
            <n-input-number v-model:value="draft.reminderCustomMinutes" :min="0" :max="59" placeholder="分钟" />
          </n-form-item>
        </div>

        <n-form-item label="备注">
          <n-input v-model:value="draft.note" type="textarea" :autosize="{ minRows: 3, maxRows: 6 }" placeholder="可选填写备注" />
        </n-form-item>
      </n-form>

      <template #footer>
        <div class="modal-actions">
          <n-popconfirm v-if="editingItem" @positive-click="handleDelete(editingItem)">
            <template #trigger>
              <n-button tertiary type="error">删除</n-button>
            </template>
            删除后，这条日程的所有重复实例都会移除。确认继续？
          </n-popconfirm>
          <span v-else />
          <div>
            <n-button secondary @click="showEditor = false">取消</n-button>
            <n-button type="primary" :loading="saving" @click="handleSave">保存</n-button>
          </div>
        </div>
      </template>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCheckbox,
  NDatePicker,
  NEmpty,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NPopconfirm,
  NSelect,
  NSwitch,
  NTag,
  NTimePicker,
  useMessage,
  type SelectOption,
} from 'naive-ui'

import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchDueCalendarReminders,
  fetchCalendarOccurrences,
  markCalendarReminderNotified,
  searchCalendarEvents,
  setCalendarOccurrenceCompleted,
  updateCalendarEvent,
  type CalendarEventOccurrence,
  type CalendarEventPayload,
  type CalendarReminderType,
  type CalendarRepeatEndType,
  type CalendarRepeatType,
} from '../../app/api/calendar'
import { getDesktopBridge } from '../../app/config/desktop'
import { getErrorMessage } from '../../app/utils/error'

type MonthDay = {
  date: string
  inCurrentMonth: boolean
  occurrences: CalendarEventOccurrence[]
}

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const repeatOptions: SelectOption[] = [
  { label: '一次性活动', value: 'none' },
  { label: '每天', value: 'daily' },
  { label: '每周', value: 'weekly' },
  { label: '每月', value: 'monthly' },
]
const tagOptions: SelectOption[] = [
  { label: '日程', value: '日程' },
]
const repeatEndOptions: SelectOption[] = [
  { label: '永不', value: 'never' },
  { label: '到指定日期结束', value: 'date' },
  { label: '重复指定次数后结束', value: 'count' },
]
const reminderOptions: SelectOption[] = [
  { label: '开始时', value: 'at_start' },
  { label: '提前 5 分钟', value: 'before_5m' },
  { label: '提前 10 分钟', value: 'before_10m' },
  { label: '提前半小时', value: 'before_30m' },
  { label: '提前 1 小时', value: 'before_1h' },
  { label: '自定义', value: 'custom' },
]

const message = useMessage()
const todayDate = formatDateOnly(new Date())
const selectedDate = ref(todayDate)
const visibleMonth = ref(startOfMonth(parseDateOnly(todayDate)))
const occurrences = ref<CalendarEventOccurrence[]>([])
const searchResults = ref<CalendarEventOccurrence[]>([])
const keyword = ref('')
const loadingSearch = ref(false)
const showEditor = ref(false)
const saving = ref(false)
const editingItem = ref<CalendarEventOccurrence | null>(null)
const draft = reactive(createEmptyDraft(todayDate))
let searchTimer: number | undefined

const CalendarScheduleRow = defineComponent({
  props: {
    item: {
      type: Object as () => CalendarEventOccurrence,
      required: true,
    },
  },
  emits: ['toggle-completed', 'edit', 'delete'],
  setup(props, { emit }) {
    return () => h('article', {
      class: ['schedule-item', props.item.completed ? 'schedule-item--completed' : 'schedule-item--pending'],
      onClick: () => emit('edit', props.item),
    }, [
      h(NCheckbox, {
        checked: props.item.completed,
        onClick: (event: MouseEvent) => event.stopPropagation(),
        'onUpdate:checked': () => emit('toggle-completed', props.item),
      }),
      h('div', { class: 'schedule-main' }, [
        h('strong', props.item.title),
        props.item.note ? h('p', summarizeNote(props.item.note)) : null,
      ]),
      h('div', { class: 'schedule-meta' }, [
        h(NTag, { size: 'small', round: true }, { default: () => formatTimeRange(props.item) }),
        props.item.repeatType !== 'none'
          ? h(NTag, { size: 'small', round: true, type: 'info' }, { default: () => repeatLabel(props.item.repeatType) })
          : null,
        h(NButton, {
          size: 'small',
          secondary: true,
          onClick: (event: MouseEvent) => {
            event.stopPropagation()
            emit('edit', props.item)
          },
        }, { default: () => '编辑' }),
        h(NPopconfirm, {
          onPositiveClick: () => emit('delete', props.item),
        }, {
          trigger: () => h(NButton, {
            size: 'small',
            tertiary: true,
            type: 'error',
            onClick: (event: MouseEvent) => event.stopPropagation(),
          }, { default: () => '删除' }),
          default: () => '删除后，这条日程的所有重复实例都会移除。确认继续？',
        }),
      ]),
    ])
  },
})

const currentMonthTitle = computed(() => `${visibleMonth.value.getFullYear()}年${visibleMonth.value.getMonth() + 1}月`)
const isSearching = computed(() => keyword.value.trim().length > 0)
const selectedOccurrences = computed(() => sortOccurrences(occurrences.value.filter((item) => item.occurrenceDate === selectedDate.value)))
const allDayOccurrences = computed(() => selectedOccurrences.value.filter((item) => item.isAllDay))
const timedOccurrences = computed(() => selectedOccurrences.value.filter((item) => !item.isAllDay))
const selectedDateTitle = computed(() => formatSelectedDate(selectedDate.value))
const searchHitDates = computed(() => new Set(searchResults.value.map((item) => item.occurrenceDate)))
const visibleRange = computed(() => {
  const start = startOfCalendarGrid(visibleMonth.value)
  const end = new Date(start)
  end.setDate(start.getDate() + 41)

  return {
    from: formatDateOnly(start),
    to: formatDateOnly(end),
  }
})
const monthDays = computed(() => buildMonthDays(visibleMonth.value, occurrences.value))
const draftDateValue = computed({
  get: () => parseDateOnly(draft.date).getTime(),
  set: (value: number | null) => {
    draft.date = value ? formatDateOnly(new Date(value)) : draft.date
  },
})
const draftRepeatEndDateValue = computed({
  get: () => draft.repeatEndDate ? parseDateOnly(draft.repeatEndDate).getTime() : null,
  set: (value: number | null) => {
    draft.repeatEndDate = value ? formatDateOnly(new Date(value)) : ''
  },
})

onMounted(() => {
  void loadOccurrences()
})

watch(visibleRange, () => {
  void loadOccurrences()
})

watch(keyword, () => {
  if (searchTimer) {
    window.clearTimeout(searchTimer)
  }

  searchTimer = window.setTimeout(() => {
    void runSearch()
  }, 180)
})

watch(() => draft.repeatType, (value) => {
  if (value === 'none') {
    draft.repeatEndType = 'never'
    draft.repeatEndDate = ''
    draft.repeatCount = 0
  }
})

watch(() => draft.isAllDay, (value) => {
  if (!value && !draft.startTime) {
    const now = new Date()
    draft.startTime = formatTimeOnly(now)
    const end = new Date(now)
    end.setHours(end.getHours() + 1)
    draft.endTime = formatTimeOnly(end)
  }
})

async function loadOccurrences() {
  try {
    occurrences.value = await fetchCalendarOccurrences(visibleRange.value)
  } catch (error) {
    message.error(getErrorMessage(error, '读取日程失败。'))
  }
}

async function runSearch() {
  const trimmed = keyword.value.trim()

  if (!trimmed) {
    searchResults.value = []
    loadingSearch.value = false
    return
  }

  loadingSearch.value = true

  try {
    searchResults.value = await searchCalendarEvents(trimmed)
  } catch (error) {
    message.error(getErrorMessage(error, '搜索日程失败。'))
  } finally {
    loadingSearch.value = false
  }
}

function shiftMonth(offset: number) {
  const selectedDay = Number(selectedDate.value.slice(8, 10))
  const nextMonth = new Date(visibleMonth.value.getFullYear(), visibleMonth.value.getMonth() + offset, 1)
  const nextDay = Math.min(selectedDay, getDaysInMonth(nextMonth))

  visibleMonth.value = nextMonth
  selectedDate.value = formatDateOnly(new Date(nextMonth.getFullYear(), nextMonth.getMonth(), nextDay))
}

function goToday() {
  const today = parseDateOnly(todayDate)

  visibleMonth.value = startOfMonth(today)
  selectedDate.value = todayDate
  keyword.value = ''
}

function selectDate(date: string) {
  selectedDate.value = date
  visibleMonth.value = startOfMonth(parseDateOnly(date))
  keyword.value = ''
}

function handleDayDoubleClick(event: MouseEvent, date: string) {
  const target = event.target as HTMLElement

  if (target.closest('.event-chip')) {
    return
  }

  openCreateModal(date)
}

function openCreateModal(date: string) {
  Object.assign(draft, createEmptyDraft(date))
  editingItem.value = null
  showEditor.value = true
}

function openEditModal(item: CalendarEventOccurrence) {
  Object.assign(draft, createDraftFromItem(item))
  editingItem.value = item
  showEditor.value = true
}

function openSearchResult(item: CalendarEventOccurrence) {
  visibleMonth.value = startOfMonth(parseDateOnly(item.occurrenceDate))
  selectedDate.value = item.occurrenceDate
  keyword.value = ''
}

async function handleSave() {
  const payload = buildPayload()

  if (!payload) {
    return
  }

  saving.value = true

  try {
    const wasReminderDisabled = editingItem.value ? !editingItem.value.reminderEnabled : false
    const editingEventId = editingItem.value?.id ?? ''

    if (editingItem.value) {
      await updateCalendarEvent(editingItem.value.id, payload)
    } else {
      await createCalendarEvent(payload)
    }

    message.success('日程已保存。')
    showEditor.value = false
    await loadOccurrences()

    if (isSearching.value) {
      await runSearch()
    }

    if (wasReminderDisabled && payload.reminderEnabled && editingEventId) {
      await triggerDueReminder(editingEventId)
    }
  } catch (error) {
    message.error(getErrorMessage(error, '保存日程失败。'))
  } finally {
    saving.value = false
  }
}

async function triggerDueReminder(eventId: string) {
  const dueItems = await fetchDueCalendarReminders()
  const item = dueItems.find((candidate) => candidate.id === eventId)

  if (!item) {
    return
  }

  const body = [
    formatMonthDay(item.occurrenceDate),
    item.isAllDay ? '全天日程' : formatTimeRange(item),
    summarizeNote(item.note),
  ].filter(Boolean).join(' · ')
  const result = await getDesktopBridge().showNotification({
    title: item.title,
    body,
    silent: false,
  })

  await markCalendarReminderNotified({
    eventId: item.id,
    occurrenceDate: item.occurrenceDate,
    reminderAt: item.reminderAt,
  })

  if (!result.ok) {
    message.info(result.message || body)
  }
}

async function handleDelete(item: CalendarEventOccurrence) {
  try {
    await deleteCalendarEvent(item.id)
    message.success('日程已删除。')
    showEditor.value = false
    await loadOccurrences()

    if (isSearching.value) {
      await runSearch()
    }
  } catch (error) {
    message.error(getErrorMessage(error, '删除日程失败。'))
  }
}

async function toggleCompleted(item: CalendarEventOccurrence) {
  try {
    await setCalendarOccurrenceCompleted(item.id, item.occurrenceDate, !item.completed)
    await loadOccurrences()

    if (isSearching.value) {
      await runSearch()
    }
  } catch (error) {
    message.error(getErrorMessage(error, '保存完成状态失败。'))
  }
}

function buildPayload(): CalendarEventPayload | null {
  if (!draft.title.trim()) {
    message.warning('请填写日程标题。')
    return null
  }

  if (!draft.isAllDay && !draft.startTime) {
    message.warning('请填写开始时间。')
    return null
  }

  if (!draft.isAllDay && draft.endTime && draft.startTime && draft.endTime < draft.startTime) {
    message.warning('结束时间不能早于开始时间。')
    return null
  }

  if (draft.repeatType !== 'none' && draft.repeatEndType === 'date' && !draft.repeatEndDate) {
    message.warning('请选择结束重复日期。')
    return null
  }

  if (draft.repeatType !== 'none' && draft.repeatEndType === 'count' && (!draft.repeatCount || draft.repeatCount <= 0)) {
    message.warning('请填写重复次数。')
    return null
  }

  if (draft.reminderType === 'custom' && (draft.reminderCustomHours ?? 0) === 0 && (draft.reminderCustomMinutes ?? 0) === 0) {
    message.warning('自定义提醒至少填写小时或分钟。')
    return null
  }

  return {
    title: draft.title.trim(),
    tag: draft.tag,
    date: draft.date,
    isAllDay: draft.isAllDay,
    startTime: draft.isAllDay ? '' : draft.startTime ?? '',
    endTime: draft.isAllDay ? '' : draft.endTime ?? '',
    repeatType: draft.repeatType,
    repeatEndType: draft.repeatType === 'none' ? 'never' : draft.repeatEndType,
    repeatEndDate: draft.repeatType !== 'none' && draft.repeatEndType === 'date' ? draft.repeatEndDate : '',
    repeatCount: draft.repeatType !== 'none' && draft.repeatEndType === 'count' ? draft.repeatCount : 0,
    reminderEnabled: draft.reminderEnabled,
    reminderType: draft.reminderType,
    reminderCustomHours: draft.reminderType === 'custom' ? draft.reminderCustomHours ?? 0 : 0,
    reminderCustomMinutes: draft.reminderType === 'custom' ? draft.reminderCustomMinutes ?? 0 : 0,
    note: draft.note.trim(),
  }
}

function buildMonthDays(month: Date, source: CalendarEventOccurrence[]): MonthDay[] {
  const start = startOfCalendarGrid(month)
  const occurrenceMap = new Map<string, CalendarEventOccurrence[]>()

  source.forEach((item) => {
    occurrenceMap.set(item.occurrenceDate, [...(occurrenceMap.get(item.occurrenceDate) ?? []), item])
  })

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const dateText = formatDateOnly(date)

    return {
      date: dateText,
      inCurrentMonth: date.getMonth() === month.getMonth(),
      occurrences: sortOccurrences(occurrenceMap.get(dateText) ?? []),
    }
  })
}

function createEmptyDraft(date: string) {
  return {
    title: '',
    tag: '日程',
    date,
    isAllDay: true,
    startTime: null as string | null,
    endTime: null as string | null,
    repeatType: 'none' as CalendarRepeatType,
    repeatEndType: 'never' as CalendarRepeatEndType,
    repeatEndDate: '',
    repeatCount: 0,
    reminderEnabled: true,
    reminderType: 'at_start' as CalendarReminderType,
    reminderCustomHours: 0,
    reminderCustomMinutes: 0,
    note: '',
  }
}

function createDraftFromItem(item: CalendarEventOccurrence) {
  return {
    title: item.title,
    tag: item.tag || '日程',
    date: item.date,
    isAllDay: item.isAllDay,
    startTime: item.startTime || null,
    endTime: item.endTime || null,
    repeatType: item.repeatType,
    repeatEndType: item.repeatEndType,
    repeatEndDate: item.repeatEndDate,
    repeatCount: item.repeatCount,
    reminderEnabled: item.reminderEnabled,
    reminderType: item.reminderType,
    reminderCustomHours: item.reminderCustomHours,
    reminderCustomMinutes: item.reminderCustomMinutes,
    note: item.note,
  }
}

function sortOccurrences(items: CalendarEventOccurrence[]) {
  return [...items].sort((a, b) => {
    if (a.isAllDay !== b.isAllDay) {
      return a.isAllDay ? -1 : 1
    }

    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1
    }

    return (a.startTime || '99:99').localeCompare(b.startTime || '99:99') || a.createdAt.localeCompare(b.createdAt)
  })
}

function repeatLabel(type: CalendarRepeatType) {
  return {
    none: '',
    daily: '每天',
    weekly: '每周',
    monthly: '每月',
  }[type]
}

function formatTimeRange(item: CalendarEventOccurrence) {
  if (item.isAllDay) {
    return '全天'
  }

  if (item.endTime) {
    return `${item.startTime} - ${item.endTime}`
  }

  return item.startTime
}

function formatMonthDay(date: string) {
  const parsed = parseDateOnly(date)

  return `${parsed.getMonth() + 1}月${parsed.getDate()}日`
}

function formatSelectedDate(date: string) {
  const parsed = parseDateOnly(date)
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][parsed.getDay()]

  return `${parsed.getMonth() + 1}月${parsed.getDate()}日 ${weekday}`
}

function summarizeNote(note: string) {
  return note.length > 42 ? `${note.slice(0, 42)}...` : note
}

function startOfCalendarGrid(month: Date) {
  const start = startOfMonth(month)
  const day = start.getDay()
  const offset = day === 0 ? 6 : day - 1

  start.setDate(start.getDate() - offset)
  return start
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function getDaysInMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.split('-').map(Number)

  return new Date(year, month - 1, day)
}

function formatDateOnly(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatTimeOnly(date: Date) {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${hours}:${minutes}`
}
</script>

<style scoped>
.calendar-page {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
}

.calendar-toolbar,
.calendar-grid-shell,
.day-panel {
  border: 1px solid var(--upan-panel-border);
  border-radius: 8px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.calendar-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 12px;
}

.month-controls,
.month-actions,
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.month-controls h2 {
  margin: 0;
  min-width: 128px;
  color: var(--upan-strong-text);
  font-size: 20px;
  font-weight: 700;
}

.toolbar-actions {
  justify-content: flex-end;
  flex: 1;
}

.search-input {
  max-width: 320px;
}

.calendar-grid-shell {
  flex: 1;
  min-height: 0;
  padding: 8px;
}

.weekday-grid,
.month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.weekday-grid {
  gap: 6px;
  padding: 0 0 8px;
  color: var(--upan-muted-text);
  font-size: 12px;
  text-align: center;
}

.month-grid {
  gap: 6px;
  height: calc(100% - 26px);
  grid-template-rows: repeat(6, minmax(0, 1fr));
}

.day-cell {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding: 7px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 8px;
  color: var(--upan-page-text);
  background: var(--upan-surface-bg);
  text-align: left;
  cursor: pointer;
}

.day-cell:not(.day-cell--today):not(.day-cell--selected):hover {
  background: var(--upan-surface-bg-hover);
}

.day-cell--muted {
  color: var(--upan-soft-text);
  background: color-mix(in srgb, var(--upan-surface-bg) 70%, transparent);
}

.day-cell--today {
  --calendar-today-bg: var(--upan-chip-active-bg);
  --calendar-today-text: var(--upan-chip-active-text);
  border-color: color-mix(in srgb, var(--upan-state-info) 55%, var(--upan-surface-border));
  color: var(--calendar-today-text);
  background: var(--calendar-today-bg);
}

.day-cell--selected {
  background: color-mix(in srgb, var(--upan-state-info) 10%, var(--upan-surface-bg));
}

.day-cell--today.day-cell--selected {
  background: var(--calendar-today-bg);
}

.day-cell--hit {
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--upan-state-warning) 34%, transparent);
}

.day-number {
  width: fit-content;
  min-width: 24px;
  height: 22px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  line-height: 22px;
  text-align: center;
}

.day-cell--today .day-number {
  color: var(--calendar-today-text);
  align-self: flex-start;
  width: fit-content;
  min-width: 24px;
  height: 22px;
  border-radius: 0;
  background: transparent;
  line-height: 22px;
}

.day-events {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.event-chip {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 3px 6px;
  border-radius: 5px;
  color: var(--upan-page-text);
  background: color-mix(in srgb, var(--upan-state-warning) 14%, transparent);
  font-size: 12px;
}

.event-chip--completed {
  color: var(--upan-page-text);
  background: color-mix(in srgb, var(--upan-state-success) 14%, transparent);
}

.day-cell--today .event-chip {
  color: var(--calendar-today-text);
  background: color-mix(in srgb, var(--calendar-today-text) 14%, transparent);
}

.event-time,
.repeat-mark {
  flex-shrink: 0;
  color: inherit;
}

.event-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-chip--completed {
  opacity: 0.48;
  text-decoration: line-through;
}

.more-count {
  color: var(--upan-muted-text);
  font-size: 12px;
}

.day-cell--today .more-count {
  color: color-mix(in srgb, var(--calendar-today-text) 72%, transparent);
}

.day-panel {
  flex: 0 0 228px;
  min-height: 0;
  padding: 12px;
  overflow: auto;
}

.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.panel-heading h3 {
  margin: 0;
  color: var(--upan-strong-text);
  font-size: 16px;
}

.panel-heading span,
.schedule-main p,
.schedule-date {
  color: var(--upan-muted-text);
}

.schedule-groups,
.schedule-group,
.schedule-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.schedule-group h4 {
  margin: 4px 0 0;
  color: var(--upan-muted-text);
  font-size: 13px;
  font-weight: 600;
}

.schedule-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 8px;
  background: var(--upan-surface-bg);
  cursor: pointer;
}

.schedule-item:hover {
  background: var(--upan-surface-bg-hover);
}

.schedule-main {
  min-width: 0;
}

.schedule-main strong {
  display: block;
  overflow: hidden;
  color: var(--upan-strong-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.schedule-main p {
  margin: 2px 0 0;
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.schedule-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.schedule-date {
  display: block;
  margin-bottom: 2px;
  font-size: 12px;
}

.schedule-item--completed {
  border-color: color-mix(in srgb, var(--upan-state-success) 34%, var(--upan-surface-border));
  background: color-mix(in srgb, var(--upan-state-success) 8%, var(--upan-surface-bg));
}

.schedule-item--pending {
  border-color: color-mix(in srgb, var(--upan-state-warning) 34%, var(--upan-surface-border));
  background: color-mix(in srgb, var(--upan-state-warning) 8%, var(--upan-surface-bg));
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.form-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.form-row--switch {
  margin-bottom: 18px;
}

.form-row--inside {
  min-height: 60px;
  margin-bottom: 0;
  padding-top: 24px;
}

.modal-actions {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.modal-actions > div {
  display: flex;
  gap: 10px;
}

:global(.calendar-modal) {
  width: min(720px, calc(100vw - 32px));
}

@media (max-width: 900px) {
  .calendar-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .month-controls,
  .toolbar-actions {
    justify-content: space-between;
  }

  .search-input {
    max-width: none;
  }

  .day-cell {
    padding: 7px;
  }

  .event-chip {
    padding-inline: 5px;
  }

  .repeat-mark {
    display: none;
  }

  .schedule-item {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .schedule-meta {
    grid-column: 2;
    justify-content: flex-start;
  }
}

@media (max-width: 640px) {
  .month-controls,
  .month-actions,
  .toolbar-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .month-controls h2 {
    min-width: 0;
  }

  .weekday-grid,
  .month-grid {
    gap: 4px;
  }

  .day-cell {
    padding: 5px;
  }

  .event-time,
  .event-title {
    font-size: 11px;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
