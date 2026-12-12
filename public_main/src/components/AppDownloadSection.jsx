import React from 'react';
import { motion } from 'framer-motion';
import { Apple, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';

function AppDownloadSection() {
  const handleDownload = (store) => {
    // In a real application, these would link to your actual app store pages
    if (store === 'apple') {
      window.open('https://www.apple.com/app-store/', '_blank');
    } else if (store === 'google') {
      window.open('https://play.google.com/store', '_blank');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 50 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5, duration: 0.8, ease: 'easeOut' }}
      className="flex flex-col sm:flex-row gap-4 mt-8 w-full justify-center"
    >
      <Button
        onClick={() => handleDownload('apple')}
        className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl shadow-lg
                   bg-gradient-to-r from-purple-500 to-pink-500 text-white font-semibold
                   hover:from-purple-600 hover:to-pink-600 transition-all duration-300 transform hover:-translate-y-1 hover:scale-105"
        size="lg"
      >
        <Apple className="h-6 w-6" />
        <span>App Store</span>
      </Button>
      <Button
        onClick={() => handleDownload('google')}
        className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl shadow-lg
                   bg-gradient-to-r from-teal-400 to-blue-500 text-white font-semibold
                   hover:from-teal-500 hover:to-blue-600 transition-all duration-300 transform hover:-translate-y-1 hover:scale-105"
        size="lg"
      >
        <Play className="h-6 w-6" />
        <span>Google Play</span>
      </Button>
    </motion.div>
  );
}

export default AppDownloadSection;