<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Lock,
  MapPin,
  Menu,
  Receipt,
  Search,
  Ticket,
  UserCircle,
  UserPlus,
  X,
  XCircle,
} from 'lucide-vue-next'

import Button from '@/components/ui/Button.vue'
import ClienteAlterarSenhaDialog from '@/components/ClienteAlterarSenhaDialog.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import UserMenu from '@/components/UserMenu.vue'
import logoMirante from '@/assets/images/logo_mirante.png'
import apidogService from '@/api/services/apidog.js'

const props = defineProps({
  showSearch: { type: Boolean, default: true },
})

const router = useRouter()
const route = useRoute()
const mobileMenuOpen = ref(false)
const searchQuery = ref('')
const clienteAtual = ref(null)

const logoutDialogVisible = ref(false)
const alterarSenhaDialogVisible = ref(false)

function syncClienteAtual() {
  clienteAtual.value = apidogService.getClienteAtual()
}

function goEntrar() {
  mobileMenuOpen.value = false
  router.push({ name: 'cliente-entrar' })
}

function goMeusIngressos() {
  mobileMenuOpen.value = false
  router.push({ name: 'my-tickets' })
}

function goMinhaConta() {
  mobileMenuOpen.value = false
  router.push({ name: 'cliente-conta' })
}

function goMinhasCompras() {
  mobileMenuOpen.value = false
  router.push({ name: 'minhas-compras' })
}

function openAlterarSenha() {
  mobileMenuOpen.value = false
  alterarSenhaDialogVisible.value = true
}

function openLogoutConfirm() {
  mobileMenuOpen.value = false
  logoutDialogVisible.value = true
}

function executeLogout() {
  apidogService.logoutCliente()
  syncClienteAtual()
  mobileMenuOpen.value = false
  if (route.name === 'my-tickets' || route.name === 'minhas-compras' || route.name === 'cliente-conta') {
    router.push({ name: 'cliente-entrar' })
  }
}

const nomeMenu = () => {
  const n = String(clienteAtual.value?.nome || '').trim()
  return n || 'Visitante'
}

const emailMenu = () => String(clienteAtual.value?.email || '').trim()

const idCadastro = () => {
  const id = clienteAtual.value?.id
  return id != null && id !== '' ? String(id) : null
}

onMounted(() => {
  syncClienteAtual()
})

watch(() => route.fullPath, () => {
  syncClienteAtual()
})
</script>

