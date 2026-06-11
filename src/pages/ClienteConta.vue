<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Calendar, Hash, Mail, User } from 'lucide-vue-next'

import ClienteAreaLayout from '@/components/ClienteAreaLayout.vue'
import Button from '@/components/ui/Button.vue'
import apidogService, {
  formatDataNascimentoForInput,
  normalizeDataNascimento,
  pickDataNascimentoFromProfile,
} from '@/api/services/apidog.js'
import {
  documentoLabel,
  formatDocumentoDisplay,
  inferNacionalidadeFromDocumento,
  onlyCpfDigits,
} from '@/utils/clienteDocumento.js'

const router = useRouter()
const route = useRoute()
const cliente = ref(apidogService.getClienteAtual())

const form = reactive({
  nome: '',
  email: '',
  data_nascimento: '',
})

const maxBirthDate = new Date().toISOString().slice(0, 10)
const isLoadingProfile = ref(false)

const documentoValor = ref('')
const documentoNacionalidade = ref('brasileiro')
const cadastroId = ref(null)
const isSaving = ref(false)
const errorMessage = ref('')
const successMessage = ref('')

const documentoMascara = computed(() =>
  formatDocumentoDisplay(documentoValor.value, documentoNacionalidade.value) || '—',
)
const documentoCampoLabel = computed(() => documentoLabel(documentoNacionalidade.value))

function syncFromSession() {
  const c = apidogService.getClienteAtual()
  cliente.value = c
  if (!c) {
    router.replace({ name: 'cliente-entrar' })
    return
  }
  form.nome = String(c.nome || '').trim()
  form.email = String(c.email || '').trim()
  form.data_nascimento = formatDataNascimentoForInput(pickDataNascimentoFromProfile(c))
  const doc = String(c.passaporte || c.cpf || '').trim()
  documentoValor.value = doc
  documentoNacionalidade.value = c.estrangeiro
    ? 'estrangeiro'
    : inferNacionalidadeFromDocumento(doc)
  cadastroId.value = c.id != null && c.id !== '' ? c.id : null
}

async function loadProfileFromApi() {
  const cpf = documentoValor.value
  const email = String(form.email || cliente.value?.email || '').trim()
  if (!cpf && !email) return

  isLoadingProfile.value = true
  try {
    let row = null
    if (cpf) {
      const buscaCpf =
        documentoNacionalidade.value === 'estrangeiro' ? cpf.toUpperCase() : onlyCpfDigits(cpf)
      const list = await apidogService.buscarClientes({ cpf: buscaCpf })
      row = Array.isArray(list) && list.length > 0 ? list[0] : null
    }
    if (!row && email) {
      const list = await apidogService.buscarClientes({ email })
      row = Array.isArray(list) && list.length > 0 ? list[0] : null
    }
    if (!row) return
    const dataNascimento = pickDataNascimentoFromProfile(row)
    if (dataNascimento) {
      form.data_nascimento = formatDataNascimentoForInput(dataNascimento)
      const auth = apidogService.getClienteAuth()
      if (auth && !pickDataNascimentoFromProfile(auth)) {
        apidogService.startClienteSession({ ...auth, data_nascimento: dataNascimento })
      }
    }
    const passaporteFromApi = String(row?.passaporte || '').trim()
    const cpfFromApi = String(row?.cpf || '').trim()
    const isEstrangeiroRow =
      Boolean(row?.estrangeiro) ||
      /[A-Za-z]/.test(passaporteFromApi) ||
      /[A-Za-z]/.test(cpfFromApi) ||
      documentoNacionalidade.value === 'estrangeiro'

    // Para estrangeiro: preferir passaporte da API (tem letras) → valor atual da sessão
    // (que pode ter letras) → cpf da API como último recurso.
    // Para brasileiro: usar cpf da API.
    let docApi
    if (isEstrangeiroRow) {
      docApi =
        passaporteFromApi ||
        (documentoNacionalidade.value === 'estrangeiro' ? documentoValor.value : '') ||
        cpfFromApi
    } else {
      docApi = cpfFromApi || passaporteFromApi
    }

    if (docApi) {
      documentoValor.value = docApi.trim()
      documentoNacionalidade.value =
        isEstrangeiroRow || /[A-Za-z]/.test(docApi)
          ? 'estrangeiro'
          : inferNacionalidadeFromDocumento(docApi)
    }
    if (!form.nome && (row.nome || row.name)) {
      form.nome = String(row.nome || row.name).trim()
    }
    if (!form.email && row.email) {
      form.email = String(row.email).trim()
    }
  } catch {
    // Mantém dados da sessão se a busca falhar.
  } finally {
    isLoadingProfile.value = false
  }
}

function pickCustomerIdFromResponse(res) {
  const p = res?.data ?? res
  return p?.cliente_id ?? p?.clienteId ?? p?.id ?? null
}

onMounted(async () => {
  syncFromSession()
  await loadProfileFromApi()
})

watch(
  () => route.fullPath,
  async () => {
    successMessage.value = ''
    errorMessage.value = ''
    syncFromSession()
    await loadProfileFromApi()
  },
)

