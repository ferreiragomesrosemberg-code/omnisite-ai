import base64
import os
import re
from typing import Any, Optional, Tuple
import httpx

META_GRAPH_VERSION = os.getenv("META_GRAPH_VERSION", "v21.0")


def normalize_phone(raw_phone: str) -> str:
    """Remove sufixos do WhatsApp (@s.whatsapp.net, @lid) e mantém apenas dígitos."""
    if not raw_phone:
        return ""
    base = raw_phone.split("@")[0]
    return re.sub(r"\D", "", base)


def build_order_status_message(company_name: str, order) -> str:
    """Monta mensagem amigável para notificar o cliente no WhatsApp quando o status muda."""
    status_map = {
        "em_preparo": (
            f"🍳 *{company_name}*\n"
            f"Ótima notícia, {order.customer_name}! Seu *Pedido #{order.id}* já está *em preparo*."
        ),
        "concluido": (
            f"✅ *{company_name}*\n"
            f"{order.customer_name}, seu *Pedido #{order.id}* foi *concluído / saiu para entrega*! Bom apetite!"
        ),
        "cancelado": (
            f"❌ *{company_name}*\n"
            f"{order.customer_name}, seu *Pedido #{order.id}* foi *cancelado*. "
            "Se precisar de ajuda, responda por aqui que um atendente te auxilia."
        ),
    }
    return status_map.get(
        order.status,
        f"📦 *{company_name}*: o status do seu *Pedido #{order.id}* mudou para *{order.status}*.",
    )


