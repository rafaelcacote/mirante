<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Calendar,
  Clock,
  Download,
  MapPin,
  Send,
  Share2,
  Ticket,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-vue-next'

import ClienteAreaLayout from '@/components/ClienteAreaLayout.vue'
import TransferirIngressoDialog from '@/components/TransferirIngressoDialog.vue'
import Button from '@/components/ui/Button.vue'
import apidogService from '@/api/services/apidog.js'

/*
 * Vocabulário de `tickets.status` na BuySystem. "Confirmado" não vem do
 * banco: é o rótulo que o mapeador usa quando o ingresso chega sem status.
 */
const STATUS_DO_INGRESSO = {
  ativo: { rotulo: 'Ativo', classe: 'bg-green-100 text-green-800' },
  confirmado: { rotulo: 'Confirmado', classe: 'bg-green-100 text-green-800' },
  utilizado: { rotulo: 'Utilizado', classe: 'bg-gray-200 text-gray-700' },
  pendente: { rotulo: 'Pendente', classe: 'bg-amber-100 text-amber-800' },
  antifraude: { rotulo: 'Em análise', classe: 'bg-amber-100 text-amber-800' },
  cancelado: { rotulo: 'Cancelado', classe: 'bg-red-100 text-red-700' },
  devolvido: { rotulo: 'Devolvido', classe: 'bg-red-100 text-red-700' },
  bloqueado: { rotulo: 'Bloqueado', classe: 'bg-gray-200 text-gray-700' },
}

const router = useRouter()
const loading = ref(true)
const error = ref('')
const tickets = ref([])
/** Linha em que estamos buscando o link (reimpressão). */
const openingKey = ref('')
/** Linha em que estamos compartilhando para evitar cliques repetidos. */
const sharingKey = ref('')
/** Linha em que estamos desistindo de uma transferência pendente. */
const desistindoKey = ref('')
const transferirAberto = ref(false)
const ingressoSelecionado = ref(null)
/** Resultado da última transferência, exibido no topo da lista. */
const aviso = ref(null)

function ticketRowKey(ticket) {
  return String(ticket?.id ?? ticket?.confirmationCode ?? '')
}

function transferenciaDoIngresso(ticket) {
  return ticket?.raw?.transferencia ?? {}
}

function transferenciaPendente(ticket) {
  return transferenciaDoIngresso(ticket).pendente ?? null
}

function recebidoPorTransferencia(ticket) {
  return transferenciaDoIngresso(ticket).recebido_de ?? null
}

function podeTransferir(ticket) {
  return transferenciaDoIngresso(ticket).pode_transferir === true
}

function descricaoDoIngresso(ticket) {
  const raw = ticket?.raw ?? {}
  return [raw?.setor?.nome, raw?.ingresso?.nome].filter(Boolean).join(' · ')
}

function formatarDataHora(valor) {
  const texto = String(valor || '').trim()
  if (!texto) return ''
  const [data, hora = ''] = texto.split(' ')
  const [ano, mes, dia] = data.split('-')
  if (!ano || !mes || !dia) return texto
  const relogio = hora.slice(0, 5)
  return relogio ? `${dia}/${mes}/${ano} às ${relogio}` : `${dia}/${mes}/${ano}`
}

function destinatarioDaPendencia(ticket) {
  const pendente = transferenciaPendente(ticket)
  if (!pendente) return ''
  return pendente.para_nome || pendente.para_email || 'quem vai receber'
}

function abrirTransferencia(ticket) {
  ingressoSelecionado.value = {
    ticketId: ticket?.raw?.ticket_id,
    eventName: ticket?.eventName,
    descricao: descricaoDoIngresso(ticket),
  }
  transferirAberto.value = true
}

