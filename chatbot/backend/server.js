const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const BACKEND_DIR = __dirname;
const WEBSITE_DIR = path.resolve(BACKEND_DIR, "..", "..");

function loadEnvFile() {
  const envPath = path.join(BACKEND_DIR, ".env");
  if (!fs.existsSync(envPath)) return;

  const contents = fs.readFileSync(envPath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const port = Number(process.env.PORT || 3001);
const ollamaBaseUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
const ollamaModel = process.env.OLLAMA_MODEL || "llama3.2:3b";
const ollamaApiKey = process.env.OLLAMA_API_KEY || "";
const maxRequestBytes = 1024 * 1024;
const allowedStaticExtensions = new Set([
  ".css",
  ".html",
  ".jpeg",
  ".jpg",
  ".js",
  ".png",
  ".svg"
]);
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT moet een getal tussen 1 en 65535 zijn.");
}

const ollamaUrl = new URL(ollamaBaseUrl);
if (ollamaUrl.protocol !== "http:" && ollamaUrl.protocol !== "https:") {
  throw new Error("OLLAMA_BASE_URL moet een http- of https-adres zijn.");
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(data));
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;
    let tooLarge = false;

    request.setEncoding("utf8");
    request.on("data", chunk => {
      size += Buffer.byteLength(chunk);
      if (size > maxRequestBytes) {
        tooLarge = true;
      } else if (!tooLarge) {
        body += chunk;
      }
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new Error("Het verzoek is te groot."), { status: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Ongeldige JSON in het verzoek."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function isValidChatRequest(body) {
  if (!body || typeof body.message !== "string" || !body.message.trim()) {
    return false;
  }

  if (body.message.length > 8000) return false;
  if (body.history === undefined) return true;
  if (!Array.isArray(body.history) || body.history.length > 40) return false;

  return body.history.every(
    item =>
      item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string" &&
      item.content.length <= 8000
  );
}

async function handleChat(request, response) {
  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    if (!response.destroyed) {
      sendJson(response, error.status || 400, { error: error.message });
    }
    return;
  }

  if (!isValidChatRequest(body)) {
    sendJson(response, 400, { error: "Het chatbericht of de gespreksgeschiedenis is ongeldig." });
    return;
  }

  const history = (body.history || []).slice(-20);
  const messages = [
    {
      role: "system",
      content: "Je bent de chatbot van Nora's Flora. Antwoord altijd in het Nederlands, ook als de gebruiker een andere taal gebruikt."
    },
    ...history.map(({ role, content }) => ({ role, content })),
    { role: "user", content: body.message.trim() }
  ];
  const headers = { "Content-Type": "application/json" };
  if (ollamaApiKey) {
    headers.Authorization = `Bearer ${ollamaApiKey}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);

  try {
    const ollamaResponse = await fetch(new URL("/api/chat", ollamaUrl), {
      method: "POST",
      headers,
      body: JSON.stringify({ model: ollamaModel, messages, stream: false }),
      signal: controller.signal
    });
    const result = await ollamaResponse.json().catch(() => null);

    if (!ollamaResponse.ok) {
      const detail =
        result && typeof result.error === "string"
          ? result.error
          : `Ollama gaf status ${ollamaResponse.status}.`;
      sendJson(response, 502, { error: detail });
      return;
    }

    const answer = result && result.message && result.message.content;
    if (typeof answer !== "string") {
      sendJson(response, 502, { error: "Ollama stuurde geen geldig chatantwoord terug." });
      return;
    }

    sendJson(response, 200, { answer });
  } catch (error) {
    const detail =
      error.name === "AbortError"
        ? "Ollama reageerde niet op tijd."
        : "Ollama is niet bereikbaar. Controleer of Ollama draait en het model beschikbaar is.";
    sendJson(response, 502, { error: detail });
  } finally {
    clearTimeout(timeout);
  }
}

function serveWebsiteFile(request, response, pathname) {
  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(WEBSITE_DIR, relativePath);
  const extension = path.extname(filePath).toLowerCase();

  if (
    path.dirname(filePath) !== WEBSITE_DIR ||
    !allowedStaticExtensions.has(extension)
  ) {
    response.writeHead(404);
    response.end("Niet gevonden");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404);
      response.end("Niet gevonden");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[extension],
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'self'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "same-origin"
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    fs.createReadStream(filePath).pipe(response);
  });
}

const server = http.createServer(async (request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400);
    response.end("Ongeldige URL");
    return;
  }

  if (pathname === "/api/chat") {
    if (request.method !== "POST") {
      sendJson(response, 405, { error: "Gebruik POST voor chatberichten." });
      return;
    }
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      sendJson(response, 415, { error: "Verwacht een JSON-verzoek." });
      return;
    }
    await handleChat(request, response);
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Methode niet toegestaan");
    return;
  }

  serveWebsiteFile(request, response, pathname);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Nora's Flora draait op http://127.0.0.1:${port}`);
  console.log(`Ollama-model: ${ollamaModel} (${ollamaBaseUrl})`);
});

server.on("error", error => {
  console.error("Backend kon niet starten:", error.message);
  process.exitCode = 1;
});
