let menuData = [];
let cart = [];
let currentImageUrl = '';
let currentLogoUrl = '';
let restaurantName = 'FoodOTG';
let restaurantOnline = true;
// Session-scoped token - never persists to localStorage
// User must login every visit
let authToken = '';
let isAuthenticated = false;   // Set after successful operator login
let isAdmin = false;   // Set from backend role after operator login (true if superadmin)

// Search and filter state
let currentSearch = '';
let currentCategory = 'All';
let currentDiet = 'All';
let currentMinPrice = 0;
let currentMaxPrice = Infinity;

document.addEventListener('DOMContentLoaded', function() {
  // ALWAYS require login - session-scoped token only
  // Do NOT restore from localStorage
  document.getElementById('operator-auth-modal').classList.remove('hidden');
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) logoutBtn.classList.add('hidden');
  loadRestaurantsList();
  applyRolePermissions();  // Enable/disable logo upload / name edit based on admin role

  // Add search input event listener
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', function(e) {
      currentSearch = e.target.value || '';
      updateClearSearchButton();
      applyFilters();
    });
  }
});

function applyRolePermissions() {
  const logoContainer = document.getElementById('restaurant-logo');
  const nameElement = document.getElementById('restaurant-name');
  const cameraBadge = document.getElementById('logo-camera-badge');

  // Also handle mobile logout button
  const mobileLogoutBtn = document.getElementById('mobile-logout-btn');

  if (!logoContainer || !nameElement) return;

  if (isAuthenticated) {
    // Logged in: clickable logo (opens logo manager). Name stays plain text.
    logoContainer.style.cursor = 'pointer';
    logoContainer.setAttribute('role', 'button');
    logoContainer.tabIndex = 0;
    nameElement.style.cursor = 'default';
    nameElement.style.textDecoration = 'none';
    // Camera hint only while no logo is set
    if (cameraBadge) cameraBadge.classList.toggle('hidden', Boolean(currentLogoUrl));
    logoContainer.onclick = openLogoManager;
    // Show logout button
    if (mobileLogoutBtn) mobileLogoutBtn.classList.remove('hidden');
    if (document.getElementById('logout-btn')) document.getElementById('logout-btn').classList.remove('hidden');
  } else {
    // Not logged in: static logo and name
    logoContainer.style.cursor = 'default';
    logoContainer.removeAttribute('role');
    logoContainer.tabIndex = -1;
    nameElement.style.cursor = 'default';
    nameElement.style.textDecoration = 'none';
    cameraBadge?.classList.add('hidden');
    logoContainer.onclick = null;
    // Hide logout button
    if (mobileLogoutBtn) mobileLogoutBtn.classList.add('hidden');
    if (document.getElementById('logout-btn')) document.getElementById('logout-btn').classList.add('hidden');
  }
}

function updateClearSearchButton() {
  const clearBtn = document.getElementById('clear-search-btn');
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', currentSearch === '');
  }
}

function clearSearch() {
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.value = '';
  }
  currentSearch = '';
  updateClearSearchButton();
  applyFilters();
}

async function submitOperatorLogin(e) {
  e.preventDefault();
  const restaurantId = document.getElementById('op-restaurant').value;
  const email = document.getElementById('op-login-email').value.trim();
  const phone = document.getElementById('op-login-phone').value.trim();

  if (!restaurantId) {
    alert('Please select a restaurant');
    return;
  }

  try {
    const res = await fetch('/pos/api/operator-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restaurantId, email, phone })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      if (data.token) {
        authToken = data.token;
        // Do NOT save to localStorage - require password each visit
        isAuthenticated = true;
      }
      // Set admin flag from backend role
      isAdmin = data.user.role === 'admin';
      applyRolePermissions();
      const billedBy = data.user.name;  // Name only - no email shown
      // Do NOT persist to localStorage - session-scoped only
      const billedByField = document.getElementById('billed-by');
      if (billedByField) {
        billedByField.value = billedBy;
      }
      document.getElementById('operator-auth-modal').classList.add('hidden');
      document.getElementById('logout-btn').classList.remove('hidden');
      checkAuthAndLoad();
      alert(`Welcome back, ${data.user.name}!`);
    } else {
      alert(data.error || 'Login failed or pending admin approval.');
    }
  } catch (err) {
    alert('Network error during operator login.');
  }
}

async function submitOperatorRegister(e) {
  e.preventDefault();
  const restaurantId = document.getElementById('op-restaurant').value;
  const name = document.getElementById('op-reg-name').value.trim();
  const phone = document.getElementById('op-reg-phone').value.trim();
  const email = document.getElementById('op-reg-email').value.trim();

  if (!restaurantId) {
    alert('Please select a restaurant');
    return;
  }

  try {
    const res = await fetch('/pos/api/register-operator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restaurantId, name, phone, email })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      alert(data.message || 'Registration successful! Please wait for Admin Email OTP approval.');
      switchAuthTab('login');
    } else {
      alert(data.error || 'Registration failed.');
    }
  } catch (err) {
    alert('Network error during registration.');
  }
}

