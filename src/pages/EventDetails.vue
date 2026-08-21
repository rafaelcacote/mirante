<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Calendar, ChevronLeft, Clock, MapPin } from 'lucide-vue-next'

import Footer from '@/components/Footer.vue'
import Header from '@/components/Header.vue'
import Button from '@/components/ui/Button.vue'
import apidogService from '@/api/services/apidog.js'

const route = useRoute()
const router = useRouter()

const event = ref(null)
const tickets = ref([])
const loading = ref(true)
const error = ref(null)
const ticketsError = ref('')
const ticketQuantities = ref({})
const limitToastMessage = ref('')
let limitToastTimer = null

const allAvailableAreZero = computed(() => {
  if (tickets.value.length === 0) return false
  return tickets.value.every((t) => Number(t?.available || 0) <= 0)
})

const ticketsForSelect = computed(() => {
  // Mostra disponíveis e também os esgotados (para o usuário ver o horário/ingresso).
  const visible = tickets.value.filter((t) => Number(t?.available || 0) > 0 || t?.showSoldOut)
  // Se a API não informa disponibilidade (available vem tudo como 0 e sem flag de esgotado),
  // ainda assim exibimos as opções para não travar a UI.
  if (allAvailableAreZero.value && !tickets.value.some((t) => t?.showSoldOut)) {
    return tickets.value
  }
  return visible
})

const isTicketSelectable = (ticket) => {
  if (!ticket?.id) return false
  if (ticket?.showSoldOut) return false
  if (allAvailableAreZero.value && !tickets.value.some((t) => t?.showSoldOut)) return true
  return Number(ticket.available || 0) > 0
}

const selectedItems = computed(() =>
  ticketsForSelect.value
    .map((ticket) => ({
      ticket,
      quantity: Number(ticketQuantities.value[String(ticket.id)] || 0),
    }))
    .filter(({ ticket, quantity }) => isTicketSelectable(ticket) && quantity > 0)
)

const totalQuantity = computed(() =>
  selectedItems.value.reduce((sum, item) => sum + item.quantity, 0)
)

const total = computed(() =>
  selectedItems.value.reduce((sum, item) => {
    const ticketPrice = Number(item.ticket?.price || 0)
    return sum + ticketPrice * item.quantity
  }, 0)
)

