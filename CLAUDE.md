@AGENTS.md

# Balcão PDV — regras do projeto

Responda sempre em português (pt-BR), em linguagem simples.

## Hospedagem (decisão do dono, 2026-12-09)
- Ficamos no **Netlify grátis + Supabase grátis até haver 3 clientes pagando**.
  Só depois disso migramos para a **Hostinger**.
- Netlify grátis = 300 créditos/mês; cada publicação em produção custa 15.
  Se os créditos acabarem, o site **pausa até o mês virar**.

## Publicação (Netlify)
- O ramo `producao` é o único que publica para os clientes; `git push` (master → main) não publica nada.
- **No máximo 1 publicação por dia, à noite** (fora do horário das lojas):
  `git push origin master:producao`
- Junte as correções do dia e publique uma vez só. **Não publique a cada ajuste pequeno.**
- Publicação só com autorização do dono, conferindo antes que nenhum segredo vai junto.

## Bancos de dados
- Produção: projeto `mmqebadodeazlecvtufg` (us-east-2), lido do `.env.local`.
- Testes: projeto PDV-TESTE, lido do `.env.teste.local`.
- Testes automáticos, seeds e scripts de demonstração **nunca** rodam na produção
  (trava em `src/lib/banco-protegido.mjs`). Produção só quando o dono pedir:
  `npm run dev:producao`, `npm run db:push:producao`, `npm run demo:hoje:producao`.
- `.env.local` e `.env.teste.local` nunca vão para o git; nunca mostre valores de chaves.

## Comandos
- `npm run dev` (projeto de testes) · `npm test` (Vitest, banco local PGlite) · `npx playwright test` (projeto de testes)
- `npm run db:push` (migrações nos testes) · `npm run db:types`
