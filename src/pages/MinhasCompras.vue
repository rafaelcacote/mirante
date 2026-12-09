<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Calendar, Clock, Receipt, Send, Ticket, UserCheck, XCircle } from 'lucide-vue-next'

import CancelarCompraDialog from '@/components/CancelarCompraDialog.vue'
import ClienteAreaLayout from '@/components/ClienteAreaLayout.vue'
import Button from '@/components/ui/Button.vue'
import apidogService from '@/api/services/apidog.js'

const SITUACAO_DA_SOLICITACAO = {
  em_analise: {
    rotulo: 'Cancelamento em análise',
    classe: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  aprovado: {
    rotulo: 'Cancelamento aprovado',
    classe: 'border-green-200 bg-green-50 text-green-800',
  },
  reprovado: {
    rotulo: 'Cancelamento recusado',
    classe: 'border-red-200 bg-red-50 text-red-700',
  },
}

const STATUS_DO_PAGAMENTO = {
  pago: { rotulo: 'Pago', classe: 'bg-green-100 text-green-800' },
  iniciado: { rotulo: 'Aguardando pagamento', classe: 'bg-amber-100 text-amber-800' },
  devolvido: { rotulo: 'Devolvido', classe: 'bg-gray-200 text-gray-700' },
  cancelado: { rotulo: 'Cancelado', classe: 'bg-gray-200 text-gray-700' },
}

const router = useRouter()
const loading = ref(true)
const error = ref('')
const compras = ref([])
/** Resultado do último cancelamento, exibido no topo da lista. */
const aviso = ref(null)
const compraSelecionada = ref(null)
const cancelarAberto = ref(false)
/** Relógio do contador: muda a cada segundo e redesenha os prazos. */
const agora = ref(Date.now())
/** Instante em que a lista chegou — base do contador, junto com horas_restantes. */
const carregadoEm = ref(Date.now())
let relogioId = null

function formatarData(valor) {
  const texto = String(valor || '').trim()
  if (!texto) return ''
  const [data] = texto.split(' ')
  const [ano, mes, dia] = data.split('-')
  if (!ano || !mes || !dia) return texto
  return `${dia}/${mes}/${ano}`
}

function trnFormatado(trn) {
  return String(trn).padStart(6, '0')
}

/**
 * A API devolve uma linha por ingresso; a compra é o conjunto com o mesmo TRN.
 * Cancelar é sempre do pedido inteiro, então é esta tela que oferece a ação.
 */
function agruparPorPedido(tickets) {
  const pedidos = new Map()

  for (const ticket of tickets) {
    const raw = ticket?.raw ?? {}
    const trn = Number(raw?.pagamento?.trn || 0)
    if (!trn) continue

    if (!pedidos.has(trn)) {
      pedidos.set(trn, {
        trn,
        eventName: raw?.evento?.nome || ticket?.eventName || 'Evento',
        dataCompra: raw?.data_compra || '',
        pagamento: raw?.pagamento ?? {},
        cancelamento: raw?.cancelamento ?? {},
        transferido: false,
        recebido: false,
        itens: [],
      })
    }

    if (raw?.transferencia?.pedido_transferido === true) {
      pedidos.get(trn).transferido = true
    }

    if (raw?.transferencia?.recebido_de) {
      pedidos.get(trn).recebido = true
    }

    pedidos.get(trn).itens.push({
      id: raw?.ticket_id ?? ticket?.id,
      setor: raw?.setor?.nome || '',
      ingresso: raw?.ingresso?.nome || '',
      codigo: raw?.codigo || '',
      status: raw?.status || '',
    })
  }

  return [...pedidos.values()].sort((a, b) => b.trn - a.trn)
}

async function carregarCompras() {
  loading.value = true
  error.value = ''
  compras.value = []
  try {
    const auth = apidogService.getClienteAuth()
    if (auth?.id == null || auth?.id === '') {
      error.value = 'Não foi possível identificar seu cadastro. Faça login novamente.'
      return
    }

    compras.value = agruparPorPedido(await apidogService.getMyTickets())
    carregadoEm.value = Date.now()
    agora.value = carregadoEm.value
  } catch (err) {
    error.value = err?.message || 'Não foi possível carregar suas compras agora.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (!apidogService.getClienteAuth()) {
    router.replace({ name: 'cliente-entrar' })
    return
  }
  carregarCompras()
  relogioId = setInterval(() => {
    agora.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (relogioId) clearInterval(relogioId)
})

function statusDoPagamento(compra) {
  const status = String(compra?.pagamento?.status || '').toLowerCase()
  return (
    STATUS_DO_PAGAMENTO[status] ?? {
      rotulo: compra?.pagamento?.status || '—',
      classe: 'bg-gray-100 text-gray-700',
    }
  )
}

function situacaoDaSolicitacao(compra) {
  const situacao = compra?.cancelamento?.solicitacao?.situacao
  return SITUACAO_DA_SOLICITACAO[situacao] ?? SITUACAO_DA_SOLICITACAO.em_analise
}

function prazoDoCancelamento(compra) {
  return formatarData(compra?.cancelamento?.prazo_ate)
}

/**
 * Quanto falta do prazo, em milissegundos, ou null quando o pedido não tem
 * prazo (cancelamento automático desligado no evento).
 *
 * A base é `horas_restantes`, calculada pelo servidor, e não `prazo_ate`:
 * montar a data no navegador faria o contador variar com o fuso da máquina.
 */
function restanteDoPrazo(compra) {
  const horas = compra?.cancelamento?.horas_restantes
  if (horas == null || !Number.isFinite(Number(horas))) return null

  const decorrido = agora.value - carregadoEm.value
  return Math.max(Number(horas) * 3600000 - decorrido, 0)
}

function prazoEncerrado(compra) {
  const restante = restanteDoPrazo(compra)
  return restante !== null && restante <= 0
}

function contadorDoPrazo(compra) {
  const restante = restanteDoPrazo(compra)
  if (restante === null || restante <= 0) return ''

  const total = Math.floor(restante / 1000)
  const dias = Math.floor(total / 86400)
  const horas = Math.floor((total % 86400) / 3600)
  const minutos = Math.floor((total % 3600) / 60)
  const segundos = total % 60
  const dois = (n) => String(n).padStart(2, '0')
  const relogio = `${dois(horas)}:${dois(minutos)}:${dois(segundos)}`

  return dias > 0 ? `${dias}d ${relogio}` : relogio
}

function abrirCancelamento(compra) {
  compraSelecionada.value = {
    trn: compra.trn,
    eventName: compra.eventName,
    quantidade: compra.itens.length,
    cancelamento: compra.cancelamento,
  }
  cancelarAberto.value = true
}

/**
 * O 201 cobre dois desfechos: resolvido na hora ou enviado para análise.
 * Quem distingue é `status` — nunca a mensagem.
 */
function aoCancelar(resultado) {
  const concluido = resultado?.status === 'concluido'
  const houveDevolucao = resultado?.estorno?.houve_devolucao === true

  if (!concluido) {
    aviso.value = {
      ok: false,
      texto:
        'Pedido de cancelamento enviado. A organização vai analisar e você será avisado por e-mail.',
    }
  } else if (houveDevolucao) {
    aviso.value = { ok: true, texto: 'Compra cancelada. O valor volta pela mesma forma de pagamento.' }
  } else {
    aviso.value = { ok: true, texto: 'Compra cancelada.' }
  }

  carregarCompras()
}

const temCompras = computed(() => compras.value.length > 0)
</script>

<template>
  <ClienteAreaLayout>
    <div class="mb-8">
      <h1 class="text-2xl font-bold text-[#0F3460] lg:text-3xl">Minhas compras</h1>
      <p class="mt-3 max-w-3xl text-sm leading-relaxed text-gray-600">
        Cada compra reúne os ingressos pagos na mesma transação. O cancelamento vale para a compra
        inteira — para ver ou baixar um ingresso, use
        <RouterLink :to="{ name: 'my-tickets' }" class="font-semibold text-[#0F3460] underline">
          Meus ingressos </RouterLink
        >.
      </p>
    </div>

    <div v-if="loading" class="grid grid-cols-1 gap-4">
      <div v-for="i in 3" :key="i" class="h-40 rounded-2xl bg-gray-200 animate-pulse" />
    </div>

    <div v-else class="space-y-6">
      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

      <div
        v-if="aviso"
        class="rounded-lg border px-4 py-3 text-sm"
        :class="
          aviso.ok
            ? 'border-green-200 bg-green-50 text-green-800'
            : 'border-amber-200 bg-amber-50 text-amber-800'
        "
      >
        {{ aviso.texto }}
      </div>

      <div
        v-for="compra in compras"
        :key="compra.trn"
        class="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-lg transition-shadow hover:shadow-xl"
      >
        <div class="p-6 md:p-8">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0">
              <h3 class="text-lg font-bold text-[#0F3460]">{{ compra.eventName }}</h3>
              <div class="mt-2 flex flex-wrap items-center gap-4 text-sm text-gray-600">
                <span class="flex items-center gap-2">
                  <Receipt class="h-4 w-4 text-[#D4AF37]" />
                  TRN {{ trnFormatado(compra.trn) }}
                </span>
                <span v-if="compra.dataCompra" class="flex items-center gap-2">
                  <Calendar class="h-4 w-4 text-[#D4AF37]" />
                  {{ formatarData(compra.dataCompra) }}
                </span>
                <span class="flex items-center gap-2">
                  <Ticket class="h-4 w-4 text-[#D4AF37]" />
                  {{ compra.itens.length }} ingresso(s)
                </span>
              </div>
            </div>

            <span
              class="rounded-full px-3 py-1 text-xs font-semibold"
              :class="statusDoPagamento(compra).classe"
            >
              {{ statusDoPagamento(compra).rotulo }}
            </span>
          </div>

          <ul class="mt-5 divide-y divide-gray-100 border-t border-gray-100 pt-2 text-sm">
            <li
              v-for="item in compra.itens"
              :key="item.id"
              class="flex flex-wrap items-center justify-between gap-2 py-2.5"
            >
              <span class="text-gray-700">
                {{ item.setor || 'Setor' }}
                <span v-if="item.ingresso" class="text-gray-500">· {{ item.ingresso }}</span>
              </span>
              <span class="font-mono text-xs text-gray-500">{{ item.codigo || '—' }}</span>
            </li>
          </ul>
        </div>

        <div
          v-if="
            compra.cancelamento?.solicitacao ||
            compra.cancelamento?.pode_cancelar ||
            compra.transferido ||
            compra.recebido
          "
          class="border-t border-gray-100 bg-gray-50/80 px-6 py-4 md:px-8"
        >
          <div
            v-if="compra.cancelamento?.solicitacao"
            class="rounded-lg border px-4 py-3 text-sm"
            :class="situacaoDaSolicitacao(compra).classe"
          >
            <p class="font-semibold">{{ situacaoDaSolicitacao(compra).rotulo }}</p>
            <p v-if="compra.cancelamento.solicitacao.resposta" class="mt-1 leading-relaxed">
              {{ compra.cancelamento.solicitacao.resposta }}
            </p>
          </div>

          <div
            v-else-if="compra.transferido"
            class="flex gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"
          >
            <Send class="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p class="font-semibold">Compra com ingresso transferido</p>
              <p class="mt-1 leading-relaxed">
                Um ingresso desta compra foi transferido para outra pessoa, então o cancelamento
                não é mais feito pelo site. Se precisar resolver algo, fale com a organização do
                evento.
              </p>
            </div>
          </div>

          <div
            v-else-if="compra.recebido"
            class="flex gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"
          >
            <UserCheck class="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p class="font-semibold">Ingresso recebido por transferência</p>
              <p class="mt-1 leading-relaxed">
                A compra é de quem transferiu o ingresso para você, e o cancelamento continua com
                essa pessoa. O ingresso está em
                <RouterLink
                  :to="{ name: 'my-tickets' }"
                  class="font-semibold text-[#0F3460] underline"
                >
                  Meus ingressos </RouterLink
                >.
              </p>
            </div>
          </div>

          <div v-else class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div class="text-sm text-gray-600">
              <p>O cancelamento vale para os {{ compra.itens.length }} ingresso(s) desta compra.</p>

              <p
                v-if="prazoEncerrado(compra)"
                class="mt-1 flex items-center gap-2 text-xs font-semibold text-red-600"
              >
                <Clock class="h-3.5 w-3.5" />
                Prazo de cancelamento encerrado.
              </p>
              <p
                v-else-if="contadorDoPrazo(compra)"
                class="mt-1 flex items-center gap-2 text-xs text-gray-500"
              >
                <Clock class="h-3.5 w-3.5 text-[#D4AF37]" />
                Faltam
                <span class="font-mono font-semibold text-[#0F3460]">
                  {{ contadorDoPrazo(compra) }}
                </span>
                <span v-if="prazoDoCancelamento(compra)">
                  — até {{ prazoDoCancelamento(compra) }}
                </span>
              </p>

              <p v-if="!compra.cancelamento?.automatico" class="mt-1 text-xs text-gray-500">
                O pedido passa por análise da organização.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              class="flex items-center justify-center gap-2 border-red-200 text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="prazoEncerrado(compra)"
              @click="abrirCancelamento(compra)"
            >
              <XCircle class="h-4 w-4" />
              Cancelar compra
            </Button>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="!loading && !error && !temCompras"
      class="rounded-2xl border border-gray-100 bg-white p-12 text-center shadow-lg"
    >
      <Receipt class="mx-auto mb-4 h-16 w-16 text-gray-300" />
      <h3 class="mb-2 text-xl font-bold text-gray-600">Nenhuma compra encontrada</h3>
      <p class="mb-6 text-gray-500">Quando você comprar um ingresso, a transação aparece aqui.</p>
      <RouterLink to="/">
        <Button class="bg-[#D4AF37] font-semibold text-[#0F3460] hover:bg-white">
          Explorar Eventos
        </Button>
      </RouterLink>
    </div>

    <CancelarCompraDialog
      v-model:visible="cancelarAberto"
      :pedido="compraSelecionada"
      @cancelado="aoCancelar"
    />
  </ClienteAreaLayout>
</template>
