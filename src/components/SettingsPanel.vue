<template>
  <Teleport to="body">
    <Transition name="settings">
      <div
        v-if="open"
        class="settings"
        @click.self="close"
        @keydown="onPanelKeydown"
      >
        <section
          ref="panelRef"
          class="settings__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
        >
          <header class="settings__header">
            <div>
              <p class="settings__eyebrow">Git Bubbles</p>
              <h2 id="settings-title" class="settings__title">Ajustes</h2>
            </div>
            <button class="settings__close" type="button" aria-label="Cerrar ajustes" @click="close">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>

          <form class="settings__form" @submit.prevent="save">
            <div class="settings__body">
              <div v-if="errorMessage" class="settings__alert" role="alert">
                <span class="settings__alert-dot" aria-hidden="true" />
                <p>{{ errorMessage }}</p>
              </div>

              <div class="field">
                <label class="field__label" for="settings-source">Fuente de datos</label>
                <select
                  id="settings-source"
                  ref="sourceInput"
                  v-model="draft.source"
                  class="field__input"
                >
                  <option value="local">Mis proyectos locales</option>
                  <option value="profile">Perfil de GitHub</option>
                  <option value="github">Repositorio de GitHub</option>
                </select>
                <p v-if="draft.source === 'local'" class="field__help">
                  Lee <code>projects.json</code>, generado desde tu carpeta local. Ejecuta
                  <code>npm run snapshot</code> para actualizarlo.
                </p>
                <p v-else-if="draft.source === 'profile'" class="field__help">
                  Lista los repositorios de tu perfil. Con un token se incluyen los privados;
                  sin token GitHub solo devuelve los públicos.
                </p>
                <p v-else class="field__help">
                  Consulta un repositorio concreto de GitHub.
                </p>
              </div>

              <template v-if="draft.source === 'profile'">
                <div class="field">
                  <label class="field__label" for="settings-profile">Usuario de GitHub</label>
                  <input
                    id="settings-profile"
                    ref="profileInput"
                    v-model="draft.profileUser"
                    class="field__input"
                    type="text"
                    name="profileUser"
                    placeholder="usuario"
                    autocomplete="off"
                    spellcheck="false"
                    @blur="validateProfile(true)"
                  />
                  <p v-if="profileError" class="field__error">{{ profileError }}</p>
                  <p v-else class="field__help">
                    Se excluyen forks, archivados y el repositorio especial usuario/usuario.
                  </p>
                </div>
              </template>

              <template v-if="draft.source === 'github'">
                <div class="field">
                  <label class="field__label" for="settings-repo">Repositorio</label>
                  <input
                    id="settings-repo"
                    ref="repoInput"
                    v-model="draft.repo"
                    class="field__input"
                    type="text"
                    name="repo"
                    placeholder="usuario/proyecto"
                    autocomplete="off"
                    spellcheck="false"
                    @blur="validateRepo(true)"
                  />
                  <p v-if="repoError" class="field__error">{{ repoError }}</p>
                  <p v-else class="field__help">También acepta la URL completa de GitHub.</p>
                </div>
              </template>

              <div
                v-if="draft.source !== 'local' || draft.customRepos.length || draft.token"
                class="field"
              >
                <label class="field__label" for="settings-token">Token de GitHub</label>
                <div class="field__with-action">
                  <input
                    id="settings-token"
                    v-model="draft.token"
                    class="field__input"
                    :type="showToken ? 'text' : 'password'"
                    name="token"
                    placeholder="Opcional; necesario para repos privados"
                    autocomplete="off"
                    spellcheck="false"
                  />
                  <button
                    class="field__action"
                    type="button"
                    :aria-pressed="showToken"
                    @click="showToken = !showToken"
                  >
                    {{ showToken ? 'Ocultar' : 'Mostrar' }}
                  </button>
                </div>
                <label class="field__check field__check--compact" for="settings-persist-token">
                  <input
                    id="settings-persist-token"
                    v-model="draft.persistToken"
                    type="checkbox"
                  />
                  <span>Guardar el token en este equipo</span>
                </label>
                <p v-if="draft.persistToken" class="field__help">
                  Se guarda solo en este equipo y se envía únicamente a <code>api.github.com</code>.
                  Usa un token con permiso <code>repo</code> para ver repositorios privados; además
                  amplía la cuota a 5.000 peticiones por hora.
                </p>
                <p v-else class="field__help field__help--warning">
                  Sin guardar, el token vive solo en memoria: al cerrar el fondo tendrás que
                  pegarlo de nuevo.
                </p>
                <button
                  v-if="draft.token"
                  class="field__clear"
                  type="button"
                  @click="draft.token = ''"
                >
                  Borrar token
                </button>
              </div>

              <div
                v-if="draft.source === 'local' || draft.source === 'profile'"
                class="field"
              >
                <label class="field__label" for="settings-add-repo">
                  Añadir proyecto de GitHub
                </label>
                <div class="field__with-action">
                  <input
                    id="settings-add-repo"
                    ref="customRepoInput"
                    v-model="customRepoDraft"
                    class="field__input"
                    type="text"
                    placeholder="usuario/proyecto o URL"
                    autocomplete="off"
                    spellcheck="false"
                    @keydown.enter.prevent="addCustomRepo"
                  />
                  <button
                    class="field__action field__action--add"
                    type="button"
                    @click="addCustomRepo"
                  >
                    Añadir
                  </button>
                </div>
                <p v-if="customRepoError" class="field__error">{{ customRepoError }}</p>
                <p v-else-if="customRepoNotice" class="field__help">{{ customRepoNotice }}</p>
                <p v-else class="field__help">
                  Se consulta con la API de GitHub y se añade como una burbuja más al guardar.
                  Acepta repositorios públicos o privados (con token).
                </p>

                <ul v-if="draft.customRepos.length" class="added-repos">
                  <li
                    v-for="repo in draft.customRepos"
                    :key="repo"
                    class="added-repos__item"
                  >
                    <span class="added-repos__name">{{ repo }}</span>
                    <button
                      class="added-repos__remove"
                      type="button"
                      :aria-label="`Quitar ${repo}`"
                      title="Quitar"
                      @click="removeCustomRepo(repo)"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  </li>
                </ul>

                <div v-if="addedErrors.length" class="added-repos__errors">
                  <p
                    v-for="item in addedErrors"
                    :key="item.repo"
                    class="field__error"
                  >
                    <strong>{{ item.repo }}:</strong> {{ item.message }}
                  </p>
                </div>
              </div>

              <div v-if="draft.source === 'profile'" class="field">
                <label class="field__check" for="settings-forks">
                  <input id="settings-forks" v-model="draft.includeForks" type="checkbox" />
                  <span>Incluir forks</span>
                </label>
                <p class="field__help">
                  Los repositorios archivados y el README del perfil se excluyen siempre.
                </p>
              </div>

              <div class="settings__grid">
                <template v-if="draft.source === 'profile'">
                  <div class="field">
                    <label class="field__label" for="settings-max-repos">
                      Máximo de proyectos
                    </label>
                    <div class="field__range">
                      <input
                        id="settings-max-repos"
                        v-model.number="draft.profileMaxRepos"
                        type="range"
                        min="1"
                        max="60"
                        step="1"
                      />
                      <output for="settings-max-repos">{{ draft.profileMaxRepos }}</output>
                    </div>
                  </div>

                  <div class="field">
                    <label class="field__label" for="settings-per-star">
                      Proyectos por estrella
                    </label>
                    <div class="field__range">
                      <input
                        id="settings-per-star"
                        v-model.number="draft.reposPerStar"
                        type="range"
                        min="5"
                        max="30"
                        step="1"
                      />
                      <output for="settings-per-star">{{ draft.reposPerStar }}</output>
                    </div>
                    <p class="field__help">
                      Al superar este número se crea otra estrella.
                    </p>
                  </div>
                </template>

                <div v-else class="field">
                  <label class="field__label" for="settings-branches">{{ branchesLabel }}</label>
                  <div class="field__range">
                    <input
                      id="settings-branches"
                      v-model.number="draft.branchesMax"
                      type="range"
                      min="1"
                      max="12"
                      step="1"
                    />
                    <output for="settings-branches">{{ draft.branchesMax }}</output>
                  </div>
                </div>

                <div class="field">
                  <label class="field__label" for="settings-commits">{{ commitsLabel }}</label>
                  <div class="field__range">
                    <input
                      id="settings-commits"
                      v-model.number="draft.commitsPerBranch"
                      type="range"
                      min="1"
                      max="40"
                      step="1"
                    />
                    <output for="settings-commits">{{ draft.commitsPerBranch }}</output>
                  </div>
                </div>

                <div class="field">
                  <label class="field__label" for="settings-refresh">Refresco</label>
                  <div class="field__input-wrap">
                    <input
                      id="settings-refresh"
                      v-model.number="draft.refreshMinutes"
                      class="field__input"
                      type="number"
                      min="1"
                      max="120"
                      step="1"
                    />
                    <span class="field__suffix">min</span>
                  </div>
                </div>

                <div class="field">
                  <label class="field__label" for="settings-fps">Fotogramas por segundo</label>
                  <select id="settings-fps" v-model.number="draft.fpsLimit" class="field__input">
                    <option :value="60">60 fps</option>
                    <option :value="30">30 fps</option>
                  </select>
                </div>

                <div class="field">
                  <label class="field__label" for="settings-scale">Resolución de render</label>
                  <select id="settings-scale" v-model.number="draft.renderScale" class="field__input">
                    <option :value="1">1× (nativa)</option>
                    <option :value="1.5">1,5×</option>
                    <option :value="2">2× (recomendada)</option>
                    <option :value="2.5">2,5×</option>
                    <option :value="3">3× (máxima)</option>
                  </select>
                  <p class="field__help">
                    Más resolución significa bordes y texto más nítidos, pero consume más GPU.
                  </p>
                  <label class="field__check field__check--compact" for="settings-adaptive">
                    <input
                      id="settings-adaptive"
                      v-model="draft.adaptiveQuality"
                      type="checkbox"
                    />
                    <span>Bajar la calidad sola si va lento</span>
                  </label>
                </div>
              </div>

              <div class="settings__grid">
                <div class="field">
                  <label class="field__label" for="settings-glow">Brillo</label>
                  <div class="field__range">
                    <input
                      id="settings-glow"
                      v-model.number="draft.glow"
                      type="range"
                      min="0.4"
                      max="2"
                      step="0.05"
                    />
                    <output for="settings-glow">{{ draft.glow.toFixed(2) }}</output>
                  </div>
                </div>

                <div class="field">
                  <label class="field__label" for="settings-speed">Velocidad</label>
                  <div class="field__range">
                    <input
                      id="settings-speed"
                      v-model.number="draft.speed"
                      type="range"
                      min="0.25"
                      max="2"
                      step="0.05"
                    />
                    <output for="settings-speed">{{ draft.speed.toFixed(2) }}</output>
                  </div>
                </div>
              </div>

              <div class="settings__section">
                <p class="settings__section-title">Interfaz</p>
                <div class="settings__checks">
                  <label class="field__check" for="settings-show-hud">
                    <input id="settings-show-hud" v-model="draft.showHud" type="checkbox" />
                    <span>HUD con el estado</span>
                  </label>
                  <label class="field__check" for="settings-show-legend">
                    <input
                      id="settings-show-legend"
                      v-model="draft.showLegend"
                      type="checkbox"
                    />
                    <span>Leyenda de proyectos</span>
                  </label>
                  <label class="field__check" for="settings-show-labels">
                    <input
                      id="settings-show-labels"
                      v-model="draft.showLabels"
                      type="checkbox"
                    />
                    <span>Etiquetas sobre las burbujas</span>
                  </label>
                </div>
                <p class="field__help">
                  El engranaje sigue apareciendo al mover el ratón, así que siempre puedes
                  recuperar la interfaz.
                </p>
              </div>

              <p v-if="hasQueryOverrides" class="settings__note">
                La URL incluye parámetros de configuración y tienen prioridad al recargar. Quita esos
                parámetros si quieres que manden los valores guardados.
              </p>
              <p class="settings__note">
                En Lively, estos ajustes también aparecen en Personalizar. Los cambios se aplican al
                guardar.
              </p>
            </div>

            <footer class="settings__footer">
              <button class="settings__reset" type="button" @click="reset">Restablecer</button>
              <div class="settings__actions">
                <button class="settings__cancel" type="button" @click="close">Cancelar</button>
                <button class="settings__save" type="submit">Guardar</button>
              </div>
            </footer>
          </form>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  isValidRepo,
  isValidUser,
  normalizeRepo,
  normalizeUser,
} from '../composables/useSettings'

