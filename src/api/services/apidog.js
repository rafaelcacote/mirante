import ENDPOINTS from '../endpoints.js'
const DEFAULT_FALLBACK_IMAGE = new URL('../../assets/images/logo_mirante.png', import.meta.url).href

const isDevelopment = import.meta.env.DEV
// Base URL aponta para o proxy Laravel — cobre /api/events, /api/operadores, etc.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || (isDevelopment ? '/api' : '/api')
const USE_SERVER_SIDE_AUTH = true
const DEFAULT_ASSET_BASE_URL = 'https://app.buysystem.com.br/uploads'

// Token UNIT (curta duracao) fornecido pelo administrador para chamar /auth/token_site
const RAW_UNIT_TOKEN =
  import.meta.env.VITE_BUYSYSTEM_UNIT_TOKEN ||
  import.meta.env.VITE_BUYSYSTEM_MASTER_TOKEN ||
  import.meta.env.VITE_BUYSYSTEM_TOKEN ||
  ''
const UNIT_TOKEN = String(RAW_UNIT_TOKEN).replace(/^Bearer\s+/i, '').trim()
const TOKEN_TYPE = import.meta.env.VITE_BUYSYSTEM_TOKEN_TYPE || 'site'
const DEFAULT_PDV_ID = import.meta.env.VITE_PDV_ID || ''
const ACCESS_MINUTES = Number(import.meta.env.VITE_BUYSYSTEM_ACCESS_MINUTES || 60)
const REFRESH_DAYS = Number(import.meta.env.VITE_BUYSYSTEM_REFRESH_DAYS || 30)
const TOKEN_DESCRIPTION = import.meta.env.VITE_BUYSYSTEM_TOKEN_DESCRIPTION || 'WEB ADMIN'

const STORAGE_KEY = 'buysystem_token_state'
const UNIT_TOKEN_STORAGE_KEY = 'buysystem_unit_token_hash'
const TOKEN_RENEW_WINDOW_MS = 2 * 60 * 1000
const TOKEN_MAINTENANCE_INTERVAL_MS = 60 * 1000

const tokenState = {
  accessToken: '',
  refreshToken: '',
  expiresAt: 0,
  refreshExpiresAt: 0,
}

let tokenPromise = null
let maintenancePromise = null
let maintenanceTimerId = null

export const CLIENTE_LOGIN_ERROR_MESSAGE = 'E-mail ou senha incorretos.'

/** Normaliza data de nascimento para `YYYY-MM-DD` (formato esperado pela API). */
export function normalizeDataNascimento(value) {
  const input = String(value || '').trim()
  if (!input) return null

  const iso = input.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) {
    const year = Number(iso[1])
    const month = Number(iso[2])
    const day = Number(iso[3])
    const date = new Date(year, month - 1, day)
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
    if (date > new Date()) return null
    return `${iso[1]}-${iso[2]}-${iso[3]}`
  }

  const br = input.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (br) {
    return normalizeDataNascimento(`${br[3]}-${br[2]}-${br[1]}`)
  }

  const isoDateTime = input.match(/^(\d{4})-(\d{2})-(\d{2})[ T]/)
  if (isoDateTime) {
    return normalizeDataNascimento(`${isoDateTime[1]}-${isoDateTime[2]}-${isoDateTime[3]}`)
  }

  return null
}

/** Valor para `<input type="date">` a partir da API ou sessão. */
export function formatDataNascimentoForInput(value) {
  return normalizeDataNascimento(value) || ''
}

export function pickDataNascimentoFromProfile(profile) {
  if (!profile || typeof profile !== 'object') return null
  const raw =
    profile.data_nascimento ??
    profile.dataNascimento ??
    profile.dt_nascimento ??
    profile.dtNascimento ??
    profile.nascimento ??
    profile.birth_date ??
    profile.birthDate ??
    null
  return normalizeDataNascimento(raw)
}

function normalizeStoredClienteDocumento(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/[A-Za-z]/.test(raw)) return raw.toUpperCase()
  return raw.replace(/\D/g, '')
}

function normalizeDocumentoQuery(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/[A-Za-z]/.test(raw)) return raw.toUpperCase()
  return raw.replace(/\D/g, '')
}

const CLIENTE_DOCUMENTO_STORAGE_KEY = 'mirante_cliente_documento'

function saveClienteDocumentoLocal({ email, documento, estrangeiro }) {
  const doc = String(documento || '').trim()
  if (!doc) return
  try {
    localStorage.setItem(
      CLIENTE_DOCUMENTO_STORAGE_KEY,
      JSON.stringify({
        email: String(email || '').trim().toLowerCase(),
        documento: estrangeiro ? doc.toUpperCase() : normalizeStoredClienteDocumento(doc),
        estrangeiro: Boolean(estrangeiro),
        savedAt: Date.now(),
      }),
    )
  } catch {
    // ignore quota errors
  }
}

function readClienteDocumentoLocal(email) {
  try {
    const raw = localStorage.getItem(CLIENTE_DOCUMENTO_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const savedEmail = String(parsed.email || '').trim().toLowerCase()
    const currentEmail = String(email || '').trim().toLowerCase()
    if (savedEmail && currentEmail && savedEmail !== currentEmail) return null
    return parsed
  } catch {
    return null
  }
}

function resolveClienteDocumento(cliente, options = {}) {
  const apiPassaporte = String(cliente?.passaporte || cliente?.passaport || '').trim().toUpperCase()
  if (apiPassaporte) {
    return { cpf: apiPassaporte, passaporte: apiPassaporte, estrangeiro: true }
  }

  const apiCpfRaw = String(cliente?.cpf || '').trim()
  if (/[A-Za-z]/.test(apiCpfRaw)) {
    const doc = apiCpfRaw.toUpperCase()
    return { cpf: doc, passaporte: doc, estrangeiro: true }
  }

  const apiCpf = normalizeStoredClienteDocumento(apiCpfRaw)
  const explicitEstrangeiro = Boolean(cliente?.estrangeiro ?? options.estrangeiro)
  const stored = readClienteDocumentoLocal(options.email || cliente?.email)
  if (stored?.estrangeiro && stored.documento) {
    const storedDoc = String(stored.documento).trim().toUpperCase()
    const apiDigits = apiCpf.replace(/\D/g, '')
    const storedDigits = storedDoc.replace(/\D/g, '')
    if (!apiCpf || apiDigits === storedDigits || storedDoc === apiCpfRaw.toUpperCase()) {
      return { cpf: storedDoc, passaporte: storedDoc, estrangeiro: true }
    }
  }

  if (explicitEstrangeiro && options.fallbackDocumento) {
    const fallback = String(options.fallbackDocumento).trim().toUpperCase()
    if (fallback) {
      return { cpf: fallback, passaporte: fallback, estrangeiro: true }
    }
  }

  return { cpf: apiCpf, passaporte: '', estrangeiro: false }
}

function looksLikeHtmlErrorBody(text) {
  const raw = String(text || '').trim()
  if (!raw) return false
  if (/^\s*<!doctype/i.test(raw) || /^\s*<html[\s>]/i.test(raw)) return true
  if (/<title>\s*404/i.test(raw) || /class="title">\s*404/i.test(raw)) return true
  return false
}

function sanitizeApiErrorMessage(message, status) {
  const raw = String(message || '').trim()
  if (!raw || looksLikeHtmlErrorBody(raw)) {
    return status ? `Erro HTTP ${status}` : 'Erro na requisição'
  }
  if (raw.length > 400) {
    return status ? `Erro HTTP ${status}` : 'Erro na requisição'
  }
  return raw
}

function isAuthErrorMessage(message) {
  const msg = String(message || '').toLowerCase()
  return (
    msg.includes('token') ||
    msg.includes('inativo') ||
    msg.includes('inactive') ||
    msg.includes('expirado') ||
    msg.includes('expired') ||
    msg.includes('unauthorized') ||
    msg.includes('não autorizado') ||
    msg.includes('nao autorizado') ||
    msg.includes('401')
  )
}

function loadTokenState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    tokenState.accessToken = parsed.accessToken || ''
    tokenState.refreshToken = parsed.refreshToken || ''
    tokenState.expiresAt = parsed.expiresAt || 0
    tokenState.refreshExpiresAt = parsed.refreshExpiresAt || 0
  } catch {
    // ignora localStorage invalido
  }
}

function saveTokenState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tokenState))
}

function clearTokenState() {
  tokenState.accessToken = ''
  tokenState.refreshToken = ''
  tokenState.expiresAt = 0
  tokenState.refreshExpiresAt = 0
  localStorage.removeItem(STORAGE_KEY)
}

// Verifica se o UNIT_TOKEN mudou e limpa o estado se necessário
function checkUnitTokenChanged() {
  try {
    // Cria um hash simples do UNIT_TOKEN atual (primeiros e últimos caracteres)
    let currentTokenHash = ''
    if (UNIT_TOKEN) {
      const token = String(UNIT_TOKEN).trim()
      const len = token.length
      // Usa primeiros 10 e últimos 10 caracteres como hash
      currentTokenHash = len > 20 
        ? token.slice(0, 10) + token.slice(-10)
        : token
    }
    
    const storedTokenHash = localStorage.getItem(UNIT_TOKEN_STORAGE_KEY)
    
    // Se o token mudou, limpa o estado antigo
    if (storedTokenHash && storedTokenHash !== currentTokenHash && currentTokenHash) {
      console.warn('[BuySystem] UNIT_TOKEN mudou, limpando tokens antigos')
      clearTokenState()
    }
    
    // Salva o hash do token atual
    if (currentTokenHash) {
      localStorage.setItem(UNIT_TOKEN_STORAGE_KEY, currentTokenHash)
    } else if (storedTokenHash) {
      // Se não há token mas havia um antes, limpa
      clearTokenState()
      localStorage.removeItem(UNIT_TOKEN_STORAGE_KEY)
    }
  } catch {
    // Ignora erros de localStorage
  }
}

