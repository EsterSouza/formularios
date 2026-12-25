/**
 * Aviso de tratamento de dados (LGPD), pedido pela Ester em 07/12/2026. Aparece na tela de começo
 * e na primeira etapa de cada formulário. A política completa é a do InspecVISA, que já diz quem
 * responde pelos dados, com quem são compartilhados e quais são os direitos.
 */
export const POLITICA_PRIVACIDADE = "https://inspecvisa.consultorasanitaria.com.br/privacidade";
export const EMAIL_PRIVACIDADE = "suporte@consultorasanitaria.com.br";

const USO = {
  diagnostico:
    "O TreinaVISA (HUB TreinaVISA Serviços) usa estas respostas para fazer o diagnóstico, preparar o contrato e prestar o serviço que você comprou. O CPF ou o RG do representante legal entra só no contrato.",
  parceira:
    "O TreinaVISA (HUB TreinaVISA Serviços) recebe estas respostas e passa para a consultora farmacêutica parceira, que analisa o caso e prepara a proposta.",
  interesse:
    "O TreinaVISA (HUB TreinaVISA Serviços) usa estas respostas para avaliar a situação do seu serviço e falar com você sobre o resultado.",
  pasta:
    "O TreinaVISA (HUB TreinaVISA Serviços) usa estas respostas, fotos e documentos para montar a sua pasta sanitária. Os nomes e registros da equipe entram só nos documentos da pasta. O CPF de quem comprou serve para conferir a compra e enviar a pasta impressa.",
};

export function SeusDados({ tipo }: { tipo: keyof typeof USO }) {
  return (
    <aside className="note i seus-dados" aria-label="Seus dados">
      <b>Seus dados</b>
      <p>{USO[tipo]}</p>
      <p>
        {tipo === "parceira"
          ? "Não vendemos seus dados. Além da parceira, só os entregamos por ordem judicial ou pedido legal de autoridade."
          : "Não vendemos nem repassamos seus dados. Eles só saem daqui por ordem judicial ou pedido legal de autoridade."}
      </p>
      <p>
        Para ver, corrigir ou apagar seus dados, escreva para <a href={`mailto:${EMAIL_PRIVACIDADE}`}>{EMAIL_PRIVACIDADE}</a>.{" "}
        <a href={POLITICA_PRIVACIDADE} target="_blank" rel="noopener noreferrer">Leia a política de privacidade</a>.
      </p>
    </aside>
  );
}
