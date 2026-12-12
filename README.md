# ShopMate — Setup Guide

ShopMate is a complete online store: product catalog, cart, checkout with Razorpay,
phone (OTP) login, customer accounts, and an admin panel for products, orders,
inventory, coupons and refunds.

This guide takes you from a computer with **nothing installed** to a running store.
Follow the steps in order. No programming knowledge is needed.

---

## What you need

| Software | Why | Cost |
|----------|-----|------|
| **Node.js** (version 22 LTS) | Runs the store | Free |
| **XAMPP** (includes MariaDB / MySQL) | The database that stores products, orders, users | Free |
| A code/text editor, e.g. **VS Code** (optional) | To edit the `.env` settings file | Free |

Any computer with Windows 10/11, macOS or Linux and 4 GB RAM is enough.

---

## Part 1 — Run the store on your computer (demo mode)

### Step 1: Install Node.js

1. Go to **https://nodejs.org**
2. Download the **LTS** version (22.x or newer).
3. Run the installer. Click **Next** on every screen and keep the default options.
4. Check it worked. Open a terminal:
   - **Windows:** press `Win` key, type `cmd`, press Enter.
   - **macOS:** open **Terminal** from Applications → Utilities.
5. Type these two commands (press Enter after each):

   ```bash
   node -v
   npm -v
   ```

   You should see version numbers, e.g. `v22.18.0` and `10.9.0`.
   The Node.js version must be **20.19 or newer** (22.12+ recommended).

> If you see `'node' is not recognized`, close the terminal, open a new one and try again.
> If it still fails, restart your computer.

### Step 2: Install XAMPP (database)

