let currentSlide = 0;
let banners = [];
let authToken = null;
let cart = [];
let selectedRestaurantId = null;
let selectedRestaurantName = '';
let customerInfo = null;
let checkoutCallback = 'initiateCheckout';

// Store checkout callback for resuming after login
function setCheckoutCallback(callback) {
  checkoutCallback = callback;
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  loadAdBanners();
  loadRestaurants();
  loadCartFromStorage();
});

// Load cart from localStorage
function loadCartFromStorage() {
  const savedCart = localStorage.getItem('foodotg_cart');
  if (savedCart) {
    try {
      cart = JSON.parse(savedCart);
    } catch (e) {
      cart = [];
    }
  }
  updateCartUI();
}

// Save cart to localStorage
function saveCartToStorage() {
  localStorage.setItem('foodotg_cart', JSON.stringify(cart));
}

// Load AD banners carousel
async function loadAdBanners() {
  try {
    const res = await fetch('/api/ad-banners');
    const data = await res.json();
    banners = data.ad_banners || [];
    renderBanners();
  } catch (e) {
    console.error('Failed to load banners:', e);
    banners = [];
    renderBanners();
  }
}

function renderBanners() {
  const container = document.getElementById('banner-container');
  const indicators = document.getElementById('banner-indicators');

  if (!container || !indicators) return;

  container.innerHTML = '';
  indicators.innerHTML = '';

  if (!banners || banners.length === 0) {
    container.innerHTML = '<p class="text-gray-400">No banners available</p>';
    return;
  }

  banners.forEach((banner, index) => {
    const slide = document.createElement('div');
    slide.className = `w-full flex items-center justify-center ${index === 0 ? 'block' : 'hidden'}`;
    slide.innerHTML = `<a href="${banner.link_url || '#'}" target="_blank" class="text-white text-xl">${banner.title || ''}</a>`;
    container.appendChild(slide);

    const indicator = document.createElement('button');
    indicator.type = 'button';
    indicator.className = `w-3 h-3 rounded-full ${index === 0 ? 'bg-white' : 'bg-white/50'} transition-colors`;
    indicator.setAttribute('data-slide', index);
    indicator.onclick = () => goToSlide(index);
    indicators.appendChild(indicator);
  });

  startBannerRotation();
}

function startBannerRotation() {
  if (banners.length > 1) {
    setInterval(() => {
      goToSlide((currentSlide + 1) % banners.length);
    }, 5000);
  }
}

function goToSlide(n) {
  currentSlide = n;
  const slides = document.querySelectorAll('#banner-container > div');
  const indicators = document.querySelectorAll('#banner-indicators button');

  slides.forEach((slide, i) => slide.classList.toggle('hidden', i !== n));
  indicators.forEach((ind, i) => ind.className = `w-3 h-3 rounded-full ${i === n ? 'bg-white' : 'bg-white/50'}`);
}

function prevSlide() {
  goToSlide((currentSlide - 1 + banners.length) % banners.length);
}

function nextSlide() {
  goToSlide((currentSlide + 1) % banners.length);
}

// Load restaurants from API (public endpoint - no auth required)
async function loadRestaurants() {
  try {
    const res = await fetch('/api/restaurants');
    const data = await res.json();
    const container = document.getElementById('restaurants-list');

    if (!container) return;

    if (!data.restaurants || data.restaurants.length === 0) {
      container.innerHTML = '<p class="text-gray-400 text-center">No restaurants available</p>';
      return;
    }

    container.innerHTML = '';
    data.restaurants.forEach(restaurant => {
      const isOnline = restaurant.is_online === 1 || restaurant.is_online === true || restaurant.is_online === '1' || restaurant.is_online === 'true' || restaurant.is_online === undefined;

      const div = document.createElement('div');
      div.className = `p-3 rounded border ${isOnline ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`;
      div.innerHTML = `
        <div onclick="selectRestaurant(${restaurant.id}, '${restaurant.restaurant_name}')" class="cursor-pointer">
          <h3 class="text-[12px] font-bold uppercase text-[#800000] tracking-wider">${restaurant.restaurant_name}</h3>
          <p class="text-[10px] text-gray-400">${isOnline ? 'ONLINE' : 'OFFLINE'}</p>
        </div>
      `;
      container.appendChild(div);
    });
  } catch (e) {
    console.error('Failed to load restaurants:', e);
    const container = document.getElementById('restaurants-list');
    if (container) {
      container.innerHTML = '<p class="text-red-400 text-center">Failed to load restaurants</p>';
    }
  }
}

