<script setup>
import { computed, ref, useId } from 'vue'
import OverlayPanel from 'primevue/overlaypanel'

const props = defineProps({
  userName: {
    type: String,
    default: '',
  },
  userEmail: {
    type: String,
    default: '',
  },
  avatarUrl: {
    type: String,
    default: null,
  },
})

const emit = defineEmits(['profile', 'my-tickets', 'minhas-compras', 'change-password', 'logout'])

const panelRef = ref(null)
const isOpen = ref(false)
const panelId = useId()

const displayName = computed(() => {
  const n = String(props.userName || '').trim()
  return n || 'Usuário'
})

const displayEmail = computed(() => String(props.userEmail || '').trim())

const initials = computed(() => {
  const n = displayName.value
  const parts = n.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    const a = parts[0][0] || ''
    const b = parts[parts.length - 1][0] || ''
    const s = (a + b).toUpperCase()
    return s || '?'
  }
  const two = n.slice(0, 2).toUpperCase()
  return two || '?'
})

const overlayPt = {
  root: {
    id: panelId,
    class:
      'user-menu-overlay mt-2 w-[min(calc(100vw-2rem),17.5rem)] overflow-hidden rounded-xl border border-[#0F3460]/12 !bg-white p-0 text-[#0F3460] shadow-xl shadow-[#0F3460]/10 ring-1 ring-[#0F3460]/5',
  },
  content: {
    class: '!bg-transparent !p-0 text-[#0F3460]',
  },
}

function onShow() {
  isOpen.value = true
}

function onHide() {
  isOpen.value = false
}

function togglePanel(event) {
  panelRef.value?.toggle(event)
}

function pickItem(action) {
  panelRef.value?.hide()
  emit(action)
}
</script>

<template>
  <div class="inline-flex">
    <button
      type="button"
      class="group flex cursor-pointer items-center gap-2.5 rounded-[11px] border border-white/45 bg-white/95 px-2 py-1.5 text-left text-[#0F3460] shadow-md outline-none transition-[background-color,box-shadow,border-color] duration-200 hover:border-white/60 hover:bg-white hover:shadow-lg focus-visible:ring-2 focus-visible:ring-[#D4AF37] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F3460] sm:pr-2.5"
      :aria-expanded="isOpen"
      aria-haspopup="dialog"
      :aria-controls="panelId"
      @click="togglePanel"
    >
      <span
        class="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0F3460] text-[13px] font-semibold tracking-tight text-white"
      >
        <img
          v-if="avatarUrl"
          :src="avatarUrl"
          :alt="displayName"
          class="h-full w-full object-cover"
        />
        <template v-else>{{ initials }}</template>
      </span>

      <span class="max-w-[140px] truncate text-sm font-semibold leading-none">
        {{ displayName }}
      </span>

      <i
        class="pi pi-chevron-down shrink-0 text-[11px] text-[#0F3460]/55 transition-transform duration-200 ease-out group-hover:text-[#0F3460]/75"
        :class="{ 'rotate-180': isOpen }"
        aria-hidden="true"
      />
    </button>

    <OverlayPanel
      ref="panelRef"
      :dismissable="true"
      :close-on-escape="true"
      :append-to="'body'"
      :pt="overlayPt"
      @show="onShow"
      @hide="onHide"
    >
      <div class="user-menu-panel px-4 pb-1 pt-4">
        <p class="truncate text-[15px] font-semibold text-[#0F3460]">
          {{ displayName }}
        </p>
        <p
          v-if="displayEmail"
          class="mt-1 truncate text-xs font-medium text-[#2E8BC0]/90"
        >
          {{ displayEmail }}
        </p>
      </div>

      <div class="mx-4 h-px bg-[#0F3460]/10" role="separator" />

      <nav class="user-menu-panel px-2 py-2" aria-label="Conta">
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-lg border border-transparent bg-transparent px-2.5 py-2.5 text-left text-sm font-medium text-[#0F3460] transition-colors duration-150 hover:border-[#D4AF37]/35 hover:bg-[#0F3460]/[0.06] hover:text-[#2E8BC0]"
          @click="pickItem('profile')"
        >
          <i class="pi pi-user text-base text-[#2E8BC0]" aria-hidden="true" />
          Perfil
        </button>
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-lg border border-transparent bg-transparent px-2.5 py-2.5 text-left text-sm font-medium text-[#0F3460] transition-colors duration-150 hover:border-[#D4AF37]/35 hover:bg-[#0F3460]/[0.06] hover:text-[#2E8BC0]"
          @click="pickItem('my-tickets')"
        >
          <i class="pi pi-ticket text-base text-[#2E8BC0]" aria-hidden="true" />
          Meus Ingressos
        </button>
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-lg border border-transparent bg-transparent px-2.5 py-2.5 text-left text-sm font-medium text-[#0F3460] transition-colors duration-150 hover:border-[#D4AF37]/35 hover:bg-[#0F3460]/[0.06] hover:text-[#2E8BC0]"
          @click="pickItem('minhas-compras')"
        >
          <i class="pi pi-receipt text-base text-[#2E8BC0]" aria-hidden="true" />
          Minhas Compras
        </button>
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-lg border border-transparent bg-transparent px-2.5 py-2.5 text-left text-sm font-medium text-[#0F3460] transition-colors duration-150 hover:border-[#D4AF37]/35 hover:bg-[#0F3460]/[0.06] hover:text-[#2E8BC0]"
          @click="pickItem('change-password')"
        >
          <i class="pi pi-lock text-base text-[#2E8BC0]" aria-hidden="true" />
          Alterar senha
        </button>
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-lg border border-transparent bg-transparent px-2.5 py-2.5 text-left text-sm font-medium text-[#b42318] transition-colors duration-150 hover:border-red-200 hover:bg-red-50/90 hover:text-[#991b1b]"
          @click="pickItem('logout')"
        >
          <i class="pi pi-sign-out text-base text-[#e11d48]" aria-hidden="true" />
          Sair
        </button>
      </nav>
    </OverlayPanel>
  </div>
</template>

<style>
/* PrimeVue Popover injeta fundo/cor por token; no portal isso pode ficar escuro — alinhar ao tema do site */
.user-menu-overlay.p-popover {
  background: #ffffff !important;
  color: #0f3460 !important;
  border-color: rgba(15, 52, 96, 0.14) !important;
}

.user-menu-overlay .p-popover-content {
  background: transparent !important;
  color: inherit !important;
}

.user-menu-overlay {
  transform-origin: top right;
}

.user-menu-overlay.p-anchored-overlay-enter-active,
.user-menu-overlay.p-anchored-overlay-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
}

.user-menu-overlay.p-anchored-overlay-enter-from,
.user-menu-overlay.p-anchored-overlay-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
</style>