function switchAuthTab(tab) {
  const loginTab = document.getElementById('auth-tab-login');
  const regTab = document.getElementById('auth-tab-register');
  const loginForm = document.getElementById('auth-form-login');
  const regForm = document.getElementById('auth-form-register');

  if (tab === 'login') {
    loginTab.className = "flex-1 pb-2 font-bold text-xs uppercase border-b-2 border-[#800000] text-[#800000]";
    regTab.className = "flex-1 pb-2 font-bold text-xs uppercase text-gray-400";
    loginForm.classList.remove('hidden');
    regForm.classList.add('hidden');
  } else {
    regTab.className = "flex-1 pb-2 font-bold text-xs uppercase border-b-2 border-[#800000] text-[#800000]";
    loginTab.className = "flex-1 pb-2 font-bold text-xs uppercase text-gray-400";
    regForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
  }
}

function logoutFromPOS() {
  if (confirm('Are you sure you want to logout?')) {
    // Clear session token only - no localStorage cleanup needed
    authToken = '';
    isAuthenticated = false;
    isAdmin = false;
    cart = [];
    updateCartUI();
    closeMobileCart();
    document.getElementById('operator-auth-modal').classList.remove('hidden');
    document.getElementById('logout-btn').classList.add('hidden');
    loadRestaurantsList();
    alert('Logged out successfully.');
  }
}

async function loadRestaurantsList() {
  try {
    const res = await fetch('/api/restaurants');
    const data = await res.json();
    const select = document.getElementById('op-restaurant');
    if (!select) return;
    // Enable select after loading
    select.disabled = false;
    select.innerHTML = '<option value="" disabled selected>Choose a restaurant...</option>';
    if (data.restaurants && data.restaurants.length > 0) {
      data.restaurants.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r.id;
        const isOnline = r.is_online === 1 || r.is_online === true || r.is_online === '1' || r.is_online === 'true' || r.is_online === undefined;
        opt.textContent = `${r.restaurant_name} (${isOnline ? 'ONLINE' : 'OFFLINE'})`;
        // Allow selecting all restaurants including offline ones
        select.appendChild(opt);
      });
    } else {
      const opt = document.createElement('option');
      opt.value = "";
      opt.textContent = "No restaurants available";
      opt.disabled = true;
      select.appendChild(opt);
    }
  } catch (e) {
    console.error('Failed to load restaurants', e);
    const select = document.getElementById('op-restaurant');
    if (select) {
      select.disabled = false;
      select.innerHTML = '<option value="" disabled selected>Failed to load restaurants</option>';
    }
  }
}

function checkAuthAndLoad() {
  const headers = {};
  if (!authToken) {
    console.error('No authentication token available');
    document.getElementById('operator-auth-modal').classList.remove('hidden');
    alert('Please login to access the POS system.');
    return;
  }

  headers['Authorization'] = `Bearer ${authToken}`;

  fetch('/pos/api/menu', { headers })
    .then(res => {
      if (!res.ok) {
        console.error('Failed to load menu:', res.status);
        document.getElementById('menu').innerHTML = '<p class="text-red-500 text-center p-4">Failed to load menu. Please try again later.</p>';
        // Try to get restaurant info even on error using a fallback endpoint
        fetch('/pos/api/restaurant/info', { headers })
          .then(infoRes => infoRes.json())
          .then(infoData => {
            if (infoData.success) {
              document.getElementById('restaurant-name').textContent = infoData.restaurant_name || restaurantName || 'FoodOTG';
            } else {
              document.getElementById('restaurant-name').textContent = restaurantName || 'FoodOTG';
            }
          })
          .catch(() => {
            document.getElementById('restaurant-name').textContent = restaurantName || 'FoodOTG';
          });
        return null;
      }
      return res.json();
    })
    .then(data => {
      if (!data) return;
      menuData = data.menu || [];
      restaurantName = data.restaurant || restaurantName || 'FoodOTG';
      document.getElementById('restaurant-name').textContent = restaurantName || 'FoodOTG';

      if (data.logo_url) {
        currentLogoUrl = data.logo_url;
        updateLogoPreview(data.logo_url);
        updateHeaderLogo(data.logo_url);
      }

      if (data.is_online !== undefined) {
        restaurantOnline = data.is_online;
        updateOnlineToggle(restaurantOnline);
      }

      renderMenu(menuData);
    });
}

function updateOnlineToggle(isOnline) {
  const toggle = document.getElementById('online-toggle');
  const toggleSwitch = document.getElementById('online-toggle-track');
  const toggleKnob = toggleSwitch ? toggleSwitch.querySelector('.toggle-knob') : null;

  // Also update mobile toggle
  const mobileToggleSwitch = document.getElementById('online-toggle-track-mobile');
  const mobileToggleKnob = mobileToggleSwitch ? mobileToggleSwitch.querySelector('.toggle-knob') : null;

  // Convert to boolean if server returns 1/0
  const isOnlineBool = !!isOnline || isOnline === 1 || isOnline === '1';

  if (toggle) toggle.checked = isOnlineBool;
  if (toggleSwitch) {
    toggleSwitch.classList.toggle('on', isOnlineBool);
    if (isOnlineBool) {
      toggleSwitch.style.backgroundColor = '#16a34a';
    } else {
      toggleSwitch.style.backgroundColor = '#dc2626';
    }
    if (toggleKnob) {
      // Inline transform overrides the CSS classes, so pick the offset
      // matching the current breakpoint (56px track = 32px, 68px track = 42px)
      const offsetPx = window.matchMedia('(min-width: 1024px)').matches ? 42 : 32;
      toggleKnob.style.transform = isOnlineBool ? 'translateX(0)' : `translateX(${offsetPx}px)`;
    }
  }

  // Update mobile toggle switch
  if (mobileToggleSwitch) {
    mobileToggleSwitch.classList.toggle('on', isOnlineBool);
    if (isOnlineBool) {
      mobileToggleSwitch.style.backgroundColor = '#16a34a';
    } else {
      mobileToggleSwitch.style.backgroundColor = '#dc2626';
    }
    if (mobileToggleKnob) {
      mobileToggleKnob.style.transform = isOnlineBool ? 'translateX(0)' : 'translateX(22px)';
    }
  }
}

