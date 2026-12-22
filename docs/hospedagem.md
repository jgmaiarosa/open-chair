# Como colocar o site no ar

Hospedagem é o computador que deixa o site ligado na internet. Este guia usa o [Render](https://render.com/docs/web-services), que tem plano grátis. Passos conferidos na documentação em 22/12/2026; o site ainda não foi publicado lá.

1. Crie uma conta no Render.
2. Clique em **New** e depois em **Web Service**.
3. Em **Git Provider**, conecte o GitHub e escolha `open-chair`.
4. Preencha:
   - **Branch:** `main`
   - **Language:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
5. Escolha o plano **Free**.
6. Em **Advanced**, crie estas variáveis (configurações lidas pelo servidor):

   | Nome | Valor | Para que serve |
   |---|---|---|
   | `HOST` | `0.0.0.0` | Aceita visitas de fora |
   | `COOKIE_SECURE` | `1` | Só envia o cookie por conexão segura (https) |
   | `NODE_VERSION` | `26.15.1` | Usa a versão testada do Node |

7. Clique em **Deploy web service** e espere terminar.
8. Abra o endereço e preencha uma vaga para conferir.

## Bom saber

- No plano grátis, o site dorme após 15 minutos sem visitas e leva cerca de um minuto para acordar.
- Os dados somem quando ele reinicia. Aqui tudo bem: são inventados e já vencem em duas horas.
- Não crie `GEMINI_API_KEY` no site público. Sem ela, as regras fixas cuidam da triagem. O uso grátis do Gemini não cobre visitantes da Europa.
- Deixe `TRUST_PROXY` de fora. Com isso, o limite de 30 demonstrações novas por hora pode valer para todos os visitantes juntos. Para um portfólio, costuma bastar; quem passar disso vê um aviso para tentar mais tarde.
