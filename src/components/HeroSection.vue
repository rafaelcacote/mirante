<script setup>
import { ref } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { useRouter } from 'vue-router'

import Button from '@/components/ui/Button.vue'
import InfoDialog from '@/components/InfoDialog.vue'
import heroImageUrl from '@/assets/images/mirante_header.jpeg'

const router = useRouter()

const showInfoDialog = ref(false)

const goToEvent = () => {
  router.push({ path: '/', hash: '#eventos' })
}
</script>

<template>
  <!-- Banner: altura mínima no mobile; proporção 1600×560 no desktop -->
  <section class="relative w-full overflow-hidden bg-[#0a1f3d]">
    <div class="relative mx-auto h-[28rem] w-full max-w-[1600px] sm:h-[30rem] md:h-[32rem] lg:h-[35rem] xl:h-[560px]">
      <div
        class="absolute inset-0 bg-cover"
        :style="{ backgroundImage: `url('${heroImageUrl}')`, backgroundPosition: 'center 22%' }"
      >
        <div class="absolute inset-0 bg-gradient-to-r from-black/70 via-black/50 to-black/30" />
      </div>

      <div class="absolute inset-0 z-10 flex items-center px-4 sm:px-6">
        <div class="container mx-auto w-full">
          <div class="max-w-2xl">
            <h2
              class="mb-3 text-2xl font-bold leading-tight text-white sm:text-3xl md:mb-4 md:text-5xl lg:text-6xl"
            >
              Viva uma Experiência Inesquecível
            </h2>
            <p class="mb-6 max-w-xl text-sm leading-relaxed text-gray-100 sm:text-base md:mb-8 md:text-lg lg:text-xl">
              Descubra o Mirante Edileusa Lóz, o ponto de observação mais alto de Boa Vista. Retire seus ingressos agora
              e aproveite uma vista panorâmica espetacular.
            </p>
            <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-4">
              <Button
                class="flex w-full items-center justify-center gap-2 bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0F3460] hover:bg-white sm:w-auto md:px-8 md:py-6 md:text-base"
                @click="goToEvent"
              >
                Retirar Ingressos
                <ChevronRight class="h-4 w-4 shrink-0 md:h-5 md:w-5" />
              </Button>
              <Button
                variant="outline"
                class="w-full border-2 border-white px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 sm:w-auto md:px-8 md:py-6 md:text-base"
                @click="showInfoDialog = true"
              >
                Saiba Mais
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <InfoDialog v-model:visible="showInfoDialog" />
</template>

