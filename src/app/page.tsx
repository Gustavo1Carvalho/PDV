import { redirect } from "next/navigation";

// A página inicial leva direto para "Entrar" (o redirecionamento principal está
// no next.config.ts; este é só a garantia). A página de vendas vem depois.
export default function Home() {
  redirect("/entrar");
}
