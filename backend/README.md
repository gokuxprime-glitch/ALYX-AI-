
# ALYX AI Backend

Secure AI backend for ALYX AI using Gemini and Groq.

## Deployment

1. Create a new Web Service on Render.
2. Connect the ALYX-AI GitHub repository.
3. Set Root Directory to `backend`.
4. Choose Node as the runtime.
5. Set Build Command to `npm install`.
6. Set Start Command to `npm start`.

## Environment Variables

Add these privately in Render:

GEMINI_API_KEY = your Gemini API key

GROQ_API_KEY = your Groq API key

GEMINI_MODEL = gemini-2.5-flash

GROQ_MODEL = llama-3.3-70b-versatile

Never put API keys in GitHub source code.

## Endpoints

GET /health

POST /chat

Gemini is tried first. Groq is used as fallback.
