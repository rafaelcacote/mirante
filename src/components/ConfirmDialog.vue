<script setup>
import { AlertTriangle, X } from 'lucide-vue-next'
import Dialog from 'primevue/dialog'

import Button from '@/components/ui/Button.vue'

const visible = defineModel('visible', { type: Boolean, default: false })

defineProps({
  title: {
    type: String,
    default: 'Confirmar',
  },
  message: {
    type: String,
    default: '',
  },
  confirmLabel: {
    type: String,
    default: 'Confirmar',
  },
  cancelLabel: {
    type: String,
    default: 'Cancelar',
  },
  /** Apenas um botão (ex.: avisos de erro); não emite confirm com ação destrutiva. */
  alertOnly: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['confirm'])

/** Pass-through for Dialog: força aparência clara por cima do tema Aura (evita header/conteúdo escuros). */
const dialogPt = {
  mask: {
    class:
      '!fixed !inset-0 flex items-center justify-center p-4 !bg-slate-900/55 !backdrop-blur-[3px]',
  },
  root: {
    class:
      '!flex !flex-col !max-h-[90vh] !w-[min(92vw,420px)] !overflow-hidden !rounded-2xl !border !border-gray-200/90 !bg-white !text-gray-900 !shadow-2xl !ring-1 !ring-black/5',
  },
  content: {
    class: '!m-0 !border-0 !bg-white !p-0 !text-gray-900',
  },
  footer: {
    class:
      '!m-0 !flex !justify-end !gap-3 !border-0 !border-t !border-gray-100 !bg-slate-50/90 !px-5 !py-4',
  },
}

function onConfirm() {
  emit('confirm')
  visible.value = false
}

function onCancel() {
  visible.value = false
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :show-header="false"
    :closable="false"
    :draggable="false"
    :block-scroll="true"
    class="confirm-dialog-mirante"
    :pt="dialogPt"
  >
    <div class="bg-white">
      <div
        class="flex items-start justify-between gap-3 bg-gradient-to-r from-[#0F3460] to-[#2E8BC0] px-5 py-4 text-white"
      >
        <div class="min-w-0 flex-1 pr-1">
          <h2 class="text-lg font-bold leading-tight tracking-tight">
            {{ title }}
          </h2>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-lg p-2 text-white/90 transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          aria-label="Fechar"
          @click="onCancel"
        >
          <X class="h-5 w-5" stroke-width="2" />
        </button>
      </div>

      <div class="px-5 py-5">
        <div class="flex gap-3 rounded-xl border border-amber-100 bg-amber-50/80 px-4 py-3">
          <AlertTriangle class="mt-0.5 h-5 w-5 shrink-0 text-amber-600" stroke-width="2" />
          <p class="whitespace-pre-line text-sm leading-relaxed text-gray-700">
            {{ message }}
          </p>
        </div>
      </div>
    </div>

    <template #footer>
      <Button
        v-if="!alertOnly"
        type="button"
        variant="outline"
        class="min-w-[6.5rem] border-gray-300 text-gray-700"
        @click="onCancel"
      >
        {{ cancelLabel }}
      </Button>
      <Button
        type="button"
        :class="[
          'bg-[#0F3460] text-white hover:bg-[#0D2A47]',
          alertOnly ? 'min-w-[8rem] w-full sm:w-auto' : 'min-w-[6.5rem]',
        ]"
        @click="alertOnly ? onCancel() : onConfirm()"
      >
        {{ confirmLabel }}
      </Button>
    </template>
  </Dialog>
</template>