async function toggleRestaurantStatus(isOnline) {
  const toggle = document.getElementById('online-toggle');
  // Store the actual new value we're trying to set
  const newValue = !!isOnline || isOnline === 1 || isOnline === true;
  updateOnlineToggle(newValue);

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const res = await fetch('/pos/api/restaurant/status', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ is_online: newValue ? 1 : 0 })
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      console.error('Status update failed:', res.status, data);
      alert(data.error || 'Failed to update restaurant status');
      // Revert to previous state
      updateOnlineToggle(!newValue);
      if (toggle) toggle.checked = !newValue;
    }
  } catch (e) {
    console.error('Error updating status:', e);
    alert('Network error updating status');
    // Revert to previous state
    updateOnlineToggle(!newValue);
    if (toggle) toggle.checked = !newValue;
  }
}

function getDietBadge(dietType) {
  if (dietType === 'NonVeg') {
    return '<div class="diet-badge-container min-w-0"><span class="inline-flex items-center border border-red-600 bg-red-50 text-red-700 text-[10px] font-bold px-1.5 py-0.5 rounded gap-1 whitespace-nowrap min-w-max"><span class="w-2 h-2 rounded-full bg-red-600"></span> Non-Veg</span></div>';
  } else if (dietType === 'Sathvik') {
    return '<div class="diet-badge-container min-w-0"><span class="inline-flex items-center border border-amber-500 bg-amber-50 text-amber-700 text-[10px] font-bold px-1.5 py-0.5 rounded gap-1 whitespace-nowrap min-w-max"><span class="w-2 h-2 rounded-full bg-amber-500"></span> Sathvik</span></div>';
  }
  return '<div class="diet-badge-container min-w-0"><span class="inline-flex items-center border border-green-600 bg-green-50 text-green-700 text-[10px] font-bold px-1.5 py-0.5 rounded gap-1 whitespace-nowrap min-w-max"><span class="w-2 h-2 rounded-full bg-green-600"></span> Veg</span></div>';
}

function renderMenu(items) {
  const menuContainer = document.getElementById('menu');
  menuContainer.innerHTML = '';

  items.forEach(item => {
    const card = document.createElement('div');
    card.className = 'bg-white rounded-xl sm:rounded-2xl shadow-sm border border-gray-100 hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col justify-between group transform hover:-translate-y-1';

    const imageUrl = item.image_url || 'https://via.placeholder.com/300x160?text=FoodOTG';
    const taxRate = item.tax_rate || 5;

    card.innerHTML = `
      <div>
        <div class="h-32 sm:h-36 lg:h-44 w-full overflow-hidden bg-gray-50 relative">
          <img src="${imageUrl}" alt="${item.name}" class="w-full h-full object-cover group-hover:scale-110 transition duration-500" loading="lazy">
          <div class="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
          <span class="absolute top-2 right-2 sm:top-3 sm:right-3 text-[8px] sm:text-[9px] bg-[#800000] text-[#D4AF37] font-black px-1.5 py-0.5 sm:px-2 sm:py-1 rounded shadow-lg uppercase tracking-tighter border border-[#D4AF37]/30">
            GST ${taxRate}%
          </span>
        </div>
        <div class="p-2.5 sm:p-4">
          <div class="flex flex-col sm:flex-row sm:gap-2 items-start mb-1 sm:mb-2 min-w-0">
            <h3 class="menu-item-title font-black text-gray-800 text-xs sm:text-base lg:text-lg leading-tight uppercase tracking-tighter flex w-full sm:flex-1 min-w-0">${item.name}</h3>
            <div class="mt-1 sm:mt-0">${getDietBadge(item.diet_type)}</div>
          </div>
          <p class="text-[8px] sm:text-[10px] text-[#800000] font-bold uppercase tracking-widest opacity-60 truncate">${item.category}</p>
        </div>
      </div>
      <div class="p-2.5 sm:p-4 pt-0 flex justify-between items-center mt-1 sm:mt-2 gap-1.5">
        <span class="text-[#800000] font-black text-sm sm:text-xl tracking-tighter whitespace-nowrap">₹${item.price.toFixed(2)}</span>
        <button onclick="addToCart(${item.id})" class="bg-[#800000] hover:bg-[#4A0000] text-[#D4AF37] text-[9px] sm:text-[10px] font-black px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg transition shadow-md uppercase tracking-widest min-h-[36px] sm:min-h-[44px] whitespace-nowrap">
          + Add
        </button>
      </div>
    `;
    menuContainer.appendChild(card);
  });
}