const props = defineProps({
  open: { type: Boolean, default: false },
  settings: { type: Object, required: true },
  defaults: { type: Object, required: true },
  hasQueryOverrides: { type: Boolean, default: false },
  errorMessage: { type: String, default: '' },
  addedErrors: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'save', 'reset'])

const panelRef = ref(null)
const sourceInput = ref(null)
const repoInput = ref(null)
const profileInput = ref(null)
const customRepoInput = ref(null)
const showToken = ref(false)
const repoError = ref('')
const profileError = ref('')
const customRepoDraft = ref('')
const customRepoError = ref('')
const customRepoNotice = ref('')
const draft = reactive({
  source: props.settings.source,
  repo: props.settings.repo,
  profileUser: props.settings.profileUser,
  token: props.settings.token,
  branchesMax: props.settings.branchesMax,
  commitsPerBranch: props.settings.commitsPerBranch,
  profileMaxRepos: props.settings.profileMaxRepos,
  reposPerStar: props.settings.reposPerStar,
  includeForks: props.settings.includeForks,
  refreshMinutes: props.settings.refreshMinutes,
  fpsLimit: props.settings.fpsLimit,
  renderScale: props.settings.renderScale,
  adaptiveQuality: props.settings.adaptiveQuality,
  glow: props.settings.glow,
  speed: props.settings.speed,
  showHud: props.settings.showHud,
  showLegend: props.settings.showLegend,
  showLabels: props.settings.showLabels,
  persistToken: props.settings.persistToken,
  customRepos: [...(props.settings.customRepos ?? [])],
})

