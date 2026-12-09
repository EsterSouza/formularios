import { EntrarComSenha } from "@/components/painel/EntrarComSenha";
import { authProvider } from "@/lib/auth/provider";
import { safeNextPath } from "@/lib/auth/proximo";
import "../painel.css";

// O provedor do login sai da env na hora do pedido, não do build.
export const dynamic = "force-dynamic";

const ERROS: Record<string, string> = {
  "sem-acesso": "Esta conta não tem acesso ao painel.",
  cancelado: "O login foi cancelado. Tente de novo.",
  expirado: "O login demorou demais. Tente de novo.",
  falhou: "Não foi possível entrar. Tente de novo.",
};

/**
 * Entrada do painel com a conta do PastaVISA. Com o Supabase Auth (padrão), e-mail e senha aqui
 * mesmo; com `AUTH_PROVIDER=keycloak`, o botão leva ao login central e volta pelo callback.
 */
export default function Entrar({ searchParams }: { searchParams: { next?: string | string[]; erro?: string | string[] } }) {
  const um = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const erro = ERROS[um(searchParams.erro) ?? ""];
  return (
    <div className="painel">
      <div className="entrar">
        <section className="caixa">
          <div className="lado">
            <h1>FichaVISA</h1>
            <p>Formulários das clientes, num lugar só.</p>
          </div>
          {authProvider() === "keycloak" ? (
            <form method="get" action="/api/auth/login">
              <div>
                <h2>Entre no painel</h2>
                <p className="mudo">Use a sua conta da TreinaVISA, a mesma do PastaVISA.</p>
              </div>
              <input type="hidden" name="next" value={safeNextPath(um(searchParams.next))} />
              {erro && (
                <p role="alert" className="aviso erro">
                  {erro}
                </p>
              )}
              <button type="submit" className="botao">
                Entrar
              </button>
              {um(searchParams.erro) === "sem-acesso" && (
                <p className="mudo">
                  <a href="/api/auth/logout">Sair e entrar com outra conta</a>
                </p>
              )}
            </form>
          ) : (
            <EntrarComSenha />
          )}
        </section>
      </div>
    </div>
  );
}
