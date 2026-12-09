<template>
  <aside class="hud" aria-live="polite">
    <div class="hud__head">
      <span class="hud__dot" :class="`is-${tone}`" aria-hidden="true" />
      <h1 class="hud__repo">{{ repo }}</h1>
    </div>
    <p class="hud__meta">{{ meta }}</p>
    <p class="hud__status" :class="`is-${tone}`">{{ message }}</p>
    <p v-if="detail" class="hud__detail">{{ detail }}</p>
    <p class="hud__hint">{{ hint }}</p>
  </aside>
</template>

<script setup>
defineProps({
  repo: { type: String, required: true },
  meta: { type: String, default: '' },
  message: { type: String, default: '' },
  detail: { type: String, default: '' },
  hint: { type: String, default: 'Clic en una burbuja para abrirla.' },
  tone: { type: String, default: 'ready' },
})
</script>

<style scoped>
.hud {
  position: fixed;
  left: clamp(20px, 3.2vw, 56px);
  bottom: clamp(20px, 3.8vh, 52px);
  z-index: 20;
  width: min(620px, calc(100vw - 40px));
  pointer-events: none;
  user-select: none;
}

.hud__head {
  display: flex;
  align-items: center;
  gap: 13px;
}

.hud__dot {
  position: relative;
  flex: none;
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: #5af2d0;
  box-shadow:
    0 0 10px rgba(90, 242, 208, 0.95),
    0 0 26px rgba(90, 242, 208, 0.55),
    0 0 46px rgba(90, 242, 208, 0.28);
}

.hud__dot::after {
  content: '';
  position: absolute;
  inset: -6px;
  border: 1px solid rgba(90, 242, 208, 0.22);
  border-radius: 999px;
}

.hud__dot.is-loading {
  animation: hud-pulse 2.6s ease-in-out infinite;
}

.hud__dot.is-warning,
.hud__dot.is-error {
  background: #ff9f8f;
  box-shadow:
    0 0 10px rgba(255, 159, 143, 0.9),
    0 0 28px rgba(255, 126, 118, 0.42);
}

.hud__dot.is-warning::after,
.hud__dot.is-error::after {
  border-color: rgba(255, 159, 143, 0.24);
}

.hud__repo {
  margin: 0;
  color: #e8ecff;
  font-size: clamp(20px, 2.4vw, 38px);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.035em;
  overflow-wrap: anywhere;
}

.hud__meta {
  margin: 7px 0 0 22px;
  color: #a6afd9;
  font-size: clamp(12px, 1vw, 15px);
  font-weight: 300;
  line-height: 1.45;
  letter-spacing: 0.012em;
}

.hud__status {
  margin: 12px 0 0;
  color: #e8ecff;
  font-size: clamp(12px, 1vw, 15px);
  font-weight: 300;
  line-height: 1.5;
  letter-spacing: 0.01em;
}

.hud__status.is-cache {
  color: #aeb7df;
}

.hud__status.is-warning {
  color: #ffc4b7;
}

.hud__status.is-error {
  color: #ffb1a5;
}

.hud__detail {
  max-width: 560px;
  margin: 4px 0 0;
  color: #8f98c8;
  font-size: clamp(11px, 0.92vw, 13.5px);
  font-weight: 300;
  line-height: 1.55;
  letter-spacing: 0.01em;
}

.hud__hint {
  margin: 12px 0 0;
  color: #7f88b8;
  font-size: clamp(11px, 0.9vw, 13px);
  font-weight: 300;
  line-height: 1.45;
  letter-spacing: 0.015em;
}

@keyframes hud-pulse {
  0%,
  100% {
    opacity: 0.75;
    transform: scale(0.92);
  }
  50% {
    opacity: 1;
    transform: scale(1.08);
  }
}

@media (max-width: 640px), (max-height: 560px) {
  .hud {
    left: 18px;
    bottom: 18px;
    width: calc(100vw - 36px);
  }

  .hud__meta {
    margin-left: 0;
  }

  .hud__detail,
  .hud__hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hud__dot.is-loading {
    animation-duration: 5s;
  }
}
</style>