const branchesLabel = computed(() =>
  draft.source === 'local' ? 'Máximo de proyectos' : 'Máximo de ramas',
)
const commitsLabel = computed(() =>
  draft.source === 'github' ? 'Commits por rama' : 'Commits por proyecto',
)

function loadDraft() {
  Object.assign(draft, {
    source: props.settings.source,
    repo: props.settings.repo,
    profileUser: props.settings.profileUser,
    token: props.settings.token,
    branchesMax: props.settings.branchesMax,
    commitsPerBranch: props.settings.commitsPerBranch,
    profileMaxRepos: props.settings.profileMaxRepos,
    reposPerStar: props.settings.reposPerStar,
    includeForks: props.settings.includeForks,
    refreshMinutes: props.settings.refreshMinutes,
    fpsLimit: props.settings.fpsLimit,
    renderScale: props.settings.renderScale,
    adaptiveQuality: props.settings.adaptiveQuality,
    glow: props.settings.glow,
    speed: props.settings.speed,
    showHud: props.settings.showHud,
    showLegend: props.settings.showLegend,
    showLabels: props.settings.showLabels,
    persistToken: props.settings.persistToken,
    customRepos: [...(props.settings.customRepos ?? [])],
  })
  repoError.value = ''
  profileError.value = ''
  customRepoDraft.value = ''
  customRepoError.value = ''
  customRepoNotice.value = ''
  showToken.value = false
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    loadDraft()
    await nextTick()
    if (draft.source === 'local') sourceInput.value?.focus({ preventScroll: true })
    else if (draft.source === 'profile') profileInput.value?.focus({ preventScroll: true })
    else repoInput.value?.focus({ preventScroll: true })
  },
)

