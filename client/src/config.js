export const GAIA_API_URL =
  "https://gaia-production-31cc76bd.up.railway.app/api/chat";

// O modo de demonstração mantém a grade local fictícia apenas em desenvolvimento.
export const GAIA_DEMO_MODE = false;

// ── Supabase Auth ───────────────────────────────────────────────────
// Preencha com a URL e a chave pública (publishable ou anon) do projeto.
// Com os campos vazios, o app usa o login local. O RLS protege os dados
// no Supabase. Use chaves secretas ou service_role apenas no servidor.
export const GAIA_SUPABASE = {
  url: "",
  anonKey: "",
};