class BuySystemClient {
  constructor() {
    this.baseURL = API_BASE_URL
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseURL}${endpoint}`
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    }
    // `same-origin` leva o cookie de sessão do Laravel: é por ele que o
    // servidor sabe quem está logado em operação feita em nome do cliente.
    const config = { ...options, headers, mode: 'cors', credentials: 'same-origin' }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 30000)
    config.signal = controller.signal

    try {
      const response = await fetch(url, config)
      clearTimeout(timeoutId)
      if (!response.ok) {
        const text = await response.text()
        let message = text || `HTTP ${response.status}`
        let errorData = null
        try {
          const json = JSON.parse(text)
          message = json.message || json.errorMessage || message
          errorData = json
        } catch {
          // resposta nao-json
        }
        message = sanitizeApiErrorMessage(message, response.status)

        // Detecta se é erro de UNIT token expirado
        const isUnitTokenExpired = 
          message?.toLowerCase().includes('unit token') ||
          message?.toLowerCase().includes('buysystem_unit_token') ||
          message?.toLowerCase().includes('token inativo') ||
          errorData?.unit_token_expired === true ||
          (response.status === 401 && message?.toLowerCase().includes('token'))
        
        if (isUnitTokenExpired) {
          throw new Error(
            '🔑 Token UNIT expirado!\n\n' +
            'O token de autenticação expirou (dura apenas 10 minutos).\n\n' +
            'Para renovar, execute no backend Laravel:\n' +
            '  php artisan buysystem:refresh-unit-token\n\n' +
            'Ou manualmente no PowerShell:\n' +
            '  Invoke-WebRequest -Method POST -Uri "https://api.miranteedileusaloz.com.br/scripts/gerar_token_admin.php"\n\n' +
            'Erro original: ' + message
          )
        }
        
        // O `code` é o que permite decidir entre "prazo vencido" e "procure a
        // bilheteria". Sem ele sobra uma mensagem genérica para tudo.
        const error = new Error(message)
        error.status = response.status
        error.code = errorData?.code || ''
        error.data = errorData?.data ?? null
        throw error
      }
      const type = response.headers.get('content-type') || ''
      if (type.includes('application/json')) return await response.json()
      return await response.text()
    } catch (error) {
      clearTimeout(timeoutId)
      if (error.name === 'AbortError') throw new Error('Timeout: a requisicao demorou mais de 30 segundos')
      if (error.message?.includes('Failed to fetch') || error.name === 'TypeError') {
        throw new Error('Erro de rede/CORS ao conectar na API BuySystem')
      }
      throw error
    }
  }
}

const http = new BuySystemClient()

function extractAuthData(response) {
  return response?.data || response
}

function applyTokenData(data) {
  tokenState.accessToken = data?.access_token || tokenState.accessToken
  tokenState.refreshToken = data?.refresh_token || tokenState.refreshToken

  const now = Date.now()
  const accessMinutes = Number(data?.expires_in_minutes ?? ACCESS_MINUTES)
  const refreshDays = Number(data?.refresh_expires_in_days ?? REFRESH_DAYS)
  tokenState.expiresAt = now + accessMinutes * 60 * 1000
  tokenState.refreshExpiresAt = now + refreshDays * 24 * 60 * 60 * 1000
  saveTokenState()
}

async function generateInitialToken() {
  if (!UNIT_TOKEN) {
    throw new Error(
      'VITE_BUYSYSTEM_UNIT_TOKEN nao configurado (token unitario de curta duracao fornecido pelo administrador)'
    )
  }

  // Limpa tokens antigos antes de gerar novo
  clearTokenState()

  try {
    const response = await http.request(ENDPOINTS.AUTH.TOKEN_SITE, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UNIT_TOKEN}`,
      },
      body: JSON.stringify({
        tipo: TOKEN_TYPE, // "site" ou "admin" conforme documentacao atual
        access_minutes: ACCESS_MINUTES,
        refresh_days: REFRESH_DAYS,
        descricao: TOKEN_DESCRIPTION,
      }),
    })

    applyTokenData(extractAuthData(response))
  } catch (error) {
    // Se o UNIT_TOKEN estiver inválido, limpa tudo e relança erro mais claro
    clearTokenState()
    const errorMsg = error?.message || 'Erro desconhecido'
    
    if (isAuthErrorMessage(errorMsg)) {
      throw new Error(
        `Token UNIT inválido ou expirado. Verifique se o VITE_BUYSYSTEM_UNIT_TOKEN no .env está correto. Erro: ${errorMsg}`
      )
    }
    
    throw error
  }
}

async function refreshAccessToken() {
  if (!tokenState.refreshToken) {
    await generateInitialToken()
    return
  }

  const refreshPayload = JSON.stringify({
    refresh_token: tokenState.refreshToken,
  })

  // A API pode validar o refresh com token de site atual OU token master.
  // Tentamos ambas as estrategias para evitar "Token invalido" em retorno de idle/sleep.
  const authCandidates = [tokenState.accessToken, UNIT_TOKEN].filter(Boolean)
  let lastError = null

  for (const candidate of authCandidates) {
    try {
      const response = await http.request(ENDPOINTS.AUTH.REFRESH, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${candidate}`,
        },
        body: refreshPayload,
      })
      applyTokenData(extractAuthData(response))
      return
    } catch (error) {
      lastError = error
      if (!isAuthErrorMessage(error?.message)) throw error
    }
  }

  // Ultima tentativa sem Authorization (algumas implementacoes aceitam somente refresh_token)
  try {
    const response = await http.request(ENDPOINTS.AUTH.REFRESH, {
      method: 'POST',
      body: refreshPayload,
    })
    applyTokenData(extractAuthData(response))
    return
  } catch (error) {
    lastError = error
  }

  throw lastError || new Error('Falha ao renovar token')
}

async function ensureValidAccessToken() {
  const now = Date.now()

  if (tokenState.accessToken && now < tokenState.expiresAt - TOKEN_RENEW_WINDOW_MS) return tokenState.accessToken

  if (!tokenPromise) {
    tokenPromise = (async () => {
      try {
        if (!tokenState.accessToken) {
          await generateInitialToken()
        } else {
          try {
            await refreshAccessToken()
          } catch {
            clearTokenState()
            await generateInitialToken()
          }
        }
      } finally {
        tokenPromise = null
      }
    })()
  }

  await tokenPromise
  return tokenState.accessToken
}

async function runTokenMaintenance() {
  if (maintenancePromise) return maintenancePromise

  maintenancePromise = (async () => {
    const now = Date.now()
    const hasAnyToken = Boolean(tokenState.accessToken || tokenState.refreshToken)
    if (!hasAnyToken) return

    // Refresh token expirado: limpa estado para forcar novo fluxo de geracao.
    if (tokenState.refreshExpiresAt && now >= tokenState.refreshExpiresAt) {
      clearTokenState()
      return
    }

    // Se access token expira em breve, renova.
    if (tokenState.accessToken && now >= tokenState.expiresAt - TOKEN_RENEW_WINDOW_MS) {
      try {
        await refreshAccessToken()
      } catch {
        clearTokenState()
        await generateInitialToken()
      }
    }
  })()

  try {
    await maintenancePromise
  } finally {
    maintenancePromise = null
  }
}

function startTokenMaintenance() {
  if (maintenanceTimerId) return

  // Tick recorrente: garante renovacao mesmo com usuario inativo.
  maintenanceTimerId = window.setInterval(() => {
    runTokenMaintenance().catch(() => {
      // Falhas serao tratadas na proxima chamada autenticada.
    })
  }, TOKEN_MAINTENANCE_INTERVAL_MS)

  // Ao voltar para a aba ou foco da janela, tenta renovar imediatamente.
  const onWake = () => {
    runTokenMaintenance().catch(() => {
      // Ignora erro aqui; chamada de negocio tratara.
    })
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onWake()
  })
  window.addEventListener('focus', onWake)
}

async function authorizedRequest(endpoint, options = {}) {
  if (USE_SERVER_SIDE_AUTH) {
    return http.request(endpoint, {
      method: options.method || 'GET',
      body: options.body,
      headers: {
        ...(options.headers || {}),
      },
    })
  }

  const run = async () => {
    const accessToken = await ensureValidAccessToken()
    return http.request(endpoint, {
      method: options.method || 'GET',
      body: options.body,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${accessToken}`,
      },
    })
  }

  try {
    return await run()
  } catch (error) {
    const isAuthError = isAuthErrorMessage(error?.message)

    // Se o token salvo estiver invalido, limpa o cache local e tenta 1 vez de novo.
    if (!isAuthError) throw error

    // Limpa o estado do token para forçar regeneração
    clearTokenState()

    // Gera um novo token e tenta novamente
    try {
      const accessToken = await ensureValidAccessToken()
      return http.request(endpoint, {
        method: options.method || 'GET',
        body: options.body,
        headers: {
          ...(options.headers || {}),
          Authorization: `Bearer ${accessToken}`,
        },
      })
    } catch {
      // Se ainda falhar após regenerar o token, lança o erro original
      throw error
    }
  }
}

async function authorizedGet(endpoint) {
  return authorizedRequest(endpoint, { method: 'GET' })
}

async function authorizedPost(endpoint, payload) {
  return authorizedRequest(endpoint, {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  })
}

async function requestFirstSuccess(candidates, requester) {
  const errors = []
  for (const endpoint of candidates) {
    try {
      return await requester(endpoint)
    } catch (error) {
      errors.push(error?.message || String(error))
    }
  }
  throw new Error(`Nenhum endpoint respondeu com sucesso: ${errors.join(' | ')}`)
}

function formatDate(value) {
  if (!value) return ''
  try {
    const input = String(value).trim()
    let d = null

    // Evita deslocamento de fuso quando a API envia apenas YYYY-MM-DD.
    const dateOnlyMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1])
      const month = Number(dateOnlyMatch[2]) - 1
      const day = Number(dateOnlyMatch[3])
      d = new Date(year, month, day)
    }

    // Trata datetime sem timezone em formato "YYYY-MM-DD HH:MM[:SS]".
    if (!d) {
      const dateTimeMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/)
      if (dateTimeMatch) {
        const year = Number(dateTimeMatch[1])
        const month = Number(dateTimeMatch[2]) - 1
        const day = Number(dateTimeMatch[3])
        const hour = Number(dateTimeMatch[4])
        const minute = Number(dateTimeMatch[5])
        const second = Number(dateTimeMatch[6] || 0)
        d = new Date(year, month, day, hour, minute, second)
      }
    }

    if (!d) d = new Date(input)
    if (isNaN(d.getTime())) return String(value)
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
  } catch {
    return String(value)
  }
}

