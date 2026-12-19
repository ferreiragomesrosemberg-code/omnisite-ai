import re
from typing import Optional

DEFAULT_VOICE = "pt-BR-FranciscaNeural"
ALLOWED_VOICES = {
    "pt-BR-FranciscaNeural",
    "pt-BR-AntonioNeural",
    "pt-BR-ThalitaMultilingualNeural",
}


def clean_text_for_speech(text: str) -> str:
    """Limpa markdown e URLs para leitura natural em português brasileiro."""
    if not text:
        return ""
    cleaned = re.sub(r"https?://\S+", "", str(text))
    cleaned = re.sub(r"[*_`~#>]+", "", cleaned)
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:1000]


async def synthesize_speech_mp3(text: str, voice: Optional[str] = None) -> bytes:
    """Sintetiza áudio MP3 com voz neural PT-BR via edge-tts (gratuito)."""
    cleaned = clean_text_for_speech(text)
    if not cleaned:
        return b""

    chosen_voice = voice if voice in ALLOWED_VOICES else DEFAULT_VOICE
    import edge_tts

    communicate = edge_tts.Communicate(cleaned, chosen_voice)
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            chunks.append(chunk["data"])
    return b"".join(chunks)