<template>
  <header class="sticky top-0 z-50 bg-gradient-to-r from-[#0F3460] to-[#2E8BC0] shadow-lg">
    <div class="container mx-auto px-4 py-4">
      <div class="flex items-center justify-between gap-4">
        <RouterLink
          to="/"
          class="flex items-center gap-3 flex-shrink-0 hover:opacity-90 transition-opacity"
        >
          <div class="bg-white rounded-xl p-2.5 shadow-lg hover:shadow-xl transition-all duration-300 border border-white/20">
            <img :src="logoMirante" alt="Mirante Edileusa Lóz" class="h-10 md:h-12 w-auto object-contain" />
          </div>
        </RouterLink>

        <div v-if="props.showSearch" class="hidden md:flex flex-1 max-w-md mx-4">
          <div class="w-full relative">
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Buscar experiencias"
              class="w-full px-4 py-3 rounded-lg bg-white text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
            <Search class="absolute right-3 top-3.5 text-gray-400 w-5 h-5" />
          </div>
        </div>

        <div class="flex items-center gap-3 lg:gap-4 shrink-0">
          <div
            class="hidden sm:flex items-center gap-2 bg-white/10 px-3 py-2 rounded-lg text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            <MapPin class="w-4 h-4" />
            <span class="text-sm font-medium">Boa Vista</span>
          </div>

          <nav class="hidden lg:flex items-center gap-6 text-white">
            <RouterLink to="/o-mirante" class="text-sm font-medium hover:text-[#D4AF37] transition-colors">
              O Mirante
            </RouterLink>
            <a
              href="https://boavista.rr.gov.br/visita360/index.htm"
              target="_blank"
              rel="noopener noreferrer"
              class="text-sm font-medium hover:text-[#D4AF37] transition-colors"
            >Visão 360º</a>

            <template v-if="clienteAtual">
              <UserMenu
                :user-name="nomeMenu()"
                :user-email="emailMenu()"
                @profile="goMinhaConta"
                @my-tickets="goMeusIngressos"
                @minhas-compras="goMinhasCompras"
                @change-password="openAlterarSenha"
                @logout="openLogoutConfirm"
              />
            </template>

            <Button
              v-if="!clienteAtual"
              type="button"
              class="bg-[#D4AF37] text-[#0F3460] hover:bg-white font-semibold"
              @click="goEntrar"
            >
              Entrar
            </Button>
          </nav>
        </div>

        <button
          class="lg:hidden text-white p-2 hover:bg-white/10 rounded-lg transition-colors"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          <X v-if="mobileMenuOpen" class="w-6 h-6" />
          <Menu v-else class="w-6 h-6" />
        </button>
      </div>

      <div v-if="props.showSearch" class="md:hidden mt-4">
        <div class="w-full relative">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Buscar experiencias"
            class="w-full px-4 py-3 rounded-lg bg-white text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          />
          <Search class="absolute right-3 top-3.5 text-gray-400 w-5 h-5" />
        </div>
      </div>
    </div>

    <div v-if="mobileMenuOpen" class="lg:hidden bg-[#0D2A47] border-t border-white/10">
      <div class="container mx-auto px-4 py-4 space-y-3">
        <RouterLink
          to="/o-mirante"
          class="block text-white text-sm font-medium py-2 hover:text-[#D4AF37] transition-colors"
          @click="mobileMenuOpen = false"
        >
          O Mirante
        </RouterLink>
        <a
          href="https://boavista.rr.gov.br/visita360/index.htm"
          target="_blank"
          rel="noopener noreferrer"
          class="block text-white text-sm font-medium py-2 hover:text-[#D4AF37] transition-colors"
          @click="mobileMenuOpen = false"
        >
          Visão 360º
        </a>

        <div
          v-if="clienteAtual"
          class="rounded-2xl bg-white p-5 text-center shadow-lg ring-1 ring-black/5"
        >
          <UserCircle class="mx-auto h-14 w-14 text-[#0F3460] mb-3" stroke-width="1.25" />
          <p class="text-sm font-bold text-gray-900 lowercase leading-snug">
            {{ nomeMenu().toLowerCase() }}
          </p>
          <p v-if="emailMenu()" class="mt-1 text-xs text-gray-500 break-all">
            {{ emailMenu() }}
          </p>
          <p v-if="idCadastro()" class="mt-2 text-xs text-gray-600">
            Nº de Cadastro: <span class="font-semibold text-[#0F3460]">{{ idCadastro() }}</span>
          </p>

          <div class="mt-4 space-y-0 border-t border-gray-100 pt-2 text-left">
            <button
              type="button"
              class="flex w-full items-center gap-3 border-b border-gray-100 py-3 text-sm font-medium text-gray-800"
              @click="goMinhaConta"
            >
              <UserPlus class="h-5 w-5 text-gray-500 shrink-0" />
              Atualizar Dados
            </button>
            <button
              type="button"
              class="flex w-full items-center gap-3 border-b border-gray-100 py-3 text-sm font-medium text-gray-800"
              @click="goMeusIngressos"
            >
              <Ticket class="h-5 w-5 text-gray-500 shrink-0" />
              Meus Ingressos
            </button>
            <button
              type="button"
              class="flex w-full items-center gap-3 border-b border-gray-100 py-3 text-sm font-medium text-gray-800"
              @click="goMinhasCompras"
            >
              <Receipt class="h-5 w-5 text-gray-500 shrink-0" />
              Minhas Compras
            </button>
            <button
              type="button"
              class="flex w-full items-center gap-3 border-b border-gray-100 py-3 text-sm font-medium text-gray-800"
              @click="openAlterarSenha"
            >
              <Lock class="h-5 w-5 text-gray-500 shrink-0" />
              Alterar senha
            </button>
            <button
              type="button"
              class="flex w-full items-center gap-3 py-3 text-sm font-medium text-gray-800"
              @click="openLogoutConfirm"
            >
              <XCircle class="h-5 w-5 text-gray-500 shrink-0" />
              Finalizar Sessão
            </button>
          </div>
        </div>

        <Button
          v-if="!clienteAtual"
          type="button"
          class="w-full bg-[#D4AF37] text-[#0F3460] hover:bg-white font-semibold"
          @click="goEntrar"
        >
          Entrar
        </Button>
      </div>
    </div>

    <ClienteAlterarSenhaDialog v-model:visible="alterarSenhaDialogVisible" />

    <ConfirmDialog
      v-model:visible="logoutDialogVisible"
      title="Finalizar sessão?"
      message="Deseja realmente sair? Você precisará entrar novamente para acessar sua conta e seus ingressos."
      cancel-label="Cancelar"
      confirm-label="Sair"
      @confirm="executeLogout"
    />
  </header>
</template>