function formatTime(value) {
  if (!value) return ''
  if (/^\d{2}:\d{2}$/.test(String(value))) return String(value)
  if (/^\d{2}:\d{2}:\d{2}$/.test(String(value))) return String(value).slice(0, 5)
  try {
    const t = new Date(value)
    if (isNaN(t.getTime())) return String(value)
    return t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return String(value)
  }
}

/** Extrai horário no formato HH:MM de uma string como "Entrada 15:00" */
function extractTimeFromName(name) {
  if (!name) return null
  const match = String(name).match(/\b(\d{2}:\d{2})\b/)
  return match ? match[1] : null
}

function fallbackImage() {
  return DEFAULT_FALLBACK_IMAGE
}

function resolveEventImage(raw) {
  // A API pode retornar a imagem como:
  // - string direta em `logo`
  // - objeto em `logo` (ex.: { url: '...' })
  // - outros nomes legados (imagem_url/imagem/image)
  const logoRaw = raw?.logo
  const logoUrlCandidate =
    typeof logoRaw === 'string'
      ? logoRaw
      : typeof logoRaw === 'object' && logoRaw
        ? logoRaw.url || logoRaw.path || logoRaw.href
        : ''

  const candidate = String(
    raw?.imagem_url ||
      raw?.imagem ||
      raw?.image ||
      logoUrlCandidate ||
      logoRaw ||
      '',
  )
    .trim()
    .replace(/\\/g, '/')

  if (!candidate || candidate === '[object Object]') return fallbackImage()

  // Quando vier do host de imagens do BuySystem, proxy-a via backend
  // para evitar bloqueios de hotlink/headers no navegador.
  const imgHostMatch = candidate.match(/^https?:\/\/img\.buysystem\.com\.br\/(.+)$/i)
  if (imgHostMatch && imgHostMatch[1]) {
    const path = `/${imgHostMatch[1]}`
    return `/api/buysystem/image?path=${encodeURIComponent(path)}`
  }

  // Ja veio URL completa da API
  if (/^https?:\/\//i.test(candidate)) return candidate
  if (candidate.startsWith('//')) return `https:${candidate}`

  // Alguns payloads retornam "App.buysystem.com.br/uploads/..." sem protocolo.
  if (/^[\w.-]+\.[a-z]{2,}(?:\/|$)/i.test(candidate)) return `https://${candidate}`

  // Quando vier "/uploads/arquivo.jpg", monta direto no host padrao.
  if (/^\/?uploads\//i.test(candidate)) {
    const path = candidate.replace(/^\/+/, '')
    return `https://app.buysystem.com.br/${path}`
  }

  // Quando a API devolve so o nome do arquivo (ex: "685c155291c98.png"),
  // tentamos montar via base configuravel.
  const assetBase = (import.meta.env.VITE_BUYSYSTEM_ASSET_BASE_URL || DEFAULT_ASSET_BASE_URL).trim()
  if (assetBase) {
    const base = assetBase.endsWith('/') ? assetBase.slice(0, -1) : assetBase
    let path = candidate.replace(/^\/+/, '')

    // Evita duplicar "/uploads" quando base ja aponta para esse diretorio.
    if (/\/uploads$/i.test(base)) {
      path = path.replace(/^uploads\//i, '')
    }

    path = path.startsWith('/') ? path : `/${path}`
    return `${base}${path}`
  }

  return fallbackImage()
}

/** Capacidade / disponíveis: envelope `estatisticas` (listar) ou campos legados no raiz. */
function resolveEventCapacityAvailable(raw) {
  const stats = raw?.estatisticas && typeof raw.estatisticas === 'object' ? raw.estatisticas : null
  const capFromStats = stats != null ? Number(stats.capacidade_total) : NaN
  if (Number.isFinite(capFromStats) && capFromStats > 0) {
    const sold = Math.min(capFromStats, Math.max(0, Number(stats.vendidos_total) || 0))
    return { capacity: capFromStats, available: Math.max(0, capFromStats - sold) }
  }
  const rawCapacity = raw.capacidade ?? raw.total_vagas ?? raw.capacity
  const capacity = Number(rawCapacity)
  const available = Number(raw.disponivel || raw.vagas_disponiveis || raw.available || 0)
  return { capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : null, available }
}

function badgeForEvent(raw) {
  const genero = String(raw?.genero || '').trim()
  if (genero) return genero
  const { capacity, available } = resolveEventCapacityAvailable(raw)
  const price = Number(raw.preco || raw.valor || raw.price || raw?.estatisticas?.valor_min || 0)
  if (price === 0) return 'Gratuito'
  if (capacity > 0 && ((capacity - available) / capacity) * 100 >= 80) return 'Quase Lotado'
  return ''
}

function mapEvent(raw) {
  const cityUf = [raw.cidade, raw.uf].filter(Boolean).join(' - ')
  const location = raw.local || raw.localizacao || raw.location || cityUf || ''
  const local = String(raw.local ?? '').trim()
  const eventStartDate = raw.data_inicio || raw.data || raw.data_evento || raw.date
  const eventStartTime = raw.hora_inicio || raw.horario_inicio || raw.hora || raw.horario || raw.time
  const { capacity, available } = resolveEventCapacityAvailable(raw)
  const stats = raw?.estatisticas && typeof raw.estatisticas === 'object' ? raw.estatisticas : null
  const valorMin = Number(stats?.valor_min)
  const valorMax = Number(stats?.valor_max)
  const normalizedValorMin = Number.isFinite(valorMin) ? valorMin : Number(raw.preco || raw.valor || raw.price || 0)
  const normalizedValorMax = Number.isFinite(valorMax) ? valorMax : normalizedValorMin
  const limiteCpf = Number(raw?.limite_cpf)
  const googleMapsLink = String(raw?.link_google_maps || raw?.google_maps_link || '').trim()

  const mantemOnline = raw?.mantem_online == null ? true : isApiFlagOn(raw.mantem_online)
  const mantemOnlineMsg = String(raw?.mantem_online_msg || '').trim()

  return {
    id: raw.evento_id || raw.id || raw.codigo || raw.slug || Date.now(),
    title: raw.titulo || raw.nome || raw.title || 'Evento sem titulo',
    // Campos principais da API atual: data_inicio e hora_inicio
    date: formatDate(eventStartDate),
    time: formatTime(eventStartTime),
    location,
    /** Nome do local exatamente como vem em `local` na API (ex.: venue). */
    local,
    capacity,
    available,
    price: normalizedValorMin,
    valorMin: normalizedValorMin,
    valorMax: normalizedValorMax,
    limiteCpf: Number.isFinite(limiteCpf) && limiteCpf > 0 ? limiteCpf : null,
    genero: String(raw?.genero || '').trim(),
    image: resolveEventImage(raw),
    badge: badgeForEvent(raw),
    linkGoogleMaps: googleMapsLink,
    descricao: raw.descricao || raw.description || '',
    mantemOnline,
    mantemOnlineMsg,
    pdv_id: raw.pdv_id || DEFAULT_PDV_ID,
    raw,
  }
}

function mapSession(raw) {
  const available = Number(raw.disponivel ?? raw.vagas_disponiveis ?? raw.available ?? raw.quantidade_disponivel ?? 0)
  const capacity = Number(raw.capacidade ?? raw.total_vagas ?? raw.capacity ?? raw.quantidade_total ?? available)
  const startsAt = raw.data_hora || raw.inicio || raw.starts_at || raw.data_inicio || raw.hora_inicio || raw.hora
  return {
    id: raw.setor_id || raw.horario_id || raw.sessao_id || raw.id || raw.codigo,
    name: raw.nome || raw.titulo || raw.setor || raw.horario || `Entrada ${formatTime(startsAt)}`,
    time: formatTime(startsAt),
    date: formatDate(raw.data || raw.data_inicio || startsAt),
    available,
    capacity,
    isAvailable: available > 0 && !raw.esgotado && !raw.inativo,
    price: Number(raw.preco ?? raw.valor ?? raw.price ?? 0),
    raw,
  }
}

function isApiFlagOn(value) {
  return value === true || value === 1 || value === '1'
}

function mapAvailableTicket(raw) {
  const lotes = Array.isArray(raw.lotes) ? raw.lotes : []
  const apiMessage = String(raw?.mensagem || '').trim()
  // Setor sem ingressos, só com mensagem (ex.: "Ingressos esgotados!")
  const isSectorMessageOnly =
    Array.isArray(raw.ingressos) &&
    raw.ingressos.length === 0 &&
    Boolean(apiMessage) &&
    lotes.length === 0

  if (isSectorMessageOnly) {
    const setorNome = String(raw.nome || raw.setor_nome || raw.setor || '').trim()
    return {
      id: raw.ticket_compound_id || raw.setor_id || raw.id || raw.horario_id || raw.codigo,
      // Backend: se mensagem estiver preenchida, usa no lugar do nome do ingresso
      name: apiMessage,
      setorNome,
      loteNome: '',
      description: '',
      time: formatTime(raw.hora || raw.horario || raw.nome),
      available: 0,
      capacity: 0,
      isAvailable: false,
      price: 0,
      lote_id: null,
      showSoldOut: true,
      soldOutMessage: apiMessage,
      raw,
    }
  }

  // Prefere lote ativo COM estoque; só depois ativo sem estoque / com estoque / primeiro.
  const selectedLote =
    lotes.find((lote) => Number(lote?.ativo ?? 1) === 1 && Number(lote?.quantidade ?? 0) > 0) ||
    lotes.find((lote) => Number(lote?.ativo ?? 1) === 1) ||
    lotes.find((lote) => Number(lote?.quantidade ?? 0) > 0) ||
    lotes[0] ||
    null

  const loteQty = selectedLote?.quantidade
  const hasExplicitStock =
    raw.disponivel != null ||
    raw.vagas_disponiveis != null ||
    raw.available != null ||
    raw.quantidade_disponivel != null ||
    raw.qtd_disponivel != null ||
    raw.estoque != null ||
    loteQty != null ||
    raw.quantidade != null

  const available = Number(
    raw.disponivel ??
      raw.vagas_disponiveis ??
      raw.available ??
      raw.quantidade_disponivel ??
      raw.qtd_disponivel ??
      raw.estoque ??
      loteQty ??
      raw.quantidade ??
      0
  )
  const capacity = Number(
    raw.capacidade ??
      raw.total_vagas ??
      raw.capacity ??
      raw.quantidade_total ??
      raw.qtd_total ??
      loteQty ??
      available
  )
  const timeValue = raw.hora || raw.horario || raw.hora_inicio || raw.starts_at || raw.data_hora
  const lotePrice = selectedLote?.valor
  const loteIsActive = selectedLote ? Number(selectedLote?.ativo ?? 1) === 1 : true
  // Se existe lote, a disponibilidade segue o lote — não o ativo do ingresso pai.
  const ingressoIsActive = selectedLote
    ? loteIsActive
    : Number(raw?.ativo ?? 1) === 1
  const loteId = raw.lote_id ?? raw.lote?.id ?? selectedLote?.id ?? null
  const displayMessage = String(apiMessage || selectedLote?.mensagem || '').trim()

  // `mostrar_esgotado` é preferência de exibição da API, NÃO significa "já esgotado".
  const explicitEsgotado = isApiFlagOn(raw?.esgotado) || isApiFlagOn(selectedLote?.esgotado)
  const outOfStock = hasExplicitStock && !(Number.isFinite(available) && available > 0)
  const inactive = !ingressoIsActive
  const isSoldOut = explicitEsgotado || outOfStock || inactive
  const showSoldOut = isSoldOut
  const soldOutMessage = displayMessage || 'Esgotado'

  return {
    id:
      raw.ticket_compound_id ||
      raw.ingresso_id ||
      raw.ticket_id ||
      raw.id ||
      raw.horario_id ||
      selectedLote?.id ||
      raw.codigo,
    name: raw.nome || raw.titulo || raw.tipo || raw.ticket_name || raw.setor_nome || 'Ingresso',
    setorNome: String(raw?.setor_nome || raw?.setor || raw?.nome_setor || '').trim(),
    loteNome: String(raw?.lote_nome || selectedLote?.nome || '').trim(),
    description: raw.descricao || raw.description || '',
    time: formatTime(timeValue),
    available: showSoldOut ? 0 : available,
    capacity,
    isAvailable: !showSoldOut && available > 0 && loteIsActive,
    price: Number(raw.preco ?? raw.valor ?? raw.price ?? lotePrice ?? 0),
    lote_id: loteId,
    showSoldOut,
    soldOutMessage,
    raw,
  }
}

function flattenEventTicketsStructure(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return []

  const flattened = []
  for (const setor of rows) {
    if (!setor || typeof setor !== 'object') continue
    const ingressos = Array.isArray(setor.ingressos) ? setor.ingressos : []
    if (ingressos.length === 0) {
      // Só lista setor sem ingressos quando a API manda mensagem (ex.: esgotado)
      const mensagem = String(setor.mensagem || '').trim()
      if (mensagem) {
        flattened.push({
          ...setor,
          setor_id: setor.setor_id ?? setor.horario_id ?? setor.id ?? null,
          setor_nome: String(setor.nome || setor.titulo || setor.setor || '').trim(),
          mensagem,
          esgotado: 1,
          ticket_compound_id: `setor-${setor.id ?? setor.setor_id ?? setor.nome}`,
        })
      }
      continue
    }

    const setorId = setor.setor_id ?? setor.horario_id ?? setor.id ?? null
    const setorNome = String(setor.nome || setor.titulo || setor.setor || '').trim()

    for (const ingresso of ingressos) {
      if (!ingresso || typeof ingresso !== 'object') continue
      const lotes = Array.isArray(ingresso.lotes) ? ingresso.lotes : []
      if (lotes.length === 0) {
        flattened.push({
          ...ingresso,
          setor_id: setorId,
          setor_nome: setorNome,
          hora: setor.nome || setor.horario || setor.hora || ingresso.hora,
          esgotado: ingresso.esgotado ?? setor.esgotado ?? 0,
          mostrar_esgotado: ingresso.mostrar_esgotado ?? setor.mostrar_esgotado ?? 0,
          mensagem: ingresso.mensagem || setor.mensagem || '',
          ticket_compound_id: [setorId, ingresso.id].filter((v) => v != null).join('-') || ingresso.id,
        })
        continue
      }

      for (const lote of lotes) {
        if (!lote || typeof lote !== 'object') continue
        const row = {
          ...ingresso,
          lote,
          lotes: [lote],
          lote_id: lote.id ?? null,
          lote_nome: lote.nome || '',
          valor: lote.valor ?? ingresso.valor,
          // Não forçar 0: quantidade ausente ≠ esgotado
          ativo: lote.ativo != null ? lote.ativo : (ingresso.ativo ?? 1),
          mensagem: lote.mensagem || ingresso.mensagem || setor.mensagem || '',
          setor_id: setorId,
          setor_nome: setorNome,
          hora: setor.nome || setor.horario || setor.hora || ingresso.hora,
          esgotado: lote.esgotado ?? ingresso.esgotado ?? setor.esgotado ?? 0,
          mostrar_esgotado: ingresso.mostrar_esgotado ?? setor.mostrar_esgotado ?? 0,
          ticket_compound_id:
            [setorId, ingresso.id, lote.id].filter((v) => v != null).join('-') || `${ingresso.id}-${lote.id}`,
        }
        if (lote.quantidade != null) row.quantidade = lote.quantidade
        else if (ingresso.quantidade != null) row.quantidade = ingresso.quantidade
        flattened.push(row)
      }
    }
  }

  return flattened
}

function extractEmbeddedTickets(response) {
  if (!response || typeof response !== 'object') return []

  const roots = [response, response.data, response.evento, response.event]
    .filter(Boolean)
    .filter((item) => typeof item === 'object')

  for (const root of roots) {
    const candidates = [
      root.ingressos,
      root.ingresso,
      root.tickets,
      root.ticket,
      root.lotes,
      root.lote,
      root.ticket_types,
      root.tipos_ingresso,
      root.tiposIngresso,
      root.evento?.ingressos,
      root.evento?.tickets,
      root.event?.ingressos,
      root.event?.tickets,
      root.items,
    ]
    for (const candidate of candidates) {
      if (Array.isArray(candidate)) return candidate
    }
  }

  return []
}

function looksLikeTicketObject(item) {
  if (!item || typeof item !== 'object') return false
  const keys = Object.keys(item)
  const keySet = new Set(keys)
  const strongSignals = [
    'ingresso_id',
    'ticket_id',
    'lote_id',
    'tipo_ingresso_id',
    'valor',
    'preco',
    'price',
    'disponivel',
    'vagas_disponiveis',
    'quantidade_disponivel',
  ]
  const matches = strongSignals.filter((k) => keySet.has(k)).length
  return matches >= 2
}

function extractTicketsDeep(source, maxDepth = 5) {
  const queue = [{ node: source, depth: 0 }]
  while (queue.length > 0) {
    const current = queue.shift()
    if (!current) break
    const { node, depth } = current
    if (!node || depth > maxDepth) continue

    if (Array.isArray(node)) {
      if (node.length > 0 && looksLikeTicketObject(node[0])) return node
      for (const child of node) {
        if (child && typeof child === 'object') queue.push({ node: child, depth: depth + 1 })
      }
      continue
    }

    if (typeof node === 'object') {
      for (const value of Object.values(node)) {
        if (value && typeof value === 'object') queue.push({ node: value, depth: depth + 1 })
      }
    }
  }
  return []
}

/**
 * Origem da página pública de ingresso (`/t/{hash}`) na BuySystem.
 * Não reutiliza VITE_BUYSYSTEM_API_BASE_URL (costuma apontar para proxy Laravel / outro host),
 * o que quebrava window.open e exibia JSON ou erro em vez do ingresso.
 */
function buysystemTicketPageOrigin() {
  const base = String(
    import.meta.env.VITE_BUYSYSTEM_TICKET_PAGE_ORIGIN || 'https://api.miranteedileusaloz.com.br',
  )
    .trim()
    .replace(/\/$/, '')
  return base.replace(/\/v2$/i, '')
}

const TICKET_VIEW_URL_RE = /https?:\/\/[^/\s]+\/t\/([a-f0-9]+)/i

function resolveTicketViewUrlFromPlainObject(obj) {
  if (!obj || typeof obj !== 'object') return ''

  const fromStringFields = (s) => {
    const str = String(s || '').trim()
    if (!str) return ''
    if (TICKET_VIEW_URL_RE.test(str)) {
      try {
        const u = new URL(str)
        u.search = ''
        return u.toString()
      } catch {
        /* fall through */
      }
    }
    const pathMatch = str.match(/\/t\/([a-f0-9]+)/i)
    if (pathMatch) return `${buysystemTicketPageOrigin()}/t/${pathMatch[1]}`
    return ''
  }

  for (const key of [
    'pdf_url',
    'pdfUrl',
    'link',
    'url',
    'url_ingresso',
    'link_ingresso',
    'ingresso_link',
    'ticket_view_url',
    'ticketViewUrl',
    'ingresso_url',
    'url_pdf',
    'link_pdf',
    'public_url',
    'qrcode',
    'qr_code',
    'qrCode',
  ]) {
    const hit = fromStringFields(obj[key])
    if (hit) return hit
  }

  for (const key of [
    'hash',
    'HASH',
    'ingresso_hash',
    'ticket_hash',
    'link_hash',
    'chave_ingresso',
    'codigo_hash',
    'hash_ingresso',
    'hash_compra',
    'compra_hash',
    'hash_pagamento',
    'hashPagamento',
    'hash_publico',
    'hashPublico',
    'hash_visualizacao',
    'hashVisualizacao',
  ]) {
    const v = String(obj[key] ?? '').trim()
    if (/^[a-f0-9]{32,128}$/i.test(v)) return `${buysystemTicketPageOrigin()}/t/${v}`
  }

  return ''
}

/**
 * Monta URL do ingresso na BuySystem (ex.: `https://api.miranteedileusaloz.com.br/t/{hash}`).
 * Um hash costuma representar toda a compra; a página lista os ingressos.
 */
function resolveBuySystemTicketViewUrl(raw) {
  if (!raw || typeof raw !== 'object') return ''
  const blobs = [
    raw,
    raw.pagamento,
    raw.compra,
    raw.pedido,
    raw.venda,
    raw.ingresso,
    raw.ticket,
    raw.pagamento_detalhe,
  ].filter((x) => x && typeof x === 'object')
  for (const b of blobs) {
    const u = resolveTicketViewUrlFromPlainObject(b)
    if (u) return u
  }
  return ''
}

/** Resposta de reimpressão / payloads variados — extrai URL pública `/t/{hash}` ou link direto. */
function extractTicketViewUrlFromUnknownResponse(body) {
  if (body == null) return ''
  if (Array.isArray(body)) {
    for (const item of body) {
      const u = extractTicketViewUrlFromUnknownResponse(item)
      if (u) return u
    }
    return ''
  }
  if (typeof body === 'string') {
    const s = body.trim()
    if (!s) return ''
    const fromStr = resolveTicketViewUrlFromPlainObject({ url: s, link: s, pdf_url: s })
    if (fromStr) return fromStr
    if (/^[a-f0-9]{32,128}$/i.test(s)) return `${buysystemTicketPageOrigin()}/t/${s}`
    return ''
  }
  if (typeof body !== 'object') return ''

  const tryObj = (o) => {
    if (!o || typeof o !== 'object') return ''
    return resolveBuySystemTicketViewUrl(o) || resolveTicketViewUrlFromPlainObject(o)
  }

  let u = tryObj(body)
  if (u) return u
  if (body.success === false) return ''

  const d = body.data
  u = tryObj(d)
  if (u) return u

  const ticketArrays = [body.tickets, d?.tickets, body.ingressos, d?.ingressos].filter(Array.isArray)
  for (const arr of ticketArrays) {
    for (const t of arr) {
      u = tryObj(t)
      if (u) return u
    }
  }

  const queue = [{ node: body, depth: 0 }]
  const seen = new WeakSet()
  while (queue.length) {
    const { node, depth } = queue.shift()
    if (!node || typeof node !== 'object' || depth > 6) continue
    if (seen.has(node)) continue
    seen.add(node)
    u = resolveBuySystemTicketViewUrl(node)
    if (u) return u
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') queue.push({ node: v, depth: depth + 1 })
      else if (typeof v === 'string' && /^[a-f0-9]{32,128}$/i.test(v.trim())) {
        return `${buysystemTicketPageOrigin()}/t/${v.trim()}`
      }
    }
  }
  return ''
}

/**
 * GET /clientes/tickets pode devolver compras/pagamentos com `tickets`/`ingressos` aninhados
 * e o `hash` da página pública só no grupo — achatamos e repassamos o hash para cada item.
 */
function flattenClienteTicketsRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return rows || []
  const sample = rows.find((r) => r && typeof r === 'object')
  if (!sample) return rows

  const nestedKey = ['tickets', 'ingressos', 'itens', 'itens_ingresso', 'lista_ingressos'].find(
    (k) => Array.isArray(sample[k]) && sample[k].length > 0,
  )
  if (!nestedKey) return rows

  const out = []
  for (const group of rows) {
    if (!group || typeof group !== 'object') continue
    const inner = group[nestedKey]
    if (!Array.isArray(inner) || inner.length === 0) {
      out.push(group)
      continue
    }

    const p = group.pagamento && typeof group.pagamento === 'object' ? group.pagamento : null
    const groupHash =
      group.hash ||
      group.ingresso_hash ||
      group.compra_hash ||
      group.hash_compra ||
      group.ticket_hash ||
      group.link_hash ||
      group.HASH ||
      p?.hash ||
      p?.ingresso_hash ||
      p?.hash_compra

    const groupLink =
      group.pdf_url ||
      group.pdfUrl ||
      group.link ||
      group.url ||
      group.url_ingresso ||
      group.link_ingresso ||
      p?.pdf_url ||
      p?.link

    for (const t of inner) {
      if (!t || typeof t !== 'object') continue
      out.push({
        ...t,
        hash: t.hash || t.ingresso_hash || t.HASH || groupHash,
        pdf_url: t.pdf_url || t.pdfUrl || group.pdf_url || group.pdfUrl || groupLink,
        pdfUrl: t.pdfUrl || t.pdf_url || group.pdfUrl || group.pdf_url,
        link: t.link || group.link,
        url: t.url || group.url,
        url_ingresso: t.url_ingresso || group.url_ingresso,
        link_ingresso: t.link_ingresso || group.link_ingresso,
        evento_id: t.evento_id ?? group.evento_id,
        pagamento_id: t.pagamento_id ?? group.pagamento_id ?? group.pagamento?.id ?? group.id,
      })
    }
  }
  return out.length ? out : rows
}

