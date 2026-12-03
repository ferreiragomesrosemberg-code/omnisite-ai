export const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";

export function getAuthHeaders() {
  const token = localStorage.getItem("omnisite_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchCompanies() {
  const res = await fetch(`${API_BASE_URL}/companies/`);
  if (!res.ok) throw new Error("Erro ao listar empresas.");
  return res.json();
}

export async function fetchCompanyBySlug(slug) {
  const res = await fetch(`${API_BASE_URL}/companies/${slug}`);
  if (!res.ok) throw new Error("Empresa não encontrada.");
  return res.json();
}

export async function sendChatMessage(slug, message, history = [], cartSummary = "") {
  const res = await fetch(`${API_BASE_URL}/companies/${slug}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history, cart_summary: cartSummary }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || "Erro ao falar com a IA.");
  }
  return res.json();
}
