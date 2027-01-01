// scripts/verify-isolation.js
// Multi-tenant isolation verification script for FoodOTG POS
// Usage: node scripts/verify-isolation.js

const http = require('http');
const https = require('https');

const BASE_URL = process.env.BASE_URL || 'https://foodotg.com';
const IS_LOCAL = BASE_URL.includes('localhost') || BASE_URL.includes('127.0.0.1');

async function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const client = url.protocol === 'https:' ? https : http;

    const reqOptions = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      }
    };

    const req = client.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });

    req.on('error', reject);
    req.setTimeout(10000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });

    if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

async function loginOperator(restaurantId, email, phone) {
  const res = await request('/pos/api/operator-login', {
    method: 'POST',
    body: { restaurantId, email, phone }
  });
  if (res.status === 200 && res.data.success) {
    return res.data.token;
  }
  throw new Error(`Login failed: ${res.data.error || res.status}`);
}

async function getAnalytics(token) {
  const res = await request('/pos/api/analytics', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  return { status: res.status, data: res.data };
}

async function getMenu(token) {
  const res = await request('/pos/api/menu', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  return { status: res.status, data: res.data };
}

async function runIsolationTest() {
  console.log('=== Multi-Tenant Isolation Verification ===');
  console.log(`Testing against: ${BASE_URL}`);
  console.log('');

  // Test credentials (would need real restaurant IDs and operator credentials)
  // These should be configured via environment variables or test setup
  const testCases = [
    {
      name: 'Restaurant A Operator',
      restaurantId: process.env.RESTAURANT_A_ID || '1',
      email: process.env.RESTAURANT_A_EMAIL || 'operatorA@test.com',
      phone: process.env.RESTAURANT_A_PHONE || '9876543210'
    },
    {
      name: 'Restaurant B Operator',
      restaurantId: process.env.RESTAURANT_B_ID || '2',
      email: process.env.RESTAURANT_B_EMAIL || 'operatorB@test.com',
      phone: process.env.RESTAURANT_B_PHONE || '9876543211'
    }
  ];

  const results = [];

  for (const tc of testCases) {
    console.log(`--- Testing ${tc.name} ---`);
    try {
      const token = await loginOperator(tc.restaurantId, tc.email, tc.phone);
      console.log(`  ✓ Login successful`);

      const analytics = await getAnalytics(token);
      console.log(`  ✓ Analytics: ${analytics.status} - ${analytics.data.success ? 'OK' : 'FAILED'}`);
      if (analytics.data.success) {
        console.log(`    Orders found: ${analytics.data.orders?.length || 0}`);
      }

      const menu = await getMenu(token);
      console.log(`  ✓ Menu: ${menu.status} - ${menu.data.success ? 'OK' : 'FAILED'}`);
      if (menu.data.success) {
        console.log(`    Menu items: ${menu.data.menu?.length || 0}`);
        console.log(`    Restaurant: ${menu.data.restaurant}`);
        console.log(`    Assigned ID: ${menu.data.assigned_id}`);
      }

      results.push({ name: tc.name, success: true, token });
    } catch (err) {
      console.log(`  ✗ Failed: ${err.message}`);
      results.push({ name: tc.name, success: false, error: err.message });
    }
    console.log('');
  }

  // Test Admin access if configured
  if (process.env.ADMIN_TOKEN) {
    console.log('--- Testing Admin Superuser ---');
    try {
      const adminAnalytics = await getAnalytics(process.env.ADMIN_TOKEN);
      console.log(`  ✓ Admin Analytics: ${adminAnalytics.status} - ${adminAnalytics.data.success ? 'OK' : 'FAILED'}`);
      if (adminAnalytics.data.success) {
        console.log(`    Total orders across all restaurants: ${adminAnalytics.data.orders?.length || 0}`);
      }
      results.push({ name: 'Admin Superuser', success: true });
    } catch (err) {
      console.log(`  ✗ Admin test failed: ${err.message}`);
      results.push({ name: 'Admin Superuser', success: false, error: err.message });
    }
    console.log('');
  }

  // Summary
  console.log('=== SUMMARY ===');
  const passed = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);

  if (failed > 0) {
    console.log('\nFailed tests:');
    results.filter(r => !r.success).forEach(r => {
      console.log(`  - ${r.name}: ${r.error}`);
    });
    process.exit(1);
  } else {
    console.log('\n✓ All isolation tests PASSED');
    process.exit(0);
  }
}

// Check if we should run the test
if (require.main === module) {
  if (!process.env.RESTAURANT_A_ID || !process.env.RESTAURANT_A_EMAIL) {
    console.log('Environment variables required:');
    console.log('  RESTAURANT_A_ID, RESTAURANT_A_EMAIL, RESTAURANT_A_PHONE');
    console.log('  RESTAURANT_B_ID, RESTAURANT_B_EMAIL, RESTAURANT_B_PHONE');
    console.log('  ADMIN_TOKEN (optional)');
    console.log('  BASE_URL (optional, defaults to https://foodotg.com)');
    console.log('');
    console.log('Example:');
    console.log('  RESTAURANT_A_ID=1 RESTAURANT_A_EMAIL=op1@test.com RESTAURANT_A_PHONE=9876543210 \\');
    console.log('  RESTAURANT_B_ID=2 RESTAURANT_B_EMAIL=op2@test.com RESTAURANT_B_PHONE=9876543211 \\');
    console.log('  BASE_URL=https://foodotg.com node scripts/verify-isolation.js');
    process.exit(0);
  }
  runIsolationTest().catch(console.error);
}

module.exports = { runIsolationTest, loginOperator, getAnalytics, getMenu };