/**
 * Quando o hash/link vêm no objeto pai (`data.hash` + `data.tickets[]`) e não em cada ingresso.
 */
function mergeParentIngressoMeta(parent, rows) {
  if (!parent || typeof parent !== 'object' || !Array.isArray(rows)) return rows
  const parentHash =
    parent.hash ||
    parent.HASH ||
    parent.ingresso_hash ||
    parent.hash_compra ||
    parent.compra_hash ||
    parent.hash_ingresso ||
    parent.hash_publico ||
    parent.hashPublico ||
    parent.hash_visualizacao ||
    parent.hashVisualizacao ||
    parent.ticket_hash ||
    parent.link_hash
  const parentLink =
    parent.ticket_view_url ||
    parent.ticketViewUrl ||
    parent.ingresso_url ||
    parent.pdf_url ||
    parent.pdfUrl ||
    parent.url_pdf ||
    parent.link_pdf ||
    parent.link ||
    parent.url ||
    parent.url_ingresso ||
    parent.link_ingresso ||
    parent.public_url
  if (!parentHash && !parentLink) return rows
  return rows.map((t) => {
    if (!t || typeof t !== 'object') return t
    return {
      ...t,
      hash: t.hash || t.HASH || t.ingresso_hash || parentHash,
      pdf_url: t.pdf_url || t.pdfUrl || parent.pdf_url || parent.pdfUrl,
      pdfUrl: t.pdfUrl || t.pdf_url || parent.pdfUrl || parent.pdf_url,
      ticket_view_url: t.ticket_view_url || t.ticketViewUrl || parent.ticket_view_url || parent.ticketViewUrl,
      ticketViewUrl: t.ticketViewUrl || t.ticket_view_url || parent.ticketViewUrl || parent.ticket_view_url,
      link: t.link || parent.link,
      url: t.url || parent.url,
      url_ingresso: t.url_ingresso || parent.url_ingresso,
      link_ingresso: t.link_ingresso || parent.link_ingresso,
      ingresso_url: t.ingresso_url || parent.ingresso_url,
      url_pdf: t.url_pdf || parent.url_pdf,
      link_pdf: t.link_pdf || parent.link_pdf,
      public_url: t.public_url || parent.public_url,
    }
  })
}

