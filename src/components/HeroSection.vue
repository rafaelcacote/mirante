<script setup>
import { ref } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { useRouter } from 'vue-router'

import Button from '@/components/ui/Button.vue'
import InfoDialog from '@/components/InfoDialog.vue'

const router = useRouter()

const heroImageUrl =
  'https://private-us-east-1.manuscdn.com/sessionFile/ct5iih13rREJzVL8BUQxZf/sandbox/YN3cvVrDfKJXUeY7ppiGs4-img-2_1770038910000_na1fn_aGVyby1taXJhbnRlLXN1bnNldA.png?x-oss-process=image/resize,w_1920,h_1920/format,webp/quality,q_80&Expires=1798761600&Policy=eyJTdGF0ZW1lbnQiOlt7IlJlc291cmNlIjoiaHR0cHM6Ly9wcml2YXRlLXVzLWVhc3QtMS5tYW51c2Nkbi5jb20vc2Vzc2lvbkZpbGUvY3Q1aWloMTNyUkVKelZMOEJVUXhaZi9zYW5kYm94L1lOM2N2VnJEZktKWFVlWTdwcGlHczQtaW1nLTJfMTc3MDAzODkxMDAwMF9uYTFmbl9hR1Z5YnkxdGFYSmhiblJsTFhOMWJuTmxkQS5wbmc~eC1vc3MtcHJvY2Vzcz1pbWFnZS9yZXNpemUsd18xOTIwLGhfMTkyMC9mb3JtYXQsd2VicC9xdWFsaXR5LHFfODAiLCJDb25kaXRpb24iOnsiRGF0ZUxlc3NUaGFuIjp7IkFXUzpFcG9jaFRpbWUiOjE3OTg3NjE2MDB9fX1dfQ__&Key-Pair-Id=K2HSFNDJXOU9YS&Signature=FfdXi1NM8V2RSw2vOGUPRNYRinUox7uu2YIZ8dtGIlg43n0hqtxshqyGSKCAoTWwPu6QmWmtuk8hiZNkN6fytcz~j72m8U0~6tH8agUEOI5IZt8qGa-DUR6PMOGOddOOlGoCPRdoy1u2xur2~sXNdP0-kVoVvZccAvl2xygDDHi8BVwJgqKdLLeWrShDOvGUJkGuBXP0yrChM5t3-x35WrYJl-ESvEqvKozPzwsspu8zep2v4YpMqP0ZJ-8vxyGPSBgdrg33MxflZU3GDk1g4KwB2objZx51Jmhva7tmuxEUef75nedG-4WkJPZB0OvvySK9tF9yhkosqX~B6mdXlQ__'

const showInfoDialog = ref(false)

const goToEvent = () => {
  router.push({ path: '/', hash: '#eventos' })
}
</script>

<template>
  <!-- Banner: altura mínima no mobile; proporção 1600×560 no desktop -->
  <section class="relative w-full overflow-hidden bg-[#0a1f3d]">
    <div class="relative mx-auto h-[28rem] w-full max-w-[1600px] sm:h-[30rem] md:h-[32rem] lg:h-[35rem] xl:h-[560px]">
      <div class="absolute inset-0 bg-cover bg-center" :style="{ backgroundImage: `url('${heroImageUrl}')` }">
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

