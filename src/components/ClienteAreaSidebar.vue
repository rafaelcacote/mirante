<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Lock, Receipt, Ticket, UserCircle, UserPlus, XCircle } from 'lucide-vue-next'

import ClienteAlterarSenhaDialog from '@/components/ClienteAlterarSenhaDialog.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import apidogService from '@/api/services/apidog.js'

const router = useRouter()
const route = useRoute()

const cliente = ref(null)
const logoutDialogVisible = ref(false)
const alterarSenhaDialogVisible = ref(false)

function sync() {
  cliente.value = apidogService.getClienteAtual()
}

onMounted(sync)
watch(() => route.fullPath, sync)

const nome = computed(() => String(cliente.value?.nome || 'Visitante').trim())
const email = computed(() => String(cliente.value?.email || '').trim())
const cadastroId = computed(() => {
  const id = cliente.value?.id
  return id != null && id !== '' ? String(id) : null
})

const activeIngressos = computed(() => route.name === 'my-tickets')
const activeCompras = computed(() => route.name === 'minhas-compras')
const activeConta = computed(() => route.name === 'cliente-conta')

function goConta() {
  router.push({ name: 'cliente-conta' })
}

function goIngressos() {
  router.push({ name: 'my-tickets' })
}

function goCompras() {
  router.push({ name: 'minhas-compras' })
}

function openAlterarSenha() {
  alterarSenhaDialogVisible.value = true
}

function openLogoutConfirm() {
  logoutDialogVisible.value = true
}

function executeLogout() {
  apidogService.logoutCliente()
  sync()
  if (route.name === 'my-tickets' || route.name === 'minhas-compras' || route.name === 'cliente-conta') {
    router.push({ name: 'cliente-entrar' })
  }
}

const linkClass = (active) =>
  [
    'flex w-full items-center gap-3 px-1 py-3.5 text-left text-sm font-medium transition-colors rounded-lg',
    active
      ? 'bg-[#0F3460]/8 text-[#0F3460]'
      : 'text-gray-800 hover:bg-gray-50 hover:text-[#0F3460]',
  ].join(' ')
</script>

<template>
  <aside
    v-if="cliente"
    class="w-full shrink-0 rounded-2xl border border-gray-100 bg-white p-5 shadow-lg lg:sticky lg:top-24 lg:max-w-[17.5rem] lg:self-start"
  >
    <div class="border-b border-gray-100 pb-5 text-center">
      <UserCircle class="mx-auto mb-3 h-16 w-16 text-[#0F3460]" stroke-width="1.25" />
      <p class="px-1 text-[15px] font-bold lowercase leading-snug text-gray-900">
        {{ nome.toLowerCase() }}
      </p>
      <p v-if="email" class="mt-1 break-all px-1 text-xs text-gray-500">
        {{ email }}
      </p>
      <p v-if="cadastroId" class="mt-2 text-xs text-gray-600">
        Nº de Cadastro:
        <span class="font-semibold text-[#0F3460]">{{ cadastroId }}</span>
      </p>
    </div>

    <nav class="divide-y divide-gray-100 pt-2" aria-label="Área do visitante">
      <button type="button" :class="linkClass(activeConta)" @click="goConta">
        <UserPlus class="h-5 w-5 shrink-0 text-gray-500" />
        Atualizar Dados
      </button>
      <button type="button" :class="linkClass(activeIngressos)" @click="goIngressos">
        <Ticket class="h-5 w-5 shrink-0 text-gray-500" />
        Meus Ingressos
      </button>
      <button type="button" :class="linkClass(activeCompras)" @click="goCompras">
        <Receipt class="h-5 w-5 shrink-0 text-gray-500" />
        Minhas Compras
      </button>
      <button
        type="button"
        class="flex w-full items-center gap-3 px-1 py-3.5 text-left text-sm font-medium text-gray-800 transition-colors rounded-lg hover:bg-gray-50 hover:text-[#0F3460]"
        @click="openAlterarSenha"
      >
        <Lock class="h-5 w-5 shrink-0 text-gray-500" />
        Alterar senha
      </button>
      <button
        type="button"
        class="flex w-full items-center gap-3 px-1 py-3.5 text-left text-sm font-medium text-gray-800 transition-colors hover:text-red-600"
        @click="openLogoutConfirm"
      >
        <XCircle class="h-5 w-5 shrink-0 text-gray-500" />
        Finalizar Sessão
      </button>
    </nav>

    <ClienteAlterarSenhaDialog v-model:visible="alterarSenhaDialogVisible" />

    <ConfirmDialog
      v-model:visible="logoutDialogVisible"
      title="Finalizar sessão?"
      message="Deseja realmente sair? Você precisará entrar novamente para acessar sua conta e seus ingressos."
      cancel-label="Cancelar"
      confirm-label="Sair"
      @confirm="executeLogout"
    />
  </aside>
</template>