function filterCategory(category) {
  currentCategory = category;
  applyFilters();
}

function applyFilters() {
  // Update active button states
  updateActiveFilterButtons();

  // Filter menu items based on all criteria
  const filtered = menuData.filter(item => {
    // Search filter
    const matchesSearch = currentSearch === '' ||
      item.name.toLowerCase().includes(currentSearch.toLowerCase());

    // Category filter
    const matchesCategory = currentCategory === 'All' || item.category === currentCategory;

    // Diet type filter
    const matchesDiet = currentDiet === 'All' || item.diet_type === currentDiet;

    // Price range filter
    const price = item.price || 0;
    const matchesPrice = price >= currentMinPrice && price <= currentMaxPrice;

    return matchesSearch && matchesCategory && matchesDiet && matchesPrice;
  });

  renderMenuWithFilters(filtered);
}

function updateActiveFilterButtons() {
  // Update category buttons
  document.querySelectorAll('.cat-btn').forEach(btn => {
    const isCategory = btn.dataset.category;
    if (isCategory) {
      if (currentCategory === isCategory) {
        btn.classList.add('bg-[#800000]', 'text-[#D4AF37]');
        btn.classList.remove('bg-white', 'text-[#800000]');
      } else {
        btn.classList.add('bg-white', 'text-[#800000]');
        btn.classList.remove('bg-[#800000]', 'text-[#D4AF37]');
      }
    }
  });
}

function filterBySearch() {
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    currentSearch = searchInput.value || '';
    applyFilters();
  }
}

function filterByDiet(dietType) {
  currentDiet = dietType;
  applyFilters();
}

function filterByPriceRange(minPrice, maxPrice) {
  currentMinPrice = minPrice || 0;
  currentMaxPrice = maxPrice || Infinity;
  applyFilters();
}

function renderMenuWithFilters(filteredItems) {
  const menuContainer = document.getElementById('menu');
  menuContainer.innerHTML = '';

  if (!filteredItems || filteredItems.length === 0) {
    menuContainer.innerHTML = `
      <div class="col-span-full text-center py-8">
        <p class="text-gray-500">No items found matching your criteria</p>
      </div>
    `;
    return;
  }

  filteredItems.forEach(item => {
    const card = document.createElement('div');
    card.className = 'bg-white rounded-xl sm:rounded-2xl shadow-sm border border-gray-100 hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col justify-between group transform hover:-translate-y-1';

    const imageUrl = item.image_url || 'https://via.placeholder.com/300x160?text=FoodOTG';
    const taxRate = item.tax_rate || 5;

    card.innerHTML = `
      <div>
        <div class="h-32 sm:h-36 lg:h-44 w-full overflow-hidden bg-gray-50 relative">
          <img src="${imageUrl}" alt="${item.name}" class="w-full h-full object-cover group-hover:scale-110 transition duration-500" loading="lazy">
          <div class="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
          <span class="absolute top-2 right-2 sm:top-3 sm:right-3 text-[8px] sm:text-[9px] bg-[#800000] text-[#D4AF37] font-black px-1.5 py-0.5 sm:px-2 sm:py-1 rounded shadow-lg uppercase tracking-tighter border border-[#D4AF37]/30">
            GST ${taxRate}%
          </span>
        </div>
        <div class="p-2.5 sm:p-4">
          <div class="flex flex-col sm:flex-row sm:gap-2 items-start mb-1 sm:mb-2 min-w-0">
            <h3 class="menu-item-title font-black text-gray-800 text-xs sm:text-base lg:text-lg leading-tight uppercase tracking-tighter flex w-full sm:flex-1 min-w-0">${item.name}</h3>
            <div class="mt-1 sm:mt-0">${getDietBadge(item.diet_type)}</div>
          </div>
          <p class="text-[8px] sm:text-[10px] text-[#800000] font-bold uppercase tracking-widest opacity-60 truncate">${item.category}</p>
        </div>
      </div>
      <div class="p-2.5 sm:p-4 pt-0 flex justify-between items-center mt-1 sm:mt-2 gap-1.5">
        <span class="text-[#800000] font-black text-sm sm:text-xl tracking-tighter whitespace-nowrap">₹${item.price.toFixed(2)}</span>
        <button onclick="addToCart(${item.id})" class="bg-[#800000] hover:bg-[#4A0000] text-[#D4AF37] text-[9px] sm:text-[10px] font-black px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg transition shadow-md uppercase tracking-widest min-h-[36px] sm:min-h-[44px] whitespace-nowrap">
          + Add
        </button>
      </div>
    `;
    menuContainer.appendChild(card);
  });
}

function updateFilterCount() {
  // Could add a filter count indicator in the UI
  // For now, this can be extended to show active filter summary
}

function addToCart(itemId) {
  const item = menuData.find(i => i.id === itemId);
  const existing = cart.find(c => c.id === itemId);

  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ ...item, qty: 1 });
  }

  updateCartUI();
}

function updateQuantity(itemId, change) {
  const existing = cart.find(c => c.id === itemId);
  if (existing) {
    existing.qty += change;
    if (existing.qty <= 0) {
      cart = cart.filter(c => c.id !== itemId);
    }
  }
  updateCartUI();
}

