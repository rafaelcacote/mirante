<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Eye, EyeOff, Lock, LogIn, Mail, UserPlus } from 'lucide-vue-next'

import ClienteDocumentoFields from '@/components/ClienteDocumentoFields.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import Button from '@/components/ui/Button.vue'
import logoMirante from '@/assets/images/logo_mirante.png'
import {
  apidogService,
  CLIENTE_LOGIN_ERROR_MESSAGE,
  normalizeDataNascimento,
} from '@/api/services/apidog.js'
import {
  NACIONALIDADE_BRASILEIRO,
  humanizeCadastroError,
  normalizeDocumentoForApi,
  onlyCpfDigits,
  validateClienteDocumento,
} from '@/utils/clienteDocumento.js'

const router = useRouter()
const route = useRoute()

function safeRedirectPath(raw) {
  if (raw == null || typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s.startsWith('/') || s.startsWith('//')) return null
  return s
}

async function goAfterClienteAuth() {
  const next = safeRedirectPath(route.query.redirect)
  await router.push(next || { name: 'my-tickets' })
}

const mode = ref('login')

const loginForm = reactive({
  login: '',
  senha: '',
})

const cadastroForm = reactive({
  nome: '',
  email: '',
  nacionalidade: NACIONALIDADE_BRASILEIRO,
  documento: '',
  data_nascimento: '',
  senha: '',
  senhaConfirmacao: '',
})

const maxBirthDate = new Date().toISOString().slice(0, 10)

const showPasswordLogin = ref(false)
const showPasswordCadastro = ref(false)
const showPasswordCadastro2 = ref(false)
const isLoading = ref(false)
const errorMessage = ref('')
const forgotModalVisible = ref(false)

const FORGOT_PASSWORD_URL = 'https://api.miranteedileusaloz.com.br/v2/forgot'

function pickCustomerId(payload) {
  const p = payload?.data ?? payload
  return (
    p?.cliente_id ||
    p?.clienteId ||
    p?.id ||
    payload?.cliente_id ||
    payload?.clienteId ||
    payload?.id ||
    null
  )
}

function setMode(next) {
  mode.value = next
  errorMessage.value = ''
}

function openForgotPasswordModal() {
  forgotModalVisible.value = true
}

function handleForgotPassword() {
  window.open(FORGOT_PASSWORD_URL, '_blank', 'noopener,noreferrer')
}

const EMAIL_LOGIN_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateLoginInput(rawLogin, senha) {
  if (!rawLogin) {
    return 'Informe seu e-mail ou CPF.'
  }
  if (!senha) {
    return 'Informe sua senha.'
  }
  if (rawLogin.includes('@')) {
    if (!EMAIL_LOGIN_RE.test(rawLogin)) {
      return 'Informe um e-mail válido para entrar.'
    }
    return null
  }
  const cpf = rawLogin.replace(/\D/g, '')
  if (cpf.length !== 11) {
    return 'Informe um CPF válido com 11 dígitos ou um e-mail válido.'
  }
  return null
}

function normalizeLoginForSubmit(rawLogin) {
  if (rawLogin.includes('@')) return rawLogin
  return rawLogin.replace(/\D/g, '')
}

async function handleLogin() {
  const rawLogin = String(loginForm.login || '').trim()
  const senha = loginForm.senha
  const validationError = validateLoginInput(rawLogin, senha)
  if (validationError) {
    errorMessage.value = validationError
    return
  }
  const login = normalizeLoginForSubmit(rawLogin)

  isLoading.value = true
  errorMessage.value = ''

  try {
    await apidogService.loginCliente(login, senha)
    await goAfterClienteAuth()
  } catch {
    errorMessage.value = CLIENTE_LOGIN_ERROR_MESSAGE
  } finally {
    isLoading.value = false
  }
}

