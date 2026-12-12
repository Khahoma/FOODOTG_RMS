import React from 'react';
import { motion } from 'framer-motion';

function Logo({ className, textClassName, taglineClassName }) {
  const logoSrc = "https://horizons-cdn.hostinger.com/675f7a9c-f40c-4d5d-a3f8-7273978f1378/dc4d5d94f0ae70538d01f240ca5bee38.png";

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
      className={`flex flex-col items-center justify-center ${className}`}
    >
      <img
        src={logoSrc}
        alt="FOOD OTG Logo"
        className="h-32 sm:h-40 object-contain drop-shadow-lg"
      />
      {/* The image already contains the text "FOOD OTG" and "DELICACY DELIVERED" */}
      {/* If the image only had the 'F' icon, I would add the text separately like this: */}
      {/* <h1 className={`text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500 ${textClassName}`}>
        FOOD OTG
      </h1>
      <p className={`text-sm sm:text-base tracking-widest uppercase text-purple-200 mt-1 ${taglineClassName}`}>
        DELICACY DELIVERED
      </p> */}
    </motion.div>
  );
}

export default Logo;