import os
from io import BytesIO

import edge_tts
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

app = FastAPI()
SECRET = os.environ.get("EDGE_TTS_SECRET", "")

class TTSRequest(BaseModel):
    text: str
    voice: str = "hi-IN-SwaraNeural"
    rate: str = "-2%"
    pitch: str = "+1Hz"

@app.get("/")
async def health():
    return {"status": "online", "service": "Edge Neural TTS"}

@app.post("/tts")
async def generate_tts(request: TTSRequest, x_bridge_secret: str = Header(default="")):
    if not SECRET or x_bridge_secret != SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized")

    text = request.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required")
    if len(text) > 3000:
        raise HTTPException(status_code=413, detail="Text too long")

    allowed_voices = {"hi-IN-SwaraNeural", "en-IN-NeerjaNeural"}
    if request.voice not in allowed_voices:
        raise HTTPException(status_code=400, detail="Invalid voice")

    try:
        communicator = edge_tts.Communicate(
            text=text,
            voice=request.voice,
            rate=request.rate,
            pitch=request.pitch
        )
        audio = BytesIO()
        async for chunk in communicator.stream():
            if chunk["type"] == "audio":
                audio.write(chunk["data"])

        audio_bytes = audio.getvalue()
        if len(audio_bytes) < 100:
            raise RuntimeError("No audio received")

        return Response(
            content=audio_bytes,
            media_type="audio/mpeg",
            headers={"Cache-Control": "no-store"}
        )
    except Exception as error:
        print("Edge TTS error:", str(error))
        raise HTTPException(status_code=502, detail="Edge TTS generation failed")
