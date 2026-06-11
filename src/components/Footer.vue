<script setup>
import { Mail, MapPin, Phone } from 'lucide-vue-next'

const whatsappDisplay = '(92) 98225-2000'
const whatsappUrl = 'https://wa.me/5592982252000'
</script>

<template>
  <footer class="bg-gradient-to-r from-[#0F3460] to-[#0D2A47] text-white">
    <div class="container mx-auto px-4 py-12">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
        <div>
          <h3 class="font-bold text-lg mb-4">Mirante Ingressos</h3>
          <p class="text-gray-300 text-sm">
            Plataforma oficial de venda de ingressos para o Mirante Edileusa Lóz em Boa Vista.
          </p>
        </div>

        <div>
          <h4 class="font-semibold mb-4">Links Rápidos</h4>
          <ul class="space-y-2 text-sm">
            <li>
              <RouterLink to="/" class="text-gray-300 hover:text-[#D4AF37] transition-colors">Início</RouterLink>
            </li>
            <li><a href="#" class="text-gray-300 hover:text-[#D4AF37] transition-colors">Eventos</a></li>
            <li><a href="#" class="text-gray-300 hover:text-[#D4AF37] transition-colors">Sobre</a></li>
          </ul>
        </div>

        <div>
          <h4 class="font-semibold mb-4">Informações</h4>
          <ul class="space-y-3 text-sm">
            <li class="flex gap-2">
              <Phone class="mt-0.5 h-4 w-4 flex-shrink-0 text-[#D4AF37]" />
              <a
                :href="whatsappUrl"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`Falar no WhatsApp: ${whatsappDisplay}`"
                class="group inline-flex items-center gap-2.5 text-gray-300 transition-colors hover:text-white"
              >
                <span class="underline-offset-4 group-hover:underline">{{ whatsappDisplay }}</span>
                <span
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366] ring-1 ring-[#25D366]/25 transition-all duration-200 group-hover:bg-[#25D366] group-hover:text-white group-hover:ring-[#25D366] group-hover:shadow-[0_0_14px_rgba(37,211,102,0.4)]"
                  aria-hidden="true"
                >
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path
                      d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"
                    />
                  </svg>
                </span>
              </a>
            </li>
            <li class="flex gap-2">
              <Mail class="w-4 h-4 flex-shrink-0 text-[#D4AF37]" />
              <span class="text-gray-300">compras@shopingressos.com.br</span>
            </li>
            <li class="flex gap-2">
              <MapPin class="w-4 h-4 flex-shrink-0 text-[#D4AF37]" />
              <span class="text-gray-300">Boa Vista, RR</span>
            </li>
          </ul>
        </div>

        <div>
          <h4 class="font-semibold mb-4">Horário de Funcionamento</h4>
          <ul class="space-y-2 text-sm text-gray-300">
            <li><span class="font-semibold">Quarta a Domingo</span></li>
            <li>15:00 - 21:00</li>
            <li class="pt-2 border-t border-gray-600 mt-2">
              <span class="text-[#D4AF37]">Ingressos Gratuitos</span>
            </li>
          </ul>
        </div>
      </div>

      <div class="border-t border-gray-600 pt-8">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-gray-400">
          <div>
            <p>&copy; 2026 Mirante Ingressos. Todos os direitos reservados.</p>
          </div>
          <div class="flex gap-4 md:justify-end">
            <a href="#" class="hover:text-[#D4AF37] transition-colors">Política de Privacidade</a>
            <a href="#" class="hover:text-[#D4AF37] transition-colors">Termos de Uso</a>
          </div>
        </div>
      </div>
    </div>
  </footer>
</template>

