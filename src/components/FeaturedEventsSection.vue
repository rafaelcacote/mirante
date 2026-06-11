<script setup>
import { ref, onMounted } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'

import EventCard from '@/components/EventCard.vue'
import apidogService from '@/api/services/apidog.js'

const events = ref([])
const loading = ref(true)
const error = ref(null)

const loadEvents = async () => {
  loading.value = true
  error.value = null

  try {
    const apiEvents = await apidogService.getEventsByPDV()
    events.value = Array.isArray(apiEvents) ? apiEvents : []
  } catch (err) {
    console.error('Erro ao carregar eventos da API:', err)
    error.value = err.message || 'Falha ao carregar eventos'
    events.value = []
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadEvents()
})

const goToPrevious = () => {
  const arr = [...events.value]
  const last = arr.pop()
  if (last) arr.unshift(last)
  events.value = arr
}

const goToNext = () => {
  const arr = [...events.value]
  const first = arr.shift()
  if (first) arr.push(first)
  events.value = arr
}
</script>

<template>
  <section id="eventos" class="py-16 md:py-24 bg-gradient-to-b from-[#F5F5F5] to-white">
    <div class="container mx-auto px-4">
      <div class="flex items-center justify-between mb-12">
        <div>
          <h2 class="heading text-[#0F3460] mb-2">Eventos em Destaque</h2>
          <p class="text-gray-600">Confira as melhores experiências disponíveis agora</p>
        </div>
        <div v-if="events.length > 1" class="hidden md:flex gap-2">
          <button
            class="p-3 rounded-full bg-white shadow-lg hover:shadow-xl hover:bg-[#D4AF37] transition-all duration-300"
            @click="goToPrevious"
          >
            <ChevronLeft class="w-5 h-5 text-[#0F3460]" />
          </button>
          <button
            class="p-3 rounded-full bg-white shadow-lg hover:shadow-xl hover:bg-[#D4AF37] transition-all duration-300"
            @click="goToNext"
          >
            <ChevronRight class="w-5 h-5 text-[#0F3460]" />
          </button>
        </div>
      </div>

      <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div v-for="i in 4" :key="i" class="bg-gray-200 animate-pulse rounded-2xl h-96"></div>
      </div>

      <div v-else-if="error" class="text-center py-12 rounded-2xl bg-white border border-gray-100">
        <p class="text-red-600 mb-2">Não foi possível carregar os eventos.</p>
        <p class="text-gray-600 text-sm mb-4">{{ error }}</p>
        <button
          type="button"
          class="text-[#0F3460] font-medium underline hover:text-[#2E8BC0]"
          @click="loadEvents"
        >
          Tentar novamente
        </button>
      </div>

      <div
        v-else-if="events.length === 0"
        class="text-center py-12 rounded-2xl bg-white border border-gray-100"
      >
        <p class="text-gray-600 text-lg">Nenhum evento disponível no momento.</p>
        <p class="text-gray-500 text-sm mt-2">Volte em breve para conferir novas experiências.</p>
      </div>

      <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <EventCard v-for="event in events" :key="event.id" v-bind="event" />
      </div>
    </div>
  </section>
</template>
