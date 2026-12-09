/**
 * Endpoints da API BuySystem V2 — via proxy Laravel
 * Base URL: /api  (proxiado para http://127.0.0.1:8000)
 */

const ENDPOINTS = {
  // -------------------------------------------------------------------------
  // Prefeitura Boa Vista (proxy Laravel — URL upstream em BOAVISTA_NOTICIAS_URL)
  // -------------------------------------------------------------------------
  BOAVISTA: {
    NOTICIAS: '/boavista/noticias',
  },

  // -------------------------------------------------------------------------
  // 03 - Catálogo
  // -------------------------------------------------------------------------
  EVENTS: {
    LIST: '/events',
    DETAIL: (eventId) => `/events/${encodeURIComponent(eventId)}`,
    SESSIONS: (eventId) => `/events/${encodeURIComponent(eventId)}/sessions`,
    TICKETS: (eventId) => `/events/${encodeURIComponent(eventId)}/tickets`,
    PRELOAD: '/catalog/preload',
  },

  // -------------------------------------------------------------------------
  // 02 - Operadores
  // -------------------------------------------------------------------------
  OPERADORES: {
    LIST: '/operadores',
    AUTENTICAR: '/operadores/autenticar',
    ME: '/operadores/me',
    LOGOUT: '/operadores/logout',
  },

  // -------------------------------------------------------------------------
  // 04 - Clientes
  // -------------------------------------------------------------------------
  CLIENTES: {
    BUSCAR: '/clientes',
    LOGIN: '/clientes/login',
    CADASTRAR: '/clientes',
    /** GET ?cliente_id= — ingressos do visitante autenticado (proxy → BuySystem V2) */
    TICKETS_BY_CLIENTE: '/clientes/tickets',
    LOGOUT: '/clientes/logout',
    /** POST — cancelamento da compra; o proxy resolve o cliente pela sessão */
    CANCELAMENTO: '/clientes/cancelamentos',
    TRANSFERENCIA: '/clientes/transferencias',
    TRANSFERENCIA_CANCELAR: '/clientes/transferencias/cancelar',
  },

  // -------------------------------------------------------------------------
  // 05 - Checkout e Venda
  // -------------------------------------------------------------------------
  CHECKOUT: {
    FINALIZAR: '/checkout',
    CARRINHO: '/carrinhos',
  },

  // -------------------------------------------------------------------------
  // 06 - Tickets / Check-in
  // -------------------------------------------------------------------------
  TICKETS: {
    LIST: '/tickets',
    REIMPRIMIR: '/tickets/reimprimir',
    CHECKIN: '/checkin',
    // Legado (compatibilidade)
    CREATE_CANDIDATES: ['/tickets/reservations'],
    LIST_CANDIDATES: ['/tickets/my'],
  },

  // -------------------------------------------------------------------------
  // Token / Diagnóstico
  // -------------------------------------------------------------------------
  TOKENS: {
    REGENERATE: '/tokens/regenerate',
    TEST: '/tokens/test',
    REFRESH_UNIT: '/tokens/refresh-unit',
  },
}

export default ENDPOINTS
