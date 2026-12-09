<script setup>
import { computed, ref, watch } from 'vue'
import { AlertTriangle, X } from 'lucide-vue-next'
import Dialog from 'primevue/dialog'

import Button from '@/components/ui/Button.vue'
import apidogService from '@/api/services/apidog.js'

const visible = defineModel('visible', { type: Boolean, default: false })

const props = defineProps({
  /** { ticketId, eventName, descricao } */
  ingresso: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['transferido'])

const NOME_MAXIMO = 150

const destino = ref('')
const paraNome = ref('')
const senha = ref('')
const enviando = ref(false)
const erro = ref('')

const destinoLimpo = computed(() => destino.value.trim())
const destinoEhEmail = computed(() => destinoLimpo.value.includes('@'))
const podeEnviar = computed(
  () => !enviando.value && destinoLimpo.value.length > 0 && senha.value.length > 0,
)

const avisoDoDestino = computed(() => {
  if (!destinoLimpo.value) return ''
  if (destinoEhEmail.value) {
    return 'Se ainda não houver cadastro com esse e-mail, a pessoa recebe um convite e a transferência fica pendente por até 7 dias.'
  }
  return 'O CPF só encontra quem já tem cadastro no site. Para quem ainda não tem conta, informe o e-mail.'
})

function limpar() {
  destino.value = ''
  paraNome.value = ''
  senha.value = ''
  enviando.value = false
  erro.value = ''
}

watch(visible, (aberto) => {
  if (!aberto) limpar()
})

function fechar() {
  if (enviando.value) return
  visible.value = false
}

async function enviar() {
  erro.value = ''

  if (!destinoLimpo.value) {
    erro.value = 'Informe o e-mail ou o CPF de quem vai receber.'
    return
  }
  if (!senha.value) {
    erro.value = 'Digite sua senha para confirmar a transferência.'
    return
  }

  enviando.value = true
  try {
    const resultado = await apidogService.transferirIngresso({
      ticketId: props.ingresso?.ticketId,
      senha: senha.value,
      destino: destinoLimpo.value,
      paraNome: paraNome.value,
    })
    visible.value = false
    emit('transferido', resultado)
  } catch (err) {
    erro.value = err?.message || 'Não foi possível transferir o ingresso agora.'
  } finally {
    enviando.value = false
  }
}

const dialogPt = {
  mask: {
    class:
      '!fixed !inset-0 flex items-center justify-center p-4 !bg-slate-900/55 !backdrop-blur-[3px]',
  },
  root: {
    class:
      '!flex !flex-col !max-h-[90vh] !w-[min(92vw,460px)] !overflow-hidden !rounded-2xl !border !border-gray-200/90 !bg-white !text-gray-900 !shadow-2xl !ring-1 !ring-black/5',
  },
  content: {
    class: '!m-0 !border-0 !bg-white !p-0 !text-gray-900',
  },
  footer: {
    class:
      '!m-0 !flex !justify-end !gap-3 !border-0 !border-t !border-gray-100 !bg-slate-50/90 !px-5 !py-4',
  },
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
    class="transferir-ingresso-dialog-mirante"
    :pt="dialogPt"
  >
    <div class="bg-white">
      <div
        class="flex items-start justify-between gap-3 bg-gradient-to-r from-[#0F3460] to-[#2E8BC0] px-5 py-4 text-white"
      >
        <div class="min-w-0 flex-1 pr-1">
          <h2 class="text-lg font-bold leading-tight tracking-tight">Transferir ingresso</h2>
          <p class="mt-1 truncate text-xs text-white/85">
            {{ ingresso?.eventName }}
            <span v-if="ingresso?.descricao"> · {{ ingresso.descricao }}</span>
          </p>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-lg p-2 text-white/90 transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          aria-label="Fechar"
          :disabled="enviando"
          @click="fechar"
        >
          <X class="h-5 w-5" stroke-width="2" />
        </button>
      </div>

      <form class="space-y-4 px-5 py-5" @submit.prevent="enviar">
        <div
          v-if="erro"
          class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {{ erro }}
        </div>

        <div class="flex gap-3 rounded-xl border border-amber-100 bg-amber-50/80 px-4 py-3">
          <AlertTriangle class="mt-0.5 h-5 w-5 shrink-0 text-amber-600" stroke-width="2" />
          <div class="space-y-1 text-sm leading-relaxed text-gray-700">
            <p>Este ingresso sai da sua conta e o QR Code atual deixa de valer.</p>
            <p class="text-gray-600">
              A compra continua sua, mas um pedido com ingresso transferido não pode mais ser
              cancelado pelo site.
            </p>
          </div>
        </div>

        <div>
          <label for="destino-transferencia" class="mb-2 block text-sm font-semibold text-gray-700">
            E-mail ou CPF de quem vai receber
          </label>
          <input
            id="destino-transferencia"
            v-model="destino"
            type="text"
            required
            autocomplete="off"
            :disabled="enviando"
            placeholder="email@exemplo.com ou 000.000.000-00"
            class="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
          />
          <p v-if="avisoDoDestino" class="mt-1 text-xs leading-relaxed text-gray-500">
            {{ avisoDoDestino }}
          </p>
        </div>

        <div>
          <label for="nome-transferencia" class="mb-2 block text-sm font-semibold text-gray-700">
            Nome de quem vai receber
            <span class="font-normal text-gray-500">(opcional)</span>
          </label>
          <input
            id="nome-transferencia"
            v-model="paraNome"
            type="text"
            :maxlength="NOME_MAXIMO"
            autocomplete="off"
            :disabled="enviando"
            placeholder="Para personalizar o convite"
            class="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
          />
        </div>

        <div>
          <label for="senha-transferencia" class="mb-2 block text-sm font-semibold text-gray-700">
            Sua senha
          </label>
          <input
            id="senha-transferencia"
            v-model="senha"
            type="password"
            required
            autocomplete="current-password"
            :disabled="enviando"
            placeholder="A mesma senha com que você entra no site"
            class="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
          />
        </div>
      </form>
    </div>

    <template #footer>
      <Button
        type="button"
        variant="outline"
        class="min-w-[6.5rem] border-gray-300 text-gray-700"
        :disabled="enviando"
        @click="fechar"
      >
        Voltar
      </Button>
      <Button
        type="button"
        class="min-w-[6.5rem] bg-[#0F3460] text-white hover:bg-[#0D2A47]"
        :disabled="!podeEnviar"
        @click="enviar"
      >
        {{ enviando ? 'Transferindo...' : 'Transferir' }}
      </Button>
    </template>
  </Dialog>
</template>
