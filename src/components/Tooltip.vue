<template>
  <Transition name="tip">
    <div
      v-if="commit"
      class="tooltip"
      role="tooltip"
      :style="{ left: `${x}px`, top: `${y}px`, '--tooltip-hue': commit.hue }"
    >
      <p class="tooltip__message">{{ message }}</p>
      <p class="tooltip__meta">
        <span class="tooltip__author">{{ commit.author }}</span>
        <span class="tooltip__dot" aria-hidden="true" />
        <time v-if="formattedDate" class="tooltip__date" :datetime="commit.date">{{ formattedDate }}</time>
      </p>
    </div>
  </Transition>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  commit: { type: Object, default: null },
  x: { type: Number, default: 0 },
  y: { type: Number, default: 0 },
})

const dateFormatter = new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const message = computed(() => {
  const raw = String(props.commit?.message ?? '').split('\n')[0].trim()
  if (!raw) return '(sin mensaje)'
  return raw.length > 90 ? `${raw.slice(0, 89).trimEnd()}…` : raw
})

const formattedDate = computed(() => {
  const date = props.commit?.date ? new Date(props.commit.date) : null
  if (!date || Number.isNaN(date.getTime())) return ''
  return dateFormatter.format(date)
})
</script>

<style scoped>
.tooltip {
  position: fixed;
  z-index: 40;
  width: max-content;
  max-width: min(336px, calc(100vw - 32px));
  padding: 11px 14px 10px;
  border: 1px solid rgba(160, 170, 255, 0.25);
  border-radius: 12px;
  background: rgba(10, 12, 30, 0.82);
  box-shadow:
    0 18px 48px rgba(0, 0, 0, 0.42),
    0 0 24px hsla(var(--tooltip-hue, 168), 90%, 60%, 0.08);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  pointer-events: none;
  color: #e8ecff;
}

.tooltip::before {
  content: '';
  position: absolute;
  top: 11px;
  bottom: 11px;
  left: -1px;
  width: 1px;
  background: linear-gradient(
    to bottom,
    transparent,
    hsla(var(--tooltip-hue, 168), 90%, 68%, 0.7),
    transparent
  );
}

.tooltip__message {
  margin: 0;
  font-size: 13px;
  font-weight: 300;
  line-height: 1.45;
  letter-spacing: 0.002em;
  overflow-wrap: anywhere;
}

.tooltip__meta {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 7px 0 0;
  color: #8f98c8;
  font-size: 11px;
  font-weight: 300;
  letter-spacing: 0.015em;
}

.tooltip__author {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tooltip__dot {
  width: 2px;
  height: 2px;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.7;
}

.tooltip__date {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.tip-enter-active,
.tip-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}

.tip-enter-from,
.tip-leave-to {
  opacity: 0;
  transform: translateY(4px);
}

@media (prefers-reduced-motion: reduce) {
  .tip-enter-active,
  .tip-leave-active {
    transition: opacity 120ms linear;
  }
}
</style>