function updateCartUI() {
  const cartContainer = document.getElementById('cart-items');
  cartContainer.innerHTML = '';

  if (cart.length === 0) {
    cartContainer.innerHTML = `
      <div class="flex flex-col items-center justify-center h-full opacity-30 grayscale">
        <div class="w-20 h-20 border-4 border-dashed border-gray-300 rounded-full flex items-center justify-center text-4xl">🛒</div>
        <p class="text-gray-500 text-center mt-4 font-bold uppercase text-xs tracking-widest">Your cart is empty</p>
      </div>
    `;
    document.getElementById('checkout-btn').disabled = true;
    const orderCountEl = document.getElementById('order-count');
    if (orderCountEl) orderCountEl.innerText = '0 ITEMS';
    updateTotals(0, 0);
    updateMobileCartUI();
    return;
  }

  document.getElementById('checkout-btn').disabled = false;
  const orderCountEl = document.getElementById('order-count');
  if (orderCountEl) orderCountEl.innerText = `${cart.reduce((a, b) => a + b.qty, 0)} ITEMS`;

  let subtotal = 0;
  let totalTax = 0;

  cart.forEach(item => {
    const itemTaxRate = item.tax_rate || 5;
    const itemSubtotal = item.price * item.qty;
    const itemTax = itemSubtotal * (itemTaxRate / 100);

    subtotal += itemSubtotal;
    totalTax += itemTax;

    const row = document.createElement('div');
    row.className = 'flex items-center justify-between bg-white p-3 sm:p-4 rounded-xl border-2 border-gray-50 text-xs sm:text-sm shadow-sm hover:border-[#F3E5AB] transition';
    row.innerHTML = `
      <div class="flex-1 min-w-0">
        <div class="font-black text-gray-800 uppercase tracking-tighter whitespace-normal break-words leading-tight">${item.name}</div>
        <div class="text-[9px] sm:text-[10px] text-gray-400 font-bold uppercase tracking-tight">₹${item.price.toFixed(2)} | GST ${itemTaxRate}%</div>
      </div>
      <div class="flex items-center gap-2 sm:gap-3 bg-gray-50 p-1 rounded-lg flex-shrink-0">
        <button onclick="updateQuantity(${item.id}, -1)" class="w-7 h-7 sm:w-8 sm:h-8 bg-white shadow-sm border rounded-lg text-xs font-black text-[#800000] hover:bg-[#800000] hover:text-white transition">−</button>
        <span class="font-black text-[#800000] text-xs sm:text-sm w-4 sm:w-5 text-center">${item.qty}</span>
        <button onclick="updateQuantity(${item.id}, 1)" class="w-7 h-7 sm:w-8 sm:h-8 bg-white shadow-sm border rounded-lg text-xs font-black text-[#800000] hover:bg-[#800000] hover:text-[#D4AF37] transition">+</button>
      </div>
    `;
    cartContainer.appendChild(row);
  });

  updateTotals(subtotal, totalTax);
  updateMobileCartUI();
}

function updateTotals(subtotal, tax) {
  const total = subtotal + tax;
  document.getElementById('subtotal').innerText = `₹${subtotal.toFixed(2)}`;
  document.getElementById('tax').innerText = `₹${tax.toFixed(2)}`;
  document.getElementById('total').innerText = `₹${total.toFixed(2)}`;
}

function openManageModal() {
  document.getElementById('manage-modal').classList.remove('hidden');
  renderManageList();
}

function closeManageModal() {
  document.getElementById('manage-modal').classList.add('hidden');
  clearForm();
}

function renderManageList() {
  const listContainer = document.getElementById('manage-list');
  listContainer.innerHTML = '';

  menuData.forEach(item => {
    const row = document.createElement('div');
    row.className = 'flex justify-between items-center bg-gray-50 p-2 rounded text-xs border';
    row.innerHTML = `
      <div>
        <strong>${item.name}</strong> (${item.diet_type}) - ₹${item.price.toFixed(2)}
      </div>
      <button onclick='editItem(${JSON.stringify(item)})' class="bg-yellow-500 text-white px-2 py-1 rounded">Edit</button>
    `;
    listContainer.appendChild(row);
  });
}

function editItem(item) {
  document.getElementById('edit-id').value = item.id;
  document.getElementById('item-name').value = item.name;
  document.getElementById('item-category').value = item.category;
  document.getElementById('item-diet').value = item.diet_type || 'Veg';
  document.getElementById('item-price').value = item.price;
  document.getElementById('item-tax').value = item.tax_rate || 5;
  document.getElementById('item-image').value = item.image_url || '';
}

function clearForm() {
  document.getElementById('edit-id').value = '';
  document.getElementById('item-form').reset();
  document.getElementById('item-diet').value = 'Veg';
}

