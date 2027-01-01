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
let currentOperatorName = '';  // Session-scoped operator name for billed_by field

// XSS protection: inline sanitize functions for browser environment
// Prefer safeSetText (textContent) over innerHTML to prevent XSS
function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function safeSetText(element, text) {
  if (element === null || element === undefined) return;
  element.textContent = escapeHtml(text);
}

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

  // Position mobile cart toggle initially and on resize
  updateMobileCartPosition();
  window.addEventListener('resize', updateMobileCartPosition);

  // Setup dropdown close handlers (outside-click + Escape key)
  setupDropdownCloseHandlers();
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

// Dropdown close handlers
function closeAllDropdowns() {
  document.querySelectorAll('details[open]').forEach(d => d.removeAttribute('open'));
}

function setupDropdownCloseHandlers() {
  // Outside-click to close dropdowns
  document.addEventListener('click', (e) => {
    if (!e.target.closest('details')) {
      closeAllDropdowns();
    }
  });

  // Escape key to close dropdowns
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllDropdowns();
    }
  });
}

// Sales Analysis Dashboard
let posRevenueChart = null;
let posTopItemsChart = null;

function openSalesAnalysis() {
  closeAllDropdowns();
  document.getElementById('sales-dashboard').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  loadPOSSalesAnalysis();
}

function closeSalesDashboard() {
  document.getElementById('sales-dashboard').classList.add('hidden');
  document.body.style.overflow = '';
}