/** Normaliza resposta de `/clientes/tickets` (envelope V2 e listas aninhadas). */
function normalizeClienteTicketsResponse(response) {
  const unwrap =
    response && typeof response === 'object' && response.success === true && response.data != null
      ? response.data
      : response

  if (Array.isArray(unwrap)) {
    return flattenClienteTicketsRows(unwrap)
  }

  if (unwrap && typeof unwrap === 'object') {
    const preferredKeys = [
      'tickets',
      'ingressos',
      'compras',
      'vendas',
      'pagamentos',
      'results',
      'items',
      'list',
    ]
    for (const k of preferredKeys) {
      if (Array.isArray(unwrap[k]) && unwrap[k].length) {
        return flattenClienteTicketsRows(mergeParentIngressoMeta(unwrap, unwrap[k]))
      }
    }
    // `data` aninhado: { data: { tickets: [] } }
    if (unwrap.data && typeof unwrap.data === 'object') {
      const inner = unwrap.data
      for (const k of preferredKeys) {
        if (Array.isArray(inner[k]) && inner[k].length) {
          return flattenClienteTicketsRows(mergeParentIngressoMeta({ ...unwrap, ...inner }, inner[k]))
        }
      }
      const innerFallback = Object.values(inner).find((v) => Array.isArray(v) && v.length)
      if (innerFallback) {
        return flattenClienteTicketsRows(mergeParentIngressoMeta({ ...unwrap, ...inner }, innerFallback))
      }
    }
    const fallback = Object.values(unwrap).find((v) => Array.isArray(v) && v.length)
    if (fallback) return flattenClienteTicketsRows(mergeParentIngressoMeta(unwrap, fallback))
  }

  return flattenClienteTicketsRows(normalizeListResponse(response))
}

function mapTicket(raw) {
  const ev = raw.evento && typeof raw.evento === 'object' ? raw.evento : null
  const toCleanText = (value) => {
    if (value == null) return ''
    if (typeof value === 'string') return value.trim()
    if (typeof value === 'number') return String(value).trim()
    if (typeof value === 'object') {
      const fromKnownKeys =
        value.nome || value.name || value.titulo || value.title || value.label || value.descricao || ''
      return typeof fromKnownKeys === 'string' ? fromKnownKeys.trim() : ''
    }
    return ''
  }
  const confirmationCode =
    raw.codigo_confirmacao ||
    raw.codigo ||
    raw.confirmationCode ||
    raw.protocolo ||
    raw.localizador ||
    raw.hash ||
    raw.ingresso_hash ||
    '-'
  const eventName =
    raw.evento_nome ||
    ev?.nome ||
    ev?.titulo ||
    raw.titulo_evento ||
    raw.eventName ||
    raw.nome_evento ||
    'Ingresso'
  const dateValue =
    raw.data ||
    raw.data_evento ||
    raw.evento_data ||
    ev?.data ||
    ev?.data_inicio ||
    raw.data_inicio ||
    raw.data_hora ||
    raw.created_at
  const ingressoNome =
    raw.ingresso_nome || raw.nome || raw.ingresso?.nome || ev?.ingresso_nome || null
  const timeValue =
    raw.hora ||
    raw.horario ||
    raw.hora_inicio ||
    raw.starts_at ||
    extractTimeFromName(ingressoNome) ||
    raw.hora_evento ||
    raw.evento_hora ||
    ev?.hora
  const formattedTime = formatTime(timeValue)
  const ticketTimeBaseLabel =
    toCleanText(raw.setor_nome) ||
    toCleanText(raw.setor) ||
    toCleanText(raw.nome_setor) ||
    toCleanText(raw.horario_nome) ||
    toCleanText(raw.horario_label) ||
    toCleanText(ingressoNome)
  const ticketTimeLabel = (() => {
    if (!ticketTimeBaseLabel && !formattedTime) return ''
    const hasTimeInLabel = /\b\d{2}:\d{2}\b/.test(ticketTimeBaseLabel)
    if (ticketTimeBaseLabel && hasTimeInLabel) return ticketTimeBaseLabel
    if (ticketTimeBaseLabel && formattedTime) return `${ticketTimeBaseLabel} ${formattedTime}h`
    return ticketTimeBaseLabel || formattedTime
  })()
  return {
    id: raw.ingresso_id || raw.id || raw.hash || raw.codigo || raw.ticket_id || confirmationCode,
    eventName,
    date: formatDate(dateValue),
    ticketTimeLabel,
    time: formatTime(timeValue),
    location: raw.local || raw.localizacao || raw.evento_local || ev?.local || '',
    quantity: Number(raw.quantidade || raw.qtd || 1),
    status: raw.status || raw.situacao || 'Confirmado',
    confirmationCode,
    qrCode: raw.qr_code || raw.qrcode || raw.qrCode || '',
    pdfUrl: raw.pdf_url || raw.pdfUrl || '',
    /** Página pública BuySystem com o(s) ingresso(s) (PDF/visualização). */
    ticketViewUrl: resolveBuySystemTicketViewUrl(raw),
    raw,
  }
}

