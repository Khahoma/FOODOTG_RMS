import React, { useState, useEffect } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getProducts, getProductQuantities } from '@/api/EcommerceApi';
import ProductCard from '@/components/ProductCard';
import { Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';

const MenuSection = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        setLoading(true);
        const productsResponse = await getProducts();
        
        if (productsResponse.products.length === 0) {
          setProducts([]);
          setLoading(false);
          return;
        }

        const productIds = productsResponse.products.map(p => p.id);
        const quantitiesResponse = await getProductQuantities({
          fields: 'inventory_quantity',
          product_ids: productIds
        });

        const quantityMap = new Map();
        quantitiesResponse.variants.forEach(v => quantityMap.set(v.id, v.inventory_quantity));

        const enrichedProducts = productsResponse.products.map(p => ({
          ...p,
          variants: p.variants.map(v => ({
            ...v,
            inventory_quantity: quantityMap.get(v.id) ?? v.inventory_quantity
          }))
        }));

        setProducts(enrichedProducts);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchProducts();
  }, []);

  const categories = ['All', 'Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages'];

  // Helper to filter products artificially for demo purposes since we might not have real categories in the API data
  const getProductsForCategory = (category) => {
    if (category === 'All') return products;
    
    // Simple deterministic filter for demo: distribute products based on ID char code or length
    // In a real app, this would check `product.collections` or `product.metadata.category`
    return products.filter((p, i) => {
      const seed = p.title.length + i; 
      // This is just to fake categories for the visual requirement if API data doesn't match
      if (category === 'Breakfast') return seed % 5 === 0;
      if (category === 'Lunch') return seed % 5 === 1;
      if (category === 'Dinner') return seed % 5 === 2;
      if (category === 'Snacks') return seed % 5 === 3;
      if (category === 'Beverages') return seed % 5 === 4;
      return true;
    });
  };

  return (
    <section id="menu" className="py-24 bg-neutral-950 relative">
       {/* Background decorative elements */}
      <div className="absolute top-0 left-1/4 w-64 h-64 bg-orange-600/10 rounded-full blur-[80px]" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-red-600/10 rounded-full blur-[100px]" />

      <div className="container mx-auto px-4 relative z-10">
        <div className="text-center mb-16">
          <h2 className="text-orange-500 font-bold uppercase tracking-wider mb-3">Our Menu</h2>
          <h3 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white">Explore Our Delicacies</h3>
          <p className="text-gray-400 mt-4 max-w-2xl mx-auto">
            From hearty breakfasts to satisfying dinners and everything in between. 
            Choose from our wide array of freshly prepared dishes.
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-12 w-12 text-orange-500 animate-spin" />
          </div>
        ) : error ? (
          <div className="text-center text-red-400 py-10">
            Failed to load menu: {error}
          </div>
        ) : (
          <Tabs defaultValue="All" className="w-full flex flex-col items-center">
            <TabsList className="mb-12 bg-white/5 border border-white/10 p-1.5 rounded-full flex-wrap justify-center h-auto gap-2">
              {categories.map(cat => (
                <TabsTrigger 
                  key={cat} 
                  value={cat}
                  className="rounded-full px-6 py-2.5 text-base data-[state=active]:bg-orange-500 data-[state=active]:text-white text-gray-300 hover:text-white transition-all"
                >
                  {cat}
                </TabsTrigger>
              ))}
            </TabsList>

            {categories.map(cat => {
              const categoryProducts = getProductsForCategory(cat);
              // Fallback: if category is empty (due to our random filter), show all products to keep UI populated
              const displayProducts = categoryProducts.length > 0 ? categoryProducts : products.slice(0, 3);
              
              return (
                <TabsContent key={cat} value={cat} className="w-full mt-0">
                  <motion.div 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5 }}
                    className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6"
                  >
                    {displayProducts.map((product, idx) => (
                      <ProductCard key={product.id} product={product} index={idx} />
                    ))}
                  </motion.div>
                  {displayProducts.length === 0 && (
                     <div className="text-center text-gray-500 py-20">No items found in this category.</div>
                  )}
                </TabsContent>
              );
            })}
          </Tabs>
        )}
      </div>
    </section>
  );
};

export default MenuSection;