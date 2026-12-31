import { useState, useEffect } from "react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { useDialog } from "../ui/DialogProvider";

export default function UsersTab({ companies }) {
  const dialog = useDialog();
  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState({ email: "", password: "", role: "owner", company_id: "" });
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  async function loadUsers() {
    const res = await fetch(`${API_BASE_URL}/users/`, { headers: getAuthHeaders() });
    if (res.ok) setUsers(await res.json());
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreateUser(e) {
    e.preventDefault();
    setFeedback({ type: "", text: "" });

    const payload = {
      email: newUser.email.trim(),
      password: newUser.password,
      role: newUser.role,
      company_id: newUser.company_id ? parseInt(newUser.company_id) : null,
    };

    const res = await fetch(`${API_BASE_URL}/users/`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      setFeedback({ type: "error", text: data.detail });
      return;
    }

    setFeedback({ type: "ok", text: `✅ Usuário ${data.email} criado!` });
    setNewUser({ email: "", password: "", role: "owner", company_id: "" });
    loadUsers();
  }

  async function handleUpdateUser(id, body) {
    await fetch(`${API_BASE_URL}/users/${id}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify(body),
    });
    loadUsers();
  }

  async function handleDeleteUser(id) {
    const confirmed = await dialog.confirm({
      title: "Excluir usuário?",
      message: "Tem certeza que deseja excluir este usuário do painel?",
      detail: "O acesso ao painel será removido imediatamente.",
      confirmText: "Excluir usuário",
      tone: "danger",
    });
    if (!confirmed) return;
    const res = await fetch(`${API_BASE_URL}/users/${id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      dialog.toast({ title: "Não foi possível excluir", message: d.detail || "Erro ao excluir usuário.", tone: "error" });
      return;
    }
    loadUsers();
    dialog.toast({ title: "Usuário excluído", message: "Acesso removido com sucesso.", tone: "success" });
  }

  return (
    <div className="space-y-8">
      <form onSubmit={handleCreateUser} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 md:p-8 space-y-4">
        <h2 className="text-xl font-extrabold text-slate-900">Criar Novo Usuário</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <input
            type="email"
            required
            placeholder="E-mail do cliente"
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
          />
          <input
            type="password"
            required
            placeholder="Senha inicial"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
          >
            <option value="owner">Dono de Empresa (owner)</option>
            <option value="admin">Super Admin (admin)</option>
          </select>
          <select
            value={newUser.company_id}
            onChange={(e) => setNewUser({ ...newUser, company_id: e.target.value })}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
          >
            <option value="">Sem empresa (Admin)</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (ID {c.id})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-between">
          {feedback.text && (
            <span className={`text-sm font-semibold ${feedback.type === "ok" ? "text-emerald-600" : "text-rose-600"}`}>
              {feedback.text}
            </span>
          )}
          <button
            type="submit"
            className="ml-auto bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl text-sm shadow transition"
          >
            Cadastrar Usuário
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-4">Usuários Cadastrados</h3>
        <div className="divide-y divide-slate-200">
          {users.map((u) => (
            <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-slate-900">
                  {u.email}{" "}
                  <span className="text-xs font-normal px-2 py-0.5 rounded bg-slate-100">{u.role}</span>
                </p>
                <p className="text-xs text-slate-500">
                  Status: {u.is_active ? "Ativo" : "Inativo"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {u.role !== "admin" && (
                  <select
                    value={u.company_id || ""}
                    onChange={(e) =>
                      handleUpdateUser(u.id, {
                        company_id: e.target.value ? parseInt(e.target.value) : null,
                      })
                    }
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
                    title="Vincular empresa"
                  >
                    <option value="">Sem empresa</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => handleUpdateUser(u.id, { is_active: !u.is_active })}
                  className="text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold"
                >
                  {u.is_active ? "Desativar" : "Ativar"}
                </button>
                <button
                  onClick={() => handleDeleteUser(u.id)}
                  className="text-xs px-3 py-1.5 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 font-semibold"
                >
                  Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
