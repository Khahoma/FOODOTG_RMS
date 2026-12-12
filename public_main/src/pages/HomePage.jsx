import React, { useState } from 'react';
import { Helmet } from 'react-helmet';
import Navbar from '@/components/Navbar';
import HeroSection from '@/components/HeroSection';
import AboutSection from '@/components/AboutSection';
import MenuSection from '@/components/MenuSection';
import WhyChooseUsSection from '@/components/WhyChooseUsSection';
import TestimonialsSection from '@/components/TestimonialsSection';
import ContactSection from '@/components/ContactSection';
import Footer from '@/components/Footer';
import ShoppingCart from '@/components/ShoppingCart';
import AppDownloadSection from '@/components/AppDownloadSection';

function HomePage() {
  const [isCartOpen, setIsCartOpen] = useState(false);

  return (
    <>
      <Helmet>
        <title>FOOD OTG - Delicacy Delivered</title>
        <meta name="description" content="Fresh Flavors, Straight from Our Kitchen to You. Order delicious meals online from FOOD OTG cloud kitchen." />
      </Helmet>
      
      <div className="min-h-screen bg-neutral-900 text-white font-sans selection:bg-orange-500 selection:text-white">
        <Navbar toggleCart={() => setIsCartOpen(true)} />
        
        <main>
          <HeroSection />
          <AboutSection />
          <MenuSection />
          <WhyChooseUsSection />
          <div className="bg-neutral-900 py-10 flex justify-center">
             <div className="container px-4">
                 <h3 className="text-center text-2xl font-bold text-white mb-6">Get Our App</h3>
                 <AppDownloadSection />
             </div>
          </div>
          <TestimonialsSection />
          <ContactSection />
        </main>

        <Footer />

        <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />
      </div>
    </>
  );
}

export default HomePage;