async function salvar() {
  errorMessage.value = ''
  successMessage.value = ''

  const nome = String(form.nome || '').trim()
  const email = String(form.email || '').trim()
  const dataNascimento = normalizeDataNascimento(form.data_nascimento)
  if (!nome) {
    errorMessage.value = 'Informe o nome.'
    return
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errorMessage.value = 'Informe um e-mail válido.'
    return
  }
  if (!form.data_nascimento) {
    errorMessage.value = 'Informe a data de nascimento.'
    return
  }
  if (!dataNascimento) {
    errorMessage.value = 'Informe uma data de nascimento válida.'
    return
  }
  const cpf = documentoValor.value.trim()
  if (!cpf) {
    errorMessage.value = 'Não foi possível identificar seu documento na sessão. Entre novamente e tente outra vez.'
    return
  }
  if (documentoNacionalidade.value === 'brasileiro' && onlyCpfDigits(cpf).length !== 11) {
    errorMessage.value = 'Não foi possível identificar seu CPF na sessão. Entre novamente e tente outra vez.'
    return
  }
  if (cadastroId.value == null) {
    errorMessage.value = 'Não foi possível identificar seu cadastro. Entre novamente.'
    return
  }

  isSaving.value = true
  try {
    const estrangeiro = documentoNacionalidade.value === 'estrangeiro'
    const res = await apidogService.cadastrarCliente({
      nome,
      email,
      cpf: estrangeiro ? cpf.toUpperCase() : onlyCpfDigits(cpf),
      estrangeiro,
      data_nascimento: dataNascimento,
      cliente_id: cadastroId.value,
    })
    const novoId = pickCustomerIdFromResponse(res) ?? cadastroId.value
    cadastroId.value = novoId
    apidogService.startClienteSession({
      id: novoId,
      nome,
      email,
      cpf: estrangeiro ? cpf.toUpperCase() : onlyCpfDigits(cpf),
      data_nascimento: dataNascimento,
    })
    syncFromSession()
    successMessage.value = 'Dados atualizados com sucesso.'
  } catch (err) {
    errorMessage.value = err?.message || 'Não foi possível salvar as alterações agora.'
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <ClienteAreaLayout v-if="cliente">
    <div class="rounded-2xl border border-gray-100 bg-white p-6 shadow-lg lg:p-8">
      <h1 class="mb-2 text-2xl font-bold text-[#0F3460]">Atualizar dados</h1>
      <p class="mb-6 text-sm text-gray-500">
        Altere seus dados abaixo. As mudanças são enviadas ao mesmo cadastro utilizado na reserva.
      </p>
      <p v-if="isLoadingProfile" class="mb-4 text-sm text-gray-500">Carregando dados do cadastro...</p>

      <div
        v-if="cadastroId != null"
        class="mb-8 flex items-start gap-3 rounded-xl border border-[#0F3460]/15 bg-gradient-to-br from-[#0F3460]/6 to-[#2E8BC0]/10 px-4 py-4"
      >
        <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0F3460] text-white">
          <Hash class="h-5 w-5" stroke-width="2" />
        </div>
        <div>
          <p class="text-xs font-semibold uppercase tracking-wide text-gray-500">Nº de cadastro</p>
          <p class="text-2xl font-bold tracking-tight text-[#0F3460]">{{ cadastroId }}</p>
          <p class="mt-0.5 text-xs text-gray-500">Identificador único da sua conta neste sistema.</p>
        </div>
      </div>

      <div
        v-if="successMessage"
        class="mb-6 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
      >
        {{ successMessage }}
      </div>
      <div v-if="errorMessage" class="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {{ errorMessage }}
      </div>

      <form class="space-y-5" @submit.prevent="salvar">
        <div>
          <label class="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            <User class="h-3.5 w-3.5" />
            Nome
          </label>
          <input
            v-model="form.nome"
            type="text"
            name="nome"
            autocomplete="name"
            required
            class="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
          />
        </div>
        <div>
          <label class="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            <Mail class="h-3.5 w-3.5" />
            E-mail
          </label>
          <input
            v-model="form.email"
            type="email"
            name="email"
            autocomplete="email"
            required
            class="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460]"
          />
        </div>
        <div>
          <label class="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            <Calendar class="h-3.5 w-3.5" />
            Data de nascimento
          </label>
          <input
            v-model="form.data_nascimento"
            type="date"
            name="data_nascimento"
            autocomplete="bday"
            required
            :max="maxBirthDate"
            :disabled="isLoadingProfile"
            class="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#0F3460] disabled:bg-gray-50"
          />
        </div>
        <div>
          <label class="mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500">
            {{ documentoCampoLabel }}
          </label>
          <p
            class="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 font-mono text-sm font-medium text-gray-700"
          >
            {{ documentoMascara }}
          </p>
          <p class="mt-1 text-xs text-gray-400">O documento não pode ser alterado por aqui.</p>
        </div>

        <div class="border-t border-gray-100 pt-6">
          <Button
            type="submit"
            class="bg-[#0F3460] text-white hover:bg-[#0D2A47] font-semibold px-6"
            :disabled="isSaving"
          >
            {{ isSaving ? 'Salvando...' : 'Salvar alterações' }}
          </Button>
        </div>
      </form>
    </div>
  </ClienteAreaLayout>
</template>
