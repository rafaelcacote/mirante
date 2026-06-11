/** @typedef {'brasileiro' | 'estrangeiro'} NacionalidadeCliente */

export const NACIONALIDADE_BRASILEIRO = 'brasileiro'
export const NACIONALIDADE_ESTRANGEIRO = 'estrangeiro'

export function isClienteBrasileiro(nacionalidade) {
  return nacionalidade !== NACIONALIDADE_ESTRANGEIRO
}

export function documentoLabel(nacionalidade) {
  return isClienteBrasileiro(nacionalidade) ? 'CPF' : 'Passaporte'
}

export function onlyCpfDigits(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 11)
}

/** Normaliza passaporte: mantém letras, números e hífen. */
export function normalizePassaporteValue(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32)
}

export function formatCpfDisplay(digits) {
  const d = onlyCpfDigits(digits)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

/** Validação de CPF com dígitos verificadores (apenas números). */
export function isValidCpf(value) {
  const cpf = onlyCpfDigits(value)
  if (cpf.length !== 11) return false
  if (/^(\d)\1{10}$/.test(cpf)) return false

  let sum = 0
  for (let i = 0; i < 9; i += 1) sum += Number(cpf[i]) * (10 - i)
  let rest = (sum * 10) % 11
  if (rest === 10) rest = 0
  if (rest !== Number(cpf[9])) return false

  sum = 0
  for (let i = 0; i < 10; i += 1) sum += Number(cpf[i]) * (11 - i)
  rest = (sum * 10) % 11
  if (rest === 10) rest = 0
  return rest === Number(cpf[10])
}

export function normalizeDocumentoForApi({ nacionalidade, documento }) {
  const estrangeiro = !isClienteBrasileiro(nacionalidade)
  if (estrangeiro) {
    return {
      estrangeiro: true,
      cpf: normalizePassaporteValue(documento),
    }
  }
  return {
    estrangeiro: false,
    cpf: onlyCpfDigits(documento),
  }
}

/**
 * @returns {string|null} Mensagem de erro ou null se válido.
 */
export function validateClienteDocumento({ nacionalidade, documento }) {
  const label = documentoLabel(nacionalidade)
  const raw = String(documento || '').trim()
  if (!raw) return `Informe o ${label}.`

  if (isClienteBrasileiro(nacionalidade)) {
    const cpf = onlyCpfDigits(raw)
    if (cpf.length !== 11) return 'Informe um CPF válido com 11 dígitos.'
    if (!isValidCpf(cpf)) return 'Informe um CPF válido.'
    return null
  }

  if (raw.length < 3) return 'Informe um número de passaporte válido.'
  return null
}

export function formatDocumentoDisplay(value, nacionalidade = NACIONALIDADE_BRASILEIRO) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (isClienteBrasileiro(nacionalidade)) {
    return formatCpfDisplay(raw)
  }
  return normalizePassaporteValue(raw)
}

/**
 * Traduz mensagens de erro da API de cadastro para o label correto
 * do documento (CPF ou Passaporte) conforme a nacionalidade informada.
 */
export function humanizeCadastroError(err, nacionalidade) {
  const raw = String(err?.message || err || '').trim()
  if (!raw) return 'Não foi possível concluir o cadastro agora.'

  const lower = raw.toLowerCase()
  const docLabel = documentoLabel(nacionalidade) // 'CPF' ou 'Passaporte'
  const isPassaporte = !isClienteBrasileiro(nacionalidade)

  const isAlreadyRegistered =
    lower.includes('já cadastrado') ||
    lower.includes('ja cadastrado') ||
    lower.includes('already') ||
    lower.includes('duplicate') ||
    lower.includes('duplicad') ||
    lower.includes('já existe') ||
    lower.includes('ja existe') ||
    lower.includes('em uso') ||
    lower.includes('in use') ||
    (lower.includes('cpf') && (lower.includes('exist') || lower.includes('cadastr') || lower.includes('uso'))) ||
    (lower.includes('passaporte') && (lower.includes('exist') || lower.includes('cadastr') || lower.includes('uso'))) ||
    (lower.includes('email') && lower.includes('cpf')) ||
    (lower.includes('e-mail') && lower.includes('cpf'))

  if (isAlreadyRegistered) {
    if (isPassaporte) {
      return `Já existe um cadastro com este e-mail ou Passaporte. Tente fazer login ou use outro passaporte.`
    }
    return `Já existe um cadastro com este e-mail ou CPF. Tente fazer login ou use outro CPF.`
  }

  // Substitui referências genéricas a "cpf" pelo label correto quando for passaporte
  if (isPassaporte) {
    return raw
      .replace(/\bcpf\b/gi, 'Passaporte')
      .replace(/\bCPF\b/g, 'Passaporte')
  }

  return raw
}

export function inferNacionalidadeFromDocumento(value) {
  const raw = String(value || '').trim()
  if (!raw) return NACIONALIDADE_BRASILEIRO
  if (/[A-Za-z]/.test(raw)) return NACIONALIDADE_ESTRANGEIRO
  const digits = onlyCpfDigits(raw)
  return digits.length === 11 ? NACIONALIDADE_BRASILEIRO : NACIONALIDADE_ESTRANGEIRO
}