function validateRepo(mark = true) {
  const normalized = normalizeRepo(draft.repo)
  const valid = isValidRepo(normalized)
  if (mark) {
    repoError.value = valid ? '' : 'Usa el formato usuario/proyecto.'
    if (valid) draft.repo = normalized
  }
  return valid
}

function validateProfile(mark = true) {
  const normalized = normalizeUser(draft.profileUser)
  const valid = isValidUser(normalized)
  if (mark) {
    profileError.value = valid ? '' : 'Escribe un usuario válido de GitHub.'
    if (valid) draft.profileUser = normalized
  }
  return valid
}

function addCustomRepo() {
  customRepoError.value = ''
  customRepoNotice.value = ''
  const normalized = normalizeRepo(customRepoDraft.value)

  if (!isValidRepo(normalized)) {
    customRepoError.value = 'Usa el formato usuario/proyecto o una URL de GitHub.'
    return
  }
  if (
    draft.customRepos.some(
      (repo) => repo.toLowerCase() === normalized.toLowerCase(),
    )
  ) {
    customRepoError.value = 'Ese repositorio ya está en la lista.'
    return
  }
  if (draft.customRepos.length >= 24) {
    customRepoError.value = 'Puedes añadir como máximo 24 proyectos.'
    return
  }

  draft.customRepos.push(normalized)
  customRepoDraft.value = ''
  customRepoNotice.value = `${normalized} se añadirá al guardar los ajustes.`
  nextTick(() => customRepoInput.value?.focus())
}

