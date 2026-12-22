# Diário

## Estado em 22/12/2026
- Open Chair roda no computador: agenda, caixa de entrada, lista de espera e banco SQLite.
- Objetivo mudou: é uma demonstração para o GitHub, não um serviço à venda. Contato e e-mail saíram.
- Testes automáticos passam; fluxos e medidas conferidos no navegador, de 375 a 1440 px.
- IA real (Gemini) testada em 22/12/2026: 24 de 24 mensagens certas, 6 de 6 urgências. Amostra pequena. O limite grátis é por minuto. Visual conferido com screenshots, liberados pelo João para este ajuste.
- No GitHub como repositório privado (jgmaiarosa/open-chair), com o e-mail privado do GitHub nos commits.

## Decisões
- Visual: a agenda é uma arcada, cada consulta é um dente e o cancelamento é o dente que falta.
- Toda consulta dura uma hora (regra do João). Não há sobra de tempo.
- Um único botão de próximo passo guia quem chega; o resto da tela é opcional.
- HTML, CSS, JavaScript e Node puros, para o João conseguir explicar tudo.
- Banco SQLite do próprio Node; cada visitante tem uma cópia separada, que vence em 2 horas.
- Em dúvida, a triagem diz "Not sure" e uma pessoa decide. Urgência nunca recebe resposta pronta.
- Oferta: fluxo inspirado no Waitlist do NexHealth e na lista ASAP do Open Dental (só o funcionamento; código, texto e visual são nossos). O primeiro sim leva; quem é agendado sai das outras ofertas.
- Na demonstração, o visitante responde pelos pacientes. Numa versão real, cada paciente precisaria de um link próprio e secreto.
- IA: Gemini (uso gratuito), chamado direto pelo Node, sem dependências. Trocado da Anthropic a pedido do João em 22/12/2026.
- No uso gratuito, o Google pode ler e usar as mensagens. Site público para Europa exige plano pago; uso em clínica real é vetado pelos termos.
- Só dados fictícios.

## Medição da triagem por regras
- 24 mensagens inéditas: 5 certas, 19 deixadas para uma pessoa (5 eram urgentes), 0 erradas.
- 30 mensagens usadas no ajuste: 26 certas, 4 deixadas, 0 erradas. Não usar esse número como prova.

## Erros a não repetir
- Ajustar regras olhando a prova: deu 30/30 nela e 8/24 em mensagens novas.
- `lista.map(funcao)` também passa a posição do item. Prefira `lista.map((item) => funcao(item))`.
- Entregar visual sem avisar que ele não foi visto.

## Próximo passo
- João testa o site com a IA ligada e aprova o visual.
- João explica o caminho de um cancelamento: `app.js` -> `server/app.js` -> `clinic.js`.
- Conferir a página no GitHub, auditoria (opcional) e só então abrir para o público, com autorização.