1. Go to **https://www.apachefriends.org** and download XAMPP for your system.
2. Run the installer with default options.
3. Open the **XAMPP Control Panel**.
4. Click **Start** next to **MySQL**. It turns green.
   (Also start **Apache** if you want to use phpMyAdmin at http://localhost/phpmyadmin.)

> Keep MySQL running whenever you use the store.
>
> **Port problem?** If MySQL does not start, another program is using port 3306.
> Stop that program, or change the port in XAMPP (Config → my.ini) and use the same
> port in Step 5.

XAMPP's default database login is user **`root`** with **no password**.

### Step 3: Open the project folder in a terminal

1. Unzip the project to a simple location, e.g. `C:\shopmate` (Windows) or
   `~/shopmate` (macOS/Linux). Avoid folders with special characters.
2. Open a terminal **inside that folder**:
   - **Windows:** open the folder in File Explorer, click the address bar, type `cmd`, press Enter.
   - **macOS/Linux:** type `cd ` (with a space), drag the folder into the terminal, press Enter.
   - **VS Code:** File → Open Folder → choose the folder → Terminal → New Terminal.

All commands from now on are typed in this terminal.

### Step 4: Install the project's packages

```bash
npm install
```

This downloads everything the store needs (takes 1–5 minutes, needs internet).
Warnings in yellow are normal. Only red `ERR!` lines are a problem.

### Step 5: Create the settings file (`.env`)

Copy the example settings file:

- **Windows (cmd):**
  ```bash
  copy .env.example .env
  ```
- **macOS/Linux:**
  ```bash
  cp .env.example .env
  ```

Open `.env` in a text editor (Notepad works) and change these lines:

```env
DATABASE_URL="mysql://root:@localhost:3306/dlyneed"
TEST_DATABASE_URL="mysql://root:@localhost:3306/dlyneed_test"
NEXT_PUBLIC_SITE_URL="http://localhost:3000"
DEMO_MODE=true
```

Leave the other lines as they are for now. Save the file.

> If your MySQL has a password, use `mysql://root:YOUR_PASSWORD@localhost:3306/dlyneed`.
> `dlyneed` is the database name — you can choose another name.

### Step 6: Set up the database

Run these three commands, one after another:

```bash
npx prisma generate
npx prisma db push
npx prisma db seed
```

What they do:

1. `prisma generate` — prepares the database code for the store.
2. `prisma db push` — creates the database and all its tables.
3. `prisma db seed` — adds sample categories, 10 products and 2 coupons.

Each one should end with a success message and no red errors.

### Step 7: Start the store

```bash
npm run dev
```

Wait for `Ready`, then open **http://localhost:3000** in your browser. 🎉

To stop the store, click the terminal and press `Ctrl + C`.
To start it again later: start MySQL in XAMPP, open the terminal in the project folder, run `npm run dev`.

### Step 8: Try it out

**Customer login (demo mode):**

1. Click **Login**, enter any 10-digit mobile number starting with 6–9 (e.g. `9876543210`).
2. In demo mode no SMS is sent — the **OTP code is shown on the screen**. Enter it.
3. Add products to the cart and check out. Payment is **simulated** (no real money).

**Admin panel:**

1. Open **http://localhost:3000/admin/login**
2. Passcode: **`admin123`** (development default only).
3. Manage products, orders, inventory, coupons and refunds.

---

## Part 2 — Go live (real customers, real payments)

Do this when you put the store on a real server with your own domain.

### Step 1: Get a server

Any of these work:

- A VPS (DigitalOcean, Hostinger VPS, AWS Lightsail, etc.) with Node.js 22 and MySQL/MariaDB.
- Any hosting that runs Node.js apps and gives you a MySQL database.

Install Node.js and MySQL/MariaDB on the server (same as Part 1, or use your host's panel),
and create an empty database plus a database user with a strong password.

### Step 2: Get your payment and SMS accounts

| Service | Used for | Where to get keys |
|---------|----------|-------------------|
| **Razorpay** | Card/UPI/Netbanking payments and refunds | https://dashboard.razorpay.com → Account & Settings → API Keys |
| **MSG91** | Sending OTP login codes by SMS | https://msg91.com → API keys, and create an OTP template |

In the Razorpay dashboard, add a **webhook**:

- URL: `https://YOUR-DOMAIN.com/api/webhooks/razorpay`
- Events: `payment.captured`, `payment.failed`, `refund.processed`
- Set a webhook secret and copy it — you need it below.

### Step 3: Make two secret keys

Run this command **twice** and copy each result:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

- First result → `SESSION_SECRET`
- Second result → `ADMIN_SECRET` (this becomes your **admin login passcode**, so keep it safe —
  you can also use any long password of your choice)

### Step 4: Fill in the production `.env`

On the server, create `.env` (as in Part 1, Step 5) and fill in **every** value:

```env
DATABASE_URL="mysql://DB_USER:DB_PASSWORD@localhost:3306/DB_NAME"
NEXT_PUBLIC_SITE_URL="https://YOUR-DOMAIN.com"

DEMO_MODE=false

SESSION_SECRET="first secret from Step 3"
ADMIN_SECRET="second secret from Step 3"

RAZORPAY_KEY_ID="rzp_live_..."
RAZORPAY_KEY_SECRET="..."
RAZORPAY_WEBHOOK_SECRET="..."

MSG91_AUTH_KEY="..."
MSG91_OTP_TEMPLATE_ID="..."
```

> ⚠️ **Important:** `DEMO_MODE=true` lets anyone place "paid" orders **without paying**.
> Always use `DEMO_MODE=false` on a live store.
>
> Never share your `.env` file or upload it anywhere public.

### Step 5: Install, build and start

In the project folder on the server:

```bash
npm install
npx prisma generate
npx prisma db push
npx prisma db seed
npm run build
npm start
```

- `npx prisma db seed` is optional — skip it if you don't want the sample products.
- `npm run build` takes a few minutes.
- `npm start` runs the store on port **3000**. To use a different port: `npm start -- -p 8080`.

When it starts you will see a line like:

```
[config] Purchase flow: PROPER (SMS + Razorpay)
```

If you see `[config] Missing required environment variables: ...`, add the listed
values to `.env` and start again.

### Step 6: Keep it running and connect your domain

- Use **PM2** to keep the store running after you close the terminal and after reboots:

  ```bash
  npm install -g pm2
  pm2 start npm --name shopmate -- start
  pm2 save
  pm2 startup
  ```

- Point your domain to the server and put **Nginx** (or your host's proxy) in front of
  port 3000 with **HTTPS** (free certificate via Let's Encrypt / Certbot).
  HTTPS is required for logins and payments to work properly.

### Updating the store later

When you get a new version of the code:

```bash
npm install
npx prisma generate
npx prisma db push
npm run build
pm2 restart shopmate
```

---

## Customizing

| What | Where |
|------|-------|
| Products, prices, stock, coupons | Admin panel (`/admin`) |
| Product images | `public/images/products/` |
| Logo | `public/logo.svg` |
| Sample data loaded by the seed | `prisma/seed.ts` |
| Policy pages (privacy, returns, shipping, terms) | `app/(store)/policies/` |

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `'node' is not recognized` / `command not found: npm` | Reinstall Node.js, then open a **new** terminal (or restart the computer). |
| `Can't reach database server at localhost:3306` | Start **MySQL** in the XAMPP Control Panel. Check the port in `DATABASE_URL`. |
| `Access denied for user 'root'` | Wrong database password in `DATABASE_URL`. |
| `DATABASE_URL is not set` | The `.env` file is missing or not in the project folder. Repeat Part 1, Step 5. |
| `Cannot find module '.../lib/generated/prisma/client'` | Run `npx prisma generate`. |
| `Port 3000 is already in use` | Close the other program, or run `npm run dev -- -p 3001` and open http://localhost:3001. |
| `npm install` fails | Check your internet, delete the `node_modules` folder, run `npm install` again. |
| Shop shows no products | Run `npx prisma db seed`, or add products in the admin panel. |
| Admin passcode `admin123` doesn't work on the live server | Correct — on a live server the passcode is your `ADMIN_SECRET` value. |
| `SESSION_SECRET must be at least 32 characters` | Generate a new one with the command in Part 2, Step 3. |
| Login says "Failed to send code" on the live site | Check `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` in `.env`. |

---

## Command cheat sheet

| Command | What it does |
|---------|--------------|
| `npm install` | Install packages (once, and after updates) |
| `npx prisma generate` | Prepare database code (after install/updates) |
| `npx prisma db push` | Create/update database tables |
| `npx prisma db seed` | Load sample products and coupons |
| `npm run dev` | Run the store on your computer (development) |
| `npm run build` | Prepare the store for a live server |
| `npm start` | Run the built store (live server) |
