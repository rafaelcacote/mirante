import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import EventCard from './EventCard';

const fallbackEventImage = 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1200&q=80';

const events = [
  {
    id: 1,
    title: 'Visita Diurna - Mirante Edileusa Lóz',
    date: '02 de Fevereiro',
    time: '15:00',
    location: 'Boa Vista, RR',
    capacity: 100,
    available: 45,
    price: 0,
    image: fallbackEventImage,
    badge: 'Gratuito',
  },
  {
    id: 2,
    title: 'Experiência Premium - Pôr do Sol',
    date: '03 de Fevereiro',
    time: '17:30',
    location: 'Boa Vista, RR',
    capacity: 50,
    available: 12,
    price: 89.9,
    image: fallbackEventImage,
    badge: 'Quase Lotado',
  },
  {
    id: 3,
    title: 'Visita Noturna - Mirante Iluminado',
    date: '04 de Fevereiro',
    time: '19:00',
    location: 'Boa Vista, RR',
    capacity: 80,
    available: 35,
    price: 49.9,
    image: fallbackEventImage,
  },
  {
    id: 4,
    title: 'Agendamento em Grupo',
    date: '05 de Fevereiro',
    time: '16:00',
    location: 'Boa Vista, RR',
    capacity: 200,
    available: 150,
    price: 29.9,
    image: fallbackEventImage,
  },
];

export default function FeaturedEventsSection() {
  const [currentIndex, setCurrentIndex] = useState(0);

  const goToPrevious = () => {
    setCurrentIndex((prev) => (prev === 0 ? events.length - 1 : prev - 1));
  };

  const goToNext = () => {
    setCurrentIndex((prev) => (prev === events.length - 1 ? 0 : prev + 1));
  };

  return (
    <section className="py-16 md:py-24 bg-gradient-to-b from-[#F5F5F5] to-white">
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-between mb-12">
          <div>
            <h2 className="heading text-[#0F3460] mb-2">Eventos em Destaque</h2>
            <p className="text-gray-600">Confira as melhores experiências disponíveis agora</p>
          </div>
          <div className="hidden md:flex gap-2">
            <button
              onClick={goToPrevious}
              className="p-3 rounded-full bg-white shadow-lg hover:shadow-xl hover:bg-[#D4AF37] transition-all duration-300"
            >
              <ChevronLeft className="w-5 h-5 text-[#0F3460]" />
            </button>
            <button
              onClick={goToNext}
              className="p-3 rounded-full bg-white shadow-lg hover:shadow-xl hover:bg-[#D4AF37] transition-all duration-300"
            >
              <ChevronRight className="w-5 h-5 text-[#0F3460]" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {events.map((event) => (
            <EventCard key={event.id} {...event} />
          ))}
        </div>
      </div>
    </section>
  );
}