// Switch between login/register tabs
function switchAuthTab(mode) {
  const modeInput = document.getElementById('auth-mode');
  if (modeInput) modeInput.value = mode;

  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  if (loginForm) loginForm.classList.toggle('hidden', mode !== 'login');
  if (registerForm) registerForm.classList.toggle('hidden', mode !== 'register');

  document.querySelectorAll('#login-tab, #register-tab').forEach(btn => {
    btn.className = mode === 'login' ? 'flex-1 pb-2 font-bold text-xs uppercase border-b-2 border-[#800000] text-[#800000]' : 'flex-1 pb-2 font-bold text-xs uppercase text-gray-400';
  });
}

// Show auth modal for customer login
function showAuthModal(returnToCheckout) {
  if (returnToCheckout) {
    checkoutCallback = returnToCheckout;
  }
  const modal = document.getElementById('auth-modal');
  if (modal) modal.classList.remove('hidden');
}

// Hide auth modal
function hideAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (modal) modal.classList.add('hidden');
}

// Handle login submit
async function handleLoginSubmit(e) {
  e.preventDefault();
  const identifier = document.getElementById('login-identifier')?.value.trim() || '';
  const code = document.getElementById('login-otp')?.value.trim() || '';

  if (!identifier || !code) {
    alert('Please enter phone/email and OTP code');
    return;
  }

  const res = await fetch('/api/customer/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phoneOrEmail: identifier, code })
  });

  const data = await res.json();
  if (data.success) {
    authToken = data.customer_token || data.token;
    localStorage.setItem('foodotg_customer_token', authToken);
    customerInfo = data.customer;
    hideAuthModal();
    alert(`Welcome, ${data.customer.name}!`);

    // Resume checkout if we were returning from login
    if (typeof window[checkoutCallback] === 'function') {
      window[checkoutCallback]();
    }
  } else {
    alert(data.error || 'Login failed');
  }
}

// Handle register submit
async function handleRegisterSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('register-name')?.value.trim() || '';
  const phone = document.getElementById('register-phone')?.value.trim() || '';
  const email = document.getElementById('register-email')?.value.trim() || '';
  const password = document.getElementById('register-password')?.value.trim() || '';

  if (!name || !phone || !email || !password) {
    alert('All fields are required');
    return;
  }

  const res = await fetch('/api/customer/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, phone, email, password })
  });

  const data = await res.json();
  if (data.success) {
    alert('Account created! An OTP has been sent to your phone. Check your messages.');
  } else {
    alert(data.error || 'Registration failed');
  }
}

// Add item to cart (for demo - adds restaurant dish items)
function addToCart(item) {
  const existing = cart.find(c => c.id === item.id);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ ...item, qty: 1 });
  }
  saveCartToStorage();
  updateCartUI();
}

// Update cart quantity
function updateQuantity(itemId, change) {
  const existing = cart.find(c => c.id === itemId);
  if (existing) {
    existing.qty += change;
    if (existing.qty <= 0) {
      cart = cart.filter(c => c.id !== itemId);
    }
  }
  saveCartToStorage();
  updateCartUI();
}

