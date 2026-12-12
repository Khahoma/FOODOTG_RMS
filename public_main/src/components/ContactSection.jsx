import React from 'react';
import { Button } from '@/components/ui/button';
import { MapPin, Phone, Mail, Instagram, Facebook, Twitter } from 'lucide-react';
const ContactSection = () => {
  return <section id="contact" className="py-24 bg-neutral-900">
      <div className="container mx-auto px-4">
        <div className="flex flex-col lg:flex-row gap-12 lg:gap-24">
          
          {/* Contact Info */}
          <div className="lg:w-1/2">
            <h2 className="text-orange-500 font-bold uppercase tracking-wider mb-3">Get in Touch</h2>
            <h3 className="text-3xl md:text-4xl font-bold text-white mb-6">We'd Love to Hear From You</h3>
            <p className="text-gray-400 mb-8">
              Have a question about our menu? Want to place a bulk order? 
              Or just want to say hi? Fill out the form or reach us via the details below.
            </p>

            <div className="space-y-6">
              <div className="flex items-start gap-4">
                <div className="bg-white/10 p-3 rounded-lg text-orange-500">
                  <MapPin className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="text-white font-semibold">Kitchen Location</h4>
                  <p className="text-gray-400">123 Culinary Avenue, Foodie District<br />Metropolis, NY 10012</p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="bg-white/10 p-3 rounded-lg text-orange-500">
                  <Phone className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="text-white font-semibold">Phone Number</h4>
                  <p className="text-gray-400">+91 72047 37916</p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="bg-white/10 p-3 rounded-lg text-orange-500">
                  <Mail className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="text-white font-semibold">Email Address</h4>
                  <p className="text-gray-400">support@foodotg.com</p>
                </div>
              </div>
            </div>

            <div className="mt-10">
              <h4 className="text-white font-semibold mb-4">Follow Us</h4>
              <div className="flex gap-4">
                <a href="#" className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white hover:bg-orange-500 transition-colors">
                  <Instagram className="h-5 w-5" />
                </a>
                <a href="#" className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white hover:bg-blue-600 transition-colors">
                  <Facebook className="h-5 w-5" />
                </a>
                <a href="#" className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white hover:bg-sky-500 transition-colors">
                  <Twitter className="h-5 w-5" />
                </a>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="lg:w-1/2">
            <form className="bg-white/5 border border-white/10 p-8 rounded-2xl shadow-xl space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">Your Name</label>
                <input type="text" className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all" placeholder="John Doe" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">Email Address</label>
                <input type="email" className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all" placeholder="john@example.com" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">Message</label>
                <textarea rows="4" className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all resize-none" placeholder="Tell us what you think..." />
              </div>
              <Button className="w-full bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold py-3 text-lg h-auto">
                Send Message
              </Button>
            </form>
          </div>

        </div>
      </div>
    </section>;
};
export default ContactSection;