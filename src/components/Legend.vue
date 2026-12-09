<template>
  <aside v-if="branches.length" class="legend" :aria-label="title">
    <div class="legend__head">
      <span class="legend__title">{{ title }}</span>
      <span class="legend__count">{{ count }}</span>
    </div>
    <ul class="legend__list">
      <li
        v-for="(branch, index) in branches"
        :key="`${branch.heading ? 'star' : 'item'}:${branch.name}:${index}`"
        class="legend__item"
        :class="{ 'legend__item--heading': branch.heading }"
        :style="{ '--branch-hue': branch.hue }"
      >
        <span v-if="!branch.heading" class="legend__dot" aria-hidden="true" />
        <span class="legend__name">{{ branch.name }}</span>
      </li>
    </ul>
  </aside>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  branches: { type: Array, default: () => [] },
  title: { type: String, default: 'Ramas' },
})

const count = computed(
  () => props.branches.filter((branch) => !branch.heading).length,
)
</script>

<style scoped>
.legend {
  position: fixed;
  right: clamp(20px, 3.2vw, 56px);
  bottom: clamp(20px, 3.8vh, 52px);
  z-index: 20;
  min-width: 152px;
  max-width: 252px;
  pointer-events: none;
  user-select: none;
}

.legend__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 9px;
}

.legend__title {
  color: #8f98c8;
  font-size: 10.5px;
  font-weight: 300;
  letter-spacing: 0.13em;
}

.legend__count {
  color: #646c99;
  font-size: 10.5px;
  font-weight: 300;
  font-variant-numeric: tabular-nums;
}

.legend__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: min(52vh, 470px);
  margin: 0;
  padding: 0;
  overflow: hidden;
  list-style: none;
  -webkit-mask-image: linear-gradient(to bottom, #000 82%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 82%, transparent 100%);
}

.legend__item {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  color: #b6bede;
  font-size: 12px;
  font-weight: 300;
  letter-spacing: 0.008em;
}

.legend__item--heading {
  margin-top: 4px;
  color: hsl(var(--branch-hue) 90% 78%);
  font-size: 9.5px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  opacity: 0.8;
}

.legend__item--heading:first-child {
  margin-top: 0;
}

.legend__dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: hsl(var(--branch-hue) 90% 63%);
  box-shadow:
    0 0 7px hsl(var(--branch-hue) 90% 63% / 0.85),
    0 0 15px hsl(var(--branch-hue) 90% 58% / 0.45);
}

.legend__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 1000px), (max-height: 560px) {
  .legend {
    display: none;
  }
}
</style>
