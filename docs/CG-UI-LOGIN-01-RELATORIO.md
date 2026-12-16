# CG-UI-LOGIN-01 — Reprodução do login aprovado

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Projeto:** CDS Gráfica  
**Status:** Implementação concluída; aguardando comparação visual final  
**Escopo:** Somente tela de login

## 1. Resultado

A tela de login foi reconstruída seguindo a composição da imagem aprovada:

- painel institucional à esquerda;
- painel lavanda de autenticação à direita;
- divisão diagonal com acabamento dourado;
- cartão branco centralizado;
- marca CDS Gráfica no topo do cartão;
- campos E-mail e Senha;
- botão Entrar em roxo;
- controle de visibilidade da senha;
- ondas decorativas na base do cartão.

O painel institucional usa a imagem aprovada pelo Product Owner como fundo recortado. O arquivo original foi preservado em `public/login-cds-referencia.png` e o painel institucional foi recortado em `public/login-cds-institucional.png`.

## 2. Arquivos alterados

- `src/app/login/page.tsx`
- `src/app/login/login-form.tsx`
- `src/app/login/login.css`
- `public/login-cds-referencia.png`
- `public/login-cds-institucional.png`
- `tests/ui-login-design.test.mjs`
- `package.json`

Nenhum arquivo de backend, banco, autenticação ou permissões foi alterado.

## 3. Autenticação

A funcionalidade continua usando `entrarAction` existente em `src/app/login/actions.ts`.

Os campos continuam:

- `email`;
- `senha`.

O formulário mantém:

- validação HTML;
- ação server atual;
- mensagens de erro existentes;
- redirecionamento após autenticação;
- sessão existente;
- auditoria de login.

Não foram adicionadas credenciais no código da tela.
Não foram mantidos valores demonstrativos nos campos.
A mensagem de demonstração com usuário e senha não é mais exibida no login.

## 4. Responsividade

- Desktop: divisão lado a lado e cartão centralizado.
- Larguras intermediárias: painel institucional reduzido e autenticação adaptada.
- Tablet/celular: painel institucional ocultado e cartão sobre fundo institucional lavanda/azul.
- O cartão mantém largura máxima, campos completos e identidade visual.

## 5. Testes

Comandos executados:

- `pnpm exec tsc --noEmit`
- `pnpm exec eslint src/app/login/page.tsx src/app/login/login-form.tsx src/app/login/actions.ts`
- `pnpm test:ui-login`

Os dois primeiros verificadores passaram.

O teste estático de login confirma:

- uso da server action existente;
- campos E-mail e Senha;
- controle de mostrar/ocultar senha;
- ausência de credenciais demonstrativas;
- presença da imagem institucional;
- presença da divisão responsiva e das ondas.

## 6. Verificação visual

Foi aberta a rota `/login` em execução local.

Resultado observado:

- painel institucional exibido à esquerda;
- painel lavanda exibido à direita;
- cartão branco centralizado;
- marca CDS Gráfica no cabeçalho do cartão;
- título e subtítulo correspondentes;
- campos E-mail e Senha;
- botão Entrar roxo;
- controle de visibilidade da senha.

A comparação final lado a lado deve ser feita pelo Tech Lead na largura aprovada de desktop.

## 7. Limites

Não foram alterados:

- banco de dados;
- migrations;
- permissões;
- perfis;
- backend de autenticação;
- cadastro de usuários;
- sessões;
- outras telas.
