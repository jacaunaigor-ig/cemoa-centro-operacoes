import { redirect } from "next/navigation";

/** A aba Sala foi retirada da plataforma. A sala de situação agora vive em cada mapa (Alertas e Hidrologia). */
export default function SalaPage() {
  redirect("/");
}
