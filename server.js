const http = require("http");
const https = require("https");
const { URL } = require("url");

const PORT = 3000;

function makeDailyChk() {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let rand = "";
  for (let i = 0; i < 5; i++) rand += chars[Math.floor(Math.random() * chars.length)];
  const raw = String(Math.floor(10000 + Math.random() * 900000));
  const key = "59182";
  let xored = "";
  for (let i = 0; i < raw.length; i++) {
    xored += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return encodeURIComponent(rand + Buffer.from(xored, "latin1").toString("base64"));
}

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function getTargetUrl(reqUrl) {
  let cleanUrl = reqUrl;
  if (cleanUrl.startsWith("/?url=")) {
    cleanUrl = cleanUrl.slice(6);
  } else if (cleanUrl.startsWith("/")) {
    cleanUrl = cleanUrl.slice(1);
  }
  try {
    cleanUrl = decodeURIComponent(cleanUrl);
  } catch (e) {}

  if (cleanUrl.startsWith("http://") || cleanUrl.startsWith("https://")) {
    return cleanUrl;
  }
  return null;
}

const server = http.createServer((req, res) => {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  if (req.url === "/" || req.url === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("GD Boomlings Proxy is running!");
  }

  const targetString = getTargetUrl(req.url);
  if (!targetString) {
    res.writeHead(400, { "Content-Type": "text/plain" });
    return res.end("Bad Request");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(targetString);
  } catch (err) {
    res.writeHead(400, { "Content-Type": "text/plain" });
    return res.end("Invalid URL");
  }

  const bodyChunks = [];
  req.on("data", (chunk) => bodyChunks.push(chunk));
  req.on("end", () => {
    let postData = Buffer.concat(bodyChunks);

       if (req.method === "POST" && parsedUrl.pathname.includes("getGJDailyLevel")) {
      let bodyStr = postData.toString("utf8");
      bodyStr = bodyStr.replace(/binaryVersion=\d+/, "binaryVersion=51");
      if (!bodyStr.includes("type=2")) {
        bodyStr = bodyStr.replace(/&?chk=[^&]*/g, "");
      }
      postData = Buffer.from(bodyStr, "utf8");
    }

    const client = parsedUrl.protocol === "https:" ? https : http;

    const forwardHeaders = {
      "User-Agent": "",
      "Host": parsedUrl.host,
      "Accept": "*/*",
      "Connection": "close"
    };

    if (req.method === "POST") {
      forwardHeaders["Content-Type"] = "application/x-www-form-urlencoded";
      forwardHeaders["Content-Length"] = postData.length;
    }

    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === "https:" ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: req.method,
      headers: forwardHeaders,
      timeout: 15000
    };

    const proxyReq = client.request(options, (proxyRes) => {
      let preview = "";
      proxyRes.on("data", (d) => {
        if (preview.length < 80) preview += d.toString("utf8");
      });
      proxyRes.on("end", () => {
        console.log(
          "[" + new Date().toLocaleTimeString() + "] " +
          parsedUrl.pathname +
          " | Sent: " + postData.toString("utf8").slice(0, 140) +
          " -> " + proxyRes.statusCode +
          " | Got: " + preview.replace(/\n/g, " ")
        );
      });

      setCorsHeaders(res);
      res.writeHead(proxyRes.statusCode, {
        "Content-Type": proxyRes.headers["content-type"] || "text/plain"
      });
      proxyRes.pipe(res);
    });

    proxyReq.on("error", (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "text/plain" });
        res.end("Bad Gateway: " + err.message);
      }
    });

    if (postData.length > 0) proxyReq.write(postData);
    proxyReq.end();
  });
});

process.on("uncaughtException", (err) => console.error(err));
server.listen(PORT, "0.0.0.0", () => console.log("GD Proxy listening on http://127.0.0.1:" + PORT));