class WhatsAppService:
    """Adaptador multi-tenant para envio/recebimento via Evolution API, Meta Cloud API ou Simulador."""

    def _evolution_config(self, company, instance_override: str = "") -> Tuple[str, str, str]:
        base_url = (company.whatsapp_evolution_url or os.getenv("EVOLUTION_API_URL", "")).strip().rstrip("/")
        api_key = (company.whatsapp_evolution_key or os.getenv("EVOLUTION_API_KEY", "")).strip()
        raw_instance = (instance_override or company.whatsapp_instance or company.slug or "").strip()
        instance = re.sub(r"[^a-zA-Z0-9_-]+", "-", raw_instance).strip("-")
        return base_url, api_key, instance

    async def send_text(self, company, phone: str, text: str, instance_override: str = "") -> dict[str, Any]:
        """Envia mensagem de texto pelo provedor configurado para a empresa."""
        provider = (company.whatsapp_provider or "simulator").strip().lower()
        clean_phone = normalize_phone(phone)

        if not clean_phone or not text:
            return {"sent": False, "provider": provider, "detail": "Telefone ou texto vazio."}

        if provider == "simulator":
            return {"sent": True, "provider": "simulator", "to": clean_phone, "instance": instance_override or ""}

        if provider == "evolution":
            base_url, api_key, instance = self._evolution_config(company, instance_override=instance_override)
            if not base_url or not api_key or not instance:
                return {
                    "sent": False,
                    "provider": "evolution",
                    "detail": "Configure URL, API Key e Instância da Evolution API.",
                }
            url = f"{base_url}/message/sendText/{instance}"
            headers = {"apikey": api_key, "Content-Type": "application/json"}
            payload = {"number": clean_phone, "text": text}
            try:
                async with httpx.AsyncClient(timeout=15.0) as client:
                    res = await client.post(url, headers=headers, json=payload)
                    return {
                        "sent": res.is_success,
                        "provider": "evolution",
                        "status_code": res.status_code,
                        "detail": "" if res.is_success else res.text[:300],
                    }
            except Exception as err:
                return {"sent": False, "provider": "evolution", "detail": str(err)}

        if provider == "cloud_api":
            phone_id = (company.whatsapp_phone_number_id or "").strip()
            token = (company.whatsapp_access_token or "").strip()
            if not phone_id or not token:
                return {
                    "sent": False,
                    "provider": "cloud_api",
                    "detail": "Configure Phone Number ID e Access Token da Meta Cloud API.",
                }
            url = f"https://graph.facebook.com/{META_GRAPH_VERSION}/{phone_id}/messages"
            headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
            payload = {
                "messaging_product": "whatsapp",
                "to": clean_phone,
                "type": "text",
                "text": {"body": text},
            }
            try:
                async with httpx.AsyncClient(timeout=15.0) as client:
                    res = await client.post(url, headers=headers, json=payload)
                    return {
                        "sent": res.is_success,
                        "provider": "cloud_api",
                        "status_code": res.status_code,
                        "detail": "" if res.is_success else res.text[:300],
                    }
            except Exception as err:
                return {"sent": False, "provider": "cloud_api", "detail": str(err)}

        return {"sent": False, "provider": provider, "detail": f"Provedor desconhecido: {provider}"}

    async def send_audio(
        self,
        company,
        phone: str,
        audio_bytes: bytes,
        mime_type: str = "audio/mpeg",
        instance_override: str = "",
    ) -> dict[str, Any]:
        """Envia nota de voz / áudio pelo provedor configurado para a empresa."""
        provider = (company.whatsapp_provider or "simulator").strip().lower()
        clean_phone = normalize_phone(phone)

        if not clean_phone or not audio_bytes:
            return {"sent": False, "provider": provider, "detail": "Telefone ou áudio vazio."}

        if provider == "simulator":
            return {"sent": True, "provider": "simulator", "to": clean_phone, "type": "audio"}

        if provider == "evolution":
            base_url, api_key, instance = self._evolution_config(company, instance_override=instance_override)
            if not base_url or not api_key or not instance:
                return {"sent": False, "provider": "evolution", "detail": "Credenciais Evolution incompletas."}
            url = f"{base_url}/message/sendWhatsAppAudio/{instance}"
            headers = {"apikey": api_key, "Content-Type": "application/json"}
            payload = {
                "number": clean_phone,
                "audio": base64.b64encode(audio_bytes).decode("ascii"),
            }
            try:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    res = await client.post(url, headers=headers, json=payload)
                    return {
                        "sent": res.is_success,
                        "provider": "evolution",
                        "status_code": res.status_code,
                        "detail": "" if res.is_success else res.text[:300],
                    }
            except Exception as err:
                return {"sent": False, "provider": "evolution", "detail": str(err)}

        if provider == "cloud_api":
            phone_id = (company.whatsapp_phone_number_id or "").strip()
            token = (company.whatsapp_access_token or "").strip()
            if not phone_id or not token:
                return {"sent": False, "provider": "cloud_api", "detail": "Credenciais Meta Cloud incompletas."}
            try:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    up_res = await client.post(
                        f"https://graph.facebook.com/{META_GRAPH_VERSION}/{phone_id}/media",
                        headers={"Authorization": f"Bearer {token}"},
                        data={"messaging_product": "whatsapp"},
                        files={"file": ("resposta.mp3", audio_bytes, mime_type)},
                    )
                    if not up_res.is_success:
                        return {"sent": False, "provider": "cloud_api", "detail": up_res.text[:300]}
                    media_id = up_res.json().get("id")
                    if not media_id:
                        return {"sent": False, "provider": "cloud_api", "detail": "Falha ao obter media_id."}
                    msg_res = await client.post(
                        f"https://graph.facebook.com/{META_GRAPH_VERSION}/{phone_id}/messages",
                        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                        json={
                            "messaging_product": "whatsapp",
                            "to": clean_phone,
                            "type": "audio",
                            "audio": {"id": media_id},
                        },
                    )
                    return {
                        "sent": msg_res.is_success,
                        "provider": "cloud_api",
                        "status_code": msg_res.status_code,
                        "detail": "" if msg_res.is_success else msg_res.text[:300],
                    }
            except Exception as err:
                return {"sent": False, "provider": "cloud_api", "detail": str(err)}

        return {"sent": False, "provider": provider, "detail": f"Provedor desconhecido: {provider}"}

    async def get_connection_status(self, company, instance_override: str = "") -> dict[str, Any]:
        provider = (company.whatsapp_provider or "simulator").strip().lower()

        if provider == "simulator":
            return {
                "provider": "simulator",
                "connected": True,
                "state": "simulator_ready",
                "message": "Modo Simulador ativo — pronto para testar texto, áudio e criação automática de pedidos!",
            }

        if provider == "cloud_api":
            configured = bool((company.whatsapp_phone_number_id or "").strip() and (company.whatsapp_access_token or "").strip())
            return {
                "provider": "cloud_api",
                "connected": configured,
                "state": "configured" if configured else "missing_credentials",
                "message": (
                    "Meta Cloud API configurada e pronta para receber webhooks oficiais."
                    if configured
                    else "Preencha Phone Number ID e Access Token da Meta Cloud API."
                ),
            }

        if provider == "evolution":
            base_url, api_key, instance = self._evolution_config(company, instance_override=instance_override)
            if not base_url or not api_key or not instance:
                return {
                    "provider": "evolution",
                    "connected": False,
                    "state": "missing_credentials",
                    "message": "Preencha URL, API Key e Nome da Instância da Evolution API.",
                }
            url = f"{base_url}/instance/connectionState/{instance}"
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    res = await client.get(url, headers={"apikey": api_key})
                    if res.is_success:
                        data = res.json()
                        state = (
                            data.get("instance", {}).get("state")
                            or data.get("state")
                            or "unknown"
                        )
                        is_open = str(state).lower() == "open"
                        return {
                            "provider": "evolution",
                            "connected": is_open,
                            "state": state,
                            "message": (
                                f"WhatsApp conectado na instância '{instance}'!"
                                if is_open
                                else f"Instância '{instance}' aguardando leitura do QR Code ({state})."
                            ),
                        }
                    return {
                        "provider": "evolution",
                        "connected": False,
                        "state": "not_created",
                        "message": f"Instância '{instance}' ainda não criada ou offline (HTTP {res.status_code}).",
                    }
            except Exception as err:
                return {
                    "provider": "evolution",
                    "connected": False,
                    "state": "unreachable",
                    "message": f"Não foi possível conectar na Evolution API: {err}",
                }

        return {"provider": provider, "connected": False, "state": "unknown", "message": "Provedor inválido."}

    async def connect_evolution_qr(self, company, webhook_url: str = "", instance_override: str = "") -> dict[str, Any]:
        """Cria (se necessário) a instância na Evolution API e retorna o QR Code em base64."""
        base_url, api_key, instance = self._evolution_config(company, instance_override=instance_override)
        if not base_url or not api_key or not instance:
            return {
                "ok": False,
                "message": "Preencha URL, API Key e Nome da Instância da Evolution API e salve antes de gerar o QR Code.",
            }

        headers = {"apikey": api_key, "Content-Type": "application/json"}
        qr_base64 = ""
        pairing_code = ""

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                create_payload: dict[str, Any] = {
                    "instanceName": instance,
                    "qrcode": True,
                    "integration": "WHATSAPP-BAILEYS",
                }
                if webhook_url:
                    create_payload["webhook"] = {
                        "url": webhook_url,
                        "byEvents": False,
                        "base64": True,
                        "events": ["MESSAGES_UPSERT", "CALL"],
                    }

                create_res = await client.post(
                    f"{base_url}/instance/create",
                    headers=headers,
                    json=create_payload,
                )
                if create_res.is_success:
                    body = create_res.json()
                    qr_base64 = body.get("qrcode", {}).get("base64", "") or body.get("base64", "")
                    pairing_code = body.get("qrcode", {}).get("pairingCode", "") or ""

                if not qr_base64:
                    connect_res = await client.get(
                        f"{base_url}/instance/connect/{instance}",
                        headers=headers,
                    )
                    if connect_res.is_success:
                        body = connect_res.json()
                        qr_base64 = body.get("base64", "") or body.get("qrcode", {}).get("base64", "")
                        pairing_code = body.get("pairingCode", "") or pairing_code

                if qr_base64 and not qr_base64.startswith("data:image"):
                    qr_base64 = f"data:image/png;base64,{qr_base64}"

                if qr_base64 or pairing_code:
                    return {
                        "ok": True,
                        "instance": instance,
                        "qrcode_base64": qr_base64,
                        "pairing_code": pairing_code,
                        "message": "Escaneie o QR Code no WhatsApp da loja (Aparelhos Conectados).",
                    }

                return {
                    "ok": False,
                    "instance": instance,
                    "message": "A Evolution API não retornou QR Code (a instância já pode estar conectada).",
                }
        except Exception as err:
            return {"ok": False, "message": f"Erro ao falar com a Evolution API: {err}"}

    async def download_evolution_audio(self, company, data_block: dict[str, Any], instance_override: str = "") -> Tuple[Optional[bytes], str]:
        """Obtém os bytes do áudio recebido na Evolution API (inline base64 ou via endpoint)."""
        message_obj = data_block.get("message") or {}
        audio_msg = message_obj.get("audioMessage") or {}
        mime_type = (audio_msg.get("mimetype") or "audio/ogg").split(";")[0].strip()

        inline_b64 = message_obj.get("base64") or data_block.get("base64")
        if inline_b64:
            try:
                raw_b64 = inline_b64.split(",")[-1]
                return base64.b64decode(raw_b64), mime_type
            except Exception:
                pass

        base_url, api_key, instance = self._evolution_config(company, instance_override=instance_override)
        key = data_block.get("key")
        if not base_url or not api_key or not instance or not key:
            return None, mime_type

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await client.post(
                    f"{base_url}/chat/getBase64FromMediaMessage/{instance}",
                    headers={"apikey": api_key, "Content-Type": "application/json"},
                    json={"message": {"key": key}},
                )
                if res.is_success:
                    b64 = res.json().get("base64", "")
                    if b64:
                        return base64.b64decode(b64.split(",")[-1]), mime_type
        except Exception as err:
            print(f"[Aviso] Falha ao baixar áudio Evolution: {err}")
        return None, mime_type

    async def download_evolution_image(self, company, data_block: dict[str, Any], instance_override: str = "") -> Tuple[Optional[bytes], str]:
        """Obtém os bytes da imagem (ex: pedido médico/guia) recebida na Evolution API."""
        message_obj = data_block.get("message") or {}
        img_msg = message_obj.get("imageMessage") or {}
        mime_type = (img_msg.get("mimetype") or "image/jpeg").split(";")[0].strip()

        inline_b64 = message_obj.get("base64") or data_block.get("base64")
        if inline_b64:
            try:
                raw_b64 = inline_b64.split(",")[-1]
                return base64.b64decode(raw_b64), mime_type
            except Exception:
                pass

        base_url, api_key, instance = self._evolution_config(company, instance_override=instance_override)
        key = data_block.get("key")
        if not base_url or not api_key or not instance or not key:
            return None, mime_type

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await client.post(
                    f"{base_url}/chat/getBase64FromMediaMessage/{instance}",
                    headers={"apikey": api_key, "Content-Type": "application/json"},
                    json={"message": {"key": key}},
                )
                if res.is_success:
                    b64 = res.json().get("base64", "")
                    if b64:
                        return base64.b64decode(b64.split(",")[-1]), mime_type
        except Exception as err:
            print(f"[Aviso] Falha ao baixar imagem Evolution: {err}")
        return None, mime_type

    async def download_cloud_audio(self, company, media_id: str, default_mime: str = "audio/ogg") -> Tuple[Optional[bytes], str]:
        """Baixa áudio da Meta Cloud API usando media_id."""
        token = (company.whatsapp_access_token or "").strip()
        if not token or not media_id:
            return None, default_mime
        headers = {"Authorization": f"Bearer {token}"}
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                meta_res = await client.get(
                    f"https://graph.facebook.com/{META_GRAPH_VERSION}/{media_id}",
                    headers=headers,
                )
                if not meta_res.is_success:
                    return None, default_mime
                meta_json = meta_res.json()
                media_url = meta_json.get("url")
                mime_type = (meta_json.get("mime_type") or default_mime).split(";")[0].strip()
                if not media_url:
                    return None, mime_type
                bin_res = await client.get(media_url, headers=headers)
                if bin_res.is_success:
                    return bin_res.content, mime_type
        except Exception as err:
            print(f"[Aviso] Falha ao baixar áudio Cloud API: {err}")
        return None, default_mime


whatsapp_service = WhatsAppService()