function aoTransferir(resultado) {
  const para = resultado?.para ?? {}
  const destinatario = para.nome || para.email || 'quem vai receber'

  if (resultado?.status === 'concluida') {
    aviso.value = { ok: true, texto: `Ingresso transferido para ${destinatario}.` }
  } else {
    const prazo = formatarDataHora(resultado?.expira_em)
    aviso.value = {
      ok: true,
      texto: prazo
        ? `Convite enviado para ${para.email}. O ingresso fica reservado até ${prazo} e o QR Code segue suspenso até a pessoa criar a conta.`
        : `Convite enviado para ${para.email}. O QR Code segue suspenso até a pessoa criar a conta.`,
    }
  }

  loadTickets()
}

async function desistirDaTransferencia(ticket) {
  const pendente = transferenciaPendente(ticket)
  if (!pendente) return

  const confirmado = window.confirm(
    `Cancelar a transferência para ${destinatarioDaPendencia(ticket)}? O ingresso volta para a sua conta com um QR Code novo.`,
  )
  if (!confirmado) return

  desistindoKey.value = ticketRowKey(ticket)
  try {
    await apidogService.cancelarTransferencia(pendente.id)
    aviso.value = {
      ok: true,
      texto: 'Transferência cancelada. O ingresso continua na sua conta, com um QR Code novo.',
    }
    await loadTickets()
  } catch (err) {
    aviso.value = {
      ok: false,
      texto: err?.message || 'Não foi possível cancelar a transferência agora.',
    }
  } finally {
    desistindoKey.value = ''
  }
}

function statusDoIngresso(ticket) {
  const chave = String(ticket?.status || '').trim().toLowerCase()

  return (
    STATUS_DO_INGRESSO[chave] ?? {
      rotulo: ticket?.status || '—',
      classe: 'bg-gray-100 text-gray-700',
    }
  )
}

function extractTicketEventId(ticket) {
  return String(
    ticket?.raw?.evento_id ??
      ticket?.raw?.evento?.id ??
      ticket?.raw?.evento?.evento_id ??
      ticket?.raw?.eventoId ??
      ticket?.raw?.event_id ??
      '',
  ).trim()
}

async function loadTickets() {
  loading.value = true
  error.value = ''
  tickets.value = []
  try {
    const auth = apidogService.getClienteAuth()
    if (auth?.id == null || auth?.id === '') {
      error.value = 'Não foi possível identificar seu cadastro. Faça login novamente.'
      return
    }

    const rawTickets = await apidogService.getMyTickets()

    // Busca data/hora dos eventos referenciados nos ingressos
    const eventoIds = [...new Set(rawTickets.map(extractTicketEventId).filter(Boolean))]
    const eventoMap = {}
    await Promise.allSettled(
      eventoIds.map(async (id) => {
        try {
          const ev = await apidogService.getEventDetail(id)
          if (ev) eventoMap[String(id)] = ev
        } catch {
          // ignora falha individual de evento
        }
      }),
    )

    // Enriquece cada ingresso com data/hora do evento quando faltam
    tickets.value = rawTickets.map((ticket) => {
      const evId = extractTicketEventId(ticket)
      const ev = eventoMap[evId]
      if (!ev) return ticket
      return {
        ...ticket,
        date: ev.date || ticket.date || '',
        time: ticket.time || ev.time || '',
        eventName: ticket.eventName === 'Ingresso' ? ev.title || ticket.eventName : ticket.eventName,
        location: ev.local || ev.location || ticket.location || '',
      }
    })
  } catch (err) {
    error.value = err?.message || 'Não foi possível carregar seus ingressos agora.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (!apidogService.getClienteAuth()) {
    router.replace({ name: 'cliente-entrar' })
    return
  }
  loadTickets()
})

async function openTicketView(ticket) {
  let url = String(ticket?.ticketViewUrl || '').trim()
  if (url) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }

  const codigos = String(ticket?.confirmationCode || '').trim()
  if (!codigos || codigos === '-') {
    window.alert(
      'Não encontramos o código deste ingresso para abrir o link. Se o problema continuar, fale com o suporte.',
    )
    return
  }

  const key = ticketRowKey(ticket)
  openingKey.value = key
  try {
    url = await apidogService.fetchTicketViewUrlByCodigo(codigos)
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer')
      return
    }
    window.alert(
      'Não foi possível obter o link do ingresso agora. Confira o e-mail de confirmação ou tente de novo em alguns minutos.',
    )
  } catch (err) {
    window.alert(err?.message || 'Não foi possível consultar o ingresso. Tente novamente.')
  } finally {
    openingKey.value = ''
  }
}