// Update cart UI
function updateCartUI() {
  const countEl = document.getElementById('cart-count');
  if (countEl) {
    const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
    countEl.textContent = totalItems;
  }

  const totalEl = document.getElementById('cart-total');
  if (totalEl) {
    const total = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    totalEl.textContent = `₹${total.toFixed(2)}`;
  }

  const desktopCart = document.getElementById('cart-items-desktop');
  if (desktopCart) {
    if (cart.length === 0) {
      desktopCart.innerHTML = '<p class="text-gray-400 text-center">Your cart is empty</p>';
    } else {
      desktopCart.innerHTML = '';
      cart.forEach(item => {
        const row = document.createElement('div');
        row.className = 'flex items-center justify-between p-3 border-b';
        row.innerHTML = `
          <div>
            <div class="font-bold">${item.name}</div>
            <div class="text-xs text-gray-500">₹${item.price.toFixed(2)}</div>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="updateQuantity(${item.id}, -1)" class="w-6 h-6 bg-gray-200 rounded flex items-center justify-center">−</button>
            <span class="w-4 text-center">${item.qty}</span>
            <button onclick="updateQuantity(${item.id}, 1)" class="w-6 h-6 bg-gray-200 rounded flex items-center justify-center">+</button>
          </div>
        `;
        desktopCart.appendChild(row);
      });
    }
  }

  const mobileCart = document.getElementById('cart-items-mobile');
  if (mobileCart) {
    if (cart.length === 0) {
      mobileCart.innerHTML = '<p class="text-gray-400 text-center">Your cart is empty</p>';
    } else {
      mobileCart.innerHTML = '';
      cart.forEach(item => {
        const row = document.createElement('div');
        row.className = 'flex items-center justify-between p-3 border-b';
        row.innerHTML = `
          <div>
            <div class="font-bold">${item.name}</div>
            <div class="text-xs text-gray-500">₹${item.price.toFixed(2)} × ${item.qty}</div>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="updateQuantity(${item.id}, -1)" class="w-6 h-6 bg-gray-200 rounded flex items-center justify-center">−</button>
            <span class="w-4 text-center">${item.qty}</span>
            <button onclick="updateQuantity(${item.id}, 1)" class="w-6 h-6 bg-gray-200 rounded flex items-center justify-center">+</button>
          </div>
        `;
        mobileCart.appendChild(row);
      });
    }
  }
}

// Open cart sidebar
function openCart() {
  const desktopCart = document.getElementById('desktop-cart');
  if (desktopCart) desktopCart.classList.remove('hidden');
}

// Close cart
function closeCart() {
  const desktopCart = document.getElementById('desktop-cart');
  if (desktopCart) desktopCart.classList.add('hidden');
}

// Select restaurant - no login required to browse
function selectRestaurant(restaurantId, restaurantName) {
  // Store restaurant selection
  selectedRestaurantId = restaurantId;
  selectedRestaurantName = restaurantName.replace(' (ONLINE)', '').replace(' (OFFLINE)', '');
  localStorage.setItem('selectedRestaurantId', restaurantId);
  localStorage.setItem('selectedRestaurantName', selectedRestaurantName);

  // In a full app, load the menu for this restaurant
  alert(`Selected: ${selectedRestaurantName}. Menu browsing would happen here.`);
}

// Initiate checkout - REQUIRES LOGIN
function initiateCheckout() {
  if (cart.length === 0) {
    alert('Your cart is empty');
    return;
  }

  // Check if customer is logged in
  const storedToken = localStorage.getItem('foodotg_customer_token');
  if (!storedToken) {
    // Show login modal - will return to checkout after login
    checkoutCallback = 'initiateCheckout';
    showAuthModal();
  } else {
    // Already logged in - proceed to order submission
    const result = submitOrder();
    // Wait for order to complete then close cart
    setTimeout(() => {
      closeCart();
    }, 1000);
  }
}

// Submit order
async function submitOrder() {
  const total = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);

  const orderData = {
    total,
    items: cart.map(item => ({
      name: item.name,
      price: item.price,
      quantity: item.qty
    })),
    restaurantId: selectedRestaurantId,
    restaurantName: selectedRestaurantName,
    customer: customerInfo
  };

  // Get token from localStorage (authoritative source)
  const token = authToken || localStorage.getItem('foodotg_customer_token');
  if (!token) {
    alert('Please login to place orders');
    checkoutCallback = 'initiateCheckout';
    showAuthModal();
    return;
  }

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(orderData)
    });

    const data = await res.json();
    if (data.success) {
      alert(`Order placed successfully! Order #${data.orderId}`);
      cart = [];
      saveCartToStorage();
      updateCartUI();
      closeCart();
    } else {
      alert(data.error || 'Failed to place order');
    }
  } catch (e) {
    console.error('Order error:', e);
    alert('Network error. Please try again.');
  }
}