<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  Calendar,
  ChevronLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Phone,
  Search,
  User,
  CheckCircle,
  UserPlus,
} from 'lucide-vue-next'

import ClienteDocumentoFields from '@/components/ClienteDocumentoFields.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import Footer from '@/components/Footer.vue'
import Header from '@/components/Header.vue'
import Button from '@/components/ui/Button.vue'
import apidogService, { normalizeDataNascimento } from '@/api/services/apidog.js'
import {
  NACIONALIDADE_BRASILEIRO,
  humanizeCadastroError,
  normalizeDocumentoForApi,
  validateClienteDocumento,
} from '@/utils/clienteDocumento.js'
import defaultEventImage from '@/assets/images/logo_mirante.png'

const router = useRouter()
const route = useRoute()

const event = ref(null)
/** Quando não há `?items=` na URL: ingresso do catálogo que bate com `sectorId` da rota (fluxo setores). */
const ticketForSector = ref(null)
/** Todos os ingressos do evento carregados da API — usado para resolver lote_id faltante. */
const allEventTickets = ref([])
const selectedTime = ref(route.query.time || '15:00')
const eventDate = computed(() => event.value?.date || 'Data não informada')
const eventAddress = computed(() => String(event.value?.raw?.endereco || '').trim())
const eventLocation = computed(() => String(event.value?.local || event.value?.location || '').trim())

const STORAGE_CUSTOMER_KEY = 'mirante_customer_profile'

const maxQuantityByStock = computed(() => {
  const available = Number(ticketForSector.value?.available ?? 0)
  return Number.isFinite(available) && available > 0 ? available : null
})