function removeCustomRepo(repo) {
  draft.customRepos = draft.customRepos.filter((item) => item !== repo)
  customRepoError.value = ''
  customRepoNotice.value = `${repo} se quitará al guardar los ajustes.`
}

function save() {
  if (draft.source === 'github' && !validateRepo(true)) {
    repoInput.value?.focus()
    return
  }
  if (draft.source === 'profile' && !validateProfile(true)) {
    profileInput.value?.focus()
    return
  }
  emit('save', {
    source: draft.source,
    repo: draft.repo,
    profileUser: draft.profileUser,
    token: draft.token,
    branchesMax: draft.branchesMax,
    commitsPerBranch: draft.commitsPerBranch,
    profileMaxRepos: draft.profileMaxRepos,
    reposPerStar: draft.reposPerStar,
    includeForks: draft.includeForks,
    refreshMinutes: draft.refreshMinutes,
    fpsLimit: draft.fpsLimit,
    renderScale: draft.renderScale,
    adaptiveQuality: draft.adaptiveQuality,
    glow: draft.glow,
    speed: draft.speed,
    showHud: draft.showHud,
    showLegend: draft.showLegend,
    showLabels: draft.showLabels,
    persistToken: draft.persistToken,
    customRepos: [...draft.customRepos],
  })
}

function close() {
  emit('close')
}

function reset() {
  emit('reset')
}

function onGlobalKeydown(event) {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

function onPanelKeydown(event) {
  if (event.key !== 'Tab' || !panelRef.value) return
  const focusable = Array.from(
    panelRef.value.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]',
    ),
  ).filter((element) => element.getClientRects().length > 0)

  if (!focusable.length) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(() => {
  document.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<style scoped>
.settings {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: clamp(12px, 2.4vw, 28px);
  background: rgba(3, 4, 11, 0.42);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
}

.settings__panel {
  display: flex;
  flex-direction: column;
  width: min(410px, 100%);
  max-height: calc(100vh - clamp(24px, 4.8vw, 56px));
  overflow: hidden;
  border: 1px solid rgba(160, 170, 255, 0.19);
  border-radius: 20px;
  background:
    radial-gradient(ellipse at 15% 0%, rgba(58, 68, 138, 0.24), transparent 46%),
    rgba(10, 12, 30, 0.91);
  box-shadow:
    0 40px 100px rgba(0, 0, 0, 0.55),
    inset 0 1px 0 rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
  color: #e8ecff;
}

.settings__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 22px 22px 16px;
  border-bottom: 1px solid rgba(160, 170, 255, 0.1);
}

.settings__eyebrow {
  margin: 0 0 5px;
  color: #7f88b8;
  font-size: 10px;
  font-weight: 300;
  letter-spacing: 0.16em;
}

.settings__title {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.025em;
}

.settings__close {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  margin-top: -3px;
  border: 1px solid rgba(160, 170, 255, 0.14);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.035);
  color: #9ba4d0;
  cursor: pointer;
  transition:
    background 150ms ease,
    color 150ms ease,
    border-color 150ms ease;
}