function normalizeListResponse(response) {
  if (Array.isArray(response)) return response
  if (Array.isArray(response?.data)) return response.data
  if (Array.isArray(response?.results)) return response.results
  if (Array.isArray(response?.eventos)) return response.eventos
  if (Array.isArray(response?.horarios)) return response.horarios
  if (Array.isArray(response?.setores)) return response.setores
  if (Array.isArray(response?.ingressos)) return response.ingressos
  if (Array.isArray(response?.tickets)) return response.tickets
  if (Array.isArray(response?.items)) return response.items
  if (response?.data && typeof response.data === 'object') {
    const maybeArray = Object.values(response.data).find((v) => Array.isArray(v))
    if (maybeArray) return maybeArray
  }
  return []
}

// Sempre verifica se o UNIT_TOKEN mudou (ex.: novo token no .env) e limpa estado antigo
checkUnitTokenChanged()
if (!USE_SERVER_SIDE_AUTH) {
  loadTokenState()
  startTokenMaintenance()
}

// ============================================================================
// OPERATOR SESSION — gerencia sessão do operador logado
// ============================================================================

const OPERATOR_SESSION_KEY = 'buysystem_operator_session'

function getOperatorSession() {
  return sessionStorage.getItem(OPERATOR_SESSION_KEY) || null
}

function setOperatorSession(session) {
  if (session) {
    sessionStorage.setItem(OPERATOR_SESSION_KEY, session)
  } else {
    sessionStorage.removeItem(OPERATOR_SESSION_KEY)
  }
}

function clearOperatorSession() {
  sessionStorage.removeItem(OPERATOR_SESSION_KEY)
}

// ============================================================================
// CLIENTE (visitante) — sessão após login em /clientes/login
// ============================================================================

const CLIENTE_SESSION_KEY = 'mirante_cliente_session'
const CLIENTE_AUTH_KEY = 'mirante_cliente_auth'
const CLIENTE_SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12h

function getClienteSession() {
  return sessionStorage.getItem(CLIENTE_SESSION_KEY) || null
}

function setClienteSession(session) {
  if (session) {
    sessionStorage.setItem(CLIENTE_SESSION_KEY, session)
  } else {
    sessionStorage.removeItem(CLIENTE_SESSION_KEY)
  }
}

function clearClienteSession() {
  sessionStorage.removeItem(CLIENTE_SESSION_KEY)
}

