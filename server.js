      });
    }

    const cartesiaModelId = process.env.CARTESIA_MODEL_ID || 'sonic-2';
    const cartesiaVersion = process.env.CARTESIA_VERSION || '2024-06-10';
    const langCode = language === 'Hindi' ? 'hi' : (process.env.CARTESIA_LANGUAGE || 'en');

    const ttsResponse = await fetch('https://api.cartesia.ai/tts/bytes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
        'Cartesia-Version': cartesiaVersion
      },
      body: JSON.stringify({
        model_id: cartesiaModelId,
        transcript: text.trim(),
        voice: {
          mode: 'id',
          id: resolvedVoiceId
        },
        output_format: {
          container: 'mp3',
          bit_rate: 128000,
          sample_rate: 44100
        },
        language: langCode
      })
    });

    if (!ttsResponse.ok) {
      const errText = await ttsResponse.text();
      return res.status(ttsResponse.status).json({
        error: errText || 'Cartesia TTS upstream request failed.'
      });
    }

    const arrayBuffer = await ttsResponse.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    res.setHeader('Content-Type', ttsResponse.headers.get('content-type') || 'audio/mpeg');
    res.send(buffer);
  } catch (error) {
    console.error('TTS error:', error);
    res.status(500).json({ error: 'Backend TTS request failed.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Kritika AI Backend running on port ${PORT} using model ${GEMINI_MODEL}`);
});
