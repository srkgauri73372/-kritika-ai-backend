# Kritika AI — Cartesia to Edge Neural TTS fallback

## Files
- `server.js`: Node backend with Cartesia primary and Edge bridge fallback.
- `edge_bridge.py`: Python FastAPI bridge using the `edge-tts` package.
- `requirements.txt`: Python dependencies.
- `frontend-tts-snippet.js`: frontend request-body example.

## Deploy the Python bridge
Create a separate Python Web Service (for example, on Render) using this folder:
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn edge_bridge:app --host 0.0.0.0 --port $PORT`

Set this environment variable on the Python service:
- `EDGE_TTS_SECRET`: a long random secret value.

## Configure the Node backend
Set these environment variables on the existing Node service:
- `EDGE_TTS_URL`: `https://YOUR-PYTHON-SERVICE.onrender.com/tts`
- `EDGE_TTS_SECRET`: exactly the same secret as the Python service.

Keep your existing `GEMINI_API_KEY`, Cartesia variables, and other backend variables as needed.
Redeploy both services. Check `/api/health`; `hasEdgeBridge` should be `true`.

## Frontend note
The frontend must POST to your Node backend `/api/tts`, not directly to the Python bridge.
Send the `text`, `language`, and `detectedEmotion` fields as shown in `frontend-tts-snippet.js`.
Your existing audio playback code can remain if it already handles an MP3 Blob.

## Important
- Edge TTS requires internet access and depends on Microsoft's online Edge speech service; it is not guaranteed unlimited or permanently available.
- Never commit `EDGE_TTS_SECRET` or API keys to GitHub.
- The supplied server.js uses a neutral, friendly AI-companion system prompt rather than romantic/possessive roleplay.
- If your current frontend uses a different variable name for language, adapt that one field only.
- 