function getClienteAuth() {
  try {
    const raw = localStorage.getItem(CLIENTE_AUTH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

function setClienteAuth(data) {
  localStorage.setItem(CLIENTE_AUTH_KEY, JSON.stringify(data))
}

function clearClienteAuth() {
  localStorage.removeItem(CLIENTE_AUTH_KEY)
}

function isClienteAuthExpired(auth) {
  const expiresAt = Number(auth?.expiresAt || 0)
  if (!expiresAt) return true
  return Date.now() >= expiresAt
}

function makeClienteFrontToken({ id, email, createdAt }) {
  const payload = JSON.stringify({
    id: id ?? null,
    email: email || '',
    iat: createdAt,
  })
  try {
    return btoa(unescape(encodeURIComponent(payload)))
  } catch {
    return btoa(payload)
  }
}

function normalizeClienteLogin(login) {
  const raw = String(login || '').trim()
  if (!raw) return ''
  if (raw.includes('@')) return raw
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 11) return digits
  return raw
}

function pickClientePayload(payload) {
  if (Array.isArray(payload)) return payload[0] || null
  return payload
}

function persistClienteAfterLogin(response, login) {
  const root = pickClientePayload(response?.data ?? response)
  if (!root || typeof root !== 'object') return
  const rootCliente = root?.cliente ?? root?.user ?? root
  const session =
    root?.cliente_session ??
    root?.client_session ??
    root?.session ??
    root?.token ??
    root?.access_token ??
    null
  if (session) setClienteSession(String(session))

  const cliente = rootCliente && typeof rootCliente === 'object' ? rootCliente : null
  const email =
    (cliente && cliente.email) ||
    (typeof login === 'string' && login.includes('@') ? String(login).trim() : '') ||
    ''
  const nome = (cliente && (cliente.nome || cliente.name)) || ''
  const documento = resolveClienteDocumento(cliente, { email })
  const id = cliente?.id ?? cliente?.cliente_id
  const dataNascimento = pickDataNascimentoFromProfile(cliente)

  const createdAt = Date.now()
  const expiresAt = createdAt + CLIENTE_SESSION_TTL_MS
  const frontToken = makeClienteFrontToken({ id, email, createdAt })
  setClienteAuth({
    id: id ?? null,
    nome,
    email,
    cpf: documento.cpf,
    ...(documento.passaporte ? { passaporte: documento.passaporte } : {}),
    ...(documento.estrangeiro ? { estrangeiro: true } : {}),
    ...(dataNascimento ? { data_nascimento: dataNascimento } : {}),
    token: frontToken,
    createdAt,
    expiresAt,
  })

  if (email || documento.cpf || id != null || nome || (typeof login === 'string' && login.trim())) {
    localStorage.setItem(
      'mirante_last_customer',
      JSON.stringify({
        email: email || (typeof login === 'string' ? login.trim() : ''),
        cpf: documento.cpf,
        ...(documento.estrangeiro ? { estrangeiro: true } : {}),
        ...(documento.passaporte ? { passaporte: documento.passaporte } : {}),
        ...(nome ? { nome } : {}),
        ...(id != null && id !== '' ? { id } : {}),
        ...(dataNascimento ? { data_nascimento: dataNascimento } : {}),
      }),
    )
  }
}

function persistClienteFromProfile(profile) {
  if (!profile || typeof profile !== 'object') return
  const id = profile?.id ?? profile?.cliente_id ?? null
  const nome = profile?.nome || profile?.name || ''
  const email = String(profile?.email || '').trim()
  const documento = resolveClienteDocumento(profile, {
    email,
    estrangeiro: profile?.estrangeiro,
    fallbackDocumento: profile?.passaporte || profile?.cpf,
  })
  const dataNascimento = pickDataNascimentoFromProfile(profile)
  const createdAt = Date.now()
  const expiresAt = createdAt + CLIENTE_SESSION_TTL_MS
  const frontToken = makeClienteFrontToken({ id, email, createdAt })

  setClienteAuth({
    id,
    nome,
    email,
    cpf: documento.cpf,
    ...(documento.passaporte ? { passaporte: documento.passaporte } : {}),
    ...(documento.estrangeiro ? { estrangeiro: true } : {}),
    ...(dataNascimento ? { data_nascimento: dataNascimento } : {}),
    token: frontToken,
    createdAt,
    expiresAt,
  })

  localStorage.setItem(
    'mirante_last_customer',
    JSON.stringify({
      email,
      cpf: documento.cpf,
      ...(documento.estrangeiro ? { estrangeiro: true } : {}),
      ...(documento.passaporte ? { passaporte: documento.passaporte } : {}),
      ...(nome ? { nome } : {}),
      ...(id != null && id !== '' ? { id } : {}),
      ...(dataNascimento ? { data_nascimento: dataNascimento } : {}),
    }),
  )
}

async function buscarClienteRow(filters = {}) {
  const query = new URLSearchParams()
  if (filters?.cpf) query.set('cpf', normalizeDocumentoQuery(filters.cpf))
  if (filters?.passaporte) query.set('passaporte', normalizeDocumentoQuery(filters.passaporte))
  if (filters?.email) query.set('email', String(filters.email).trim())
  if (filters?.nome) query.set('nome', String(filters.nome).trim())
  const suffix = query.toString() ? `?${query.toString()}` : ''
  const response = await authorizedGet(ENDPOINTS.CLIENTES.BUSCAR + suffix)
  const list = normalizeListResponse(response)
  return Array.isArray(list) && list.length > 0 ? list[0] : null
}

async function enrichClienteAuthFromApi() {
  const auth = getClienteAuth()
  if (!auth) return
  if (pickDataNascimentoFromProfile(auth)) return

  const cpf = String(auth.cpf || auth.passaporte || '').trim()
  const email = String(auth.email || '').trim()
  let row = null
  try {
    if (cpf) row = await buscarClienteRow({ cpf })
    if (!row && email) row = await buscarClienteRow({ email })
  } catch {
    return
  }
  if (!row) return

  const dataNascimento = pickDataNascimentoFromProfile(row)
  if (!dataNascimento) return

  setClienteAuth({ ...auth, data_nascimento: dataNascimento })

  try {
    const raw = localStorage.getItem('mirante_last_customer')
    const stored = raw ? JSON.parse(raw) : {}
    if (stored && typeof stored === 'object') {
      localStorage.setItem(
        'mirante_last_customer',
        JSON.stringify({ ...stored, data_nascimento: dataNascimento }),
      )
    }
  } catch {
    // ignore
  }
}

/**
 * Faz uma requisição autenticada com o header X-Operator-Session
 */
async function authorizedRequestWithSession(endpoint, options = {}) {
  const session = getOperatorSession()
  const extraHeaders = session ? { 'X-Operator-Session': session } : {}
  return authorizedRequest(endpoint, {
    ...options,
    headers: { ...(options.headers || {}), ...extraHeaders },
  })
}

async function authorizedGetWithSession(endpoint) {
  return authorizedRequestWithSession(endpoint, { method: 'GET' })
}

async function authorizedPostWithSession(endpoint, payload) {
  return authorizedRequestWithSession(endpoint, {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  })
}

export const apidogService = {

  // ==========================================================================
  // 03 - CATÁLOGO (V2)
  // ==========================================================================

  async getEvents() {
    const response = await authorizedGet(ENDPOINTS.EVENTS.LIST)
    if (response && typeof response === 'object' && response.success === false) {
      throw new Error(response.message || response.error?.message || 'Nao foi possivel carregar eventos.')
    }
    return normalizeListResponse(response).map(mapEvent)
  },

  /** @deprecated Use getEvents() — mantido para compatibilidade */
  async getEventsByPDV(pdvId = DEFAULT_PDV_ID) {
    return this.getEvents()
  },

  async getEventDetail(eventoId) {
    if (!eventoId) throw new Error('ID do evento nao informado')
    const response = await authorizedGet(ENDPOINTS.EVENTS.DETAIL(eventoId))
    const payload =
      response?.data && typeof response.data === 'object'
        ? response.data
        : response

    const eventRaw =
      payload?.evento && typeof payload.evento === 'object'
        ? payload.evento
        : payload?.event && typeof payload.event === 'object'
          ? payload.event
          : payload

    const stats =
      payload?.estatisticas && typeof payload.estatisticas === 'object'
        ? payload.estatisticas
        : response?.estatisticas && typeof response.estatisticas === 'object'
          ? response.estatisticas
          : null

    const raw = stats && eventRaw && typeof eventRaw === 'object' && !eventRaw.estatisticas
      ? { ...eventRaw, estatisticas: stats }
      : eventRaw

    return mapEvent(raw)
  },

  async getEventSessions(eventoId) {
    if (!eventoId) throw new Error('ID do evento nao informado')
    const response = await authorizedGet(ENDPOINTS.EVENTS.SESSIONS(eventoId))
    return normalizeListResponse(response).map(mapSession)
  },

  async getEventTickets(eventoId) {
    if (!eventoId) throw new Error('ID do evento nao informado')
    const response = await authorizedGet(ENDPOINTS.EVENTS.TICKETS(eventoId))

    const list = flattenEventTicketsStructure(normalizeListResponse(response))
    if (list.length > 0) return list.map(mapAvailableTicket)

    const embedded = flattenEventTicketsStructure(extractEmbeddedTickets(response))
    if (embedded.length > 0) return embedded.map(mapAvailableTicket)

    return flattenEventTicketsStructure(extractTicketsDeep(response)).map(mapAvailableTicket)
  },

  async getCatalogPreload() {
    const response = await authorizedGet(ENDPOINTS.EVENTS.PRELOAD)
    return response
  },

  // ==========================================================================
  // 02 - OPERADORES
  // ==========================================================================

  async autenticarOperador(email, senha) {
    const response = await authorizedPost(ENDPOINTS.OPERADORES.AUTENTICAR, { email, senha })
    // Armazena a sessão do operador retornada pela API
    const session = response?.data?.operator_session
      || response?.operator_session
      || response?.session
      || response?.token
      || null
    if (session) setOperatorSession(session)
    return response
  },

  async getSessaoOperador() {
    return authorizedGetWithSession(ENDPOINTS.OPERADORES.ME)
  },

  async logoutOperador() {
    try {
      await authorizedPostWithSession(ENDPOINTS.OPERADORES.LOGOUT, {})
    } finally {
      clearOperatorSession()
    }
  },

  isOperadorLogado() {
    return Boolean(getOperatorSession())
  },

  getOperatorSession,

  // ==========================================================================
  // 04 - CLIENTES
  // ==========================================================================

  async loginCliente(login, senha) {
    const normalizedLogin = normalizeClienteLogin(login)
    try {
      const response = await authorizedPost(ENDPOINTS.CLIENTES.LOGIN, { login: normalizedLogin, senha })
      const payload = pickClientePayload(response?.data ?? response)
      const hasValidObject = payload && typeof payload === 'object'
      const hasBasicIdentity =
        payload?.id != null ||
        payload?.cliente_id != null ||
        Boolean(payload?.email) ||
        Boolean(payload?.nome) ||
        Boolean(payload?.name)
      const hasSession =
        Boolean(payload?.cliente_session) ||
        Boolean(payload?.client_session) ||
        Boolean(payload?.session) ||
        Boolean(payload?.token) ||
        Boolean(payload?.access_token)
      const hasClienteData = Boolean(payload?.cliente || payload?.user || payload?.data?.cliente || payload?.data?.user)
      const hasSuccessFlag = payload?.success === true
      if (!hasValidObject || (!hasSession && !hasClienteData && !hasSuccessFlag && !hasBasicIdentity)) {
        throw new Error(CLIENTE_LOGIN_ERROR_MESSAGE)
      }
      persistClienteAfterLogin(response, normalizedLogin)
      await enrichClienteAuthFromApi()
      return response
    } catch {
      throw new Error(CLIENTE_LOGIN_ERROR_MESSAGE)
    }
  },

  startClienteSession(cliente) {
    persistClienteFromProfile(cliente)
  },

  logoutCliente() {
    clearClienteSession()
    clearClienteAuth()
    localStorage.removeItem('mirante_last_customer')
    // Derruba também a sessão do servidor; falha aqui não impede o logout local.
    http.request(ENDPOINTS.CLIENTES.LOGOUT, { method: 'POST', body: '{}' }).catch(() => {})
  },

  isClienteLogado() {
    const auth = getClienteAuth()
    if (auth) {
      if (isClienteAuthExpired(auth)) {
        clearClienteSession()
        clearClienteAuth()
        localStorage.removeItem('mirante_last_customer')
        return false
      }
      return true
    }

    if (getClienteSession()) return true
    try {
      const raw = localStorage.getItem('mirante_last_customer')
      if (!raw) return false
      const customer = JSON.parse(raw)
      return Boolean(
        customer &&
          (customer.id != null ||
            customer.cliente_id != null ||
            String(customer.email || '').trim() ||
            String(customer.cpf || '').trim())
      )
    } catch {
      return false
    }
  },

  getClienteAuth() {
    const auth = getClienteAuth()
    if (!auth) return null
    if (isClienteAuthExpired(auth)) {
      clearClienteSession()
      clearClienteAuth()
      localStorage.removeItem('mirante_last_customer')
      return null
    }
    return auth
  },

  getClienteAtual() {
    const auth = this.getClienteAuth()
    if (auth) {
      return {
        id: auth.id ?? null,
        nome: auth.nome || '',
        email: auth.email || '',
        cpf: auth.cpf || auth.passaporte || '',
        passaporte: auth.passaporte || '',
        estrangeiro: Boolean(auth.estrangeiro),
        data_nascimento: auth.data_nascimento || null,
      }
    }
    try {
      const raw = localStorage.getItem('mirante_last_customer')
      if (!raw) return null
      const c = JSON.parse(raw)
      if (!c || typeof c !== 'object') return null
      const id = c.id ?? c.cliente_id ?? null
      const email = String(c.email || '').trim()
      const nome = String(c.nome || '').trim()
      const documento = resolveClienteDocumento(c, { email })
      if (id == null && !email && !documento.cpf) return null
      const dataNascimento = pickDataNascimentoFromProfile(c)
      return {
        id,
        nome,
        email,
        cpf: documento.cpf,
        ...(documento.passaporte ? { passaporte: documento.passaporte } : {}),
        ...(documento.estrangeiro ? { estrangeiro: true } : {}),
        ...(dataNascimento ? { data_nascimento: dataNascimento } : {}),
      }
    } catch {
      return null
    }
  },

  getClienteSession,

  async buscarClientes(filters = {}) {
    const query = new URLSearchParams()
    if (filters?.cpf) query.set('cpf', normalizeDocumentoQuery(filters.cpf))
    if (filters?.passaporte) query.set('passaporte', normalizeDocumentoQuery(filters.passaporte))
    if (filters?.email) query.set('email', String(filters.email).trim())
    if (filters?.nome)  query.set('nome', String(filters.nome).trim())
    const suffix = query.toString() ? `?${query.toString()}` : ''
    const response = await authorizedGet(ENDPOINTS.CLIENTES.BUSCAR + suffix)
    return normalizeListResponse(response)
  },

  async cadastrarCliente(dados) {
    const documentoBruto = String(dados.cpf || dados.passaporte || '').trim()
    const estrangeiro =
      Boolean(dados.estrangeiro) || /[A-Za-z]/.test(documentoBruto)
    const cpf = estrangeiro ? documentoBruto.toUpperCase() : documentoBruto.replace(/\D/g, '')
    const authClienteId = this.getClienteAuth()?.id ?? null
    const payload = {
      nome: String(dados.nome || '').trim(),
      email: String(dados.email || '').trim(),
      ...(estrangeiro
        ? { passaporte: cpf, estrangeiro: true, cpf }
        : { cpf }),
    }

    saveClienteDocumentoLocal({
      email: payload.email,
      documento: cpf,
      estrangeiro,
    })
    if (dados.cep != null && String(dados.cep).trim() !== '') {
      payload.cep = String(dados.cep).replace(/\D/g, '')
    }
    if (dados.numero != null && String(dados.numero).trim() !== '') payload.numero = dados.numero
    if (dados.complemento != null && String(dados.complemento).trim() !== '') payload.complemento = dados.complemento
    const dataNascimento = normalizeDataNascimento(dados.data_nascimento)
    if (dataNascimento) payload.data_nascimento = dataNascimento
    if (dados.senha) payload.senha = dados.senha
    if (dados.telefone) payload.telefone = String(dados.telefone).replace(/\D/g, '')
    const clienteId = dados.cliente_id ?? dados.id ?? authClienteId
    if (clienteId != null && clienteId !== '') payload.cliente_id = Number(clienteId)
    return authorizedPost(ENDPOINTS.CLIENTES.CADASTRAR, payload)
  },

  /**
   * Altera a senha do visitante logado (valida senha atual via login e atualiza via cadastro).
   */
  async alterarSenhaCliente({ senhaAtual, senhaNova }) {
    const auth = this.getClienteAuth()
    if (!auth) {
      throw new Error('Sessão expirada. Entre novamente.')
    }

    const email = String(auth.email || '').trim()
    const documento = String(auth.cpf || auth.passaporte || '').trim()
    const login = email || documento
    if (!login) {
      throw new Error('Não foi possível identificar sua conta.')
    }

    const atual = String(senhaAtual || '').trim()
    const nova = String(senhaNova || '').trim()
    if (!atual) {
      throw new Error('Informe sua senha atual.')
    }
    if (!nova || nova.length < 6) {
      throw new Error('A nova senha deve ter pelo menos 6 caracteres.')
    }
    if (atual === nova) {
      throw new Error('A nova senha deve ser diferente da senha atual.')
    }

    try {
      await this.loginCliente(login, atual)
    } catch {
      throw new Error('Senha atual incorreta.')
    }

    const clienteId = auth.id
    if (clienteId == null || clienteId === '') {
      throw new Error('Não foi possível identificar seu cadastro.')
    }

    const nome = String(auth.nome || '').trim()
    if (!nome) {
      throw new Error('Dados do perfil incompletos. Atualize seus dados e tente novamente.')
    }

    const estrangeiro = Boolean(auth.estrangeiro)
    await this.cadastrarCliente({
      nome,
      email,
      cpf: documento,
      estrangeiro,
      senha: nova,
      cliente_id: clienteId,
      ...(auth.data_nascimento ? { data_nascimento: auth.data_nascimento } : {}),
    })
  },

  // ==========================================================================
  // 05 - CHECKOUT (V2 — Site/App)
  // ==========================================================================

  /**
   * Envelope BuySystem V2: sucesso { success: true, data: { pagamento, itens, tickets } };
   * erro { success: false, message, error?: { code, details } } (HTTP 200/4xx).
   */
  _assertCheckoutEnvelope(body) {
    if (!body || typeof body !== 'object') return
    if (body.success !== false) return
    const base = String(body.message || 'Checkout não concluído.').trim()
    const code = body.error?.code ? ` [${body.error.code}]` : ''
    let detail = ''
    const details = body.error?.details
    if (details != null && typeof details === 'object' && Object.keys(details).length > 0) {
      try {
        detail = ` ${JSON.stringify(details)}`
      } catch {
        detail = ''
      }
    }
    throw new Error(`${base}${code}${detail}`.trim())
  },

  async checkout({ clienteId, eventoId, itens, pagamento }) {
    const metodoPagamento = String(pagamento?.metodo || 'pix').trim() || 'pix'
    const raw = await authorizedPost(ENDPOINTS.CHECKOUT.FINALIZAR, {
      evento_id: Number(eventoId),
      cliente_id: Number(clienteId),
      pagamento: { metodo: metodoPagamento },
      itens,
    })
    this._assertCheckoutEnvelope(raw)
    return raw
  },

  /** @deprecated Use checkout() — mantido para compatibilidade */
  async createTicketReservation(payload) {
    return this.checkout({
      clienteId: payload?.clienteId || payload?.cliente_id,
      eventoId:  payload?.eventoId  || payload?.evento_id,
      itens:     payload?.itens     || [{
        setor_id:    payload?.setorId    || payload?.sessionId,
        ingresso_id: payload?.ingressoId,
        lote_id:     payload?.loteId,
        quantidade:  Number(payload?.quantity || 1),
      }],
      pagamento: payload?.pagamento || { metodo: 'pix' },
    })
  },

  // ==========================================================================
  // 06 - TICKETS / CHECK-IN
  // ==========================================================================

  async listarTickets(filters = {}) {
    const query = new URLSearchParams()
    if (filters?.pagamento_id) query.set('pagamento_id', filters.pagamento_id)
    if (filters?.cpf) query.set('cpf', normalizeDocumentoQuery(filters.cpf))
    if (filters?.passaporte) query.set('passaporte', normalizeDocumentoQuery(filters.passaporte))
    if (filters?.email)        query.set('email', String(filters.email).trim())
    const suffix = query.toString() ? `?${query.toString()}` : ''
    const response = await authorizedGet(ENDPOINTS.TICKETS.LIST + suffix)
    return normalizeListResponse(response).map(mapTicket)
  },

  /**
   * Ingressos do cliente (V2): GET /clientes/tickets?cliente_id=
   * O proxy Laravel repassa para `/v2/clientes/tickets` quando a base upstream não inclui `/v2`.
   */
  async listarTicketsDoCliente(clienteId) {
    const id = Number(clienteId)
    if (!Number.isFinite(id) || id < 1) {
      throw new Error('Identificação do cliente inválida para listar ingressos.')
    }
    const qs = new URLSearchParams({ cliente_id: String(id) })
    const response = await authorizedGet(`${ENDPOINTS.CLIENTES.TICKETS_BY_CLIENTE}?${qs}`)
    return normalizeClienteTicketsResponse(response).map(mapTicket)
  },

  /**
   * Pede o cancelamento de uma compra.
   *
   * O cancelamento é sempre do pedido inteiro, nunca de um ingresso escolhido.
   * O `cliente_id` não vai daqui: quem resolve é o proxy, pela sessão.
   *
   * @param {number|string} pagamentoId - o pedido (TRN), não o ingresso
   * @param {string} motivo - obrigatório, até 500 caracteres
   * @returns {Promise<{status: string, estorno: object}>} conteúdo de `data`
   */
  async solicitarCancelamento(pagamentoId, motivo) {
    const pedido = Number(pagamentoId)
    if (!Number.isFinite(pedido) || pedido < 1) {
      throw new Error('Não foi possível identificar a compra a cancelar.')
    }

    const texto = String(motivo || '').trim()
    if (!texto) throw new Error('Escreva o motivo do cancelamento.')
    if (texto.length > 500) throw new Error('O motivo pode ter no máximo 500 caracteres.')

    const response = await http.request(ENDPOINTS.CLIENTES.CANCELAMENTO, {
      method: 'POST',
      body: JSON.stringify({ pagamento_id: pedido, motivo: texto }),
    })

    return response?.data ?? response
  },

  /**
   * Transfere um ingresso para outro cliente.
   *
   * O `cliente_id` de quem transfere vem da sessão, no proxy. A senha é
   * conferida pela API e serve de confirmação da ação.
   *
   * @param {{ticketId: number|string, senha: string, destino: string, paraNome?: string}} dados
   * @returns {Promise<{status: string, transferencia_id: number, para: object, expira_em: string|null}>}
   */
  async transferirIngresso({ ticketId, senha, destino, paraNome = '' } = {}) {
    const ticket = Number(ticketId)
    if (!Number.isFinite(ticket) || ticket < 1) {
      throw new Error('Não foi possível identificar o ingresso a transferir.')
    }

    const paraQuem = String(destino || '').trim()
    if (!paraQuem) throw new Error('Informe o e-mail ou o CPF de quem vai receber.')
    if (!String(senha || '')) throw new Error('Digite sua senha para confirmar a transferência.')

    const response = await http.request(ENDPOINTS.CLIENTES.TRANSFERENCIA, {
      method: 'POST',
      body: JSON.stringify({
        ticket_id: ticket,
        senha: String(senha),
        destino: paraQuem,
        para_nome: String(paraNome || '').trim(),
      }),
    })

    return response?.data ?? response
  },

  /**
   * Desiste de uma transferência pendente; o ingresso volta com QR Code novo.
   *
   * @param {number|string} transferenciaId
   */
  async cancelarTransferencia(transferenciaId) {
    const id = Number(transferenciaId)
    if (!Number.isFinite(id) || id < 1) {
      throw new Error('Não foi possível identificar a transferência a cancelar.')
    }

    const response = await http.request(ENDPOINTS.CLIENTES.TRANSFERENCIA_CANCELAR, {
      method: 'POST',
      body: JSON.stringify({ transferencia_id: id }),
    })

    return response?.data ?? response
  },

  async reimprimirTicket(codigo) {
    const response = await authorizedGet(`${ENDPOINTS.TICKETS.REIMPRIMIR}?codigo=${encodeURIComponent(codigo)}`)
    return response
  },

  /**
   * Busca URL da página do ingresso (BuySystem `/t/{hash}`) via reimpressão, quando a listagem não traz o link.
   * Aceita um código ou vários separados por vírgula (tenta em ordem).
   */
  async fetchTicketViewUrlByCodigo(codigoOuLista) {
    const partes = String(codigoOuLista || '')
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => s && s !== '-')
    for (const codigo of partes) {
      try {
        const body = await this.reimprimirTicket(codigo)
        const url = extractTicketViewUrlFromUnknownResponse(body)
        if (url) return url
      } catch {
        /* tenta próximo código */
      }
    }
    return ''
  },

  async checkin(codigo) {
    return authorizedPost(ENDPOINTS.TICKETS.CHECKIN, { codigo })
  },

  async fazerCheckin(codigo) {
    return this.checkin(codigo)
  },

  /**
   * Ingressos do visitante logado (`mirante_cliente_auth` com `id`).
   * Usa GET /api/clientes/tickets?cliente_id=… (BuySystem V2).
   * Para filtros legados (cpf/email em /tickets), passe `filters`.
   */
  async getMyTickets(filters = {}) {
    const auth = this.getClienteAuth()
    const idFromAuth = auth?.id ?? auth?.cliente_id
    const explicitId = filters?.cliente_id ?? filters?.id
    const clienteId = explicitId != null && explicitId !== '' ? Number(explicitId) : Number(idFromAuth)
    if (Number.isFinite(clienteId) && clienteId >= 1) {
      return this.listarTicketsDoCliente(clienteId)
    }
    return this.listarTickets(filters)
  },

  /**
   * URL pública do ingresso após checkout (`data.tickets[]` — mesmo critério de `mapTicket`).
   */
  pickCheckoutTicketViewUrl(response) {
    const tickets = response?.data?.tickets
    if (!Array.isArray(tickets)) return ''
    for (const t of tickets) {
      const u = resolveBuySystemTicketViewUrl(t)
      if (u) return u
    }
    return ''
  },

  // ==========================================================================
  // TOKEN / DIAGNÓSTICO
  // ==========================================================================

  async forceRefreshToken() {
    if (USE_SERVER_SIDE_AUTH) return
    await refreshAccessToken()
  },

  clearToken() {
    if (USE_SERVER_SIDE_AUTH) return
    clearTokenState()
    localStorage.removeItem(UNIT_TOKEN_STORAGE_KEY)
  },

  async regenerateToken() {
    if (USE_SERVER_SIDE_AUTH) return
    clearTokenState()
    localStorage.removeItem(UNIT_TOKEN_STORAGE_KEY)
    await generateInitialToken()
  },
}

export default apidogService