.settings__close svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.6;
}

.settings__close:hover {
  border-color: rgba(160, 170, 255, 0.28);
  background: rgba(255, 255, 255, 0.07);
  color: #e8ecff;
}

.settings__form {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.settings__body {
  overflow-y: auto;
  padding: 19px 22px 8px;
  scrollbar-color: rgba(160, 170, 255, 0.24) transparent;
  scrollbar-width: thin;
}

.settings__alert {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  margin: 0 0 18px;
  padding: 11px 12px;
  border: 1px solid rgba(255, 151, 134, 0.24);
  border-radius: 11px;
  background: rgba(255, 126, 118, 0.08);
  color: #ffc4b7;
  font-size: 11.5px;
  font-weight: 300;
  line-height: 1.5;
}

.settings__alert p {
  margin: 0;
}

.settings__alert-dot {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 5px;
  border-radius: 999px;
  background: #ff9f8f;
  box-shadow: 0 0 9px rgba(255, 159, 143, 0.8);
}

.field {
  margin-bottom: 16px;
  min-width: 0;
}

.field__label {
  display: block;
  margin-bottom: 7px;
  color: #aab3dd;
  font-size: 11.5px;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.field__input {
  width: 100%;
  height: 38px;
  padding: 0 11px;
  border: 1px solid rgba(160, 170, 255, 0.16);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.035);
  color: #e8ecff;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 300;
  outline: none;
  transition:
    border-color 150ms ease,
    background 150ms ease,
    box-shadow 150ms ease;
}

.field__input:hover {
  border-color: rgba(160, 170, 255, 0.26);
}

.field__input:focus-visible {
  border-color: rgba(90, 242, 208, 0.55);
  background: rgba(90, 242, 208, 0.04);
  box-shadow: 0 0 0 3px rgba(90, 242, 208, 0.12);
}

select.field__input {
  cursor: pointer;
}

.field__with-action {
  position: relative;
}

.field__with-action .field__input {
  padding-right: 72px;
}

.field__action {
  position: absolute;
  top: 1px;
  right: 1px;
  height: 36px;
  padding: 0 11px;
  border: 0;
  border-radius: 0 9px 9px 0;
  background: transparent;
  color: #7f88b8;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 400;
  cursor: pointer;
}

.field__action:hover {
  color: #c9d0ee;
}

.field__action--add {
  color: #5af2d0;
  font-weight: 500;
}

.field__action--add:hover {
  color: #a9ffec;
}

.added-repos {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.added-repos__item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 0 6px 0 10px;
  border: 1px solid rgba(160, 170, 255, 0.12);
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.025);
}

.added-repos__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: #c3cbea;
  font-size: 11.5px;
  font-weight: 300;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.added-repos__remove {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #7f88b8;
  cursor: pointer;
  transition:
    background 150ms ease,
    color 150ms ease;
}

.added-repos__remove svg {
  width: 11px;
  height: 11px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}

.added-repos__remove:hover {
  background: rgba(255, 126, 118, 0.12);
  color: #ffb1a5;
}

.added-repos__errors {
  margin-top: 8px;
}

.field__input-wrap {
  position: relative;
}

.field__input-wrap .field__input {
  padding-right: 42px;
}

.field__suffix {
  position: absolute;
  top: 50%;
  right: 12px;
  color: #7f88b8;
  font-size: 11px;
  font-weight: 300;
  transform: translateY(-50%);
  pointer-events: none;
}

.field__help,
.field__error {
  margin: 6px 1px 0;
  font-size: 10.5px;
  font-weight: 300;
  line-height: 1.45;
}

.field__help {
  color: #737ca9;
}

.field__check {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 24px;
  color: #aab3dd;
  font-size: 11.5px;
  font-weight: 400;
  letter-spacing: 0.02em;
  cursor: pointer;
}

.field__check input {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: #5af2d0;
  cursor: pointer;
}

