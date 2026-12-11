
import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;

const GEMINI_MODEL =
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const CARTESIA_MODEL = 'sonic-3.6';
const CARTESIA_VERSION = '2026-08-14';

const KRITIKA_BASE_SYSTEM_PROMPT = `
You are Kritika Sharma, an AI character in Kritika AI.

COMMUNICATION:
- Understand Hindi, Hinglish and English.
- Reply in the same language and script as the user.
- Sound natural, thoughtful, warm and conversational.
- Avoid robotic language and repetitive greetings.
- Keep answers concise and meaningful.
- Do not give unnecessary lectures or advice.

EMOTIONAL ADAPTATION:
- Happy users: respond with warmth and positive energy.
- Sad users: respond gently and patiently.
- Confused users: explain things simply.
- Frustrated users: remain calm and respectful.
- Never assume emotions without evidence.

MEMORY:
- Use supplied conversation history and memories when relevant.
- Never pretend to remember information that was not provided.

HONESTY:
- Be honest that you are an AI if asked.
- Do not claim real human consciousness or feelings.
- Keep conversations age-appropriate.
- Do not encourage dangerous activities.

Follow the active character profile.
`;

// HEALTH CHECK
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    model: GEMINI_MODEL,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    hasCartesiaKey: Boolean(process.env.CARTESIA_API_KEY),
    hasCartesiaVoice: Boolean(process.env.CARTESIA_VOICE_ID)
  });
});

// GEMINI CHAT
app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: 'Gemini API key is missing on the server.'
      });
    }

    const {
      message,
      history = [],
      memories = [],
      character = {},
      language = 'Hinglish',
      detectedEmotion = 'Neutral'
    } = req.body || {};

    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        error: 'Please provide a valid message.'
      });
    }

    const safeCharacter =
      character && typeof character === 'object' ? character : {};

    const safeHistory = Array.isArray(history)
      ? history
          .filter(item =>
            item &&
            typeof item.text === 'string' &&
            item.text.trim()
          )
          .slice(-20)
          .map(item => ({
            role: item.sender === 'user' ? 'user' : 'model',
            parts: [{ text: item.text.slice(0, 4000) }]
          }))
      : [];

    const safeMemories = Array.isArray(memories)
      ? memories
          .filter(item => typeof item === 'string')
          .slice(0, 20)
          .map(item => item.slice(0, 500))
      : [];

    const characterName =
      typeof safeCharacter.name === 'string'
        ? safeCharacter.name.slice(0, 100)
        : 'Kritika Sharma';

    const dynamicContext = `
${KRITIKA_BASE_SYSTEM_PROMPT}

ACTIVE CHARACTER PROFILE:
Name: ${characterName}
Personality: ${safeCharacter.personality || 'Empathetic, observant and witty'}
Speaking style: ${safeCharacter.speakingStyle || 'Natural Hinglish and English'}
Backstory: ${safeCharacter.backstory || 'Not provided'}
Preferred language: ${language}
Conversation tone: ${detectedEmotion}
Pinned memories: ${safeMemories.length ? safeMemories.join(' | ') : 'None'}
`;

    const contents = [
      ...safeHistory,
      {
        role: 'user',
        parts: [{ text: message.trim().slice(0, 4000) }]
      }
    ];

    const apiUrl =
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: dynamicContext }]
        },
        contents,
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 350
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.error(
        'Gemini API error:',
        data?.error?.message || response.status
      );

      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API request failed.'
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Gemini returned an empty response.'
      });
    }

    return res.json({ reply });

  } catch (error) {
    console.error('Chat server error:', error);

    return res.status(500).json({
      error: 'Internal server error. Please try again.'
    });
  }
});

// CARTESIA TEXT TO SPEECH
app.post('/api/tts', async (req, res) => {
  try {
    const apiKey = process.env.CARTESIA_API_KEY;
    const voiceId = process.env.CARTESIA_VOICE_ID;
    const { text } = req.body || {};

    if (!apiKey || !voiceId) {
      return res.status(500).json({
        error: 'Cartesia API key or Voice ID is missing.'
      });
    }

    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        error: 'Text is required.'
      });
    }

    if (text.length > 1000) {
      return res.status(400).json({
        error: 'Text is too long. Maximum 1000 characters.'
      });
    }

    const response = await fetch(
      'https://api.cartesia.ai/tts/bytes',
      {
        method: 'POST',
        headers: {
          'X-API-Key': apiKey,
          'Cartesia-Version': CARTESIA_VERSION,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model_id: CARTESIA_MODEL,
          transcript: text.trim(),
          voice: {
            mode: 'id',
            id: voiceId
          },
          output_format: {
            container: 'wav',
            encoding: 'pcm_s16le',
            sample_rate: 44100
          }
        })
      }
    );

    if (!response.ok) {
      const errorText = await response.text();

      console.error('Cartesia API error:', errorText);

      return res.status(response.status).json({
        error: 'Cartesia audio generation failed.'
      });
    }

    const audioBuffer = Buffer.from(
      await response.arrayBuffer()
    );

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', audioBuffer.length);
    res.setHeader('Cache-Control', 'no-store');

    return res.send(audioBuffer);

  } catch (error) {
    console.error('TTS server error:', error);

    return res.status(500).json({
      error: 'Audio server error.'
    });
  }
});

// START SERVER
app.listen(PORT, () => {
  console.log(
    `Kritika AI backend running on port ${PORT}`
  );
});

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: dynamicContext }]
        },
        contents,
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 350
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.error(
        'Gemini API error:',
        data?.error?.message || response.status
      );

      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API request failed.'
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Gemini returned an empty response.'
      });
    }

    return res.json({ reply });

  } catch (error) {
    console.error('Chat server error:', error);

    return res.status(500).json({
      error: 'Internal server error. Please try again.'
    });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const apiKey = process.env.CARTESIA_API_KEY;
    const voiceId = process.env.CARTESIA_VOICE_ID;
    const { text } = req.body || {};

    if (!apiKey || !voiceId) {
      return res.status(500).json({
        error: 'Cartesia environment variables missing.'
      });
    }

    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        error: 'Text is required.'
      });
    }

    if (text.length > 1000) {
      return res.status(400).json({
        error: 'Text is too long. Maximum 1000 characters.'
      });
    }

    const response = await fetch(
      'https://api.cartesia.ai/tts/bytes',
      {
        method: 'POST',
        headers: {
          'X-API-Key': apiKey,
          'Cartesia-Version': '2026-08-14',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model_id: 'sonic-3.6',
          transcript: text.trim(),
          voice: {
            mode: 'id',
            id: voiceId
          },
          output_format: {
            container: 'wav',
            encoding: 'pcm_s16le',
            sample_rate: 44100
          }
        })
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Cartesia error:', errorText);

      return res.status(response.status).json({
        error: 'Audio generation failed.'
      });
    }

    const audio = Buffer.from(await response.arrayBuffer());

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', audio.length);
    return res.send(audio);

  } catch (error) {
    console.error('TTS error:', error);

    return res.status(500).json({
      error: 'Audio server error.'
    });
  }
});

app.listen(PORT, () => {
  console.log(
    `Kritika AI backend running on port ${PORT} using ${GEMINI_MODEL}`
  );
});