async function loadPOSSalesAnalysis() {
  try {
    const filter = document.getElementById('pos-order-type-filter').value;
    const res = await fetch(`/pos/api/analytics?order_type=${filter}`, {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);

    renderPOSKPIs(data.orders, data.total_revenue, data.total_orders, data.avg_order_value);
    renderPOSCharts(data.orders, data.transactions);
    renderPOSOrderList(data.orders);
  } catch (e) {
    console.error('POS Sales load failed:', e);
    alert('Failed to load sales analytics');
  }
}

function renderPOSKPIs(orders, totalRevenue, totalOrders, avgOrder) {
  document.getElementById('pos-sales-revenue').textContent = `₹${totalRevenue.toFixed(2)}`;
  document.getElementById('pos-sales-orders').textContent = totalOrders;
  document.getElementById('pos-sales-avg').textContent = `₹${avgOrder.toFixed(2)}`;
}

function renderPOSCharts(orders, transactions) {
  // Revenue Trend — last 7 days
  const dailyRevenue = {};
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().split('T')[0];
    dailyRevenue[key] = 0;
  }
  orders.forEach(o => {
    const date = o.created_at?.split('T')[0];
    if (dailyRevenue.hasOwnProperty(date)) {
      dailyRevenue[date] += o.total || 0;
    }
  });
  const labels = Object.keys(dailyRevenue).map(d => {
    const dt = new Date(d);
    return dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  });
  const values = Object.values(dailyRevenue);

  if (posRevenueChart) posRevenueChart.destroy();
  const ctx1 = document.getElementById('posRevenueTrendChart').getContext('2d');
  posRevenueChart = new Chart(ctx1, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Revenue (₹)',
        data: values,
        borderColor: '#800000',
        backgroundColor: 'rgba(128, 0, 0, 0.1)',
        fill: true,
        tension: 0.3,
        pointBackgroundColor: '#D4AF37',
        pointBorderColor: '#800000',
        pointRadius: 4,
        pointHoverRadius: 6
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: v => '₹' + v } } }
  });

  // Top Items Chart
  const itemCounts = {};
  transactions.forEach(t => {
    itemCounts[t.itemName] = (itemCounts[t.itemName] || 0) + t.quantity;
  });
  const topItems = Object.entries(itemCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  if (posTopItemsChart) posTopItemsChart.destroy();
  const ctx2 = document.getElementById('posTopItemsChart').getContext('2d');
  posTopItemsChart = new Chart(ctx2, {
    type: 'bar',
    data: {
      labels: topItems.map(i => i[0]),
      datasets: [{
        label: 'Units Sold',
        data: topItems.map(i => i[1]),
        backgroundColor: ['#800000', '#A02020', '#C03030', '#D4AF37', '#B8860B'],
        borderRadius: 4
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } }
  });
}

function renderPOSOrderList(orders) {
  const container = document.getElementById('pos-sales-order-list');
  if (!orders.length) {
    container.innerHTML = '<p class="text-xs text-gray-400 text-center py-8">No orders found</p>';
    return;
  }
  container.innerHTML = orders.map(o => `
    <div class="bg-white border border-gray-200 rounded-lg p-3 hover:shadow-md transition">
      <div class="flex justify-between items-start mb-1">
        <span class="font-bold text-[#800000] text-sm">Order #${o.id}</span>
        <span class="text-[10px] font-bold px-2 py-1 rounded
          ${o.order_type === 'online' ? 'bg-blue-100 text-blue-700' :
             o.order_type === 'dine_in' ? 'bg-green-100 text-green-700' :
             'bg-amber-100 text-amber-700'}">
          ${escapeHtml(o.order_type?.toUpperCase() || 'DINE_IN')}
        </span>
      </div>
      <div class="text-[10px] text-gray-600 mb-1">
        ${escapeHtml(new Date(o.created_at).toLocaleString('en-IN', {
          day: '2-digit', month: 'short', year: 'numeric',
          hour: '2-digit', minute: '2-digit'
        }))}
      </div>
      <div class="flex justify-between text-xs">
        <span class="text-gray-500">${escapeHtml(o.billed_by || '—')}</span>
        <span class="font-bold text-[#800000]">₹${(o.total || 0).toFixed(2)}</span>
      </div>
      <div class="text-[9px] text-gray-400 mt-1">${escapeHtml(o.payment_method || 'cash')}</div>
    </div>
  `).join('');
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
        currentOperatorName = data.user.name || '';  // Store operator name for billed_by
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
        let displayName = r.restaurant_name || 'Unknown';
        if (r.assigned_id) {
          displayName += ` [${r.assigned_id}]`;
        }
        opt.textContent = `${displayName} (${isOnline ? 'ONLINE' : 'OFFLINE'})`;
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
              updateRestaurantHeader(infoData.restaurant_name, infoData.assigned_id, infoData.address);
            } else {
              updateRestaurantHeader(restaurantName, null, null);
            }
          })
          .catch(() => {
            updateRestaurantHeader(restaurantName, null, null);
          });
        return null;
      }
      return res.json();
    })
    .then(data => {
      if (!data) return;
      menuData = data.menu || [];
      restaurantName = data.restaurant || restaurantName || 'FoodOTG';

      // Update header with name, assigned_id, and address
      updateRestaurantHeader(
        data.restaurant || restaurantName,
        data.assigned_id || null,
        data.address || null
      );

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

function updateRestaurantHeader(name, assignedId, address) {
  const nameEl = document.getElementById('restaurant-name');
  const addressEl = document.getElementById('restaurant-address');
  if (!nameEl) return;

  // Line 1: Restaurant Name [Assigned_ID]
  let line1 = name || 'FoodOTG';
  if (assignedId) {
    line1 += ` [${assignedId}]`;
  }
  nameEl.textContent = line1;

  // Line 2: Address (if available) — separate element
  if (address && addressEl) {
    addressEl.textContent = address;
    addressEl.classList.remove('hidden');
  } else if (addressEl) {
    addressEl.textContent = '';
    addressEl.classList.add('hidden');
  }

  // Reposition mobile cart toggle to clear category pills
  // Call after DOM updates so header height is correct
  requestAnimationFrame(updateMobileCartPosition);
}

function updateMobileCartPosition() {
  const header = document.getElementById('pos-header');
  const cartToggle = document.getElementById('mobile-cart-toggle');
  if (!header || !cartToggle) return;

  // Get the actual header height including any wrapped text
  const headerRect = header.getBoundingClientRect();
  const headerBottom = headerRect.bottom;

  // Position cart toggle just below header with a small gap
  // Using fixed positioning relative to viewport
  cartToggle.style.top = `${headerBottom + 8}px`;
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
  const safeType = escapeHtml(dietType);
  if (safeType === 'NonVeg') {
    return '<div class="diet-badge-container min-w-0"><span class="inline-flex items-center border border-red-600 bg-red-50 text-red-700 text-[10px] font-bold px-1.5 py-0.5 rounded gap-1 whitespace-nowrap min-w-max"><span class="w-2 h-2 rounded-full bg-red-600"></span> Non-Veg</span></div>';
  } else if (safeType === 'Sathvik') {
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
          <img src="${imageUrl}" alt="${escapeHtml(item.name)}" class="w-full h-full object-cover group-hover:scale-110 transition duration-500" loading="lazy">
          <div class="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
          <span class="absolute top-2 right-2 sm:top-3 sm:right-3 text-[8px] sm:text-[9px] bg-[#800000] text-[#D4AF37] font-black px-1.5 py-0.5 sm:px-2 sm:py-1 rounded shadow-lg uppercase tracking-tighter border border-[#D4AF37]/30">
            GST ${taxRate}%
          </span>
        </div>
        <div class="p-2.5 sm:p-4">
          <div class="flex flex-col sm:flex-row sm:gap-2 items-start mb-1 sm:mb-2 min-w-0">
            <h3 class="menu-item-title font-black text-gray-800 text-xs sm:text-base lg:text-lg leading-tight uppercase tracking-tighter flex w-full sm:flex-1 min-w-0">${escapeHtml(item.name)}</h3>
            <div class="mt-1 sm:mt-0">${getDietBadge(item.diet_type)}</div>
          </div>
          <p class="text-[8px] sm:text-[10px] text-[#800000] font-bold uppercase tracking-widest opacity-60 truncate">${escapeHtml(item.category)}</p>
        </div>
      </div>
      <div class="p-2.5 sm:p-4 pt-0 flex justify-between items-center mt-1 sm:mt-2 gap-1.5">
        <span class="text-[#800000] font-black text-sm sm:text-xl tracking-tighter whitespace-nowrap">₹${item.price.toFixed(2)}</span>
        <div class="stepper-container" data-item-id="${item.id}">
          <button class="add-zone bg-[#800000] hover:bg-[#4A0000] text-[#D4AF37] text-[9px] sm:text-[10px] font-black px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg transition shadow-md uppercase tracking-widest min-h-[36px] sm:min-h-[44px] whitespace-nowrap w-full"
                  onclick="addFirstItem(${item.id})" aria-label="Add ${escapeHtml(item.name)} to cart">
            + Add
          </button>
        </div>
      </div>
    `;

    // Make entire card clickable for first add (but not stepper or buttons)
    card.onclick = (e) => {
      if (!e.target.closest('.stepper-container') && !e.target.closest('button')) {
        addFirstItem(item.id);
      }
    };
    card.style.cursor = 'pointer';

    menuContainer.appendChild(card);
  });

  // Show steppers for items already in cart
  items.forEach(item => {
    const inCart = cart.find(c => c.id === item.id);
    if (inCart) {
      setTimeout(() => renderStepper(item.id, inCart.qty), 0);
    }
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
          <img src="${imageUrl}" alt="${escapeHtml(item.name)}" class="w-full h-full object-cover group-hover:scale-110 transition duration-500" loading="lazy">
          <div class="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
          <span class="absolute top-2 right-2 sm:top-3 sm:right-3 text-[8px] sm:text-[9px] bg-[#800000] text-[#D4AF37] font-black px-1.5 py-0.5 sm:px-2 sm:py-1 rounded shadow-lg uppercase tracking-tighter border border-[#D4AF37]/30">
            GST ${taxRate}%
          </span>
        </div>
        <div class="p-2.5 sm:p-4">
          <div class="flex flex-col sm:flex-row sm:gap-2 items-start mb-1 sm:mb-2 min-w-0">
            <h3 class="menu-item-title font-black text-gray-800 text-xs sm:text-base lg:text-lg leading-tight uppercase tracking-tighter flex w-full sm:flex-1 min-w-0">${escapeHtml(item.name)}</h3>
            <div class="mt-1 sm:mt-0">${getDietBadge(item.diet_type)}</div>
          </div>
          <p class="text-[8px] sm:text-[10px] text-[#800000] font-bold uppercase tracking-widest opacity-60 truncate">${escapeHtml(item.category)}</p>
        </div>
      </div>
      <div class="p-2.5 sm:p-4 pt-0 flex justify-between items-center mt-1 sm:mt-2 gap-1.5">
        <span class="text-[#800000] font-black text-sm sm:text-xl tracking-tighter whitespace-nowrap">₹${item.price.toFixed(2)}</span>
        <div class="stepper-container" data-item-id="${item.id}">
          <button class="add-zone bg-[#800000] hover:bg-[#4A0000] text-[#D4AF37] text-[9px] sm:text-[10px] font-black px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg transition shadow-md uppercase tracking-widest min-h-[36px] sm:min-h-[44px] whitespace-nowrap w-full"
                  onclick="addFirstItem(${item.id})" aria-label="Add ${escapeHtml(item.name)} to cart">
            + Add
          </button>
        </div>
      </div>
    `;

    // Make entire card clickable for first add (but not stepper or buttons)
    card.onclick = (e) => {
      if (!e.target.closest('.stepper-container') && !e.target.closest('button')) {
        addFirstItem(item.id);
      }
    };
    card.style.cursor = 'pointer';

    menuContainer.appendChild(card);
  });

  // Show steppers for items already in cart
  filteredItems.forEach(item => {
    const inCart = cart.find(c => c.id === item.id);
    if (inCart) {
      setTimeout(() => renderStepper(item.id, inCart.qty), 0);
    }
  });
}

function updateFilterCount() {
  // Could add a filter count indicator in the UI
  // For now, this can be extended to show active filter summary
}

// Whole-card click + stepper functions
function addFirstItem(itemId) {
  const item = menuData.find(i => i.id === itemId);
  if (!item) return;
  const existing = cart.find(c => c.id === itemId);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ ...item, qty: 1 });
  }
  updateCartUI();
  renderStepper(itemId, existing ? existing.qty : 1);
}

