// Função do servidor (Supabase Edge Function "caminho-conta"), publicada pelo Supabase.
// Fica aqui só como cópia do código: o site não usa este arquivo.
//   acao "status": diz se o e-mail já tem conta, tem convite ou é novo.
//   acao "criar":  confere o código do convite e cria a conta (e-mail + senha).
// O cadastro público do Supabase continua desligado: conta nova só nasce com convite válido.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGENS = ["https://dbtz.com.br", "https://www.dbtz.com.br", "http://localhost:8093"];

function chaveSecreta(): string {
  try {
    const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (k) return k;
  } catch (_) { /* usa a chave antiga */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const admin = createClient(Deno.env.get("SUPABASE_URL")!, chaveSecreta(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  const origem = req.headers.get("origin") ?? "";
  const cors = {
    "Access-Control-Allow-Origin": ORIGENS.includes(origem) ? origem : ORIGENS[0],
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const resp = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return resp({ erro: "Método inválido." }, 405);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch (_) { return resp({ erro: "Pedido inválido." }, 400); }
  const email = String(b.email ?? "").trim().toLowerCase();
  if (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resp({ erro: "E-mail inválido." }, 400);

  if (b.acao === "status") {
    const { data, error } = await admin.rpc("conta_status", { p_email: email });
    if (error) return resp({ erro: "Não foi possível consultar agora." }, 500);
    return resp({ status: data });
  }

  if (b.acao === "criar") {
    const senha = String(b.senha ?? "");
    if (senha.length < 8 || senha.length > 72) return resp({ erro: "A senha precisa ter de 8 a 72 caracteres." }, 400);
    const { data: erro, error } = await admin.rpc("convite_conferir", { p_email: email, p_codigo: String(b.codigo ?? "") });
    if (error) return resp({ erro: "Não foi possível conferir o convite agora." }, 500);
    if (erro) return resp({ erro }, 400);
    const { error: e2 } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
    if (e2) {
      const jaTem = /already|registered|exists/i.test(e2.message);
      return resp({ erro: jaTem ? "Esse e-mail já tem conta. Volte e entre com a senha." : "Não foi possível criar a conta." }, 400);
    }
    return resp({ ok: true });
  }

  return resp({ erro: "Ação inválida." }, 400);
});
