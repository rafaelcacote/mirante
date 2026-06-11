<script setup>
import { reactive, ref, watch } from 'vue'
import { Eye, EyeOff, Lock, X } from 'lucide-vue-next'
import Dialog from 'primevue/dialog'

import Button from '@/components/ui/Button.vue'
import apidogService from '@/api/services/apidog.js'

const visible = defineModel('visible', { type: Boolean, default: false })

const form = reactive({
  senhaAtual: '',
  senhaNova: '',
  senhaConfirmacao: '',
})

const showSenhaAtual = ref(false)
const showSenhaNova = ref(false)
const showSenhaConfirmacao = ref(false)
const isSaving = ref(false)
const errorMessage = ref('')
const successMessage = ref('')

const dialogPt = {
  mask: {
    class:
      '!fixed !inset-0 flex items-center justify-center p-4 !bg-slate-900/55 !backdrop-blur-[3px]',
  },
  root: {
    class:
      '!flex !flex-col !max-h-[90vh] !w-[min(92vw,440px)] !overflow-hidden !rounded-2xl !border !border-gray-200/90 !bg-white !text-gray-900 !shadow-2xl !ring-1 !ring-black/5',
  },
  content: {
    class: '!m-0 !border-0 !bg-white !p-0 !text-gray-900',
  },
  footer: {
    class:
      '!m-0 !flex !justify-end !gap-3 !border-0 !border-t !border-gray-100 !bg-slate-50/90 !px-5 !py-4',
  },
}

function resetForm() {
  form.senhaAtual = ''
  form.senhaNova = ''
  form.senhaConfirmacao = ''
  showSenhaAtual.value = false
  showSenhaNova.value = false
  showSenhaConfirmacao.value = false
  errorMessage.value = ''
  successMessage.value = ''
  isSaving.value = false
}

watch(visible, (open) => {
  if (!open) resetForm()
})

function close() {
  visible.value = false
}

async function salvar() {
  errorMessage.value = ''
  successMessage.value = ''

  const senhaAtual = String(form.senhaAtual || '').trim()
  const senhaNova = String(form.senhaNova || '').trim()
  const senhaConfirmacao = String(form.senhaConfirmacao || '').trim()

  if (!senhaAtual) {
    errorMessage.value = 'Informe sua senha atual.'
    return
  }
  if (!senhaNova) {
    errorMessage.value = 'Informe a nova senha.'
    return
  }
  if (senhaNova.length < 6) {
    errorMessage.value = 'A nova senha deve ter pelo menos 6 caracteres.'
    return
  }
  if (senhaNova !== senhaConfirmacao) {
    errorMessage.value = 'A confirmação da nova senha não confere.'
    return
  }
  if (senhaAtual === senhaNova) {
    errorMessage.value = 'A nova senha deve ser diferente da senha atual.'
    return
  }

  isSaving.value = true
  try {
    await apidogService.alterarSenhaCliente({ senhaAtual, senhaNova })
    successMessage.value = 'Senha alterada com sucesso.'
    form.senhaAtual = ''
    form.senhaNova = ''
    form.senhaConfirmacao = ''
    setTimeout(() => {
      if (visible.value) close()
    }, 1400)
  } catch (err) {
    errorMessage.value = err?.message || 'Não foi possível alterar a senha agora.'
  } finally {
    isSaving.value = false
  }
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
    class="alterar-senha-dialog-mirante"
    :pt="dialogPt"
  >
    <div class="bg-white">
      <div
        class="flex items-start justify-between gap-3 bg-gradient-to-r from-[#0F3460] to-[#2E8BC0] px-5 py-4 text-white"
      >
        <div class="min-w-0 flex-1 pr-1">
          <h2 class="text-lg font-bold leading-tight tracking-tight">Alterar senha</h2>
          <p class="mt-1 text-xs text-white/85">Informe sua senha atual e defina uma nova senha.</p>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-lg p-2 text-white/90 transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          aria-label="Fechar"
          :disabled="isSaving"
          @click="close"
        >
          <X class="h-5 w-5" stroke-width="2" />
        </button>
      </div>

      <form class="space-y-4 px-5 py-5" @submit.prevent="salvar">
        <div
          v-if="successMessage"
          class="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
        >
          {{ successMessage }}
        </div>
        <div
          v-if="errorMessage"
          class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {{ errorMessage }}
        </div>

        <div>
          <label class="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-700">
            <Lock class="h-4 w-4 text-[#0F3460]" />
            Senha atual
          </label>
          <div class="relative">
            <input
              v-model="form.senhaAtual"
              :type="showSenhaAtual ? 'text' : 'password'"
              autocomplete="current-password"
              required
              :disabled="isSaving || Boolean(successMessage)"
              class="w-full rounded-lg border border-gray-300 px-4 py-3 pr-12 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
            />
            <button
              type="button"
              class="absolute right-3 top-3.5 text-gray-400 transition-colors hover:text-[#0F3460]"
              tabindex="-1"
              @click="showSenhaAtual = !showSenhaAtual"
            >
              <EyeOff v-if="showSenhaAtual" class="h-5 w-5" />
              <Eye v-else class="h-5 w-5" />
            </button>
          </div>
        </div>

        <div>
          <label class="mb-2 block text-sm font-semibold text-gray-700">Nova senha</label>
          <div class="relative">
            <input
              v-model="form.senhaNova"
              :type="showSenhaNova ? 'text' : 'password'"
              autocomplete="new-password"
              required
              minlength="6"
              :disabled="isSaving || Boolean(successMessage)"
              class="w-full rounded-lg border border-gray-300 px-4 py-3 pr-12 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
            />
            <button
              type="button"
              class="absolute right-3 top-3.5 text-gray-400 transition-colors hover:text-[#0F3460]"
              tabindex="-1"
              @click="showSenhaNova = !showSenhaNova"
            >
              <EyeOff v-if="showSenhaNova" class="h-5 w-5" />
              <Eye v-else class="h-5 w-5" />
            </button>
          </div>
          <p class="mt-1 text-xs text-gray-500">Mínimo de 6 caracteres.</p>
        </div>

        <div>
          <label class="mb-2 block text-sm font-semibold text-gray-700">Confirmar nova senha</label>
          <div class="relative">
            <input
              v-model="form.senhaConfirmacao"
              :type="showSenhaConfirmacao ? 'text' : 'password'"
              autocomplete="new-password"
              required
              minlength="6"
              :disabled="isSaving || Boolean(successMessage)"
              class="w-full rounded-lg border border-gray-300 px-4 py-3 pr-12 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
            />
            <button
              type="button"
              class="absolute right-3 top-3.5 text-gray-400 transition-colors hover:text-[#0F3460]"
              tabindex="-1"
              @click="showSenhaConfirmacao = !showSenhaConfirmacao"
            >
              <EyeOff v-if="showSenhaConfirmacao" class="h-5 w-5" />
              <Eye v-else class="h-5 w-5" />
            </button>
          </div>
        </div>
      </form>
    </div>

    <template #footer>
      <Button
        type="button"
        variant="outline"
        class="min-w-[6.5rem] border-gray-300 text-gray-700"
        :disabled="isSaving"
        @click="close"
      >
        Cancelar
      </Button>
      <Button
        type="button"
        class="min-w-[6.5rem] bg-[#0F3460] text-white hover:bg-[#0D2A47]"
        :disabled="isSaving || Boolean(successMessage)"
        @click="salvar"
      >
        {{ isSaving ? 'Salvando...' : 'Alterar senha' }}
      </Button>
    </template>
  </Dialog>
</template>
