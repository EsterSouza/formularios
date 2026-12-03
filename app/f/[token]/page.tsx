import { Formulario } from "@/components/Formulario";
import { abrirConvite, visao } from "@/lib/acesso";
import "../../formulario.css";

export const dynamic = "force-dynamic";

export default async function Pagina({ params }: { params: { token: string } }) {
  const aberto = await abrirConvite(params.token);
  if (!aberto) {
    return (
      <div className="fp">
        <main className="shell center">
          <h2>Este link não abre mais</h2>
          <p className="help" style={{ marginTop: 12 }}>Este link venceu ou foi trocado. Fale conosco para receber outro.</p>
        </main>
      </div>
    );
  }
  return <Formulario token={params.token} inicial={visao(aberto)} />;
}
