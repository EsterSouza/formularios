import { redirect } from "next/navigation";

// A cliente entra pelo link do convite (/formulario/...). A raiz é da Ester: vai para o painel,
// que pede login quando precisa.
export default function Inicio() {
  redirect("/formularios");
}
