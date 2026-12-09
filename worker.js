export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    let target = url.searchParams.get("url") || url.searchParams.get("quest");
    if (!target) {
      let pathOnly = request.url.slice(url.origin.length + 1);
      pathOnly = pathOnly.replace(/^(https?:)\/([^/])/i, "$1//$2");
      try { pathOnly = decodeURIComponent(pathOnly); } catch {}
      if (pathOnly.startsWith("http://") || pathOnly.startsWith("https://")) {
        target = pathOnly;
      }
    }

    if (!target || !target.startsWith("http")) {
      return new Response("Missing target URL", {
        status: 400,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }

    const gdHost = ["www.", "boomlings", ".com"].join("");
    target = target.replace(/^https?:\/\/(www\.)?boomlings\.com/i, "https://" + gdHost);

    // Only route tiny Boomlings PHP API calls through relays; fetch .mp3 songs directly!
    const isBoomlingsApi = target.includes(gdHost) && !target.endsWith(".mp3");
    const relays = [
      "https://" + "ur_primary" + "/?url=",
      "https://" + "ur_backup" + "/api/proxy?url=",
      "https://" + "ur_backup_2" + "/api/proxy?url="
    ];

    const bodyBytes =
      request.method !== "GET" && request.method !== "HEAD"
        ? await request.arrayBuffer()
        : new ArrayBuffer(0);

    // 5-minute edge cache so duplicate burst requests return in ~15ms
    const hashBuf = await crypto.subtle.digest("SHA-256", bodyBytes);
    const bodyHash = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const cacheKey = new Request(
      "https://gd-cache.internal/" + encodeURIComponent(target) + "?h=" + bodyHash
    );

    const cache = caches.default;
    if (isBoomlingsApi) {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
    }

    const newHeaders = new Headers();
    const contentType = request.headers.get("content-type");
    if (contentType) newHeaders.set("Content-Type", contentType);
    newHeaders.set("Accept", "*/*");
    newHeaders.set("ngrok-skip-browser-warning", "1");

    if (!isBoomlingsApi) {
      try {
        const directRes = await fetch(target, {
          method: request.method,
          headers: newHeaders,
          body: bodyBytes.byteLength > 0 ? bodyBytes : undefined,
          redirect: "follow",
          signal: AbortSignal.timeout(30000),
        });
        const resBody = await directRes.arrayBuffer();
        const resHeaders = new Headers(directRes.headers);
        resHeaders.delete("content-encoding");
        resHeaders.delete("content-length");
        resHeaders.delete("set-cookie");
        resHeaders.set("Access-Control-Allow-Origin", "*");
        resHeaders.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        resHeaders.set("Access-Control-Allow-Headers", "*");

        return new Response(resBody, {
          status: directRes.status,
          statusText: directRes.statusText,
          headers: resHeaders,
        });
      } catch (err) {
        return new Response("Proxy error: " + err.message, {
          status: 502,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      }
    }

    // Try your residential ngrok tunnel FIRST, then fall back to Vercel if your PC is asleep
    let finalResp = null;

    for (let attempt = 0; attempt < relays.length; attempt++) {
      const fetchTarget = relays[attempt] + encodeURIComponent(target);

      try {
        const response = await fetch(fetchTarget, {
          method: request.method,
          headers: newHeaders,
          body: bodyBytes.byteLength > 0 ? bodyBytes : undefined,
          redirect: "follow",
          signal: AbortSignal.timeout(6000),
        });

        const resBody = await response.arrayBuffer();
        const resHeaders = new Headers(response.headers);
        resHeaders.delete("content-encoding");
        resHeaders.delete("content-length");
        resHeaders.delete("set-cookie");
        resHeaders.set("Access-Control-Allow-Origin", "*");
        resHeaders.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        resHeaders.set("Access-Control-Allow-Headers", "*");

        const textPreview = new TextDecoder().decode(resBody).trim();
        finalResp = new Response(resBody, {
          status: response.status,
          statusText: response.statusText,
          headers: resHeaders,
        });

        if (response.ok && textPreview !== "-1" && !textPreview.startsWith("<!")) {
          if (textPreview.length > 5) {
            const toCache = finalResp.clone();
            toCache.headers.set("Cache-Control", "public, max-age=300");
            ctx.waitUntil(cache.put(cacheKey, toCache));
          }
          return finalResp;
        }
      } catch (err) {
        if (attempt === relays.length - 1) {
          return new Response("Proxy error: " + err.message, {
            status: 502,
            headers: { "Access-Control-Allow-Origin": "*" },
          });
        }
      }
    }

    return finalResp;
  },
};
