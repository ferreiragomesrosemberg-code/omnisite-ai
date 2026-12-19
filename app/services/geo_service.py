from typing import Any, Optional
import httpx


def build_google_maps_link(lat: float, lng: float) -> str:
    return f"https://www.google.com/maps?q={lat:.6f},{lng:.6f}"


async def reverse_geocode(lat: float, lng: float) -> dict[str, Any]:
    """
    Converte latitude/longitude em rua e bairro aproximados via OpenStreetMap Nominatim (gratuito).
    Sempre retorna o link do Google Maps mesmo se a API externa falhar ou der timeout.
    """
    maps_url = build_google_maps_link(lat, lng)
    base_result = {
        "lat": lat,
        "lng": lng,
        "road": "",
        "house_number": "",
        "neighborhood": "",
        "city": "",
        "formatted": "",
        "maps_url": maps_url,
    }

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            res = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={
                    "format": "jsonv2",
                    "lat": f"{lat:.6f}",
                    "lon": f"{lng:.6f}",
                    "addressdetails": 1,
                    "accept-language": "pt-BR",
                },
                headers={"User-Agent": "OmniSiteAI-Delivery/1.0"},
            )
            if res.status_code != 200:
                return base_result
            data = res.json()
            addr = data.get("address") or {}
            road = (
                addr.get("road")
                or addr.get("pedestrian")
                or addr.get("residential")
                or addr.get("footway")
                or ""
            ).strip()
            house_number = str(addr.get("house_number") or "").strip()
            neighborhood = (
                addr.get("suburb")
                or addr.get("neighbourhood")
                or addr.get("quarter")
                or addr.get("city_district")
                or ""
            ).strip()
            city = (
                addr.get("city")
                or addr.get("town")
                or addr.get("village")
                or addr.get("municipality")
                or ""
            ).strip()

            parts = []
            if road:
                parts.append(f"{road}, {house_number}" if house_number else road)
            if neighborhood:
                parts.append(neighborhood)
            if city and not parts:
                parts.append(city)

            formatted = " - ".join(parts)
            return {
                "lat": lat,
                "lng": lng,
                "road": road,
                "house_number": house_number,
                "neighborhood": neighborhood,
                "city": city,
                "formatted": formatted,
                "maps_url": maps_url,
            }
    except Exception:
        return base_result


def format_location_message(
    geo: dict[str, Any],
    label_name: Optional[str] = None,
    label_address: Optional[str] = None,
) -> str:
    """Monta texto limpo e informativo da localização GPS para o histórico e para a IA."""
    maps_url = geo.get("maps_url") or ""
    parts = []
    if label_name and label_name.strip():
        parts.append(label_name.strip())
    if label_address and label_address.strip():
        parts.append(label_address.strip())
    elif geo.get("formatted"):
        parts.append(geo["formatted"])

    addr_summary = " — ".join(parts) if parts else f"Coordenadas {geo.get('lat')}, {geo.get('lng')}"
    return f"📍 [Localização GPS enviada pelo cliente]: {addr_summary} | Mapa: {maps_url}"
