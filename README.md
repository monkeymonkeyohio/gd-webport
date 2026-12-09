# Geometry Dash Webport + Boomlings Proxy 
>I've Fixed Online Levels Once Again
PROOF:
<img width="1535" height="742" alt="image" src="https://github.com/user-attachments/assets/db219965-09dc-4192-8fa5-1b8843e62419" />


A web port of Geometry Dash powered by a **Cloudflare Worker** and a **local Node.js + ngrok residential relay**. Routing Boomlings API requests through a home IP bypasses browser CORS restrictions and prevents datacenter IP bans (`403` / `1015`) while caching responses in ur cloudflare worker.

## What it should look like
```text
Browser (GitHub Pages) 
   └──▶ Cloudflare Worker (Edge Cache + Auto-Fallback) 
           └──▶ Ngrok Static Tunnel 
                   └──▶ Local server.js (Your Home IP) 
                           └──▶ boomlings.com
```

---

## Step 1: Install Packages (Node.js & Ngrok)

### 1. Install Node.js
Download and install the LTS version of Node.js from [nodejs.org](https://nodejs.org), or install via terminal:
* **Windows (PowerShell/CMD):**
  ```bash
  winget install OpenJS.NodeJS.LTS
  ```
* **macOS (Homebrew):**
  ```bash
  brew install node
  ```
* **Linux (Ubuntu/Debian):**
  ```bash
  sudo apt update && sudo apt install -y nodejs
  ```

### 2. Install Ngrok
Download ngrok from [https://ngrok.com](https://ngrok.com), or install via terminal:
* **Windows (PowerShell/CMD):**
  ```bash
  winget install Ngrok.Ngrok
  ```
* **macOS (Homebrew):**
  ```bash
  brew install ngrok
  ```
* **Linux (Debian/Ubuntu):**
  ```bash
  curl -sSL https://amazonaws.com | sudo tee /etc/apt/trusted.gpg.d/ngrok.asc >/dev/null && echo "deb https://amazonaws.com buster main" | sudo tee /etc/apt/sources.list.d/ngrok.list && sudo apt update && sudo apt install ngrok
  ```

---

## Step 2: Configure Ngrok (Authtoken & Permanent URL)

1. Create a free account at [https://ngrok.com](https://ngrok.com).
2. **Add your Authtoken key:**
   * Copy your key from **Your Authtoken** in the ngrok dashboard.
   * Run this in your terminal (replace `YOUR_NGROK_AUTHTOKEN` with your actual key):
     ```bash
     ngrok config add-authtoken YOUR_NGROK_AUTHTOKEN
     ```
3. **Claim your free permanent static domain:**
   * In the ngrok dashboard, go to **Domains** (under *Cloud Edge* / *Universal Gateway*) and click **New Domain** to claim your 1 free static `.ngrok-free.dev` domain.

---

## Step 3: Start the Local Residential Proxy

Open **two terminal windows** so both processes stay running side-by-side:

1. **Terminal 1 — Start the Node.js proxy (`server.js`):**
   ```bash
   cd proxy
   node server.js
   ```
   *(You should see: `GD Proxy listening on http://127.0.0.1:3000`)*

2. **Terminal 2 — Start the permanent ngrok tunnel:**
   Replace `YOUR-STATIC-DOMAIN.ngrok-free.dev` with the static domain from Step 2:
   ```bash
   ngrok http --url=YOUR-STATIC-DOMAIN.ngrok-free.dev 3000
   ```

---

## Step 4: Deploy the Cloudflare Worker (Permanent Public API URL)

1. Log in to [https://cloudflare.com](https://cloudflare.com) (free account, no credit card required).
2. Go to **Workers & Pages** -> **Create** -> **Create Worker**.
3. Name your worker (e.g., `gd-proxy`) and click **Deploy**.
4. Click **Edit Code**, paste the contents of `worker.js`, and update the first relay URL with your static ngrok domain:
   ```javascript
   const relays = [
     "https://" + "YOUR-STATIC-DOMAIN.ngrok-free.dev" + "/?url=",
     "https://" + "vercel_backup" + "/api/proxy?url=",
     "https://" + "vercel_backup_2" + "/api/proxy?url="
   ];
   ```
5. Click **Deploy** and copy your permanent `https://<worker-name>.<subdomain>.workers.dev` URL.
6. Set your webport's Boomlings proxy URL to your `*.workers.dev` link.

---

## Step 5: Host the Webport on GitHub Pages

1. Fork or upload this repository to your GitHub account.
2. Open your repository on GitHub and go to **Settings** -> **Pages**.
3. Under **Build and deployment -> Source**, select **Deploy from a branch**.
4. Set **Branch** to **`main`** and folder to **`/ (root)`**, then click **Save**.
5. Wait ~1 minute and refresh—your playable webport will be live at `https://<your-username>.github.io/<repo-name>/`.

---

## Troubleshooting
* **`502 Bad Gateway` / `ERR_NGROK_8012`:** Your ngrok tunnel is running, but `node server.js` is stopped or crashed. Start `node server.js` in a terminal.
* **Browser returns `-1` when opening the proxy URL directly:** This is normal! Boomlings PHP endpoints require `POST` data and return `-1` on empty browser `GET` requests.
* **Proxy stops when closing terminal:** Keep both terminal windows open while hosting, or run them in the background (`nohup` on Mac/Linux, or a `.vbs` background launcher on Windows).