async function shareTicket(ticket) {
  const key = ticketRowKey(ticket)
  sharingKey.value = key

  const details = [
    ticket?.eventName ? `Evento: ${ticket.eventName}` : '',
    ticket?.date ? `Data: ${ticket.date}` : '',
    ticket?.time ? `Horário: ${ticket.time}` : '',
    ticket?.location ? `Local: ${ticket.location}` : '',
    ticket?.confirmationCode ? `Código: ${ticket.confirmationCode}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  let shareUrl = String(ticket?.ticketViewUrl || '').trim()
  if (!shareUrl) {
    const code = String(ticket?.confirmationCode || '').trim()
    if (code && code !== '-') {
      try {
        shareUrl = await apidogService.fetchTicketViewUrlByCodigo(code)
      } catch {
        // Segue sem URL caso não seja possível resolver agora.
      }
    }
  }

  const sharePayload = {
    title: ticket?.eventName || 'Ingresso Mirante',
    text: details || 'Confira os detalhes do meu ingresso.',
    ...(shareUrl ? { url: shareUrl } : {}),
  }

  try {
    if (navigator.share) {
      await navigator.share(sharePayload)
      return
    }
  } catch {
    // segue para fallback de cópia
  } finally {
    sharingKey.value = ''
  }

  try {
    const textToCopy = sharePayload.url ? `${sharePayload.text}\nIngresso: ${sharePayload.url}` : sharePayload.text
    await navigator.clipboard.writeText(textToCopy)
    window.alert('Detalhes do ingresso copiados para a área de transferência.')
  } catch {
    window.alert('Não foi possível compartilhar automaticamente neste dispositivo.')
  }
}
</script>

<template>
  <ClienteAreaLayout>
    <div class="mb-8">
      <h1 class="text-2xl font-bold text-[#0F3460] lg:text-3xl">Ingressos adquiridos</h1>
      <p class="mt-3 max-w-3xl text-sm leading-relaxed text-gray-600">
        Aqui você acompanha o status das suas compras e reservas. Se algum pagamento permanecer em análise por mais de
        <strong>2 dias úteis</strong>, entre em contato com o suporte informando o código da transação.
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
        v-for="ticket in tickets"
        :key="ticket.id"
        class="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-lg transition-shadow hover:shadow-xl"
      >
        <div class="grid grid-cols-1 gap-6 p-6 md:grid-cols-3 md:p-8">
          <div class="md:col-span-2">
            <h3 class="mb-4 text-lg font-bold text-[#0F3460]">{{ ticket.eventName }}</h3>

            <div class="space-y-3">
              <div class="flex items-center gap-3 text-gray-600">
                <Calendar class="h-4 w-4 text-[#D4AF37]" />
                <span class="text-sm">{{ ticket.date || 'Data informada no ingresso' }}</span>
              </div>
              <div v-if="ticket.ticketTimeLabel || ticket.time" class="flex items-center gap-3 text-gray-600">
                <Ticket class="h-4 w-4 text-[#D4AF37]" />
                <span class="text-sm">{{ ticket.ticketTimeLabel || ticket.time }}</span>
              </div>
              <div class="flex items-center gap-3 text-gray-600">
                <MapPin class="h-4 w-4 text-[#D4AF37]" />
                <span class="text-sm">{{ ticket.location }}</span>
              </div>
              <div class="flex items-center gap-3 text-gray-600">
                <Users class="h-4 w-4 text-[#D4AF37]" />
                <span class="text-sm">{{ ticket.quantity }} ingresso(s)</span>
              </div>
            </div>

            <div class="mt-4 border-t border-gray-200 pt-4">
              <p class="mb-1 text-xs text-gray-500">Código de Confirmação</p>
              <p class="font-mono font-bold text-[#0F3460]">{{ ticket.confirmationCode || '—' }}</p>
            </div>

            <div
              v-if="transferenciaPendente(ticket)"
              class="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900"
            >
              <p class="flex items-center gap-2 font-semibold">
                <Clock class="h-4 w-4" />
                Transferência pendente
              </p>
              <p class="mt-1 leading-relaxed">
                Aguardando {{ destinatarioDaPendencia(ticket) }} criar a conta com o e-mail
                {{ transferenciaPendente(ticket).para_email }}.
              </p>
              <p class="mt-1 text-xs leading-relaxed">
                Enquanto a transferência estiver pendente o QR Code deste ingresso fica suspenso.
                <span v-if="formatarDataHora(transferenciaPendente(ticket).expira_em)">
                  O convite vale até
                  {{ formatarDataHora(transferenciaPendente(ticket).expira_em) }}.
                </span>
              </p>
            </div>
          </div>

          <div class="flex flex-col justify-between">
            <div>
              <div
                class="mb-4 inline-block rounded-full px-3 py-1 text-xs font-semibold"
                :class="statusDoIngresso(ticket).classe"
              >
                {{ statusDoIngresso(ticket).rotulo }}
              </div>

              <div
                v-if="recebidoPorTransferencia(ticket)"
                class="mb-4 flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800"
              >
                <UserCheck class="h-3.5 w-3.5" />
                Recebido de {{ recebidoPorTransferencia(ticket).nome }}
              </div>
            </div>

            <div v-if="transferenciaPendente(ticket)" class="space-y-2">
              <Button
                type="button"
                variant="outline"
                class="flex w-full items-center justify-center gap-2 border-red-200 text-red-700 hover:bg-red-50"
                :disabled="desistindoKey === ticketRowKey(ticket)"
                @click="desistirDaTransferencia(ticket)"
              >
                <XCircle class="h-4 w-4" />
                {{
                  desistindoKey === ticketRowKey(ticket)
                    ? 'Cancelando…'
                    : 'Cancelar transferência'
                }}
              </Button>
            </div>

            <div v-else class="space-y-2">
              <Button
                type="button"
                variant="primary"
                class="flex w-full items-center justify-center gap-2"
                :disabled="openingKey === ticketRowKey(ticket)"
                @click="openTicketView(ticket)"
              >
                <Download class="h-4 w-4" />
                {{ openingKey === ticketRowKey(ticket) ? 'Abrindo…' : 'Baixar PDF' }}
              </Button>
              <Button
                variant="outline"
                class="flex w-full items-center justify-center gap-2"
                :disabled="sharingKey === ticketRowKey(ticket)"
                @click="shareTicket(ticket)"
              >
                <Share2 class="h-4 w-4" />
                {{ sharingKey === ticketRowKey(ticket) ? 'Compartilhando…' : 'Compartilhar' }}
              </Button>
              <Button
                v-if="podeTransferir(ticket)"
                type="button"
                variant="outline"
                class="flex w-full items-center justify-center gap-2"
                @click="abrirTransferencia(ticket)"
              >
                <Send class="h-4 w-4" />
                Transferir
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="!loading && !error && tickets.length === 0"
      class="rounded-2xl border border-gray-100 bg-white p-12 text-center shadow-lg"
    >
      <Ticket class="mx-auto mb-4 h-16 w-16 text-gray-300" />
      <h3 class="mb-2 text-xl font-bold text-gray-600">Nenhum ingresso encontrado</h3>
      <p class="mb-6 text-gray-500">Você ainda não comprou ingressos. Comece a explorar eventos agora!</p>
      <RouterLink to="/">
        <Button class="bg-[#D4AF37] font-semibold text-[#0F3460] hover:bg-white">Explorar Eventos</Button>
      </RouterLink>
    </div>

    <TransferirIngressoDialog
      v-model:visible="transferirAberto"
      :ingresso="ingressoSelecionado"
      @transferido="aoTransferir"
    />
  </ClienteAreaLayout>
</template>