function renderStepper(itemId, qty) {
  const container = document.querySelector(`.stepper-container[data-item-id="${itemId}"]`);
  if (!container) return;
  container.innerHTML = `
    <div class="inline-flex items-center gap-1 bg-white border border-gray-300 rounded-lg px-2 py-1 min-h-[44px]">
      <button onclick="updateQuantity(${itemId}, -1)" class="w-8 h-8 text-[#800000] font-black text-lg hover:bg-gray-100 rounded min-h-[44px] min-w-[44px] flex items-center justify-center" aria-label="Decrease quantity">−</button>
      <span class="w-10 text-center font-bold text-[#800000]">${qty}</span>
      <button onclick="updateQuantity(${itemId}, 1)" class="w-8 h-8 text-[#800000] font-black text-lg hover:bg-gray-100 rounded min-h-[44px] min-w-[44px] flex items-center justify-center" aria-label="Increase quantity">+</button>
    </div>
  `;
}

function addToCart(itemId) {
  // Kept for backward compatibility (e.g., from cart sidebar)
  addFirstItem(itemId);
}

function updateQuantity(itemId, change) {
  const existing = cart.find(c => c.id === itemId);
  if (existing) {
    existing.qty += change;
    if (existing.qty <= 0) {
      cart = cart.filter(c => c.id !== itemId);
      // Revert to "+ Add" button
      const container = document.querySelector(`.stepper-container[data-item-id="${itemId}"]`);
      if (container) {
        container.innerHTML = `
          <button class="add-zone bg-[#800000] hover:bg-[#4A0000] text-[#D4AF37] text-[9px] sm:text-[10px] font-black px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg transition shadow-md uppercase tracking-widest min-h-[36px] sm:min-h-[44px] whitespace-nowrap w-full"
                  onclick="addFirstItem(${itemId})" aria-label="Add item to cart">
            + Add
          </button>
        `;
      }
    } else {
      renderStepper(itemId, existing.qty);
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
        <div class="font-black text-gray-800 uppercase tracking-tighter whitespace-normal break-words leading-tight">${escapeHtml(item.name)}</div>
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
        <strong>${escapeHtml(item.name)}</strong> (${escapeHtml(item.diet_type)}) - ₹${item.price.toFixed(2)}
      </div>
      <button onclick='editItem(${JSON.stringify(item)})' class="bg-yellow-500 text-white px-2 py-1 rounded">Edit</button>
    `;
    listContainer.appendChild(row);
  });
}

function editItem(item) {
  document.getElementById('edit-id').value = item.id;
  document.getElementById('item-name').value = escapeHtml(item.name);
  document.getElementById('item-category').value = escapeHtml(item.category);
  document.getElementById('item-diet').value = item.diet_type || 'Veg';
  document.getElementById('item-price').value = item.price;
  document.getElementById('item-tax').value = item.tax_rate || 5;
  document.getElementById('item-image').value = item.image_url || '';
}

function clearForm() {
  document.getElementById('edit-id').value = '';
  if (document.getElementById('item-name')) document.getElementById('item-name').value = '';
  if (document.getElementById('item-category')) document.getElementById('item-category').value = '';
  if (document.getElementById('item-diet')) document.getElementById('item-diet').value = 'Veg';
}

function saveItem(e) {
  e.preventDefault();
  const id = document.getElementById('edit-id').value;
  const name = document.getElementById('item-name')?.value || '';
  const category = document.getElementById('item-category')?.value || '';
  const diet_type = document.getElementById('item-diet')?.value || 'Veg';
  const price = document.getElementById('item-price')?.value || '0';
  const tax_rate = document.getElementById('item-tax')?.value || '5';
  const image_url = document.getElementById('item-image')?.value || '';

  const payload = { name: escapeHtml(name), category: escapeHtml(category), diet_type, price: parseFloat(price), tax_rate: parseFloat(tax_rate) || 5, image_url };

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
  const billedBy = currentOperatorName || 'Admin';  // Use stored operator name

  const headers = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  fetch('/pos/api/orders', {
    method: 'POST',
    headers,
    body: JSON.stringify({ total, paymentMethod, billedBy, orderType: 'dine_in' })
  })
  .then(res => res.json())
  .then(data => {
    if (!data.success) {
      throw new Error(data.error || 'Failed to create order');
    }
    const orderId = data.orderId;
    // Submit transactions for each cart item
    const transactionHeaders = { 'Content-Type': 'application/json' };
    if (authToken) {
      transactionHeaders['Authorization'] = `Bearer ${authToken}`;
    }
    const transactionPromises = cart.map(item =>
      fetch('/pos/api/transactions', {
        method: 'POST',
        headers: transactionHeaders,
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
  })
  .catch(err => {
    console.error('Order processing error:', err);
    alert('Failed to process order: ' + err.message);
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
        <div class="font-black text-gray-800 uppercase tracking-tighter text-[11px] sm:text-xs whitespace-normal break-words leading-tight">${escapeHtml(item.name)}</div>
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

// --- Edit POS Login & Details Modal ---
function openEditDetailsModal() {
  document.getElementById('edit-details-modal').classList.remove('hidden');
  loadEditDetails();
  closeMapPicker();
  // Setup address lock tracking after form loads
  setTimeout(setupAddressLock, 100);
}

function closeEditDetailsModal() {
  document.getElementById('edit-details-modal').classList.add('hidden');
  document.getElementById('edit-details-form').reset();
  mapAddressLocked = false;
  mapAutoLocateAttempted = false;
}

async function loadEditDetails() {
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const res = await fetch('/pos/api/restaurant/details', { headers });
    const data = await res.json();

    if (!res.ok || !data.success) {
      alert(data.error || 'Failed to load restaurant details');
      return;
    }

    document.getElementById('edit-rest-id').value = data.id;
    document.getElementById('edit-rest-name').value = data.restaurant_name || '';
    document.getElementById('edit-assigned-id').value = data.assigned_id || '';
    document.getElementById('edit-pos-username').value = data.username || '';
    document.getElementById('edit-address').value = data.address || '';

    if (data.lat && data.lng) {
      document.getElementById('map-lat').value = data.lat;
      document.getElementById('map-lng').value = data.lng;
    }
  } catch (err) {
    console.error('Error loading edit details:', err);
    alert('Network error loading details');
  }
}

async function saveEditDetails(e) {
  e.preventDefault();

  const restaurant_name = document.getElementById('edit-rest-name').value.trim();
  const username = document.getElementById('edit-pos-username').value.trim();
  const password = document.getElementById('edit-pos-password').value;
  const address = document.getElementById('edit-address').value.trim();
  const lat = document.getElementById('map-lat').value ? parseFloat(document.getElementById('map-lat').value) : null;
  const lng = document.getElementById('map-lng').value ? parseFloat(document.getElementById('map-lng').value) : null;
  const assigned_id = document.getElementById('edit-assigned-id').value.trim();

  if (!restaurant_name || !username) {
    alert('Restaurant name and username are required');
    return;
  }

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const payload = { restaurant_name, username };
    if (password) payload.password = password;
    if (address) payload.address = address;
    if (lat !== null) payload.lat = lat;
    if (lng !== null) payload.lng = lng;
    if (assigned_id) payload.assigned_id = assigned_id;

    const res = await fetch('/pos/api/restaurant/details', {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (res.ok && data.success) {
      alert('Restaurant details updated successfully!');
      closeEditDetailsModal();
      // Reload restaurant name in header
      checkAuthAndLoad();
    } else {
      alert(data.error || 'Failed to update details');
    }
  } catch (err) {
    console.error('Error saving edit details:', err);
    alert('Network error saving details');
  }
}

// --- Shared Geocoding Utilities ---
const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

async function reverseGeocode(lat, lng) {
  try {
    const res = await fetch(`${NOMINATIM_BASE}/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`);
    const data = await res.json();
    if (data.display_name) return data.display_name;
  } catch (err) {
    console.warn('Reverse geocoding failed:', err);
  }
  return null;
}

async function forwardGeocode(query) {
  try {
    const res = await fetch(`${NOMINATIM_BASE}/search?format=json&q=${encodeURIComponent(query)}&limit=1&addressdetails=1`);
    const data = await res.json();
    if (data.length > 0) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), display_name: data[0].display_name };
    }
  } catch (err) {
    console.warn('Forward geocoding failed:', err);
  }
  return null;
}

// --- POS Map Picker Functions ---
let mapInstance = null;
let mapMarker = null;
let mapAddressLocked = false; // true when user manually edits address
let mapAutoLocateAttempted = false;

function toggleMapPicker() {
  const section = document.getElementById('map-picker-section');
  const icon = document.getElementById('map-toggle-icon');
  const text = document.getElementById('map-toggle-text');

  if (section.classList.contains('hidden')) {
    section.classList.remove('hidden');
    icon.style.transform = 'rotate(180deg)';
    text.textContent = 'Hide Map';
    // Initialize map after it becomes visible
    setTimeout(() => {
      initMap();
      // Try auto-locate on first open
      if (!mapAutoLocateAttempted) {
        mapAutoLocateAttempted = true;
        attemptAutoLocate();
      }
    }, 100);
  } else {
    closeMapPicker();
  }
}

function closeMapPicker() {
  const section = document.getElementById('map-picker-section');
  const icon = document.getElementById('map-toggle-icon');
  const text = document.getElementById('map-toggle-text');

  section.classList.add('hidden');
  icon.style.transform = 'rotate(0deg)';
  text.textContent = 'Select from Map';
}

function initMap() {
  if (mapInstance) {
    // Map already exists, just invalidate size to fix tile rendering
    setTimeout(() => mapInstance.invalidateSize(), 50);
    return;
  }

  // Use Leaflet (free, no API key needed)
  if (typeof L === 'undefined') {
    // Load Leaflet dynamically
    const leafletCss = document.createElement('link');
    leafletCss.rel = 'stylesheet';
    leafletCss.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    leafletCss.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
    leafletCss.crossOrigin = '';
    document.head.appendChild(leafletCss);

    const leafletJs = document.createElement('script');
    leafletJs.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    leafletJs.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
    leafletJs.crossOrigin = '';
    leafletJs.onload = initMapInternal;
    document.head.appendChild(leafletJs);
  } else {
    initMapInternal();
  }
}

function initMapInternal() {
  const mapContainer = document.getElementById('map');
  if (!mapContainer || mapInstance) return;

  // Initialize map centered on India (or restaurant location if available)
  const initialLat = document.getElementById('map-lat').value ? parseFloat(document.getElementById('map-lat').value) : 20.5937;
  const initialLng = document.getElementById('map-lng').value ? parseFloat(document.getElementById('map-lng').value) : 78.9629;

  mapInstance = L.map('map', {
    center: [initialLat, initialLng],
    zoom: 13,
    zoomControl: true
  });

  // Add OpenStreetMap tiles
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(mapInstance);

  // Add marker at center
  mapMarker = L.marker([initialLat, initialLng], { draggable: true }).addTo(mapInstance);

  // Update lat/lng inputs when marker is dragged
  mapMarker.on('dragend', function(e) {
    const pos = e.target.getLatLng();
    document.getElementById('map-lat').value = pos.lat.toFixed(6);
    document.getElementById('map-lng').value = pos.lng.toFixed(6);
    // Auto-reverse geocode if address not locked
    if (!mapAddressLocked) {
      reverseGeocode(pos.lat, pos.lng).then(address => {
        if (address && !mapAddressLocked) {
          document.getElementById('edit-address').value = address;
        }
      });
    }
  });

  // Click on map to move marker
  mapInstance.on('click', function(e) {
    mapMarker.setLatLng(e.latlng);
    document.getElementById('map-lat').value = e.latlng.lat.toFixed(6);
    document.getElementById('map-lng').value = e.latlng.lng.toFixed(6);
    // Auto-reverse geocode if address not locked
    if (!mapAddressLocked) {
      reverseGeocode(e.latlng.lat, e.latlng.lng).then(address => {
        if (address && !mapAddressLocked) {
          document.getElementById('edit-address').value = address;
        }
      });
    }
  });

  // Fit map to container after a moment
  setTimeout(() => {
    mapInstance.invalidateSize();
  }, 100);
}

// Track manual address edits
function setupAddressLock() {
  const addressInput = document.getElementById('edit-address');
  if (addressInput) {
    addressInput.addEventListener('input', function() {
      mapAddressLocked = this.value.trim().length > 0;
      updateFillFromPinButton();
    });
  }
}

function updateFillFromPinButton() {
  const btn = document.getElementById('fill-from-pin-btn');
  const lat = document.getElementById('map-lat').value;
  const lng = document.getElementById('map-lng').value;
  if (btn && lat && lng) {
    btn.classList.toggle('hidden', false);
  } else if (btn) {
    btn.classList.toggle('hidden', true);
  }
}

async function attemptAutoLocate() {
  const statusEl = document.getElementById('map-locate-status');
  const btn = document.getElementById('use-current-location-btn');

  if (!navigator.geolocation) {
    showLocateStatus('Geolocation not supported', 'error');
    return;
  }

  // Check if we're on HTTPS (required for geolocation)
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    showLocateStatus('HTTPS required for location access', 'warning');
    return;
  }

  if (btn) btn.disabled = true;
  showLocateStatus('Locating...', 'loading');

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      applyCurrentLocation(lat, lng);
      if (btn) btn.disabled = false;
    },
    async (error) => {
      let msg = 'Location access denied';
      if (error.code === error.TIMEOUT) msg = 'Location request timed out';
      else if (error.code === error.PERMISSION_DENIED) msg = 'Permission denied — using fallback';
      showLocateStatus(msg, 'error');
      // Fallback to Bengaluru
      setTimeout(() => applyCurrentLocation(12.9716, 77.5946), 1500);
      if (btn) btn.disabled = false;
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

function showLocateStatus(message, type) {
  const statusEl = document.getElementById('map-locate-status');
  if (!statusEl) return;

  const colors = {
    loading: 'text-blue-600',
    error: 'text-red-600',
    warning: 'text-amber-600',
    success: 'text-green-600'
  };

  statusEl.textContent = message;
  statusEl.className = `text-[10px] ${colors[type] || 'text-gray-500'} mt-1`;
  statusEl.classList.remove('hidden');
}

async function applyCurrentLocation(lat, lng) {
  // Update map
  if (mapInstance && mapMarker) {
    mapInstance.setView([lat, lng], 16);
    mapMarker.setLatLng([lat, lng]);
  }

  // Update inputs
  document.getElementById('map-lat').value = lat.toFixed(6);
  document.getElementById('map-lng').value = lng.toFixed(6);

  showLocateStatus('Location found!', 'success');
  updateFillFromPinButton();

  // Auto-reverse geocode if address not locked
  if (!mapAddressLocked) {
    const address = await reverseGeocode(lat, lng);
    if (address && !mapAddressLocked) {
      document.getElementById('edit-address').value = address;
    }
  }
}

async function useCurrentLocation() {
  // Manual button click - same as auto but user-initiated
  attemptAutoLocate();
}

async function fillFromPin() {
  const lat = document.getElementById('map-lat').value;
  const lng = document.getElementById('map-lng').value;

  if (!lat || !lng) {
    alert('No pin location set yet');
    return;
  }

  const address = await reverseGeocode(parseFloat(lat), parseFloat(lng));
  if (address) {
    document.getElementById('edit-address').value = address;
    mapAddressLocked = false; // Allow future auto-updates
    updateFillFromPinButton();
  } else {
    alert('Could not fetch address for this location');
  }
}

async function findOnMap() {
  const address = document.getElementById('edit-address').value.trim();
  if (!address) {
    alert('Enter an address first');
    return;
  }

  const btn = document.getElementById('find-on-map-btn');
  if (btn) btn.disabled = true;

  const result = await forwardGeocode(address);
  if (result) {
    applyCurrentLocation(result.lat, result.lng);
    // User explicitly searched, so we update address with the canonical result
    document.getElementById('edit-address').value = result.display_name;
    mapAddressLocked = false;
  } else {
    alert('Address not found');
  }

  if (btn) btn.disabled = false;
}

function applyMapLocation() {
  const lat = document.getElementById('map-lat').value;
  const lng = document.getElementById('map-lng').value;

  if (!lat || !lng) {
    alert('Please select a location on the map first');
    return;
  }

  closeMapPicker();
  alert(`Location set: ${lat}, ${lng}`);
}
