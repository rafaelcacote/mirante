<script setup>
import { computed, ref, watch } from 'vue'
import { AlertTriangle, X } from 'lucide-vue-next'
import Dialog from 'primevue/dialog'

import Button from '@/components/ui/Button.vue'
import apidogService from '@/api/services/apidog.js'

const visible = defineModel('visible', { type: Boolean, default: false })

const props = defineProps({
  /** { trn, eventName, quantidade, cancelamento } */
  pedido: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['cancelado'])

const MOTIVO_MAXIMO = 500

/**
 * Complementos por código de erro da API. A mensagem exibida é sempre a que o
 * servidor mandou — assim ajuste de texto lá não exige publicar o site de novo.
 */
const COMPLEMENTO_POR_CODIGO = {
  ESTORNO_PRESENCIAL: 'Procure a bilheteria do evento para resolver o estorno.',
  SEM_TRANSACAO_NO_GATEWAY: 'Procure a bilheteria do evento.',
  SESSAO_EXPIRADA: '',
  PEDIDO_COM_TRANSFERENCIA: '',
}

const motivo = ref('')
const confirmado = ref(false)
const enviando = ref(false)
const erro = ref('')

const cancelamento = computed(() => props.pedido?.cancelamento ?? {})
const automatico = computed(() => Boolean(cancelamento.value.automatico))
const houveCobranca = computed(() => cancelamento.value.houve_cobranca !== false)
const utilizados = computed(() => Number(cancelamento.value.ingressos_utilizados || 0))
const quantidade = computed(() => Number(props.pedido?.quantidade || 0))
const restantes = computed(() => Math.max(quantidade.value - utilizados.value, 0))

const podeEnviar = computed(
  () => !enviando.value && confirmado.value && motivo.value.trim().length > 0,
)

const avisoPrincipal = computed(() => {
  if (!houveCobranca.value) {
    return 'Esta compra não teve cobrança. O cancelamento libera a vaga, e nenhum valor será devolvido.'
  }
  return 'O cancelamento vale para a compra inteira, não para um ingresso escolhido. Todos os ingressos deste pedido deixam de valer.'
})

const avisoUtilizados = computed(() => {
  if (utilizados.value < 1) return ''
  if (houveCobranca.value) return ''
  return `${utilizados.value} ingresso(s) deste pedido já foram usados e continuam válidos; ${restantes.value} será(ão) cancelado(s).`
})

const avisoDesfecho = computed(() =>
  automatico.value
    ? 'O cancelamento é resolvido na hora.'
    : 'O pedido será enviado para análise da organização.',
)

function limpar() {
  motivo.value = ''
  confirmado.value = false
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

function mensagemDeErro(err) {
  const base = err?.message || 'Não foi possível pedir o cancelamento agora.'
  const complemento = COMPLEMENTO_POR_CODIGO[err?.code]

  return complemento ? `${base} ${complemento}` : base
}

async function enviar() {
  erro.value = ''
  const texto = motivo.value.trim()

  if (!texto) {
    erro.value = 'Escreva o motivo do cancelamento.'
    return
  }
  if (texto.length > MOTIVO_MAXIMO) {
    erro.value = `O motivo pode ter no máximo ${MOTIVO_MAXIMO} caracteres.`
    return
  }

  enviando.value = true
  try {
    const resultado = await apidogService.solicitarCancelamento(props.pedido?.trn, texto)
    visible.value = false
    emit('cancelado', resultado)
  } catch (err) {
    erro.value = mensagemDeErro(err)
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
    class="cancelar-compra-dialog-mirante"
    :pt="dialogPt"
  >
    <div class="bg-white">
      <div
        class="flex items-start justify-between gap-3 bg-gradient-to-r from-[#0F3460] to-[#2E8BC0] px-5 py-4 text-white"
      >
        <div class="min-w-0 flex-1 pr-1">
          <h2 class="text-lg font-bold leading-tight tracking-tight">Cancelar compra</h2>
          <p class="mt-1 truncate text-xs text-white/85">
            {{ pedido?.eventName }} · TRN {{ pedido?.trn }}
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
            <p>{{ avisoPrincipal }}</p>
            <p v-if="avisoUtilizados">{{ avisoUtilizados }}</p>
            <p class="text-gray-600">{{ avisoDesfecho }}</p>
          </div>
        </div>

        <div>
          <label for="motivo-cancelamento" class="mb-2 block text-sm font-semibold text-gray-700">
            Motivo do cancelamento
          </label>
          <textarea
            id="motivo-cancelamento"
            v-model="motivo"
            rows="3"
            required
            :maxlength="MOTIVO_MAXIMO"
            :disabled="enviando"
            placeholder="Conte brevemente por que você quer cancelar"
            class="w-full resize-y rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
          />
          <p class="mt-1 text-right text-xs text-gray-500">
            {{ motivo.length }}/{{ MOTIVO_MAXIMO }}
          </p>
        </div>

        <label class="flex items-start gap-3 text-sm text-gray-700">
          <input
            v-model="confirmado"
            type="checkbox"
            :disabled="enviando"
            class="mt-0.5 h-4 w-4 rounded border-gray-300 text-[#0F3460] focus:ring-[#0F3460]"
          />
          <span>Entendi que esta ação cancela a compra inteira e não pode ser desfeita.</span>
        </label>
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
        {{ enviando ? 'Enviando...' : 'Cancelar compra' }}
      </Button>
    </template>
  </Dialog>
</template>
