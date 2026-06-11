import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

const heroImageUrl = 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1920&q=80';

export default function HeroSection() {
  return (
    <section className="relative h-[500px] md:h-[600px] overflow-hidden">
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: `url('${heroImageUrl}')`,
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-black/60 to-black/30" />
      </div>

      <div className="relative h-full container mx-auto px-4 flex flex-col justify-center">
        <div className="max-w-2xl">
          <h2 className="display text-white mb-4 leading-tight">
            Viva uma Experiência Inesquecível
          </h2>
          <p className="text-lg md:text-xl text-gray-100 mb-8 max-w-xl">
            Descubra o Mirante Edileusa Lóz, o ponto de observação mais alto de Boa Vista. Compre seus ingressos agora e aproveite uma vista panorâmica espetacular.
          </p>
          <div className="flex gap-4 flex-wrap">
            <Button className="bg-[#D4AF37] text-[#0F3460] hover:bg-white font-semibold text-base px-8 py-6 flex items-center gap-2">
              Comprar Ingressos
              <ChevronRight className="w-5 h-5" />
            </Button>
            <Button variant="outline" className="border-white text-white hover:bg-white/10 font-semibold text-base px-8 py-6">
              Saiba Mais
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
