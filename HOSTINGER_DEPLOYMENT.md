# Hostinger Deployment Guide for FoodOTG POS (www.foodotg.com)

This guide outlines how to deploy your POS system to **Hostinger** (VPS / Cloud Hosting / Node.js Hosting plan).

## Prerequisites
- A Hostinger VPS or Cloud Hosting plan with **Node.js** enabled.
- SSH access to your Hostinger server.
- Node.js (v18+) and npm installed on the server.

---

## Step 1: Prepare Files for Upload
Upload the entire contents of your `D:\RIVA.AI\POS\POS_FINAL\POS_DEV` directory to your server (e.g., via Git, FTP, or Hostinger File Manager) into your web root directory (e.g., `/home/uXXXXXXX/domains/foodotg.com/public_html` or a dedicated app folder like `/var/www/foodotg`).

Included essential files:
- `server.js` (Multi-tenant Express server with SQLite support)
- `package.json`
- `public/` (Frontend HTML, CSS, JS, and uploads folder)
- `admin_public/` (Admin dashboard)

---

## Step 2: Install Dependencies on the Server
Connect to your Hostinger VPS via SSH, navigate to your project directory, and install the required npm modules:

```bash
cd /path/to/your/foodotg/folder
npm install --production
```

*(Note: `sqlite3` and `bcrypt` will compile for the server's OS environment).*

---

## Step 3: Configure Environment Variables
Create a `.env` file in the root directory if needed, or ensure `server.js` runs on the port assigned by Hostinger (usually uses `process.env.PORT || 3000`).

---

## Step 4: Run with PM2 (Process Manager)
To ensure your POS server runs continuously in the background and restarts automatically on server reboots, use **PM2**:

1. Install PM2 globally:
   ```bash
   npm install -g pm2
   ```

2. Start the application:
   ```bash
   pm2 start server.js --name "foodotg-pos"
   ```

3. Save the PM2 process list and configure startup:
   ```bash
   pm2 save
   pm2 startup
   ```

---

## Step 5: Configure Domain and Reverse Proxy (Nginx / Apache)
If you are running on a Hostinger VPS with Nginx or Apache, configure a reverse proxy to route traffic from `www.foodotg.com` to `http://localhost:3000`.

### Nginx Example (`/etc/nginx/sites-available/foodotg.com`):
```nginx
server {
    listen 80;
    server_name foodotg.com www.foodotg.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site and reload Nginx:
```bash
sudo ln -s /etc/nginx/sites-available/foodotg.com /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## Step 6: Database Initialization
The server will auto-initialize the SQLite database on first run. The database file (`database.sqlite` or `restaurant.db`) will be created in your project folder. Ensure the folder has write permissions for the Node.js process:

```bash
chmod 755 /path/to/your/foodotg/folder
chmod 777 /path/to/your/foodotg/folder/public/uploads
```

---

## Step 7: Verify Deployment
Open `https://www.foodotg.com/pos/` in your browser. You should see:

- Restaurant logo and name in the header (FoodOTG brand colors: crimson #800000 & gold #D4AF37)
- Menu items with images
- Cart sidebar and mobile cart overlay
- Online/Offline status toggle in header
- Admin manage menu functionality
- All category buttons are responsive and readable

### Mobile / Tablet Testing
Test on mobile and tablet devices to verify:
- Mobile cart toggle button (🛒) opens the slide-in overlay
- Cart items display correctly in the mobile overlay
- Checkout works via mobile checkout button
- All category buttons are responsive and readable

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Port already in use (EADDRINUSE) | Kill existing Node.js process: `pkill -f node server.js` or restart PM2 |
| Cannot access uploads folder | Set `chmod 777 public/uploads` for the uploads directory |
| SQLite locked errors | Ensure only one Node.js process runs the app |
| PM2 not restarting on reboot | Run `pm2 startup` and follow the output instructions |

---

## Final Verification

1. **API Endpoints**: All endpoints work correctly:
   - `/pos/api/menu` - Returns menu with images and restaurant info
   - `/pos/api/orders` - Successfully creates orders
   - `/pos/api/transactions` - Now submits transactions for each cart item
   - `/pos/api/analytics` - Shows orders with transaction details

2. **UI Fixes Applied**:
   - Mobile checkout button now has correct `id="mobile-checkout-btn"` for cart sync
   - `processOrder()` now submits transactions to `/pos/api/transactions` after order creation
   - Cart items are properly tracked and submitted

3. **Hostinger Ready**:
   - All files in POS_DEV directory
   - Mobile-responsive UI with proper ID references
   - Transaction flow works end-to-end

Visit `https://www.foodotg.com/pos/` to verify the live deployment.