function saveItem(e) {
  e.preventDefault();
  const id = document.getElementById('edit-id').value;
  const name = document.getElementById('item-name').value;
  const category = document.getElementById('item-category').value;
  const diet_type = document.getElementById('item-diet').value;
  const price = document.getElementById('item-price').value;
  const tax_rate = document.getElementById('item-tax').value;
  const image_url = document.getElementById('item-image').value;

  const payload = { name, category, diet_type, price, tax_rate: parseFloat(tax_rate) || 5, image_url };

  const url = id ? `/pos/api/menu/${id}` : '/pos/api/menu';
  const method = id ? 'PUT' : 'POST';

  const headers = { 'Content-Type': 'application/json' };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

  fetch(url, {
    method: method,
    headers,
    body: JSON.stringify(payload)
  })
  .then(res => res.json())
  .then(data => {
    if (!data.success) {
      alert(data.error || 'Failed to save item');
      return;
    }
    checkAuthAndLoad();
    clearForm();
    closeManageModal();
  })
  .catch(err => {
    console.error('Save error:', err);
    alert('Network error saving item');
  });
}

function openCheckout() {
  const total = document.getElementById('total').innerText;
  document.getElementById('modal-total').innerText = total;
  document.getElementById('checkout-modal').classList.remove('hidden');
}

function closeCheckout() {
  document.getElementById('checkout-modal').classList.add('hidden');
}

let pendingImageFile = null;

function openImageUploader() {
  document.getElementById('image-upload-modal').classList.remove('hidden');
}

function closeImageUploader() {
  document.getElementById('image-upload-modal').classList.add('hidden');
  document.getElementById('image-upload-form').reset();
  pendingImageFile = null;
}

function openCropper(file) {
  pendingImageFile = file;
  const url = URL.createObjectURL(file);
  const preview = document.getElementById('cropper-preview');
  preview.src = url;
  preview.onload = () => {
    URL.revokeObjectURL(url);
  };
  document.getElementById('cropper-modal').classList.remove('hidden');
}

function confirmCroppedImage() {
  if (!pendingImageFile) return;

  document.getElementById('cropper-modal').classList.add('hidden');

  const formData = new FormData();
  formData.append('image', pendingImageFile);

  const uploadHeaders = {};
  if (authToken) uploadHeaders['Authorization'] = `Bearer ${authToken}`;

  fetch('/pos/api/upload', {
    method: 'POST',
    headers: uploadHeaders,
    body: formData
  })
  .then(res => res.json())
  .then(data => {
    if (data.success) {
      currentImageUrl = data.imageUrl;
      document.getElementById('item-image').value = currentImageUrl;
      closeImageUploader();
    } else {
      alert(data.error || 'Upload failed');
    }
  });
}

function cancelCrop() {
  document.getElementById('cropper-modal').classList.add('hidden');
  pendingImageFile = null;
}

function openLogoManager() {
  document.getElementById('logo-manager-modal').classList.remove('hidden');
  updateLogoPreview(currentLogoUrl);

  if (currentLogoUrl) {
    const img = document.createElement('img');
    img.src = currentLogoUrl;
    img.className = 'w-16 h-16 rounded-full object-cover';
    document.getElementById('current-logo-preview').innerHTML = '';
    document.getElementById('current-logo-preview').appendChild(img);
  }
}

function closeLogoManager() {
  document.getElementById('logo-manager-modal').classList.add('hidden');
}

function updateLogoPreview(url) {
  const preview = document.getElementById('current-logo-preview');
  preview.innerHTML = '';
  if (url) {
    const img = document.createElement('img');
    img.src = url;
    img.className = 'w-12 h-12 rounded-full object-cover';
    preview.appendChild(img);
  } else {
    preview.className = 'w-12 h-12 rounded-full bg-gray-700 flex items-center justify-center';
    preview.innerHTML = '<span class="text-gray-400 text-2xl">R</span>';
  }
}

let renderedLogoUrl = null;
function updateHeaderLogo(url) {
  // Render logo into #logo-frame only — never touch the camera badge
  const frame = document.getElementById('logo-frame');
  if (!frame) return;
  frame.innerHTML = '';
  if (url) {
    // Cache-bust only when the logo URL actually changed, so re-uploads show instantly
    const src = (url === renderedLogoUrl) ? url : url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
    renderedLogoUrl = url;
    const img = document.createElement('img');
    img.src = src;
    img.alt = 'Restaurant logo';
    img.className = 'w-full h-full object-cover';
    img.onerror = () => {
      frame.innerHTML = '<span class="text-[#D4AF37] text-xl font-bold">F</span>';
    };
    frame.appendChild(img);
  } else {
    renderedLogoUrl = null;
    frame.innerHTML = '<span class="text-[#D4AF37] text-xl font-bold">F</span>';
  }
  // Sync camera hint with logo presence (logged-in users see it when no logo exists)
  const badge = document.getElementById('logo-camera-badge');
  if (badge) badge.classList.toggle('hidden', isAuthenticated ? Boolean(url) : true);
}

document.getElementById('image-file').addEventListener('change', function(e) {
  if (this.files.length === 0) return;
  openCropper(this.files[0]);
});

document.getElementById('image-upload-form').addEventListener('submit', function(e) {
  e.preventDefault();
  const fileInput = document.getElementById('image-file');
  if (fileInput.files.length === 0) return;

  openCropper(fileInput.files[0]);
});

