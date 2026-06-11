<script setup>
import { computed, nextTick, ref, watch } from 'vue'

import {
  NACIONALIDADE_BRASILEIRO,
  NACIONALIDADE_ESTRANGEIRO,
  documentoLabel,
  formatCpfDisplay,
  isClienteBrasileiro,
  normalizePassaporteValue,
  onlyCpfDigits,
} from '@/utils/clienteDocumento.js'

const nacionalidade = defineModel('nacionalidade', {
  type: String,
  default: NACIONALIDADE_BRASILEIRO,
})

const documento = defineModel('documento', {
  type: String,
  default: '',
})

const props = defineProps({
  required: {
    type: Boolean,
    default: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const label = computed(() => documentoLabel(nacionalidade.value))
const isBrasileiro = computed(() => isClienteBrasileiro(nacionalidade.value))

const inputValue = computed(() => {
  if (isBrasileiro.value) return formatCpfDisplay(documento.value)
  return normalizePassaporteValue(documento.value)
})

const placeholder = computed(() =>
  isBrasileiro.value ? '000.000.000-00' : 'Número do passaporte'
)

const documentoInputRef = ref(null)
let skipDocumentoClearOnce = false

async function focusDocumentoInput() {
  await nextTick()
  documentoInputRef.value?.focus()
}

function onDocumentoInput(event) {
  const raw = String(event.target.value || '')

  if (/[A-Za-z]/.test(raw)) {
    if (isBrasileiro.value) {
      skipDocumentoClearOnce = true
      nacionalidade.value = NACIONALIDADE_ESTRANGEIRO
    }
    const normalized = normalizePassaporteValue(raw)
    documento.value = normalized
    event.target.value = normalized
    return
  }

  if (isBrasileiro.value) {
    documento.value = onlyCpfDigits(raw)
    event.target.value = formatCpfDisplay(documento.value)
    return
  }

  const normalized = normalizePassaporteValue(raw)
  documento.value = normalized
  event.target.value = normalized
}

function onDocumentoKeypress(event) {
  if (!isBrasileiro.value) return
  const key = event.key
  const allowed =
    /[0-9]/.test(key) ||
    ['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key) ||
    (event.ctrlKey && ['a', 'c', 'v', 'x'].includes(key.toLowerCase()))
  if (!allowed) event.preventDefault()
}

watch(nacionalidade, async (newVal, oldVal) => {
  if (newVal === oldVal) return
  // Troca automática ao digitar letra no modo brasileiro — mantém o que foi digitado.
  if (skipDocumentoClearOnce) {
    skipDocumentoClearOnce = false
    return
  }
  documento.value = ''
  if (!props.disabled) await focusDocumentoInput()
})
</script>

<template>
  <div class="space-y-4">
    <fieldset class="space-y-2">
      <legend class="block text-sm font-semibold text-gray-700">Nacionalidade</legend>
      <div class="flex flex-wrap gap-4">
        <label class="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700">
          <input
            v-model="nacionalidade"
            type="radio"
            class="h-4 w-4 border-gray-300 text-[#0F3460] focus:ring-[#0F3460]"
            :value="NACIONALIDADE_BRASILEIRO"
            :disabled="disabled"
          />
          Brasileiro
        </label>
        <label class="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700">
          <input
            v-model="nacionalidade"
            type="radio"
            class="h-4 w-4 border-gray-300 text-[#0F3460] focus:ring-[#0F3460]"
            :value="NACIONALIDADE_ESTRANGEIRO"
            :disabled="disabled"
          />
          Estrangeiro
        </label>
      </div>
    </fieldset>

    <div>
      <label class="mb-2 block text-sm font-semibold text-gray-700">
        {{ label }}
        <span v-if="required" class="text-red-500">*</span>
      </label>
      <input
        ref="documentoInputRef"
        :value="inputValue"
        :type="isBrasileiro ? 'text' : 'text'"
        :inputmode="isBrasileiro ? 'numeric' : 'text'"
        :autocomplete="isBrasileiro ? 'off' : 'off'"
        :placeholder="placeholder"
        :required="required"
        :maxlength="isBrasileiro ? 14 : 32"
        :disabled="disabled"
        class="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50 disabled:text-gray-500"
        @input="onDocumentoInput"
        @keypress="onDocumentoKeypress"
      />
      <p v-if="!isBrasileiro" class="mt-1 text-xs text-gray-500">
        Informe o número do passaporte conforme aparece no documento.
      </p>
    </div>
  </div>
</template>
