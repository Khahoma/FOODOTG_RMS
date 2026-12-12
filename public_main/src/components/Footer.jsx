import React from 'react';
import { Link } from 'react-router-dom';

const Footer = () => {
  return (
    <footer className="bg-black border-t border-white/10 pt-16 pb-8">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12 mb-12">
          
          {/* Brand */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full border border-orange-500 overflow-hidden">
                <img src="https://horizons-cdn.hostinger.com/675f7a9c-f40c-4d5d-a3f8-7273978f1378/dc4d5d94f0ae70538d01f240ca5bee38.png" alt="F" className="w-full h-full object-cover"/>
              </div>
              <span className="text-xl font-bold text-white">FOOD<span className="text-orange-500">OTG</span></span>
            </div>
            <p className="text-gray-400 text-sm leading-relaxed">
              Delicacy Delivered. Premium cloud kitchen serving fresh, hygienic, and delicious meals directly to you.
            </p>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="text-white font-bold mb-6">Quick Links</h4>
            <ul className="space-y-3">
              <li><a href="#" className="text-gray-400 hover:text-orange-500 transition-colors">Home</a></li>
              <li><a href="#menu" className="text-gray-400 hover:text-orange-500 transition-colors">Menu</a></li>
              <li><a href="#about" className="text-gray-400 hover:text-orange-500 transition-colors">About Us</a></li>
              <li><a href="#contact" className="text-gray-400 hover:text-orange-500 transition-colors">Contact</a></li>
            </ul>
          </div>

          {/* Support */}
          <div>
            <h4 className="text-white font-bold mb-6">Support</h4>
            <ul className="space-y-3">
              <li><a href="#" className="text-gray-400 hover:text-orange-500 transition-colors">FAQ</a></li>
              <li><a href="#" className="text-gray-400 hover:text-orange-500 transition-colors">Privacy Policy</a></li>
              <li><a href="#" className="text-gray-400 hover:text-orange-500 transition-colors">Terms of Service</a></li>
              <li><a href="#" className="text-gray-400 hover:text-orange-500 transition-colors">Shipping Policy</a></li>
            </ul>
          </div>

          {/* Newsletter (Simplified) */}
          <div>
            <h4 className="text-white font-bold mb-6">Subscribe</h4>
            <p className="text-gray-400 text-sm mb-4">Get the latest offers and menu updates.</p>
            <div className="flex gap-2">
              <input 
                type="email" 
                placeholder="Email" 
                className="bg-white/10 border border-white/10 rounded px-3 py-2 text-sm text-white w-full focus:outline-none focus:border-orange-500"
              />
              <button className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded text-sm font-bold transition-colors">
                GO
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 pt-8 text-center">
          <p className="text-gray-500 text-sm">
            &copy; {new Date().getFullYear()} FOOD OTG. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;