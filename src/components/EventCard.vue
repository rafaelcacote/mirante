<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Calendar, MapPin } from 'lucide-vue-next'

import Button from '@/components/ui/Button.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const props = defineProps({
  id: { type: Number, required: true },
  title: { type: String, required: true },
  date: { type: String, required: true },
  time: { type: String, required: true },
  location: { type: String, default: '' },
  capacity: { type: Number, default: null },
  available: { type: Number, required: true },
  price: { type: Number, required: true },
  valorMin: { type: Number, default: null },
  valorMax: { type: Number, default: null },
  image: { type: String, required: true },
  badge: { type: String, default: '' },
  mantemOnline: { type: Boolean, default: true },
  mantemOnlineMsg: { type: String, default: '' },
})

const router = useRouter()
const onlineMsgDialogVisible = ref(false)

const occupancyPercentage = computed(() => {
  const capacity = Number(props.capacity)
  const available = Number(props.available || 0)
  if (!Number.isFinite(capacity) || capacity <= 0) return 0
  const percentage = ((capacity - available) / capacity) * 100
  return Math.max(0, Math.min(100, percentage))
})

const onlineDialogMessage = computed(() => {
  const msg = String(props.mantemOnlineMsg || '').trim()
  return msg || 'A venda online deste evento está indisponível no momento.'
})

const handleBuy = () => {
  if (!props.mantemOnline) {
    onlineMsgDialogVisible.value = true
    return
  }
  router.push(`/evento/${props.id}`)
}

const displayPriceMin = computed(() => {
  const value = Number.isFinite(Number(props.valorMin)) ? Number(props.valorMin) : Number(props.price || 0)
  return Number.isFinite(value) ? value : 0
})

const displayPriceMax = computed(() => {
  const value = Number.isFinite(Number(props.valorMax)) ? Number(props.valorMax) : displayPriceMin.value
  return Number.isFinite(value) ? value : displayPriceMin.value
})

const isFreeEvent = computed(() => displayPriceMin.value === 0 && displayPriceMax.value === 0)
</script>

<template>
  <div
    role="link"
    tabindex="0"
    class="bg-white rounded-2xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 transform hover:scale-105 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F3460]/30"
    @click="handleBuy"
    @keydown.enter.prevent="handleBuy"
    @keydown.space.prevent="handleBuy"
  >
    <!-- Capa do evento: proporção 680×480 (conforme briefing) -->
    <div class="relative aspect-[680/480] w-full overflow-hidden">
      <img :src="image" :alt="title" class="h-full w-full object-cover group-hover:scale-110 transition-transform duration-300" />
      <div class="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
      <div
        v-if="badge"
        class="absolute top-4 right-4 bg-[#D4AF37] text-[#0F3460] px-3 py-1 rounded-full text-sm font-semibold"
      >
        {{ badge }}
      </div>
      <div class="absolute bottom-4 left-4 right-4">
        <h3 class="text-white font-bold text-lg mb-2">{{ title }}</h3>
      </div>
    </div>

    <div class="p-6">
      <div class="space-y-3 mb-6">
        <div class="flex items-center gap-2 text-gray-600">
          <Calendar class="w-4 h-4" />
          <span class="text-sm">{{ time ? `${date} a partir das ${time}` : date }}</span>
        </div>
        <div class="flex items-center gap-2 text-gray-600">
          <MapPin class="w-4 h-4" />
          <span class="text-sm">{{ location || 'Não informado' }}</span>
        </div>
      </div>

      <div class="mb-6">
        <div class="flex justify-between items-center mb-2">
          <span class="text-xs font-semibold text-gray-600">Ocupação</span>
          <span class="text-xs font-semibold text-[#0F3460]">{{ Math.round(occupancyPercentage) }}%</span>
        </div>
        <div class="w-full bg-gray-200 rounded-full h-2">
          <div
            class="bg-gradient-to-r from-[#2D6A4F] to-[#0F3460] h-2 rounded-full transition-all duration-300"
            :style="{ width: `${occupancyPercentage}%` }"
          />
        </div>
      </div>

      <div class="flex items-center justify-between">
        <div>
          <p v-if="isFreeEvent" class="text-xs text-gray-600 mb-1">Ingresso Gratuito</p>
          <p v-else class="text-xs text-gray-600 mb-1">A partir de</p>
          <p v-if="!isFreeEvent" class="text-2xl font-bold text-[#0F3460]">R$ {{ displayPriceMin.toFixed(2) }}</p>
        </div>
        <Button
          class="bg-[#D4AF37] text-[#0F3460] hover:bg-white font-semibold flex items-center gap-2"
          @click.stop="handleBuy"
        >
          Adquirir Ingresso
          <ArrowRight class="w-4 h-4" />
        </Button>
      </div>
    </div>
  </div>

  <ConfirmDialog
    v-model:visible="onlineMsgDialogVisible"
    title="Aviso"
    :message="onlineDialogMessage"
    confirm-label="Entendi"
    alert-only
  />
</template>
