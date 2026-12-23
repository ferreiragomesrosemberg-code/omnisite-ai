import re
from typing import Optional

DEFAULT_VOICE = "pt-BR-FranciscaNeural"
ALLOWED_VOICES = {
    "pt-BR-FranciscaNeural",
    "pt-BR-AntonioNeural",
    "pt-BR-ThalitaMultilingualNeural",
}


def _apply_ptbr_pronunciation(text: str) -> str:
    """Ajusta pronúncia de palavras e abreviações comuns em cardápios PT-BR (sem alterar o texto exibido)."""
    t = text
    # Remove emojis para evitar pausas estranhas na síntese
    t = re.sub(r"[\U00010000-\U0010ffff\u2600-\u27bf]", " ", t)
    # Marca oficial em português (evita pronúncia inglesa "Çáiber")
    t = re.sub(r"\bCiber\s*Cosmos\b", "Cíber Cósmos", t, flags=re.IGNORECASE)
    # Abreviações de cardápio
    t = re.sub(r"\bEspetos\s*&\s*[Cc]ia\b", "Espêtos e Companhia", t, flags=re.IGNORECASE)
    t = re.sub(r"\bespetos\b", "espêtos", t, flags=re.IGNORECASE)
    t = re.sub(r"\bespeto\b", "espêto", t, flags=re.IGNORECASE)
    t = re.sub(r"(?<!\w)c/\s*", "com ", t, flags=re.IGNORECASE)
    t = re.sub(r"(?<!\w)s/\s*", "sem ", t, flags=re.IGNORECASE)
    t = re.sub(r"(?<!\w)p/\s*", "para ", t, flags=re.IGNORECASE)
    t = re.sub(r"\s*&\s*", " e ", t)
    # Quantidade "1x Item" -> "1 Item" (evita ler "um xis")
    t = re.sub(r"\b(\d+)\s*[xX]\s+", r"\1 ", t)
    # Valores em reais ("R$ 55,00" -> "55 reais"; "R$ 55,50" -> "55 reais e 50 centavos")
    t = re.sub(r"R\$\s*(\d+),00\b", r"\1 reais", t)
    t = re.sub(r"R\$\s*(\d+),(\d{2})\b", r"\1 reais e \2 centavos", t)
    # Separadores viram pausas suaves
    t = t.replace("•", ", ").replace("|", ", ")
    return t


def clean_text_for_speech(text: str) -> str:
    """Limpa markdown, URLs e ajusta pronúncia para leitura natural em português brasileiro."""
    if not text:
        return ""
    cleaned = re.sub(r"https?://\S+", "", str(text))
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"[*_`~#>]+", "", cleaned)
    cleaned = _apply_ptbr_pronunciation(cleaned)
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