async function loadEvent() {
  loading.value = true
  error.value = null
  ticketsError.value = ''
  try {
    const [eventDetail, eventTickets] = await Promise.all([
      apidogService.getEventDetail(route.params.id),
      apidogService.getEventTickets(route.params.id).catch((err) => {
        ticketsError.value = err?.message || 'Nao foi possivel listar ingressos agora.'
        return []
      }),
    ])
    event.value = eventDetail
    tickets.value = eventTickets
    const nextQuantities = {}
    for (const ticket of eventTickets) {
      nextQuantities[String(ticket.id)] = 0
    }
    ticketQuantities.value = nextQuantities
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

onMounted(loadEvent)

const goBack = () => router.back()
const goToCheckout = () => {
  const eventId = event.value?.id
  if (!eventId) return

  if (totalQuantity.value <= 0) {
    alert('Selecione ao menos 1 ingresso para continuar.')
    return
  }

  const checkoutItems = selectedItems.value.map(({ ticket, quantity }) => ({
    id: ticket.id,
    name: ticket.name,
    time: ticket.time || event.value.time,
    price: Number(ticket.price || 0),
    quantity,
    setor_id: ticket?.raw?.setor_id ?? ticket?.raw?.horario_id ?? null,
    ingresso_id: ticket?.raw?.ingresso_id ?? ticket?.raw?.id ?? null,
    lote_id: ticket?.lote_id ?? ticket?.raw?.lote_id ?? ticket?.raw?.lote?.id ?? null,
  }))

  const defaultSectorId = checkoutItems[0]?.setor_id || checkoutItems[0]?.id
  if (!defaultSectorId) return

  const purchaseRoute = {
    name: 'purchase-ticket',
    params: { id: String(eventId), sectorId: String(defaultSectorId) },
    query: {
      items: JSON.stringify(checkoutItems),
      quantity: String(totalQuantity.value),
      total: String(total.value),
      time: checkoutItems[0]?.time || event.value.time,
    },
  }

  if (!apidogService.getClienteAuth()) {
    router.push({
      name: 'cliente-entrar',
      query: { redirect: router.resolve(purchaseRoute).fullPath },
    })
    return
  }

  router.push(purchaseRoute)
}

const quantityFor = (ticket) => Number(ticketQuantities.value[String(ticket.id)] || 0)

const ticketLineLabel = (ticket) => {
  const name = String(ticket?.name || '').trim()
  const loteNome = String(ticket?.loteNome || '').trim()
  const setorNome = String(ticket?.setorNome || ticket?.time || '').trim()
  const message = String(ticket?.soldOutMessage || ticket?.raw?.mensagem || '').trim()

  // Setor sem ingresso: "15:00 - Ingressos esgotados!" (mensagem no lugar do nome)
  const isSectorMessageOnly =
    Array.isArray(ticket?.raw?.ingressos) &&
    ticket.raw.ingressos.length === 0 &&
    Boolean(message)

  if (isSectorMessageOnly) {
    return [setorNome, message].filter(Boolean).join(' - ')
  }

  const parts = []
  if (name) parts.push(name)
  else if (setorNome) parts.push(setorNome)
  if (loteNome) parts.push(loteNome)
  return parts.join(' - ')
}

const maxQuantityForTicket = (ticket) => {
  const available = Number(ticket?.available || 0)
  if (Number.isFinite(available) && available > 0) return available
  return Number.MAX_SAFE_INTEGER
}

const showLimitToast = (message) => {
  limitToastMessage.value = message
  if (limitToastTimer) window.clearTimeout(limitToastTimer)
  limitToastTimer = window.setTimeout(() => {
    limitToastMessage.value = ''
  }, 2200)
}

const decrementTicket = (ticket) => {
  const key = String(ticket.id)
  const current = Number(ticketQuantities.value[key] || 0)
  ticketQuantities.value[key] = Math.max(0, current - 1)
}

const incrementTicket = (ticket) => {
  if (!isTicketSelectable(ticket)) return
  const key = String(ticket.id)
  const current = Number(ticketQuantities.value[key] || 0)
  const max = maxQuantityForTicket(ticket)
  const nextValue = Math.min(max, current + 1)
  if (nextValue === current) {
    if (Number.isFinite(max) && max !== Number.MAX_SAFE_INTEGER && current >= max) {
      showLimitToast('Quantidade máxima disponível para este ingresso atingida.')
    }
    return
  }
  ticketQuantities.value[key] = nextValue
}

watch(tickets, (list) => {
  const next = {}
  for (const ticket of list || []) {
    const key = String(ticket.id)
    const max = maxQuantityForTicket(ticket)
    next[key] = Math.min(Number(ticketQuantities.value[key] || 0), max)
  }
  ticketQuantities.value = next
})

onBeforeUnmount(() => {
  if (limitToastTimer) window.clearTimeout(limitToastTimer)
})

/** Só campos de local/endereço do payload da API (sem cidade fictícia do mapEvent). */
const eventLocationFromApi = computed(() => {
  const raw = event.value?.raw
  if (!raw) return ''
  return String(raw.local || raw.localizacao || raw.location || raw.endereco || '').trim()
})

const eventGoogleMapsLink = computed(() => {
  const candidate = String(event.value?.linkGoogleMaps || event.value?.raw?.link_google_maps || '').trim()
  if (!candidate) return ''
  if (/^https?:\/\//i.test(candidate)) return candidate
  return `https://${candidate}`
})
</script>

<template>
  <div class="min-h-screen flex flex-col bg-white">
    <Header />

    <main class="flex-1">
      <div class="bg-gray-50 border-b border-gray-200 sticky top-0 z-30">
        <div class="container mx-auto px-4 py-3 sm:py-4">
          <button class="flex items-center gap-2 text-[#0F3460] hover:text-[#D4AF37] transition-colors" @click="goBack">
            <ChevronLeft class="w-5 h-5" />
            <span>Voltar</span>
          </button>
        </div>
      </div>

      <div class="container mx-auto px-4 py-6 sm:py-8 lg:py-12">
        <div v-if="loading" class="text-center py-16 text-gray-600">Carregando evento...</div>
        <div v-else-if="error" class="text-center py-16">
          <p class="text-red-600 mb-3">Erro ao carregar evento</p>
          <p class="text-gray-500 mb-6">{{ error }}</p>
          <Button class="bg-[#0F3460] text-white" @click="loadEvent">Tentar novamente</Button>
        </div>
        <div v-else-if="event" class="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
          <div class="lg:col-span-2">
            <div class="mb-5 overflow-hidden rounded-2xl shadow-lg sm:mb-8">
              <div class="relative aspect-[680/480] w-full">
                <img :src="event.image" :alt="event.title" class="h-full w-full object-cover" />
              </div>
            </div>

            <div class="bg-white rounded-2xl p-5 sm:p-8 shadow-lg mb-8">
              <h1 class="display text-[#0F3460] text-[1.7rem] sm:text-inherit mb-5 sm:mb-4 leading-tight">{{ event.title }}</h1>

              <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8 pb-6 sm:pb-8 border-b border-gray-200">
                <div class="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                  <div class="p-3 bg-[#D4AF37]/10 rounded-lg">
                    <Calendar class="w-5 h-5 text-[#0F3460]" />
                  </div>
                  <div>
                    <p class="text-xs text-gray-600">Data</p>
                    <p class="font-semibold text-[#0F3460]">{{ event.date }}</p>
                  </div>
                </div>
                <div class="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                  <div class="p-3 bg-[#D4AF37]/10 rounded-lg">
                    <Clock class="w-5 h-5 text-[#0F3460]" />
                  </div>
                  <div>
                    <p class="text-xs text-gray-600">Horário</p>
                    <p class="font-semibold text-[#0F3460]">
                      {{ event.time ? `A partir das ${event.time}` : '—' }}
                    </p>
                  </div>
                </div>
                <div class="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                  <div class="p-3 bg-[#D4AF37]/10 rounded-lg">
                    <MapPin class="w-5 h-5 text-[#0F3460]" />
                  </div>
                  <div>
                    <p class="text-xs text-gray-600">Local</p>
                    <a
                      v-if="eventGoogleMapsLink"
                      :href="eventGoogleMapsLink"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 font-semibold text-[#0F3460] hover:text-[#2E8BC0] transition-colors group"
                    >
                      <span class="group-hover:underline">
                        {{ eventLocationFromApi || 'Ver localização' }}
                      </span>
                      <span class="text-[11px] text-[#2E8BC0] font-medium">(Google Maps)</span>
                    </a>
                    <p v-else class="font-semibold text-[#0F3460]">
                      {{ eventLocationFromApi || '—' }}
                    </p>
                  </div>
                </div>
              </div>

              <div v-if="event.descricao">
                <h2 class="subheading text-[#0F3460] mb-4">Sobre o Evento</h2>
                <p class="text-gray-600 mb-4 leading-relaxed">{{ event.descricao }}</p>
              </div>
            </div>
          </div>

          <div class="lg:col-span-1">
            <div class="bg-gradient-to-br from-[#0F3460] to-[#2E8BC0] rounded-2xl p-5 sm:p-8 text-white lg:sticky lg:top-24 shadow-xl">
              <h3 class="text-xl sm:text-2xl font-bold mb-5 sm:mb-6">Reservar Ingressos</h3>

              <div class="space-y-5 sm:space-y-6">
                <div>
                  <label class="block text-sm font-semibold mb-3">Ingressos disponíveis</label>
                  <div class="space-y-3 max-h-72 sm:max-h-80 overflow-auto pr-1">
                    <div
                      v-for="ticket in ticketsForSelect"
                      :key="ticket.id"
                      :class="[
                        'rounded-lg border p-3',
                        ticket.showSoldOut
                          ? 'border-red-300/70 bg-red-500/20'
                          : 'border-white/20 bg-white/10',
                      ]"
                    >
                      <div
                        class="flex items-start justify-between gap-2"
                        :class="ticket.showSoldOut ? '' : 'mb-3'"
                      >
                        <p class="font-semibold min-w-0">{{ ticketLineLabel(ticket) }}</p>
                        <span
                          v-if="ticket.showSoldOut"
                          class="inline-flex items-center rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shrink-0"
                        >
                          Esgotado
                        </span>
                      </div>
                      <div v-if="!ticket.showSoldOut" class="flex items-center gap-3">
                        <button
                          class="w-10 h-10 rounded-lg bg-white/20 hover:bg-white/30 transition-colors flex items-center justify-center text-lg disabled:opacity-40 disabled:cursor-not-allowed"
                          :disabled="!isTicketSelectable(ticket)"
                          @click="decrementTicket(ticket)"
                        >
                          −
                        </button>
                        <input
                          :value="quantityFor(ticket)"
                          readonly
                          class="w-16 h-10 px-2 py-1 rounded-lg bg-white/20 border border-white/30 text-white text-center font-semibold"
                        />
                        <button
                          class="w-10 h-10 rounded-lg bg-white/20 hover:bg-white/30 transition-colors flex items-center justify-center text-lg disabled:opacity-40 disabled:cursor-not-allowed"
                          :disabled="!isTicketSelectable(ticket)"
                          @click="incrementTicket(ticket)"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  <p v-if="ticketsError" class="text-sm text-red-200 mt-2">
                    {{ ticketsError }}
                  </p>
                  <p v-else-if="!loading && ticketsForSelect.length === 0" class="text-sm text-white/70 mt-2">
                    Nenhum ingresso disponível para este evento no momento.
                  </p>
                </div>

                <div class="border-t border-white/20 pt-6">
                  <div class="flex justify-between mb-4 text-sm text-white/80">
                    <span>Quantidade</span>
                    <span>{{ totalQuantity }} ingresso{{ totalQuantity > 1 ? 's' : '' }}</span>
                  </div>
                  <div class="flex justify-between text-lg font-bold border-t border-white/20 pt-4">
                    <span>Total</span>
                    <span v-if="Number(total) === 0">Gratuito</span>
                    <span v-else>R$ {{ Number(total).toFixed(2) }}</span>
                  </div>
                </div>

                <Button
                  class="w-full bg-[#D4AF37] text-[#0F3460] hover:bg-white font-bold text-base py-3.5 min-h-[48px] disabled:opacity-50 disabled:cursor-not-allowed"
                  :disabled="totalQuantity <= 0"
                  @click="goToCheckout"
                >
                  Continuar
                </Button>

                <p class="text-xs text-white/70 text-center">Você receberá confirmação por email após a compra</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>

    <Footer />

    <div
      v-if="limitToastMessage"
      class="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-[#0F3460] text-white px-4 py-3 shadow-lg border border-white/20"
      role="status"
      aria-live="polite"
    >
      {{ limitToastMessage }}
    </div>
  </div>
</template>

