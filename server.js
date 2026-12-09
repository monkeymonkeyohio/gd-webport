const http = require("http");
const https = require("https");
const { URL } = require("url");

const PORT = 3000;

// Set CORS headers so any browser/webport can connect
function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Max-Age", "86400");
}

// Extract the target URL from either /https://... or /?url=https://...
function getTargetUrl(reqUrl) {
  if (reqUrl.startsWith("/?url=")) {
    return decodeURIComponent(reqUrl.slice(6));
  }
  if (reqUrl.startsWith("/http://") || reqUrl.startsWith("/https://")) {
    return reqUrl.slice(1);
  }
  return null;
}

const server = http.createServer((req, res) => {
  setCorsHeaders(res);

  // Handle browser CORS preflight requests
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  // Health check endpoint
  if (req.url === "/" || req.url === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("GD Boomlings Proxy is running!");
  }

  const targetString = getTargetUrl(req.url);
  if (!targetString) {
    res.writeHead(400, { "Content-Type": "text/plain" });
    return res.end("Bad Request: Expected /https://boomlings.com... or /?url=...");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(targetString);
  } catch (err) {
    res.writeHead(400, { "Content-Type": "text/plain" });
    return res.end("Invalid Target URL");
  }

  // Collect incoming POST body
  const bodyChunks = [];
  req.on("data", (chunk) => bodyChunks.push(chunk));
  req.on("error", (err) => {
    console.error("[Incoming Request Error]:", err.message);
    if (!res.headersSent) {
      res.writeHead(400);
      res.end("Request stream error");
    }
  });

  req.on("end", () => {
    const postData = Buffer.concat(bodyChunks);
    const client = parsedUrl.protocol === "https:" ? https : http;

    // Clean headers so Boomlings' Cloudflare firewall does not block the request
    const forwardHeaders = {
      "User-Agent": "", // MUST be empty for Boomlings
      "Host": parsedUrl.host,
      "Accept": "*/*",
      "Connection": "close"
    };

    if (req.method === "POST") {
      forwardHeaders["Content-Type"] = req.headers["content-type"] || "application/x-www-form-urlencoded";
      forwardHeaders["Content-Length"] = postData.length;
    }

    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === "https:" ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: req.method,
      headers: forwardHeaders,
      timeout: 15000 // 15-second timeout prevents hanging connections
    };

    const proxyReq = client.request(options, (proxyRes) => {
      console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${parsedUrl.pathname} -> ${proxyRes.statusCode}`);

      setCorsHeaders(res);
      res.writeHead(proxyRes.statusCode, {
        "Content-Type": proxyRes.headers["content-type"] || "text/plain"
      });

      proxyRes.pipe(res);
    });

    proxyReq.on("timeout", () => {
      proxyReq.destroy();
      console.error(`[Timeout] ${targetString}`);
      if (!res.headersSent) {
        res.writeHead(504, { "Content-Type": "text/plain" });
        res.end("Gateway Timeout: Boomlings took too long to respond");
      }
    });

    proxyReq.on("error", (err) => {
      console.error(`[Proxy Error] ${targetString}:`, err.message);
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "text/plain" });
        res.end(`Bad Gateway: ${err.message}`);
      }
    });

    if (postData.length > 0) {
      proxyReq.write(postData);
    }
    proxyReq.end();
  });
});

// Prevent unhandled errors from crashing the server
process.on("uncaughtException", (err) => {
  console.error("[Uncaught Exception]:", err);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`✅ GD Proxy listening on http://127.0.0.1:${PORT}`);
});
