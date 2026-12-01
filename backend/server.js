
const http = require("node:http");

const PORT = Number(process.env.PORT || 3000);

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GROQ_API_KEY = process.env.GROQ_API_KEY;

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

const rateLimits = new Map();

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;

    req.on("data", chunk => {
      size += chunk.length;

      if (size > 20000) {
        reject(new Error("Request too large."));
        req.destroy();
        return;
      }

      body += chunk.toString();
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON."));
      }
    });

    req.on("error", reject);
  });
}

function isRateLimited(req) {
  const ip = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const old = rateLimits.get(ip);

  if (!old || now - old.start > 60000) {
    rateLimits.set(ip, { start: now, count: 1 });
    return false;
  }

  old.count++;
  return old.count > 20;
}

async function askGemini(message) {
  if (!GEMINI_API_KEY) {
    throw new Error("Gemini key is missing.");
  }

  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(GEMINI_MODEL) +
    ":generateContent?key=" +
    encodeURIComponent(GEMINI_API_KEY);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{
          text: "You are ALYX, a friendly personal AI assistant. You understand English, Hindi and Hinglish. Reply naturally in the language the user uses."
        }]
      },
      contents: [{
        role: "user",
        parts: [{ text: message }]
      }],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 800
      }
    }),
    signal: AbortSignal.timeout(25000)
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "Gemini request failed.");
  }

  const reply = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim();

  if (!reply) throw new Error("Gemini returned no reply.");

  return reply;
}

async function askGroq(message) {
  if (!GROQ_API_KEY) {
    throw new Error("Groq key is missing.");
  }

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + GROQ_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          {
            role: "system",
            content: "You are ALYX, a friendly personal AI assistant. You understand English, Hindi and Hinglish. Reply naturally in the language the user uses."
          },
          {
            role: "user",
            content: message
          }
        ],
        temperature: 0.7,
        max_tokens: 800
      }),
      signal: AbortSignal.timeout(25000)
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "Groq request failed.");
  }

  const reply = data.choices?.[0]?.message?.content?.trim();

  if (!reply) throw new Error("Groq returned no reply.");

  return reply;
}

const server = http.createServer(async (req, res) => {

  if (req.method === "GET" && req.url === "/health") {
    return sendJson(res, 200, {
      status: "ok",
      service: "ALYX AI"
    });
  }

  if (req.method !== "POST" || req.url !== "/chat") {
    return sendJson(res, 404, {
      error: "Route not found."
    });
  }

  if (isRateLimited(req)) {
    return sendJson(res, 429, {
      error: "Too many requests. Please wait."
    });
  }

  try {
    const body = await readBody(req);
    const message = typeof body.message === "string"
      ? body.message.trim()
      : "";

    if (!message) {
      return sendJson(res, 400, {
        error: "Please enter a message."
      });
    }

    if (message.length > 4000) {
      return sendJson(res, 400, {
        error: "Message is too long."
      });
    }

    // Try Gemini first.
    if (GEMINI_API_KEY) {
      try {
        const reply = await askGemini(message);

        return sendJson(res, 200, {
          reply: reply,
          provider: "Gemini"
        });
      } catch (error) {
        console.error("Gemini failed:", error.message);
      }
    }

    // If Gemini fails, try Groq.
    if (GROQ_API_KEY) {
      try {
        const reply = await askGroq(message);

        return sendJson(res, 200, {
          reply: reply,
          provider: "Groq"
        });
      } catch (error) {
        console.error("Groq failed:", error.message);
      }
    }

    return sendJson(res, 503, {
      error: "Both AI providers are unavailable. Check backend settings."
    });

  } catch (error) {
    console.error("Request error:", error.message);

    return sendJson(res, 400, {
      error: error.message || "Request failed."
    });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("ALYX AI backend running on port " + PORT);
});