document.getElementById('logo-upload-input').addEventListener('change', function(e) {
  if (this.files.length === 0) return;

  if (this.files[0].size > 1024 * 1024 * 5) {
    alert('File size must be less than 5MB');
    return;
  }

  const formData = new FormData();
  formData.append('image', this.files[0]);

  const logoUploadHeaders = {};
  if (authToken) logoUploadHeaders['Authorization'] = `Bearer ${authToken}`;

  fetch('/pos/api/upload', {
    method: 'POST',
    headers: logoUploadHeaders,
    body: formData
  })
  .then(res => res.json())
  .then(data => {
    if (!data.success) {
      alert(data.error || 'Image upload failed');
      return;
    }
    const url = data.imageUrl;
    const logoSaveHeaders = { 'Content-Type': 'application/json' };
    if (authToken) logoSaveHeaders['Authorization'] = `Bearer ${authToken}`;

    fetch('/pos/api/restaurant/logo', {
      method: 'POST',
      headers: logoSaveHeaders,
      body: JSON.stringify({ logo_url: url })
    })
    .then(res => res.json())
    .then(resp => {
      if (!resp.success) {
        alert(resp.error || 'Failed to save logo');
        return;
      }
      currentLogoUrl = url;
      updateLogoPreview(url);
      updateHeaderLogo(url);
      closeLogoManager();
      alert('Restaurant logo updated successfully!');
    })
    .catch(err => {
      console.error('Logo save error:', err);
      alert('Network error saving logo');
    });
  })
  .catch(err => {
    console.error('Image upload error:', err);
    alert('Network error uploading image');
  });
});

function closeUploadModal() {
  document.getElementById('upload-menu-modal').classList.add('hidden');
  document.getElementById('upload-menu-form').reset();
  document.getElementById('upload-status').innerHTML = '';
}

function openUploadModal() {
  document.getElementById('upload-menu-modal').classList.remove('hidden');
}

function processMenuUpload() {
  const file = document.getElementById('menu-file').files[0];
  if (!file) {
    alert('Please select a file');
    return;
  }

  const allowedTypes = ['.xlsx', '.xls', '.csv'];
  const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
  if (!allowedTypes.includes(fileExt)) {
    alert('Please upload a valid Excel (.xlsx, .xls) or CSV file');
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    alert('File size must be less than 5MB');
    return;
  }

  const formData = new FormData();
  formData.append('menuFile', file);

  const menuUploadHeaders = {};
  if (authToken) menuUploadHeaders['Authorization'] = `Bearer ${authToken}`;

  fetch('/pos/api/upload-menu', {
    method: 'POST',
    headers: menuUploadHeaders,
    body: formData
  })
  .then(res => res.json())
  .then(data => {
    document.getElementById('upload-status').innerHTML = '';
    if (data.success) {
      document.getElementById('upload-status').innerHTML = '<span class="text-green-600">✓ ' + data.message + '</span>';
      setTimeout(() => {
        closeUploadModal();
        checkAuthAndLoad();
      }, 2000);
    } else {
      document.getElementById('upload-status').innerHTML = '<span class="text-red-600">✗ ' + (data.error || 'Upload failed') + '</span>';
    }
  })
  .catch(err => {
    document.getElementById('upload-status').innerHTML = '<span class="text-red-600">✗ Network error</span>';
    console.error('Menu upload error:', err);
  });
}

function processOrder() {
  const totalStr = document.getElementById('modal-total').innerText.replace('₹', '');
  const total = parseFloat(totalStr);
  const paymentMethod = document.getElementById('payment-method').value;
  // Attach the logged-in operator's name so admin sees who billed, not a generic 'Admin'
  const billedBy = 'Unknown';  // Session-scoped - no localStorage

  const headers = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  fetch('/pos/api/orders', {
    method: 'POST',
    headers,
    body: JSON.stringify({ total, paymentMethod, billedBy })
  })
  .then(res => res.json())
  .then(data => {
    const orderId = data.orderId;
    // Submit transactions for each cart item
    const transactionPromises = cart.map(item =>
      fetch('/pos/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          itemId: item.id,
          quantity: item.qty,
          price: item.price
        })
      }).then(res => res.json())
    );

    return Promise.all(transactionPromises).then(() => orderId);
  })
  .then(orderId => {
    alert(`Order #${orderId} successfully completed!`);
    cart = [];
    updateCartUI();
    closeCheckout();
    closeMobileCart();
  });
}

function setPayment(method) {
  document.getElementById('payment-method').value = method;
}

function toggleMobileCart() {
  const overlay = document.getElementById('mobile-cart-overlay');
  if (overlay) {
    overlay.classList.remove('hidden');
  }
}

function closeMobileCart() {
  const overlay = document.getElementById('mobile-cart-overlay');
  if (overlay) {
    overlay.classList.add('hidden');
  }
}

function openMobileCheckout() {
  const total = document.getElementById('mobile-total').innerText.replace('₹', '');
  document.getElementById('modal-total').innerText = '₹' + total;
  document.getElementById('checkout-modal').classList.remove('hidden');
  closeMobileCart();
}

function mobileToggleStatus(status) {
  if (status === 'online') {
    document.getElementById('mobile-online-toggle').checked = true;
    document.getElementById('mobile-online-status').textContent = 'ONLINE';
    document.getElementById('mobile-online-status').className = 'text-xs font-black uppercase text-[#F3E5AB]';
  } else {
    document.getElementById('mobile-online-toggle').checked = false;
    document.getElementById('mobile-online-status').textContent = 'OFFLINE';
    document.getElementById('mobile-online-status').className = 'text-xs font-black uppercase text-red-400';
  }
}

