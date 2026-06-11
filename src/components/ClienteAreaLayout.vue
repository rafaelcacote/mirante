<script setup>
import { computed } from 'vue'

import Footer from '@/components/Footer.vue'
import Header from '@/components/Header.vue'
import ClienteAreaSidebar from '@/components/ClienteAreaSidebar.vue'
import apidogService from '@/api/services/apidog.js'

const mostrarSidebar = computed(() => Boolean(apidogService.getClienteAtual()))
</script>

<template>
  <div class="min-h-screen flex flex-col bg-gray-50">
    <Header />

    <main class="flex-1">
      <div class="container mx-auto px-4 py-8 lg:py-12">
        <div class="flex flex-col gap-8 lg:flex-row lg:items-start">
          <ClienteAreaSidebar v-if="mostrarSidebar" />
          <div class="min-w-0" :class="mostrarSidebar ? 'flex-1' : 'w-full'">
            <slot />
          </div>
        </div>
      </div>
    </main>

    <Footer />
  </div>
</template>