.field__check--compact {
  margin-top: 9px;
}

.settings__section {
  margin: 4px 0 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(160, 170, 255, 0.1);
}

.settings__section-title {
  margin: 0 0 9px;
  color: #aab3dd;
  font-size: 11.5px;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.settings__checks {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field__clear {
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: #ff9f8f;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 400;
  cursor: pointer;
  transition: color 150ms ease;
}

.field__clear:hover {
  color: #ffd0c6;
}

.field__help--warning {
  color: #e8b48a;
}

.field__error {
  color: #ffb1a5;
}

.settings__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 16px;
}

.field__range {
  display: flex;
  align-items: center;
  gap: 11px;
  height: 38px;
}

.field__range input[type='range'] {
  flex: 1;
  min-width: 0;
  accent-color: #5af2d0;
  cursor: pointer;
}

.field__range output {
  flex: none;
  min-width: 34px;
  color: #c3cbea;
  font-size: 11px;
  font-weight: 300;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.settings__note {
  margin: 0 0 12px;
  color: #6f78a5;
  font-size: 10.5px;
  font-weight: 300;
  line-height: 1.5;
}

.settings__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 15px 22px 18px;
  border-top: 1px solid rgba(160, 170, 255, 0.1);
  background: rgba(7, 9, 23, 0.5);
}

.settings__actions {
  display: flex;
  gap: 8px;
}

.settings__reset,
.settings__cancel,
.settings__save {
  height: 36px;
  padding: 0 15px;
  border-radius: 10px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 400;
  cursor: pointer;
  transition:
    background 150ms ease,
    border-color 150ms ease,
    color 150ms ease,
    transform 150ms ease;
}

.settings__reset {
  padding: 0 2px;
  border: 0;
  background: none;
  color: #8b6890;
}

.settings__reset:hover {
  color: #ffb1a5;
}

.settings__cancel {
  border: 1px solid rgba(160, 170, 255, 0.16);
  background: rgba(255, 255, 255, 0.03);
  color: #aab3dd;
}

.settings__cancel:hover {
  border-color: rgba(160, 170, 255, 0.28);
  background: rgba(255, 255, 255, 0.06);
  color: #e8ecff;
}

.settings__save {
  border: 0;
  background: linear-gradient(135deg, #5af2d0, #72ddff);
  color: #051018;
  font-weight: 600;
  box-shadow: 0 6px 24px rgba(90, 242, 208, 0.2);
}

.settings__save:hover {
  transform: translateY(-1px);
  box-shadow: 0 9px 30px rgba(90, 242, 208, 0.28);
}

.settings__save:active {
  transform: translateY(0);
}

.settings__reset:focus-visible,
.settings__cancel:focus-visible,
.settings__save:focus-visible,
.settings__close:focus-visible,
.field__action:focus-visible,
.added-repos__remove:focus-visible,
.field__clear:focus-visible,
.field__range input:focus-visible {
  outline: 2px solid rgba(90, 242, 208, 0.75);
  outline-offset: 2px;
}

.settings-enter-active,
.settings-leave-active {
  transition: opacity 180ms ease;
}

.settings-enter-active .settings__panel,
.settings-leave-active .settings__panel {
  transition: transform 220ms cubic-bezier(0.2, 0.75, 0.3, 1);
}

.settings-enter-from,
.settings-leave-to {
  opacity: 0;
}

.settings-enter-from .settings__panel,
.settings-leave-to .settings__panel {
  transform: translateY(-8px) scale(0.985);
}

@media (max-width: 560px) {
  .settings {
    padding: 10px;
  }

  .settings__panel {
    max-height: calc(100vh - 20px);
    border-radius: 16px;
  }

  .settings__grid {
    grid-template-columns: 1fr;
  }

  .settings__header,
  .settings__body,
  .settings__footer {
    padding-left: 18px;
    padding-right: 18px;
  }

  .settings__footer {
    flex-wrap: wrap;
  }

  .settings__actions {
    margin-left: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .settings-enter-active .settings__panel,
  .settings-leave-active .settings__panel,
  .settings__save {
    transition: none;
  }
}
</style>