async function handleCadastro() {
  errorMessage.value = ''

  const nome = String(cadastroForm.nome || '').trim()
  const email = String(cadastroForm.email || '').trim()
  const dataNascimento = normalizeDataNascimento(cadastroForm.data_nascimento)
  const senha = cadastroForm.senha
  const senhaConfirmacao = cadastroForm.senhaConfirmacao
  const documentoError = validateClienteDocumento({
    nacionalidade: cadastroForm.nacionalidade,
    documento: cadastroForm.documento,
  })
  const { cpf, estrangeiro } = normalizeDocumentoForApi({
    nacionalidade: cadastroForm.nacionalidade,
    documento: cadastroForm.documento,
  })

  if (!nome || !email || !cadastroForm.documento || !cadastroForm.data_nascimento || !senha) {
    errorMessage.value = 'Preencha todos os campos obrigatórios do cadastro.'
    return
  }
  if (documentoError) {
    errorMessage.value = documentoError
    return
  }
  if (!dataNascimento) {
    errorMessage.value = 'Informe uma data de nascimento válida.'
    return
  }
  if (senha.length < 6) {
    errorMessage.value = 'A senha deve ter pelo menos 6 caracteres.'
    return
  }
  if (senha !== senhaConfirmacao) {
    errorMessage.value = 'A confirmação da senha não confere.'
    return
  }

  isLoading.value = true

  try {
    const created = await apidogService.cadastrarCliente({
      nome,
      email,
      cpf,
      estrangeiro,
      data_nascimento: dataNascimento,
      senha,
    })

    const id = pickCustomerId(created)
    const profileAfterRegister = {
      id,
      nome,
      email,
      cpf,
      passaporte: estrangeiro ? cpf : undefined,
      estrangeiro,
      data_nascimento: dataNascimento,
    }
    apidogService.startClienteSession(profileAfterRegister)
    localStorage.setItem(
      'mirante_last_customer',
      JSON.stringify({
        email,
        cpf,
        ...(estrangeiro ? { estrangeiro: true, passaporte: cpf } : {}),
        ...(id != null && id !== '' ? { id } : {}),
        data_nascimento: dataNascimento,
      }),
    )

    try {
      await apidogService.loginCliente(email, senha)
    } catch {
      apidogService.startClienteSession(profileAfterRegister)
    }

    await goAfterClienteAuth()
  } catch (err) {
    errorMessage.value = humanizeCadastroError(err, cadastroForm.nacionalidade)
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen flex bg-gray-50">
    <div
      class="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-[#0F3460] to-[#2E8BC0] flex-col items-center justify-center px-12 relative overflow-hidden"
    >
      <div class="absolute top-[-80px] left-[-80px] w-72 h-72 rounded-full bg-white/5" />
      <div class="absolute bottom-[-60px] right-[-60px] w-96 h-96 rounded-full bg-white/5" />
      <div
        class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full bg-white/3"
      />

      <div class="relative z-10 text-center">
        <div class="bg-white rounded-2xl p-5 inline-block mb-8 shadow-xl">
          <img :src="logoMirante" alt="Mirante Edileusa Lóz" class="h-20 w-auto object-contain" />
        </div>
        <h2 class="text-3xl font-bold text-white mb-4">Área do visitante</h2>
        <p class="text-white/75 text-lg leading-relaxed max-w-sm">
          Entre com sua conta para acessar seus ingressos e acompanhar suas experiências no Mirante Edileusa Lóz.
        </p>
      </div>
    </div>

    <div class="flex-1 flex flex-col min-h-screen">
      <div class="flex items-center justify-between px-6 py-5 border-b border-gray-200 bg-white">
        <div class="flex items-center gap-3 lg:hidden">
          <div class="bg-white border border-gray-200 rounded-xl p-1.5 shadow-sm">
            <img :src="logoMirante" alt="Mirante" class="h-8 w-auto object-contain" />
          </div>
          <span class="font-bold text-[#0F3460] text-sm">Mirante Edileusa Lóz</span>
        </div>
        <div class="hidden lg:block" />

        <RouterLink
          to="/"
          class="flex items-center gap-2 text-sm font-semibold text-[#0F3460] bg-[#0F3460]/8 hover:bg-[#0F3460] hover:text-white px-4 py-2 rounded-lg transition-all duration-200 group"
        >
          <ArrowLeft class="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
          Voltar ao site
        </RouterLink>
      </div>

      <div class="flex-1 flex items-center justify-center px-6 py-10">
        <div class="w-full max-w-sm">
          <div class="flex rounded-xl bg-gray-100 p-1 mb-8">
            <button
              type="button"
              class="flex-1 py-2.5 text-sm font-semibold rounded-lg transition-colors"
              :class="
                mode === 'login' ? 'bg-white text-[#0F3460] shadow-sm' : 'text-gray-600 hover:text-[#0F3460]'
              "
              @click="setMode('login')"
            >
              Entrar
            </button>
            <button
              type="button"
              class="flex-1 py-2.5 text-sm font-semibold rounded-lg transition-colors"
              :class="
                mode === 'cadastro'
                  ? 'bg-white text-[#0F3460] shadow-sm'
                  : 'text-gray-600 hover:text-[#0F3460]'
              "
              @click="setMode('cadastro')"
            >
              Cadastrar
            </button>
          </div>

          <div class="mb-6">
            <div
              class="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#0F3460]/10 mb-4"
            >
              <Lock v-if="mode === 'login'" class="w-6 h-6 text-[#0F3460]" />
              <UserPlus v-else class="w-6 h-6 text-[#0F3460]" />
            </div>
            <h1 class="text-2xl font-bold text-[#0F3460] mb-1">
              {{ mode === 'login' ? 'Entrar' : 'Criar conta' }}
            </h1>
            <p class="text-gray-500 text-sm">
              {{
                mode === 'login'
                  ? 'Use o login cadastrado (e-mail ou CPF) e sua senha'
                  : 'Preencha os dados para criar seu acesso'
              }}
            </p>
          </div>

          <div
            v-if="errorMessage"
            class="bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-5 text-red-600 text-sm"
          >
            {{ errorMessage }}
          </div>
          <form v-if="mode === 'login'" class="space-y-5" @submit.prevent="handleLogin">
            <div>
              <label class="block text-sm font-semibold text-gray-700 mb-2">
                <Mail class="w-4 h-4 inline mr-1.5" />
                Login (e-mail ou CPF)
              </label>
              <input
                v-model="loginForm.login"
                type="text"
                autocomplete="username"
                placeholder="email@teste.com"
                required
                class="w-full px-4 py-3 rounded-lg border border-gray-300 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0F3460] focus:border-transparent transition"
              />
            </div>

            <div>
              <label class="block text-sm font-semibold text-gray-700 mb-2">
                <Lock class="w-4 h-4 inline mr-1.5" />
                Senha
              </label>
              <div class="relative">
                <input
                  v-model="loginForm.senha"
                  :type="showPasswordLogin ? 'text' : 'password'"
                  autocomplete="current-password"
                  placeholder="••••••••"
                  required
                  class="w-full px-4 py-3 pr-12 rounded-lg border border-gray-300 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0F3460] focus:border-transparent transition"
                />
                <button
                  type="button"
                  class="absolute right-3 top-3.5 text-gray-400 hover:text-[#0F3460] transition-colors"
                  @click="showPasswordLogin = !showPasswordLogin"
                >
                  <EyeOff v-if="showPasswordLogin" class="w-5 h-5" />
                  <Eye v-else class="w-5 h-5" />
                </button>
              </div>
            </div>

            <Button
              type="submit"
              :disabled="!loginForm.login || !loginForm.senha || isLoading"
              class="w-full bg-[#0F3460] text-white hover:bg-[#0D2A47] font-semibold py-3 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <svg v-if="isLoading" class="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              <LogIn v-else class="w-5 h-5" />
              {{ isLoading ? 'Entrando...' : 'Entrar' }}
            </Button>
            <button
              type="button"
              class="w-full text-center text-sm font-semibold text-[#0F3460] hover:text-[#2E8BC0] transition-colors"
              @click="openForgotPasswordModal"
            >
              Esqueci minha senha
            </button>
          </form>

          <form v-else class="space-y-4" @submit.prevent="handleCadastro">
            <div>
              <label class="block text-sm font-semibold text-gray-700 mb-2">Nome completo</label>
              <input
                v-model="cadastroForm.nome"
                type="text"
                autocomplete="name"
                required
                class="w-full px-4 py-3 rounded-lg border border-gray-300 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0F3460] focus:border-transparent transition"
              />
            </div>
            <div>
              <label class="block text-sm font-semibold text-gray-700 mb-2">
                <Mail class="w-4 h-4 inline mr-1.5" />
                E-mail
              </label>
              <input
                v-model="cadastroForm.email"
                type="email"
                autocomplete="email"
                required
                class="w-full px-4 py-3 rounded-lg border border-gray-300 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0F3460] focus:border-transparent transition"
              />
            </div>
            <ClienteDocumentoFields
              v-model:nacionalidade="cadastroForm.nacionalidade"
              v-model:documento="cadastroForm.documento"
            />
            <div>
              <label class="block text-sm font-semibold text-gray-700 mb-2">Data de nascimento</label>
              <input
                v-model="cadastroForm.data_nascimento"
                type="date"
                name="data_nascimento"
                autocomplete="bday"
                required
                :max="maxBirthDate"
                class="w-full px-4 py-3 rounded-lg border border-gray-300 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0F3460] focus:border-transparent transition"
              />
            </div>
            <div>
              <label class="block text-sm font-semibold text-gray-700 mb-2">Senha</label>
              <div class="relative">
                <input
                  v-model="cadastroForm.senha"
                  :type="showPasswordCadastro ? 'text' : 'password'"
                  autocomplete="new-password"
                  required
                  minlength="6"
                  class="w-full px-4 py-3 pr-12 rounded-lg border border-gray-300 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0F3460] focus:border-transparent transition"
                />
                <button
                  type="button"
                  class="absolute right-3 top-3.5 text-gray-400 hover:text-[#0F3460] transition-colors"
                  @click="showPasswordCadastro = !showPasswordCadastro"
                >
                  <EyeOff v-if="showPasswordCadastro" class="w-5 h-5" />
                  <Eye v-else class="w-5 h-5" />
                </button>
              </div>
            </div>
            <div>
              <label class="block text-sm font-semibold text-gray-700 mb-2">Confirmar senha</label>
              <div class="relative">
                <input
                  v-model="cadastroForm.senhaConfirmacao"
                  :type="showPasswordCadastro2 ? 'text' : 'password'"
                  autocomplete="new-password"
                  required
                  minlength="6"
                  class="w-full px-4 py-3 pr-12 rounded-lg border border-gray-300 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0F3460] focus:border-transparent transition"
                />
                <button
                  type="button"
                  class="absolute right-3 top-3.5 text-gray-400 hover:text-[#0F3460] transition-colors"
                  @click="showPasswordCadastro2 = !showPasswordCadastro2"
                >
                  <EyeOff v-if="showPasswordCadastro2" class="w-5 h-5" />
                  <Eye v-else class="w-5 h-5" />
                </button>
              </div>
            </div>

            <Button
              type="submit"
              :disabled="isLoading"
              class="w-full bg-[#0F3460] text-white hover:bg-[#0D2A47] font-semibold py-3 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
            >
              <svg v-if="isLoading" class="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              <UserPlus v-else class="w-5 h-5" />
              {{ isLoading ? 'Cadastrando...' : 'Cadastrar' }}
            </Button>
          </form>

          <p class="text-xs text-gray-400 text-center mt-6">
            Problemas com o acesso? Verifique se você já possui cadastro e use a aba Entrar.
          </p>
        </div>
      </div>

      <div class="px-6 py-4 border-t border-gray-100 text-center">
        <p class="text-xs text-gray-400">&copy; 2026 Mirante Ingressos. Todos os direitos reservados.</p>
      </div>
    </div>
  </div>

  <ConfirmDialog
    v-model:visible="forgotModalVisible"
    title="Recuperar senha"
    message="Você será direcionado para a página segura da BuySystem para redefinir sua senha."
    confirm-label="Redefinir senha"
    cancel-label="Cancelar"
    @confirm="handleForgotPassword"
  />
</template>