function mobileToggleRestaurantStatus() {
  const toggle = document.getElementById('mobile-online-toggle');
  const newStatus = !toggle.checked;
  toggleRestaurantStatus(newStatus);
  mobileToggleStatus(newStatus);
}

async function mobileLogout() {
  try {
    const res = await fetch('/pos/api/logout', { method: 'POST' });
    window.location.href = '/';
  } catch (e) {
    window.location.href = '/';
  }
}

function updateMobileCartUI() {
  const cartItemsContainer = document.getElementById('cart-items-mobile');
  if (!cartItemsContainer) return;

  if (cart.length === 0) {
    cartItemsContainer.innerHTML = `
      <div class="flex flex-col items-center justify-center h-full opacity-30 grayscale">
        <div class="w-16 h-16 border-4 border-dashed border-gray-300 rounded-full flex items-center justify-center text-3xl">🛒</div>
        <p class="text-gray-500 text-center mt-4 font-bold uppercase text-xs tracking-widest">Your cart is empty</p>
      </div>
    `;
    document.getElementById('mobile-checkout-btn').disabled = true;
    updateMobileTotals(0, 0);
    return;
  }

  document.getElementById('mobile-checkout-btn').disabled = false;

  let subtotal = 0;
  let totalTax = 0;

  cartItemsContainer.innerHTML = '';

  cart.forEach(item => {
    const itemTaxRate = item.tax_rate || 5;
    const itemSubtotal = item.price * item.qty;
    const itemTax = itemSubtotal * (itemTaxRate / 100);

    subtotal += itemSubtotal;
    totalTax += itemTax;

    const row = document.createElement('div');
    row.className = 'flex items-center justify-between bg-white p-2.5 sm:p-3 rounded-xl border-2 border-gray-50 text-xs sm:text-sm shadow-sm';
    row.innerHTML = `
      <div class="flex-1 min-w-0">
        <div class="font-black text-gray-800 uppercase tracking-tighter text-[11px] sm:text-xs whitespace-normal break-words leading-tight">${item.name}</div>
        <div class="text-[9px] sm:text-[10px] text-gray-400 font-bold uppercase tracking-tight">₹${item.price.toFixed(2)}</div>
      </div>
      <div class="flex items-center gap-1.5 sm:gap-2 bg-gray-50 p-1 rounded-lg flex-shrink-0">
        <button onclick="updateQuantity(${item.id}, -1)" class="w-7 h-7 sm:w-8 sm:h-8 bg-white shadow-sm border rounded text-xs font-black text-[#800000] hover:bg-[#800000] hover:text-white transition flex items-center justify-center">-</button>
        <span class="font-black text-xs text-[#800000] w-3 text-center">${item.qty}</span>
        <button onclick="updateQuantity(${item.id}, 1)" class="w-7 h-7 sm:w-8 sm:h-8 bg-white shadow-sm border rounded text-xs font-black text-[#800000] hover:bg-[#800000] hover:text-[#D4AF37] transition flex items-center justify-center">+</button>
      </div>
    `;
    cartItemsContainer.appendChild(row);
  });

  updateMobileTotals(subtotal, totalTax);
}

function updateMobileTotals(subtotal, tax) {
  const subtotalEl = document.getElementById('mobile-subtotal');
  const taxEl = document.getElementById('mobile-tax');
  const totalEl = document.getElementById('mobile-total');

  const total = subtotal + tax;

  if (subtotalEl) subtotalEl.innerText = '₹' + subtotal.toFixed(2);
  if (taxEl) taxEl.innerText = '₹' + tax.toFixed(2);
  if (totalEl) totalEl.innerText = '₹' + total.toFixed(2);
}

function loadMenu() { checkAuthAndLoad(); }

function toggleMobileCart() {
  const overlay = document.getElementById('mobile-cart-overlay');
  if (overlay) overlay.classList.remove('hidden');
}

function closeMobileCart() {
  const overlay = document.getElementById('mobile-cart-overlay');
  if (overlay) overlay.classList.add('hidden');
}

function openMobileCheckout() {
  const total = document.getElementById('mobile-total').innerText.replace('₹', '');
  document.getElementById('modal-total').innerText = '₹' + total;
  document.getElementById('checkout-modal').classList.remove('hidden');
  closeMobileCart();
}

function mobileToggleStatus(status) {
  if (status === 'online') {
    document.getElementById('mobile-online-toggle').checked = true;
    document.getElementById('mobile-online-status').textContent = 'ONLINE';
    document.getElementById('mobile-online-status').className = 'text-xs font-bold uppercase text-[#F3E5AB]';
  } else {
    document.getElementById('mobile-online-toggle').checked = false;
    document.getElementById('mobile-online-status').textContent = 'OFFLINE';
    document.getElementById('mobile-online-status').className = 'text-xs font-bold uppercase text-red-400';
  }
}

function mobileToggleRestaurantStatus() {
  const toggle = document.getElementById('mobile-online-toggle');
  const newStatus = !toggle.checked;
  toggleRestaurantStatus(newStatus);
  mobileToggleStatus(newStatus);
}

async function mobileLogout() {
  try {
    const res = await fetch('/pos/api/logout', { method: 'POST' });
    window.location.href = '/';
  } catch (e) {
    window.location.href = '/';
  }
}
