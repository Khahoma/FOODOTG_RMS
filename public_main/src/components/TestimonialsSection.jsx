import React from 'react';
import { Star } from 'lucide-react';
import { motion } from 'framer-motion';

const TestimonialCard = ({ name, role, content, rating, delay }) => (
  <motion.div
    initial={{ opacity: 0, scale: 0.95 }}
    whileInView={{ opacity: 1, scale: 1 }}
    viewport={{ once: true }}
    transition={{ duration: 0.5, delay }}
    className="bg-white/5 border border-white/10 p-6 rounded-2xl relative"
  >
    <div className="flex gap-1 mb-4 text-yellow-400">
      {[...Array(5)].map((_, i) => (
        <Star key={i} className={`h-4 w-4 ${i < rating ? 'fill-current' : 'text-gray-600'}`} />
      ))}
    </div>
    <p className="text-gray-300 italic mb-6">"{content}"</p>
    <div className="flex items-center gap-4">
      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center text-white font-bold text-sm">
        {name.charAt(0)}
      </div>
      <div>
        <h4 className="text-white font-semibold text-sm">{name}</h4>
        <p className="text-gray-500 text-xs">{role}</p>
      </div>
    </div>
  </motion.div>
);

const TestimonialsSection = () => {
  const testimonials = [
    {
      name: "Sarah Jenkins",
      role: "Food Blogger",
      rating: 5,
      content: "The freshness is undeniable. FOOD OTG has completely changed my perception of delivery food. It tastes like it was cooked in my own kitchen!",
      delay: 0
    },
    {
      name: "Michael Chen",
      role: "Corporate Professional",
      rating: 5,
      content: "Lunch breaks are so much better now. The delivery is always on time, and the packaging keeps everything perfectly hot.",
      delay: 0.1
    },
    {
      name: "Priya Sharma",
      role: "Regular Customer",
      rating: 4,
      content: "Love the variety of the menu. The Butter Chicken is a must-try! Great portion sizes for the price.",
      delay: 0.2
    }
  ];

  return (
    <section className="py-24 bg-neutral-950 relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-5" />

      <div className="container mx-auto px-4 relative z-10">
        <div className="text-center mb-16">
          <h2 className="text-orange-500 font-bold uppercase tracking-wider mb-3">Testimonials</h2>
          <h3 className="text-3xl md:text-4xl font-bold text-white">What Our Customers Say</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {testimonials.map((t, idx) => (
            <TestimonialCard key={idx} {...t} />
          ))}
        </div>
      </div>
    </section>
  );
};

export default TestimonialsSection;