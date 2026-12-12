import React from 'react';
import { motion } from 'framer-motion';
const AboutSection = () => {
  return <section id="about" className="py-20 bg-neutral-900 relative overflow-hidden">
      <div className="absolute top-0 right-0 w-1/3 h-full bg-orange-500/5 blur-[100px] rounded-full" />
      
      <div className="container mx-auto px-4">
        <div className="flex flex-col md:flex-row items-center gap-12">
          <motion.div initial={{
          opacity: 0,
          x: -50
        }} whileInView={{
          opacity: 1,
          x: 0
        }} viewport={{
          once: true
        }} transition={{
          duration: 0.8
        }} className="w-full md:w-1/2">
            <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-white/10">
              <img alt="Chefs cooking in a modern cloud kitchen" className="w-full h-full object-cover aspect-video" src="https://horizons-cdn.hostinger.com/675f7a9c-f40c-4d5d-a3f8-7273978f1378/gemini_generated_image_emvvhiemvvhiemvv-ymU4H.png" />
              <div className="absolute inset-0 bg-gradient-to-tr from-black/50 to-transparent" />
            </div>
          </motion.div>

          <motion.div initial={{
          opacity: 0,
          x: 50
        }} whileInView={{
          opacity: 1,
          x: 0
        }} viewport={{
          once: true
        }} transition={{
          duration: 0.8
        }} className="w-full md:w-1/2 text-left">
            <h2 className="text-orange-500 font-bold uppercase tracking-wider mb-2">Our Story</h2>
            <h3 className="text-3xl md:text-4xl font-bold text-white mb-6">Redefining the Cloud Kitchen Experience</h3>
            <p className="text-gray-300 leading-relaxed mb-6">
              At <span className="text-orange-400 font-bold">FOOD OTG</span>, we believe that great food shouldn't be complicated. 
              Born from a passion for culinary excellence and the convenience of modern technology, 
              we are a premium cloud kitchen dedicated to delivering restaurant-quality meals straight to your table.
            </p>
            <p className="text-gray-300 leading-relaxed mb-8">
              Our mission is simple: <strong>Delicacy Delivered.</strong> We source the freshest ingredients, 
              employ master chefs, and uphold the highest standards of hygiene to ensure every bite is a celebration of flavor. 
              Whether it's a quick lunch, a family dinner, or a late-night craving, we are here to serve you joy in a box.
            </p>
            
            <div className="grid grid-cols-2 gap-6">
              <div className="border-l-4 border-orange-500 pl-4">
                <h4 className="text-2xl font-bold text-white">5000+</h4>
                <p className="text-sm text-gray-400">Happy Customers</p>
              </div>
              <div className="border-l-4 border-red-500 pl-4">
                <h4 className="text-2xl font-bold text-white">30min</h4>
                <p className="text-sm text-gray-400">Average Delivery</p>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>;
};
export default AboutSection;