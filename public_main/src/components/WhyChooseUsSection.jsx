import React from 'react';
import { motion } from 'framer-motion';
import { Flame, Clock, Utensils, Award } from 'lucide-react';

const FeatureCard = ({ icon: Icon, title, description, delay }) => (
  <motion.div
    initial={{ opacity: 0, y: 30 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true }}
    transition={{ duration: 0.6, delay }}
    className="bg-neutral-800/50 backdrop-blur border border-white/5 p-8 rounded-2xl hover:bg-neutral-800 transition-colors group"
  >
    <div className="w-14 h-14 bg-gradient-to-br from-orange-500 to-red-600 rounded-xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300 shadow-lg shadow-orange-500/20">
      <Icon className="h-7 w-7 text-white" />
    </div>
    <h3 className="text-xl font-bold text-white mb-3">{title}</h3>
    <p className="text-gray-400 leading-relaxed">{description}</p>
  </motion.div>
);

const WhyChooseUsSection = () => {
  const features = [
    {
      icon: Flame,
      title: "Freshly Cooked",
      description: "Every meal is prepared upon order using fresh, locally sourced ingredients to ensure peak flavor.",
      delay: 0.1
    },
    {
      icon: Clock,
      title: "Fast Delivery",
      description: "Our logistics network ensures your food arrives hot and on time, maintaining its deliciousness.",
      delay: 0.2
    },
    {
      icon: Utensils,
      title: "Wide Variety",
      description: "From traditional favorites to modern fusions, our menu offers something for every palate.",
      delay: 0.3
    },
    {
      icon: Award,
      title: "Hygienic Preparation",
      description: "We adhere to strict safety and hygiene protocols in our state-of-the-art cloud kitchens.",
      delay: 0.4
    }
  ];

  return (
    <section id="why-us" className="py-24 bg-neutral-900">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-orange-500 font-bold uppercase tracking-wider mb-3">Why Choose Us</h2>
          <h3 className="text-3xl md:text-4xl font-bold text-white">The FOOD OTG Promise</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {features.map((feature, idx) => (
            <FeatureCard key={idx} {...feature} />
          ))}
        </div>
      </div>
    </section>
  );
};

export default WhyChooseUsSection;