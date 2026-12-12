import React from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import Logo from '@/components/Logo';
import { ArrowRight } from 'lucide-react';

const HeroSection = () => {
  const scrollToMenu = () => {
    document.getElementById('menu')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center pt-20 overflow-hidden">
      {/* Background Image with Overlay */}
      <div className="absolute inset-0 z-0">
        <img alt="Delicious gourmet food spread on a dark table" className="w-full h-full object-cover" src="https://images.unsplash.com/photo-1691691214692-d4a3cace1afe" />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/40" />
        <div className="absolute inset-0 bg-orange-900/20 mix-blend-overlay" />
      </div>

      <div className="container mx-auto px-4 z-10 relative text-center">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="flex flex-col items-center gap-6"
        >
          <Logo className="mb-2 scale-110 sm:scale-125" />
          
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold text-white leading-tight max-w-4xl mx-auto drop-shadow-2xl">
            Fresh Flavors, Straight from <br/>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-red-500">
              Our Kitchen to You
            </span>
          </h1>

          <p className="text-lg sm:text-xl text-gray-200 max-w-2xl mx-auto leading-relaxed drop-shadow-md">
            Experience the taste of home-cooked perfection with a gourmet twist. 
            Delicacy delivered right to your doorstep, piping hot and ready to enjoy.
          </p>

          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.4, duration: 0.5 }}
            className="flex flex-col sm:flex-row gap-4 mt-8"
          >
            <Button 
              onClick={scrollToMenu}
              size="lg" 
              className="bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold text-lg px-8 py-6 rounded-full shadow-lg shadow-orange-500/30 transition-all hover:scale-105"
            >
              Order Now <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
            <Button 
              size="lg" 
              variant="outline"
              className="border-2 border-white/30 text-white hover:bg-white/10 font-bold text-lg px-8 py-6 rounded-full backdrop-blur-sm transition-all hover:scale-105"
              onClick={() => document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' })}
            >
              Learn More
            </Button>
          </motion.div>
        </motion.div>
      </div>
      
      {/* Decorative gradient at bottom to blend with next section */}
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-neutral-900 to-transparent z-10" />
    </div>
  );
};

export default HeroSection;