const selectedItemsFromQuery = computed(() => {
  try {
    const raw = route.query.items
    if (!raw) return []
    const parsed = JSON.parse(String(raw))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
})
const hasPreselectedItems = computed(() => selectedItemsFromQuery.value.length > 0)

/** Sessão do visitante (login/senha): quando presente, não exige busca por CPF nesta tela. */
const clienteReservaLogado = computed(() => {
  const auth = apidogService.getClienteAuth()
  if (!auth) return null
  const id = auth.id ?? auth.cliente_id
  if (id == null || id === '') return null
  return {
    id,
    nome: String(auth.nome || '').trim(),
    email: String(auth.email || '').trim(),
    cpf: String(auth.cpf || '').replace(/\D/g, ''),
  }
})
const initialQuantity = (() => {
  const raw = Number(route.query.quantity || 0)
  if (!Number.isFinite(raw) || raw < 0) return 0
  return Math.floor(raw)
})()
const quantity = ref(initialQuantity)
if (hasPreselectedItems.value) {
  quantity.value = selectedItemsFromQuery.value.reduce((sum, item) => sum + Number(item?.quantity || 0), 0)
}

// ============================================================
// STEP FLOW: 1 = busca por CPF | 2 = cadastro
// ============================================================
const step = ref(1)

// Step 1 — busca
const cpfSearch = ref('')
const isSearching = ref(false)
const searchError = ref('')
const foundCustomer = ref(null) // { id, nome, email, cpf } | null
const customerNotFound = ref(false)
const cpfSearchInputRef = ref(null)

// Step 2 — cadastro
const formData = reactive({
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  nacionalidade: NACIONALIDADE_BRASILEIRO,
  documento: '',
  data_nascimento: '',
  senha: '',
  senhaConfirmacao: '',
  acceptTerms: false,
})

const maxBirthDate = new Date().toISOString().slice(0, 10)
const formRef = ref(null)
const firstInputRef = ref(null)
const showPassword = ref(false)
const showPasswordConfirm = ref(false)

// ============================================================
// VALORES DERIVADOS (price, total, items)
// ============================================================
const price = computed(() => {
  if (hasPreselectedItems.value) {
    return selectedItemsFromQuery.value.reduce((sum, item) => {
      return sum + Number(item?.price || 0) * Number(item?.quantity || 0)
    }, 0)
  }
  return Number(route.query.price || event.value?.price || 0)
})
const tax = 0.0
const total = computed(() => (hasPreselectedItems.value ? price.value : (price.value + tax) * quantity.value))

const detailedSelectedItems = computed(() => {
  if (!hasPreselectedItems.value) {
    return [
      {
        id: route.params.sectorId || 'single',
        name: 'Ingresso Gratuito',
        time: selectedTime.value,
        unitPrice: Number(route.query.price || event.value?.price || 0),
        quantity: Number(quantity.value || 0),
      },
    ].filter((item) => item.quantity > 0)
  }
  return selectedItemsFromQuery.value
    .map((item, index) => ({
      id: item?.id || item?.ingresso_id || item?.setor_id || `item-${index}`,
      name: item?.name || 'Ingresso',
      time: item?.time || selectedTime.value,
      unitPrice: Number(item?.price || 0),
      quantity: Number(item?.quantity || 0),
    }))
    .filter((item) => item.quantity > 0)
})

const totalQuantityLabel = computed(() => `${quantity.value} ingresso${quantity.value > 1 ? 's' : ''}`)
const summaryEventTitle = computed(() => event.value?.title || 'Visitação Mirante')
const isSubmitting = ref(false)
const submitError = ref('')
const cpfLimitDialogVisible = ref(false)
const cpfLimitDialogMessage = ref('')
const EVENT_INACTIVE_STATUSES = new Set(['inativo', 'cancelado', 'encerrado', 'finalizado'])
const formatPriceOrFree = (value) => {
  const amount = Number(value || 0)
  if (!Number.isFinite(amount) || amount === 0) return 'Gratuito'
  return `R$ ${amount.toFixed(2)}`
}

// ============================================================
// NAVEGAÇÃO
// ============================================================
const goBack = () => router.back()

const loadEvent = async () => {
  const eventId = route.params.id
  if (!eventId) return
  try {
    event.value = await apidogService.getEventDetail(eventId)
  } catch {
    // mantém fallback visual
  }

  // Sempre carrega os ingressos para ter lote_id disponível em qualquer caminho de compra
  const sectorId = String(route.params.sectorId || '').trim()
  try {
    const list = await apidogService.getEventTickets(route.params.id)
    allEventTickets.value = list
    if (sectorId) {
      const match = list.find((t) => {
        const r = t?.raw || {}
        const candidates = [
          String(t?.id ?? ''),
          String(r.setor_id ?? ''),
          String(r.horario_id ?? ''),
          String(r.ingresso_id ?? ''),
        ]
        return candidates.includes(sectorId)
      })
      ticketForSector.value = match || null
    }
  } catch {
    ticketForSector.value = null
    allEventTickets.value = []
  }
}

const decrement = () => {
  if (hasPreselectedItems.value) return
  quantity.value = Math.max(0, quantity.value - 1)
}
const increment = () => {
  if (hasPreselectedItems.value) return
  const max = maxQuantityByStock.value
  if (max != null && quantity.value >= max) return
  quantity.value++
}

// ============================================================
// MÁSCARAS
// ============================================================
const formatPhone = (value) => {
  const n = value.replace(/\D/g, '')
  if (n.length <= 2) return n
  if (n.length <= 7) return `(${n.slice(0, 2)}) ${n.slice(2)}`
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7, 11)}`
}
const formatCPF = (value) => {
  const n = value.replace(/\D/g, '')
  if (n.length <= 3) return n
  if (n.length <= 6) return `${n.slice(0, 3)}.${n.slice(3)}`
  if (n.length <= 9) return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6)}`
  return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9, 11)}`
}

const isNumericOrControl = (e) => {
  const key = e.key
  return (
    /[0-9]/.test(key) ||
    ['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key) ||
    (e.ctrlKey && ['a', 'c', 'v', 'x'].includes(key))
  )
}

const handlePhoneInput = (e) => { formData.phone = formatPhone(e.target.value) }
const handlePhonePaste = (e) => {
  e.preventDefault()
  formData.phone = formatPhone((e.clipboardData || window.clipboardData).getData('text'))
}
const handlePhoneKeyPress = (e) => { if (!isNumericOrControl(e)) e.preventDefault() }

const handleCPFKeyPress = (e) => { if (!isNumericOrControl(e)) e.preventDefault() }

// CPF do campo de busca (step 1)
const handleCpfSearchInput = (e) => { cpfSearch.value = formatCPF(e.target.value) }
const handleCpfSearchPaste = (e) => {
  e.preventDefault()
  cpfSearch.value = formatCPF((e.clipboardData || window.clipboardData).getData('text'))
}

// ============================================================
// STEP 1 — BUSCA DE CLIENTE POR CPF
// ============================================================
function pickCustomerId(payload) {
  return (
    payload?.cliente_id ||
    payload?.clienteId ||
    payload?.id ||
    payload?.data?.cliente_id ||
    payload?.data?.clienteId ||
    payload?.data?.id ||
    null
  )
}

const handleCpfSearch = async () => {
  const cpf = String(cpfSearch.value).replace(/\D/g, '')
  searchError.value = ''
  foundCustomer.value = null
  customerNotFound.value = false

  if (cpf.length < 11) {
    searchError.value = 'Digite um CPF válido com 11 dígitos.'
    return
  }

  isSearching.value = true
  try {
    const found = await apidogService.buscarClientes({ cpf })
    if (Array.isArray(found) && found.length > 0) {
      const customer = found[0]
      const id = pickCustomerId(customer)
      if (id) {
        foundCustomer.value = {
          id,
          nome: customer.nome || customer.name || 'Cliente',
          email: customer.email || '',
          cpf: cpfSearch.value,
          raw: customer,
        }
        return
      }
    }
    customerNotFound.value = true
  } catch {
    // Se a busca falhar, trata como não encontrado e oferece cadastro
    customerNotFound.value = true
  } finally {
    isSearching.value = false
  }
}

const goToRegistration = () => {
  formData.nacionalidade = NACIONALIDADE_BRASILEIRO
  formData.documento = cpfSearch.value
  customerNotFound.value = false
  step.value = 2
  nextTick(() => setTimeout(() => firstInputRef.value?.focus(), 200))
}

const goBackToSearch = () => {
  step.value = 1
  foundCustomer.value = null
  customerNotFound.value = false
  searchError.value = ''
  submitError.value = ''
}

// ============================================================
// CHECKOUT (usado em ambos os caminhos: cliente encontrado ou recém-cadastrado)
// ============================================================
function pickLoteIdFromTicket(ticket) {
  if (!ticket) return null
  if (ticket.lote_id != null && ticket.lote_id !== '') return Number(ticket.lote_id)
  const lotes = Array.isArray(ticket.raw?.lotes) ? ticket.raw.lotes : []
  const active =
    lotes.find((l) => Number(l?.ativo ?? 1) === 1) ||
    lotes.find((l) => Number(l?.quantidade ?? 0) > 0) ||
    lotes[0] ||
    null
  const id = active?.id ?? active?.lote_id
  return id != null && id !== '' ? Number(id) : null
}

/** Busca o lote_id nos tickets já carregados pela API, usando setor_id ou ingresso_id como chave. */
function resolveLoteIdFromLoaded(setorId, ingressoId) {
  const tickets = allEventTickets.value
  if (!tickets.length) return null
  const match = tickets.find((t) => {
    const r = t?.raw || {}
    const setorMatch =
      String(r.setor_id ?? r.horario_id ?? '') === String(setorId) ||
      String(r.setor_id ?? r.horario_id ?? '') === String(route.params.sectorId)
    const ingressoMatch =
      String(r.ingresso_id ?? r.id ?? '') === String(ingressoId) ||
      String(t?.raw?.ticket_compound_id ?? '').startsWith(`${setorId}-${ingressoId}`)
    return setorMatch && ingressoMatch
  })
  return match ? pickLoteIdFromTicket(match) : null
}

/** Extrai setor_id e ingresso_id numéricos (evita usar id composto "25-16-171"). */
function parseTicketIdsFromItem(item) {
  const setorFromField = Number(item?.setor_id)
  const ingressoFromField = Number(item?.ingresso_id)
  if (Number.isFinite(setorFromField) && setorFromField > 0 && Number.isFinite(ingressoFromField) && ingressoFromField > 0) {
    return { setorId: setorFromField, ingressoId: ingressoFromField }
  }

  const compound = String(item?.id ?? '').trim()
  const parts = compound
    .split('-')
    .map((p) => Number(p))
    .filter((n) => Number.isFinite(n) && n > 0)
  if (parts.length >= 2) {
    return { setorId: parts[0], ingressoId: parts[1] }
  }

  const fallbackSetor = Number(route.params.sectorId)
  const single = Number(compound)
  if (Number.isFinite(single) && single > 0) {
    return {
      setorId: Number.isFinite(fallbackSetor) && fallbackSetor > 0 ? fallbackSetor : single,
      ingressoId: single,
    }
  }

  return {
    setorId: Number.isFinite(fallbackSetor) && fallbackSetor > 0 ? fallbackSetor : NaN,
    ingressoId: NaN,
  }
}

function catalogTicketRequiresLote(setorId, ingressoId) {
  const tickets = allEventTickets.value
  if (!tickets.length) return false
  const match = tickets.find((t) => {
    const r = t?.raw || {}
    const setorMatch = String(r.setor_id ?? r.horario_id ?? '') === String(setorId)
    const ingressoMatch = String(r.ingresso_id ?? r.id ?? '') === String(ingressoId)
    return setorMatch && ingressoMatch
  })
  if (!match) return false
  const lotes = Array.isArray(match.raw?.lotes) ? match.raw.lotes : []
  return lotes.length > 0
}

function buildCheckoutItems() {
  if (hasPreselectedItems.value) {
    return selectedItemsFromQuery.value.map((item) => {
      const { setorId, ingressoId } = parseTicketIdsFromItem(item)
      let loteId = item?.lote_id != null && item?.lote_id !== '' ? Number(item.lote_id) : null
      if (loteId == null || !Number.isFinite(loteId)) {
        loteId = resolveLoteIdFromLoaded(setorId, ingressoId)
      }
      return {
        setor_id: setorId,
        ingresso_id: ingressoId,
        ...(loteId != null && Number.isFinite(loteId) ? { lote_id: loteId } : {}),
        quantidade: Number(item?.quantity || 1),
      }
    })
  }
  const t = ticketForSector.value
  if (t?.raw) {
    const r = t.raw
    const setorId = Number(r.setor_id ?? r.horario_id ?? route.params.sectorId)
    const ingressoId = Number(r.ingresso_id ?? r.id)
    const loteId = pickLoteIdFromTicket(t) ?? resolveLoteIdFromLoaded(setorId, ingressoId)
    return [
      {
        setor_id: setorId,
        ingresso_id: ingressoId,
        ...(loteId != null && Number.isFinite(loteId) ? { lote_id: loteId } : {}),
        quantidade: Number(quantity.value || 1),
      },
    ]
  }
  const qLote = route.query.lote_id
  const qIng = route.query.ingresso_id
  const fallbackSetorId = Number(route.params.sectorId)
  const fallbackIngressoId = qIng != null ? Number(qIng) : null
  const fallbackLoteId =
    qLote != null && String(qLote).trim() !== ''
      ? Number(qLote)
      : resolveLoteIdFromLoaded(fallbackSetorId, fallbackIngressoId)
  return [
    {
      setor_id: fallbackSetorId,
      ...(fallbackIngressoId != null ? { ingresso_id: fallbackIngressoId } : {}),
      ...(fallbackLoteId != null && Number.isFinite(fallbackLoteId) ? { lote_id: fallbackLoteId } : {}),
      quantidade: Number(quantity.value || 1),
    },
  ]
}

function assertCheckoutItemsReady(itens) {
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new Error('Nenhum ingresso no carrinho. Volte e selecione novamente.')
  }
  itens.forEach((it, idx) => {
    const n = idx + 1
    if (!it.setor_id || !Number.isFinite(Number(it.setor_id))) {
      throw new Error(`Setor inválido no item ${n}.`)
    }
    if (!it.ingresso_id || !Number.isFinite(Number(it.ingresso_id))) {
      throw new Error(
        'Ingresso não identificado. Abra o evento pela página de ingressos (não só pelo horário) ou atualize a página.',
      )
    }
    if (!it.lote_id || !Number.isFinite(Number(it.lote_id))) {
      const resolved = resolveLoteIdFromLoaded(it.setor_id, it.ingresso_id)
      if (resolved != null && Number.isFinite(resolved)) {
        it.lote_id = resolved
      } else if (catalogTicketRequiresLote(it.setor_id, it.ingresso_id)) {
        throw new Error(
          `Não foi possível identificar o lote do ingresso (item ${n}). Atualize a página e selecione o horário novamente.`,
        )
      }
    }
  })
}

function isInactiveByFlags(source) {
  if (!source || typeof source !== 'object') return false
  const ativo = source?.ativo
  if (ativo != null && Number.isFinite(Number(ativo)) && Number(ativo) === 0) return true
  if (Number(source?.inativo ?? 0) === 1) return true
  const status = String(source?.status || source?.situacao || '').trim().toLowerCase()
  return status ? EVENT_INACTIVE_STATUSES.has(status) : false
}

function assertCheckoutPreconditions({ clienteId, eventoId, itens }) {
  if (!Number.isFinite(Number(clienteId)) || Number(clienteId) < 1) {
    throw new Error('Cliente inválido para finalizar a compra.')
  }
  if (!Number.isFinite(Number(eventoId)) || Number(eventoId) < 1) {
    throw new Error('Evento inválido para finalizar a compra.')
  }
  if (isInactiveByFlags(event.value?.raw || {})) {
    throw new Error('Este evento está inativo no momento. Atualize a página e tente outro evento.')
  }
  if (isInactiveByFlags(foundCustomer.value?.raw || {})) {
    throw new Error('Este cadastro está inativo. Entre em contato com o suporte para reativação.')
  }

  const availableTickets = allEventTickets.value
  if (!Array.isArray(availableTickets) || availableTickets.length === 0) return
  const hasReliableAvailability = availableTickets.some((ticket) => {
    const available = Number(ticket?.available)
    return Number.isFinite(available) && available > 0
  })

  for (const item of itens) {
    const requested = Number(item?.quantidade || 0)
    if (!Number.isFinite(requested) || requested < 1) {
      throw new Error('Quantidade inválida em um dos itens selecionados.')
    }

    const itemSetorId = String(item?.setor_id ?? '')
    const itemIngressoId = String(item?.ingresso_id ?? '')
    const itemLoteId = item?.lote_id != null ? String(item.lote_id) : ''
    const matched = availableTickets.find((ticket) => {
      const raw = ticket?.raw || {}
      const setorMatch = itemSetorId && String(raw.setor_id ?? raw.horario_id ?? '') === itemSetorId
      const ingressoMatch = itemIngressoId && String(raw.ingresso_id ?? ticket?.id ?? '') === itemIngressoId
      const loteRaw = raw.lote_id ?? raw.lote?.id ?? ticket?.lote_id
      const loteMatch = !itemLoteId || String(loteRaw ?? '') === itemLoteId
      return setorMatch && ingressoMatch && loteMatch
    })

    // Mantém fluxo quando não for possível cruzar item com cache local.
    if (!matched) continue
    if (hasReliableAvailability && !matched.isAvailable) {
      throw new Error(`O ingresso "${matched.name}" não está mais disponível.`)
    }
    const available = Number(matched.available || 0)
    if (hasReliableAvailability && Number.isFinite(available) && available > 0 && requested > available) {
      throw new Error(`Quantidade indisponível para "${matched.name}". Restam ${available} ingresso(s).`)
    }
  }
}

function isCpfTicketLimitError(message) {
  const lower = String(message || '').toLowerCase()
  return lower.includes('limite') && lower.includes('cpf') && lower.includes('ingress')
}

function extractCpfTicketLimitFromMessage(message) {
  const text = String(message || '')
  const match = text.match(/limite\s+de\s+(\d+)/i) || text.match(/(\d+)\s*ingresso/i)
  if (!match) return null
  const limit = Number(match[1])
  return Number.isFinite(limit) && limit > 0 ? limit : null
}

function formatCpfLimitDialogMessage(rawMessage) {
  const limit = extractCpfTicketLimitFromMessage(rawMessage) ?? 4

  return [
    'Não foi possível concluir a reserva com esta quantidade.',
    '',
    `Cada usuário tem um limite de ${limit} ingresso${limit > 1 ? 's' : ''} para o evento.`,
    'Revise a quantidade selecionada.',
  ].join('\n')
}

function presentCheckoutError(error) {
  const message = mapCheckoutErrorMessage(error)
  if (isCpfTicketLimitError(message)) {
    cpfLimitDialogMessage.value = formatCpfLimitDialogMessage(message)
    cpfLimitDialogVisible.value = true
    submitError.value = ''
    return
  }
  submitError.value = message
}

function mapCheckoutErrorMessage(error) {
  const rawMessage = String(error?.message || '').trim()
  if (!rawMessage) return 'Não foi possível concluir a reserva agora.'
  const lower = rawMessage.toLowerCase()
  if (isCpfTicketLimitError(lower)) {
    return rawMessage
  }
  if (lower.includes('cliente') && lower.includes('inativ')) {
    return 'Seu cadastro está inativo no momento. Entre em contato com o suporte.'
  }
  if (lower.includes('evento') && lower.includes('inativ')) {
    return 'Este evento não está ativo para checkout no momento.'
  }
  if (lower.includes('dispon') || lower.includes('esgot')) {
    return 'Um ou mais ingressos ficaram indisponíveis. Atualize a página e selecione novamente.'
  }
  if (lower.includes('taxa')) {
    return 'As taxas do pedido foram atualizadas. Revise os itens e tente novamente.'
  }
  return rawMessage
}

/** Códigos de confirmação a partir do retorno V2 do checkout (`data.tickets[].codigo`). */
function pickCheckoutConfirmationCode(response) {
  const tickets = response?.data?.tickets
  if (Array.isArray(tickets) && tickets.length > 0) {
    const codes = tickets
      .map((t) => String(t?.codigo || t?.qrcode || t?.qr_code || t?.qrCode || t?.hash || '').trim())
      .filter(Boolean)
    if (codes.length === 1) return codes[0]
    if (codes.length > 1) return codes.join(', ')
  }
  const pagamentoId =
    response?.data?.pagamento_id ??
    response?.data?.pagamento?.pagamento_id ??
    response?.data?.pagamento?.id ??
    response?.pagamento_id ??
    response?.pagamento?.pagamento_id ??
    response?.pagamento?.id
  if (pagamentoId != null && String(pagamentoId).trim() !== '') {
    return String(pagamentoId).trim()
  }
  return (
    response?.codigo ||
    response?.code ||
    response?.id ||
    response?.data?.codigo ||
    response?.data?.code ||
    response?.data?.id ||
    ''
  )
}

/** Código do QRCode no retorno V2 do checkout (`data.tickets[].qrcode`). */
function pickCheckoutQrCode(response) {
  const tickets = response?.data?.tickets
  if (Array.isArray(tickets) && tickets.length > 0) {
    const codes = tickets
      .map((t) => String(t?.qrcode || t?.qr_code || t?.qrCode || '').trim())
      .filter(Boolean)
    if (codes.length === 1) return codes[0]
    if (codes.length > 1) return codes.join(', ')
  }
  return ''
}

function pickCheckoutPagamentoId(response) {
  const pagamentoId =
    response?.data?.pagamento_id ??
    response?.data?.pagamento?.pagamento_id ??
    response?.data?.pagamento?.id ??
    response?.pagamento_id ??
    response?.pagamento?.pagamento_id ??
    response?.pagamento?.id
  if (pagamentoId == null) return ''
  const normalized = String(pagamentoId).trim()
  return normalized || ''
}

async function resolveCheckoutTicketUrl(response, clienteId) {
  const directUrl = apidogService.pickCheckoutTicketViewUrl(response)
  if (directUrl) return directUrl

  const idCliente = Number(clienteId)
  if (Number.isFinite(idCliente) && idCliente >= 1) {
    try {
      const myTickets = await apidogService.listarTicketsDoCliente(idCliente)
      const sorted = [...myTickets].sort((a, b) => {
        const ta = Date.parse(String(a?.raw?.data_compra || a?.purchaseDate || '')) || 0
        const tb = Date.parse(String(b?.raw?.data_compra || b?.purchaseDate || '')) || 0
        return tb - ta
      })
      for (const ticket of sorted.slice(0, Number(quantity.value || 1))) {
        const url = String(ticket?.ticketViewUrl || '').trim()
        if (url) return url
        const code = String(ticket?.confirmationCode || '').trim()
        if (code && code !== '-') {
          const fetched = await apidogService.fetchTicketViewUrlByCodigo(code)
          if (fetched) return fetched
        }
      }
    } catch {
      // segue para fallback por pagamento_id
    }
  }

  const pagamentoId = pickCheckoutPagamentoId(response)
  if (!pagamentoId) return ''

  try {
    const paidTickets = await apidogService.listarTickets({ pagamento_id: pagamentoId })
    for (const ticket of paidTickets) {
      const directTicketUrl = String(ticket?.ticketViewUrl || '').trim()
      if (directTicketUrl) return directTicketUrl
      const code = String(ticket?.confirmationCode || '').trim()
      if (!code || code === '-') continue
      const fetchedUrl = await apidogService.fetchTicketViewUrlByCodigo(code)
      if (fetchedUrl) return fetchedUrl
    }
  } catch {
    // Em caso de falha, mantém fluxo de confirmação sem travar o checkout.
  }

  return ''
}

const checkoutWithCustomer = async (clienteId, customerEmail) => {
  isSubmitting.value = true
  submitError.value = ''
  try {
    const eventoId = Number(route.params.id)
    const itens = buildCheckoutItems()
    assertCheckoutItemsReady(itens)
    assertCheckoutPreconditions({
      clienteId: Number(clienteId),
      eventoId,
      itens,
    })
    const response = await apidogService.checkout({
      clienteId: Number(clienteId),
      eventoId,
      itens,
      pagamento: { metodo: 'pix' },
    })

    const cpfClean = String(clienteReservaLogado.value?.cpf || cpfSearch.value || formData.documento).replace(
      /\s/g,
      '',
    )
    const nomeCliente =
      foundCustomer.value?.nome ||
      clienteReservaLogado.value?.nome ||
      `${formData.firstName} ${formData.lastName}`.trim()

    localStorage.setItem('mirante_last_customer', JSON.stringify({ email: customerEmail, cpf: cpfClean }))
    localStorage.setItem(STORAGE_CUSTOMER_KEY, JSON.stringify({ clienteId, email: customerEmail, cpf: cpfClean, nome: nomeCliente }))

    const eventLocalVenue = String(event.value?.local || event.value?.raw?.local || '').trim()

    const ingressoUrl = await resolveCheckoutTicketUrl(response, clienteId)
    const qrCode = pickCheckoutQrCode(response)
    router.push({
      name: 'compra-confirmada',
      query: {
        codigo: pickCheckoutConfirmationCode(response),
        ...(qrCode ? { qrcode: qrCode } : {}),
        evento: event.value?.title || 'Visita ao Mirante Edileusa Lóz',
        data: event.value?.date || '',
        horario: selectedTime.value || route.query.time || '',
        local: eventLocalVenue,
        quantidade: String(quantity.value),
        email: customerEmail,
        ...(ingressoUrl ? { ingresso_url: ingressoUrl } : {}),
      },
    })
  } catch (err) {
    presentCheckoutError(err)
  } finally {
    isSubmitting.value = false
  }
}

// Cliente encontrado — vai direto para o checkout
const continueWithFoundCustomer = () => {
  if (!foundCustomer.value?.id) return
  checkoutWithCustomer(foundCustomer.value.id, foundCustomer.value.email)
}

// ============================================================
// STEP 2 — CADASTRO + CHECKOUT
// ============================================================
const handleSubmit = async (e) => {
  e.preventDefault()
  submitError.value = ''

  if (!formData.acceptTerms) {
    alert('Você precisa aceitar o termo de aceitação para continuar.')
    return
  }

  isSubmitting.value = true
  try {
    const email = String(formData.email || '').trim()
    const nome = `${formData.firstName || ''} ${formData.lastName || ''}`.trim()
    const documentoValor = String(formData.documento || cpfSearch.value || '').trim()
    const documentoError = validateClienteDocumento({
      nacionalidade: formData.nacionalidade,
      documento: documentoValor,
    })
    const { cpf, estrangeiro } = normalizeDocumentoForApi({
      nacionalidade: formData.nacionalidade,
      documento: documentoValor,
    })

    const dataNascimento = normalizeDataNascimento(formData.data_nascimento)
    if (!documentoValor || !email || !nome || !formData.data_nascimento) {
      throw new Error('Preencha todos os campos obrigatórios.')
    }
    if (documentoError) {
      throw new Error(documentoError)
    }
    if (!dataNascimento) {
      throw new Error('Informe uma data de nascimento válida.')
    }

    const senha = String(formData.senha || '').trim()
    const senhaConfirmacao = String(formData.senhaConfirmacao || '').trim()
    if (senha.length < 6) {
      throw new Error('A senha deve ter pelo menos 6 caracteres.')
    }
    if (senha !== senhaConfirmacao) {
      throw new Error('A confirmação da senha não confere.')
    }

    const phone = String(formData.phone || '').replace(/\D/g, '')
    const created = await apidogService.cadastrarCliente({
      nome,
      email,
      cpf,
      estrangeiro,
      data_nascimento: dataNascimento,
      senha,
      ...(phone ? { telefone: phone } : {}),
    })

    const createdId = pickCustomerId(created)
    if (!createdId) throw new Error('Cadastro realizado! Houve um problema ao identificar sua conta. Tente buscar pelo CPF.')

    try {
      await apidogService.loginCliente(email, senha)
    } catch {
      const createdPayload = created?.data ?? created
      if (createdPayload && typeof createdPayload === 'object') {
        apidogService.startClienteSession(createdPayload)
      }
    }

    await checkoutWithCustomer(createdId, email)
  } catch (err) {
    submitError.value = humanizeCadastroError(err, formData.nacionalidade)
    isSubmitting.value = false
  }
}

// ============================================================
// BOTÃO PRINCIPAL (sidebar + mobile)
// ============================================================
const primaryButtonLabel = computed(() => {
  if (isSubmitting.value) return 'Processando...'
  if (isSearching.value) return 'Buscando...'
  if (quantity.value === 0) return 'Selecione um Ingresso'
  if (clienteReservaLogado.value) return 'Confirmar reserva'
  if (step.value === 1) {
    if (foundCustomer.value) return `Continuar (${quantity.value})`
    return 'Buscar CPF'
  }
  return 'Cadastrar e Continuar'
})

const submitForm = () => {
  if (quantity.value === 0) {
    alert('Selecione pelo menos 1 ingresso para continuar.')
    return
  }
  if (clienteReservaLogado.value) {
    checkoutWithCustomer(clienteReservaLogado.value.id, clienteReservaLogado.value.email)
    return
  }
  if (step.value === 1) {
    if (foundCustomer.value) continueWithFoundCustomer()
    else handleCpfSearch()
    return
  }
  formRef.value?.requestSubmit()
}

// Foca no campo de busca quando quantity > 0
watch(
  quantity,
  async (newValue) => {
    if (newValue > 0 && !clienteReservaLogado.value) {
      await nextTick()
      setTimeout(() => cpfSearchInputRef.value?.focus(), 300)
    }
  },
  { immediate: true },
)

const eventImage = computed(
  () =>
    event.value?.image ||
    defaultEventImage
)

onMounted(loadEvent)
</script>

<template>
  <div class="min-h-screen flex flex-col bg-gray-50">
    <Header />

    <main class="flex-1">
      <!-- Barra superior com voltar -->
      <div class="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div class="container mx-auto px-4 py-3">
          <button
            class="group inline-flex items-center gap-2 rounded-md border border-[#0F3460]/20 bg-white px-3 py-2 text-sm md:text-base font-medium text-[#0F3460] shadow-sm transition-all duration-200 hover:-translate-x-0.5 hover:border-[#0F3460]/40 hover:bg-[#0F3460]/5 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3460] focus-visible:ring-offset-2"
            @click="goBack"
          >
            <ChevronLeft class="h-5 w-5 transition-transform duration-200 group-hover:-translate-x-0.5" />
            <span class="text-sm md:text-base">Voltar</span>
          </button>
        </div>
      </div>

      <div class="container mx-auto px-4 py-6 md:py-8">
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
          <!-- Coluna principal -->
          <div class="lg:col-span-2">

            <!-- Imagem do evento -->
            <div class="mb-4 w-full overflow-hidden rounded-lg">
              <div class="relative aspect-[680/480] w-full">
                <img :src="eventImage" alt="Evento" class="h-full w-full object-cover" />
              </div>
            </div>

            <!-- Informações do evento -->
            <div class="bg-white px-4 py-6 border-b border-gray-200 rounded-lg mb-4">
              <h1 class="text-2xl md:text-3xl font-bold text-[#0F3460] mb-4">{{ event?.title }}</h1>
              <div class="space-y-3">
                <div class="flex items-start gap-3">
                  <Calendar class="w-5 h-5 text-[#0F3460] mt-0.5 flex-shrink-0" />
                  <p class="text-sm md:text-base text-gray-700">{{ eventDate }}</p>
                </div>
                <div class="flex items-start gap-3">
                  <MapPin class="w-5 h-5 text-[#0F3460] mt-0.5 flex-shrink-0" />
                  <p class="text-sm md:text-base text-gray-700">
                    Evento presencial em
                    <span class="text-[#0F3460] font-semibold">{{ eventLocation || 'Não informado' }}</span>
                    <template v-if="eventAddress">
                      , <span class="text-[#0F3460] font-semibold">{{ eventAddress }}</span>
                    </template>
                  </p>
                </div>
              </div>
            </div>

            <!-- Seleção de ingressos -->
            <div class="bg-white px-4 py-6 rounded-lg mb-4">
              <!-- Card do ingresso -->
              <div class="border border-gray-200 rounded-lg p-4 mb-4 bg-white">
                <div class="flex items-start justify-between mb-3">
                  <div class="flex-1">
                    <h3 class="text-lg font-bold text-[#0F3460] mb-1">
                      {{ hasPreselectedItems ? 'Ingressos Selecionados' : 'Ingresso Gratuito' }}
                    </h3>
                    <p class="text-sm text-gray-600 mb-2">{{ event?.title }}</p>
                    <div class="flex items-center gap-2 mb-2">
                      <span class="text-lg font-bold text-[#0F3460]">{{ formatPriceOrFree(price) }}</span>
                      <span
                        v-if="!hasPreselectedItems && Number(tax) > 0"
                        class="text-sm text-gray-500"
                      >
                        (+ R$ {{ Number(tax).toFixed(2) }} taxa)
                      </span>
                    </div>
                    <p class="text-xs text-gray-500">Vendas até {{ eventDate }}</p>
                  </div>
                </div>

                <!-- Seletor de quantidade -->
                <div v-if="!hasPreselectedItems" class="flex items-center gap-3 mt-4">
                  <button
                    :disabled="quantity === 0"
                    class="w-10 h-10 rounded-lg border-2 border-gray-300 bg-white text-gray-600 font-bold text-xl flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed active:bg-gray-100 transition-colors"
                    @click="decrement"
                  >−</button>
                  <input
                    v-model.number="quantity"
                    type="number"
                    min="0"
                    :max="maxQuantityByStock ?? undefined"
                    readonly
                    class="w-16 h-10 text-center text-lg font-semibold text-[#0F3460] border-2 border-gray-300 rounded-lg focus:outline-none focus:border-[#0F3460]"
                  />
                  <button
                    :disabled="maxQuantityByStock != null && quantity >= maxQuantityByStock"
                    class="w-10 h-10 rounded-lg border-2 border-[#0F3460] bg-[#0F3460] text-white font-bold text-xl flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed active:bg-[#0D2A47] transition-colors"
                    @click="increment"
                  >+</button>
                  <span v-if="maxQuantityByStock" class="text-sm text-gray-600 ml-2">
                    Disponível: {{ maxQuantityByStock }}
                  </span>
                </div>
                <p v-else class="text-sm text-gray-600 mt-3">
                  Quantidade total selecionada: <strong>{{ quantity }}</strong>
                </p>
              </div>

              <!-- Resumo dos itens -->
              <div class="border border-gray-200 rounded-lg p-4 mb-4 bg-gray-50">
                <h4 class="text-sm font-semibold text-[#0F3460] mb-3">Itens selecionados</h4>
                <div v-if="detailedSelectedItems.length === 0" class="text-sm text-gray-600">
                  Nenhum item selecionado.
                </div>
                <div v-else class="space-y-2">
                  <div
                    v-for="item in detailedSelectedItems"
                    :key="item.id"
                    class="flex items-start justify-between gap-3 text-sm"
                  >
                    <div>
                      <p class="font-semibold text-[#0F3460]">{{ item.name }}</p>
                      <p class="text-gray-600">
                        {{ item.time }} • {{ item.quantity }}x {{ formatPriceOrFree(item.unitPrice) }}
                      </p>
                    </div>
                    <p class="font-semibold text-[#0F3460]">{{ formatPriceOrFree(item.unitPrice * item.quantity) }}</p>
                  </div>
                </div>
              </div>
            </div>

            <!-- =========================================================
                 IDENTIFICAÇÃO DO CLIENTE (apenas quando quantity > 0)
                 ========================================================= -->
            <div v-if="quantity > 0 && clienteReservaLogado" class="bg-white rounded-lg mb-4 overflow-hidden px-4 py-6">
              <h2 class="text-xl font-bold text-[#0F3460] mb-1">Sua conta</h2>
              <p class="text-sm text-gray-600 mb-5">
                Você está autenticado. A reserva será vinculada a este cadastro. Use o botão
                <span class="font-semibold text-[#0F3460]">Confirmar reserva</span> no resumo ao lado (ou abaixo no celular)
                para concluir.
              </p>
              <div class="p-5 bg-[#0F3460]/5 border border-[#0F3460]/20 rounded-xl">
                <p class="font-semibold text-[#0F3460]">{{ clienteReservaLogado.nome || 'Visitante' }}</p>
                <p v-if="clienteReservaLogado.email" class="text-sm text-gray-600 mt-1">{{ clienteReservaLogado.email }}</p>
              </div>
              <p v-if="submitError" class="mt-4 text-sm text-red-600">{{ submitError }}</p>
            </div>

            <div v-else-if="quantity > 0" class="bg-white rounded-lg mb-4 overflow-hidden">

              <!-- Indicador de etapas -->
              <div class="flex border-b border-gray-200">
                <div
                  class="flex-1 flex items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors"
                  :class="step === 1 ? 'text-[#0F3460] border-b-2 border-[#0F3460] bg-blue-50/50' : 'text-gray-400'"
                >
                  <span
                    class="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                    :class="step === 1 ? 'bg-[#0F3460] text-white' : (foundCustomer || step === 2 ? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-500')"
                  >
                    <CheckCircle v-if="foundCustomer || step === 2" class="w-4 h-4" />
                    <span v-else>1</span>
                  </span>
                  Identificação
                </div>
                <div
                  class="flex-1 flex items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors"
                  :class="step === 2 ? 'text-[#0F3460] border-b-2 border-[#0F3460] bg-blue-50/50' : 'text-gray-400'"
                >
                  <span
                    class="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                    :class="step === 2 ? 'bg-[#0F3460] text-white' : 'bg-gray-200 text-gray-500'"
                  >2</span>
                  Cadastro
                </div>
              </div>

              <!-- ======================================
                   STEP 1 — Busca por CPF
                   ====================================== -->
              <div v-if="step === 1" class="px-4 py-6">
                <div class="mb-6">
                  <h2 class="text-xl font-bold text-[#0F3460] mb-1">Já é cadastrado?</h2>
                  <p class="text-sm text-gray-500">
                    Caso ainda não tenha um cadastro, você pode fazê-lo rapidamente utilizando o botão abaixo.
                  </p>
                </div>

                <!-- Campo de busca de CPF -->
                <div class="mb-4">
                  <label class="block text-sm font-semibold text-gray-700 mb-2">CPF</label>
                  <div class="flex gap-3">
                    <input
                      ref="cpfSearchInputRef"
                      :value="cpfSearch"
                      @input="handleCpfSearchInput"
                      @keypress="handleCPFKeyPress"
                      @paste="handleCpfSearchPaste"
                      @keydown.enter="handleCpfSearch"
                      type="text"
                      maxlength="14"
                      placeholder="000.000.000-00"
                      :disabled="isSearching"
                      class="flex-1 px-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460] font-mono text-[#0F3460] disabled:bg-gray-50"
                    />
                    <button
                      @click="handleCpfSearch"
                      :disabled="isSearching || cpfSearch.replace(/\D/g, '').length < 11"
                      class="px-5 py-3 bg-[#0F3460] text-white rounded-lg font-semibold hover:bg-[#0D2A47] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 whitespace-nowrap"
                    >
                      <svg v-if="isSearching" class="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      <Search v-else class="w-5 h-5" />
                      {{ isSearching ? 'Buscando...' : 'Buscar' }}
                    </button>
                  </div>
                  <p v-if="searchError" class="mt-2 text-sm text-red-600">{{ searchError }}</p>
                </div>

                <!-- Resultado: cliente ENCONTRADO -->
                <transition name="fade">
                  <div v-if="foundCustomer" class="mt-2 p-5 bg-green-50 border border-green-200 rounded-xl">
                    <div class="flex items-center gap-4 mb-4">
                      <div class="w-12 h-12 rounded-full bg-[#0F3460] flex items-center justify-center text-white font-bold text-xl flex-shrink-0">
                        {{ foundCustomer.nome.charAt(0).toUpperCase() }}
                      </div>
                      <div>
                        <div class="flex items-center gap-2 mb-0.5">
                          <CheckCircle class="w-4 h-4 text-green-600" />
                          <p class="text-sm font-semibold text-green-700">Cadastro encontrado!</p>
                        </div>
                        <p class="font-bold text-[#0F3460] text-lg">{{ foundCustomer.nome }}</p>
                        <p v-if="foundCustomer.email" class="text-sm text-gray-500">{{ foundCustomer.email }}</p>
                      </div>
                    </div>
                    <button
                      @click="continueWithFoundCustomer"
                      :disabled="isSubmitting"
                      class="w-full bg-[#D4AF37] text-[#0F3460] font-bold py-3 rounded-lg hover:bg-[#c9a830] transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-base"
                    >
                      {{ isSubmitting ? 'Processando...' : 'Continuar com este cadastro' }}
                    </button>
                    <p v-if="submitError" class="mt-3 text-sm text-red-600">{{ submitError }}</p>
                  </div>
                </transition>

                <!-- Resultado: cliente NÃO encontrado -->
                <transition name="fade">
                  <div v-if="customerNotFound && !foundCustomer" class="mt-2 p-5 bg-amber-50 border border-amber-200 rounded-xl">
                    <div class="flex items-start gap-3 mb-4">
                      <UserPlus class="w-6 h-6 text-amber-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p class="font-semibold text-amber-800">Cadastro não encontrado</p>
                        <p class="text-sm text-amber-700 mt-0.5">
                          Não encontramos um cadastro para o CPF informado. Faça seu cadastro rapidamente!
                        </p>
                      </div>
                    </div>
                    <button
                      @click="goToRegistration"
                      class="w-full bg-[#0F3460] text-white font-bold py-3 rounded-lg hover:bg-[#0D2A47] transition-colors text-base"
                    >
                      Cadastrar-se
                    </button>
                  </div>
                </transition>
              </div>

              <!-- ======================================
                   STEP 2 — Formulário de Cadastro
                   ====================================== -->
              <div v-else-if="step === 2" class="px-4 py-6">
                <!-- Cabeçalho do step 2 -->
                <div class="flex items-center gap-3 mb-6">
                  <button
                    @click="goBackToSearch"
                    class="inline-flex items-center gap-1 text-sm text-[#0F3460] hover:text-[#D4AF37] transition-colors"
                  >
                    <ChevronLeft class="w-4 h-4" />
                    Voltar
                  </button>
                  <div class="h-4 w-px bg-gray-300" />
                  <h2 class="text-lg font-bold text-[#0F3460]">Criar Cadastro</h2>
                </div>

                <!-- CPF pré-preenchido (somente leitura) -->
                <div class="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-3">
                  <User class="w-5 h-5 text-[#0F3460] flex-shrink-0" />
                  <div>
                    <p class="text-xs text-gray-500">CPF informado</p>
                    <p class="font-mono font-semibold text-[#0F3460]">{{ cpfSearch }}</p>
                  </div>
                </div>

                <form ref="formRef" @submit.prevent="handleSubmit" class="space-y-4">
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-sm font-semibold text-gray-700 mb-2">
                        <User class="w-4 h-4 inline mr-1" />
                        Primeiro Nome <span class="text-red-500">*</span>
                      </label>
                      <input
                        ref="firstInputRef"
                        v-model="formData.firstName"
                        type="text"
                        required
                        class="w-full px-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
                        placeholder="João"
                      />
                    </div>
                    <div>
                      <label class="block text-sm font-semibold text-gray-700 mb-2">
                        Último Nome <span class="text-red-500">*</span>
                      </label>
                      <input
                        v-model="formData.lastName"
                        type="text"
                        required
                        class="w-full px-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
                        placeholder="Silva"
                      />
                    </div>
                  </div>

                  <ClienteDocumentoFields
                    v-model:nacionalidade="formData.nacionalidade"
                    v-model:documento="formData.documento"
                  />

                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-sm font-semibold text-gray-700 mb-2">
                        <Mail class="w-4 h-4 inline mr-1" />
                        Email <span class="text-red-500">*</span>
                      </label>
                      <input
                        v-model="formData.email"
                        type="email"
                        required
                        class="w-full px-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
                        placeholder="joao@example.com"
                      />
                    </div>
                    <div>
                      <label class="block text-sm font-semibold text-gray-700 mb-2">
                        <Phone class="w-4 h-4 inline mr-1" />
                        Telefone
                      </label>
                      <input
                        :value="formData.phone"
                        @input="handlePhoneInput"
                        @keypress="handlePhoneKeyPress"
                        @paste="handlePhonePaste"
                        type="tel"
                        maxlength="15"
                        class="w-full px-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
                        placeholder="(95) 98765-4321"
                      />
                    </div>
                  </div>

                  <div>
                    <label class="block text-sm font-semibold text-gray-700 mb-2">
                      <Calendar class="w-4 h-4 inline mr-1" />
                      Data de nascimento <span class="text-red-500">*</span>
                    </label>
                    <input
                      v-model="formData.data_nascimento"
                      type="date"
                      name="data_nascimento"
                      autocomplete="bday"
                      required
                      :max="maxBirthDate"
                      class="w-full px-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
                    />
                  </div>

                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-sm font-semibold text-gray-700 mb-2">
                        <Lock class="w-4 h-4 inline mr-1" />
                        Senha <span class="text-red-500">*</span>
                      </label>
                      <div class="relative">
                        <input
                          v-model="formData.senha"
                          :type="showPassword ? 'text' : 'password'"
                          autocomplete="new-password"
                          minlength="6"
                          required
                          class="w-full px-4 py-3 pr-12 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
                          placeholder="Mínimo 6 caracteres"
                        />
                        <button
                          type="button"
                          class="absolute right-3 top-3.5 text-gray-400 hover:text-[#0F3460]"
                          @click="showPassword = !showPassword"
                        >
                          <EyeOff v-if="showPassword" class="w-5 h-5" />
                          <Eye v-else class="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <label class="block text-sm font-semibold text-gray-700 mb-2">
                        <Lock class="w-4 h-4 inline mr-1" />
                        Confirmar senha <span class="text-red-500">*</span>
                      </label>
                      <div class="relative">
                        <input
                          v-model="formData.senhaConfirmacao"
                          :type="showPasswordConfirm ? 'text' : 'password'"
                          autocomplete="new-password"
                          minlength="6"
                          required
                          class="w-full px-4 py-3 pr-12 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
                          placeholder="Repita a senha"
                        />
                        <button
                          type="button"
                          class="absolute right-3 top-3.5 text-gray-400 hover:text-[#0F3460]"
                          @click="showPasswordConfirm = !showPasswordConfirm"
                        >
                          <EyeOff v-if="showPasswordConfirm" class="w-5 h-5" />
                          <Eye v-else class="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <!-- Termos -->
                  <div class="pt-2">
                    <label class="flex items-start gap-3 cursor-pointer">
                      <input
                        v-model="formData.acceptTerms"
                        type="checkbox"
                        required
                        class="mt-1 w-5 h-5 rounded border-gray-300 text-[#0F3460] focus:ring-2 focus:ring-[#0F3460]"
                      />
                      <span class="text-sm text-gray-700">
                        Li e concordo com o
                        <a href="#" class="text-[#0F3460] hover:underline font-semibold">termo de aceitação de compra do ingresso</a>.
                      </span>
                    </label>
                  </div>

                  <!-- Aviso -->
                  <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                    <p class="text-sm text-yellow-800">
                      Em caso de ausência no horário reservado, o usuário ficará bloqueado por 30 dias para novas reservas.
                    </p>
                  </div>

                  <p v-if="submitError" class="text-sm text-red-600">{{ submitError }}</p>
                </form>
              </div>
            </div>
            <!-- fim identificação -->

          </div>
          <!-- fim coluna principal -->

          <!-- Sidebar (desktop) -->
          <div class="hidden lg:block">
            <div class="bg-gradient-to-br from-[#0F3460] to-[#2E8BC0] rounded-2xl p-6 text-white sticky top-24 shadow-xl">
              <h3 class="text-xl font-bold mb-6">Resumo da Reserva</h3>

              <div class="space-y-4 mb-6 pb-6 border-b border-white/20">
                <div>
                  <p class="text-sm text-white/80 mb-1">Evento</p>
                  <p class="font-semibold text-sm">{{ summaryEventTitle }}</p>
                </div>
                <div>
                  <p class="text-sm text-white/80 mb-1">Data</p>
                  <p class="font-semibold text-sm">{{ eventDate }}</p>
                </div>
              </div>

              <div class="space-y-3 mb-6">
                <div
                  v-for="item in detailedSelectedItems"
                  :key="`sidebar-${item.id}`"
                  class="text-sm"
                >
                  <div class="flex justify-between gap-3">
                    <span>{{ item.name }} ({{ item.quantity }}x)</span>
                    <span>{{ formatPriceOrFree(item.unitPrice * item.quantity) }}</span>
                  </div>
                  <p v-if="item.time" class="mt-1 text-xs text-white/80">{{ item.time }}</p>
                </div>
                <div class="flex justify-between text-xs text-white/80">
                  <span>Quantidade total</span>
                  <span>{{ totalQuantityLabel }}</span>
                </div>
              </div>

              <div class="border-t border-white/20 pt-4 mb-6">
                <div class="flex justify-between text-lg font-bold">
                  <span>Total</span>
                  <span>{{ formatPriceOrFree(total) }}</span>
                </div>
              </div>

              <Button
                :disabled="quantity === 0 || isSubmitting || isSearching"
                class="w-full bg-[#D4AF37] text-[#0F3460] hover:bg-white font-bold text-base py-3 disabled:opacity-50 disabled:cursor-not-allowed mb-4"
                @click="submitForm"
              >
                {{ primaryButtonLabel }}
              </Button>

              <div class="bg-green-50/10 border border-green-200/30 rounded-lg p-3 flex items-start gap-2">
                <Lock class="w-4 h-4 text-green-300 flex-shrink-0 mt-0.5" />
                <p class="text-xs text-white/90">
                  Sua reserva está segura. Você receberá confirmação por email após a compra.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>

    <!-- Botão fixo mobile -->
    <div class="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 p-4 z-50 md:hidden">
      <div class="flex items-center justify-between mb-2">
        <div>
          <p class="text-xs text-gray-600">Total</p>
          <p class="text-lg font-bold text-[#0F3460]">{{ formatPriceOrFree(total) }}</p>
        </div>
        <div v-if="quantity > 0" class="text-right">
          <p class="text-xs text-gray-600">{{ totalQuantityLabel }}</p>
        </div>
      </div>
      <Button
        :disabled="quantity === 0 || isSubmitting || isSearching"
        class="w-full bg-[#2D6A4F] text-white hover:bg-[#1e4a37] font-bold text-base py-3 disabled:opacity-50 disabled:cursor-not-allowed"
        @click="submitForm"
      >
        {{ primaryButtonLabel }}
      </Button>
    </div>

    <Footer />

    <ConfirmDialog
      v-model:visible="cpfLimitDialogVisible"
      title="Limite de ingressos"
      :message="cpfLimitDialogMessage"
      confirm-label="Entendi"
      alert-only
    />
  </div>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
