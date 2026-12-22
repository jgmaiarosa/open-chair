# Portfólio + demonstração para clínicas odontológicas

Data: 22/12/2026 | Situação: **MVP construído no computador, não publicado**

> **Atualização:** o objetivo mudou. O projeto agora é o **Open Chair**, uma demonstração para o GitHub, sem venda de serviços, contato ou e-mail. Ganhou agenda, banco de dados e novo visual. O README e o DIARIO descrevem a versão atual; o texto abaixo registra o plano original.

Decidido por você: começar por dentistas; site em inglês; projeto completo até o MVP (primeira versão que funciona); entender o código. O restante é proposta minha e pode ser mudado.

## 1. Objetivo

Conseguir os primeiros trabalhos freelance pagos em sites e automações com IA. Como ainda não há clientes para mostrar, o site traz uma demonstração que o dono da clínica pode testar.

**Dá certo se:** um visitante entende a oferta, testa a demonstração sem ajuda e consegue entrar em contato; e você consegue explicar cada parte do código.

**Dá errado se:** parecer mais um site genérico de IA, fingir clientes ou resultados, gerar custo sem controle ou tiver código que você não entende.

## 2. O que a pesquisa mostrou

- **Dor mais bem comprovada:** faltas e cancelamentos em cima da hora apareceram como a principal barreira para encher a agenda em pesquisas do instituto da associação americana de dentistas (ADA). [Becker's](https://www.beckersdental.com/dentists/patient-no-shows-cancellations-still-biggest-hurdle-for-dental-practice-schedules/)
- **Equipe:** no fim de 2024, cerca de 3 em cada 5 dentistas se preocupavam em contratar e manter funcionários. [ADA News](https://adanews.ada.org/new-dentist/2025/march/staffing-shortages-top-expected-challenges-this-year)
- **Concorrência forte:** já existem recepcionistas de IA para dentistas. Um exemplo anuncia planos de US$ 299 e US$ 899 por mês. [Capterra](https://www.capterra.com/p/10033229/DentalAI-Assist/)
- **Dados de saúde:** nos EUA, a clínica precisa de contrato específico (BAA) com fornecedores que lidam com dados de pacientes em nome dela, e o fornecedor também responde por certas regras da lei HIPAA. [HHS](https://www.hhs.gov/hipaa/for-professionals/faq/does-hipaa-require-a-covered-entity-to-enter-into-a-business-associate-agreement.html)

**Conclusão:** não competir como "recepcionista de IA". Oferecer serviço sob medida para clínicas pequenas, começando por trabalhos que não tocam em dados de pacientes: site, página de serviços e organização de processos internos. Automação com dados reais só depois de orientação jurídica e contratos adequados. No Brasil, a LGPD também trata dado de saúde como sensível.

Ainda não foi comprovado que dentistas comprariam de você. Isso só se descobre conversando com eles.

## 3. Público e requisitos

**Quem usa:** dono ou gerente de clínica pequena (visitante) e você (recebe contatos).

### O que o sistema faz

| Nº | Requisito |
|---|---|
| RF1 | Apresentar, em inglês, oferta, serviços, demonstração, estudo de caso, sobre e contato |
| RF2 | Mostrar uma caixa de entrada com mensagens fictícias de pacientes |
| RF3 | Classificar a mensagem por assunto e prioridade e sugerir uma resposta |
| RF4 | Permitir editar, aprovar ou descartar a resposta; nada é enviado de verdade |
| RF5 | Quando houver cancelamento, mostrar o horário vago e sugerir pessoas de uma lista de espera fictícia |
| RF6 | Permitir testar uma mensagem própria de até 500 caracteres, com aviso para não usar dados reais |
| RF7 | Enviar o formulário de contato para o seu e-mail |

### Como ele deve se comportar

- Funcionar bem no celular, por teclado e com leitor de tela.
- Identificar a clínica como fictícia em todos os lugares onde aparece.
- Se a IA falhar ou o limite acabar, mostrar resultados prontos e avisar que são exemplos gravados.
- Não guardar as mensagens digitadas na demonstração.

## 4. Casos de uso principais

**Testar a demonstração**
1. O visitante escolhe uma mensagem, como "I need to cancel tomorrow at 10".
2. O sistema mostra assunto, prioridade e resposta sugerida.
3. Por ser cancelamento, mostra o horário livre e candidatos da lista de espera.
4. O visitante edita e aprova. A tela informa que nada foi enviado.

**Mensagem com possível urgência** (dor forte, inchaço, sangramento, dificuldade para respirar): a IA não dá orientação clínica. O sistema marca prioridade máxima e manda chamar uma pessoa da equipe. Uma regra fixa também verifica esses termos, sem depender só da IA.

**Entrar em contato:** o visitante informa nome, e-mail e mensagem; o servidor valida e envia; a tela confirma ou explica o erro sem apagar o texto.

## 5. Tela da demonstração

```text
+------------------------------------------------------------+
| Bright Smile Demo Clinic        FICTIONAL DATA             |
+----------------------+-------------------------------------+
| Inbox                | Cancellation          Priority: High|
| > Cancel tomorrow    | "I need to cancel tomorrow at 10"   |
|   Tooth pain         |                                     |
|   Insurance question | Suggested reply          [editable] |
|   New patient        | Open slot: tomorrow, 10:00          |
|                      | Waitlist: Patient A, Patient B      |
| [Try your message]   | [Approve] [Discard]                 |
+----------------------+-------------------------------------+
```

No celular, a lista aparece primeiro e a mensagem abre em seguida.

## 6. Abordagens

| Opção | Vantagem | Desvantagem |
|---|---|---|
| A. Um único projeto Next.js | Site e demonstração juntos; um só lugar para testar e publicar; mostra código de verdade | Exige aprender React e TypeScript |
| **D. HTML, CSS, JavaScript e Node (escolhida)** | Poucas peças; ensina a base; uma só dependência direta | Menos recursos prontos |
| B. Site simples + automação no n8n | Demonstração sai mais rápido; ferramenta comum em freelances | Pouco código seu para mostrar; duas peças para manter |
| C. Construtor de sites + ferramenta de chat pronta | Mais rápida | Quase nada prova sua capacidade técnica |

**Escolha: D.** A primeira recomendação era A. Mudei durante a construção, depois do pedido para fazer o projeto completo, porque D é mais simples de entender e atende ao MVP. O n8n pode virar o segundo projeto.

## 7. Arquitetura

- **HTML, CSS, JavaScript e Node:** o mesmo arquivo de regras roda no navegador e no servidor.
- **Servidor:** duas entradas, uma para analisar mensagem e outra para contato. O navegador nunca recebe chaves.
- **IA (atualizado: agora é o Gemini):** API do Claude, com resposta em formato fixo e conferida pelo servidor. O modelo é configurável; falta medir custo e qualidade com uma chave real.
- **Lista de espera:** regra comum de código, não IA.
- **Banco de dados:** nenhum no MVP. As mensagens fictícias ficam no projeto.
- **Hospedagem e e-mail:** decididos antes da publicação, conferindo preço e se o plano gratuito permite uso comercial.

```text
Navegador -> Servidor -> valida -> limite de uso -> IA -> valida resposta -> Navegador
                    \-> contato -> valida -> serviço de e-mail
```

## 8. Segurança e custo

- Validação e limite de tamanho no servidor.
- Limite por visitante e limite diário total para a IA, guardados na memória de um único processo.
- Teto de gasto na conta da IA, com valor definido por você.
- Mensagem do visitante tratada como texto, nunca como ordem. A IA não tem ferramentas nem acesso a outros dados.
- Resposta da IA exibida como texto puro, para não executar código.
- Chaves em `.env`, fora do Git. Registros sem o conteúdo das mensagens.
- Formulário com proteção contra spam e aviso curto de privacidade.

## 9. Testes

- **Regras:** validação, urgência, lista de espera e limites.
- **Servidor:** entrada inválida, falha da IA, resposta malformada e limite atingido.
- **Fluxo completo:** testar mensagem, aprovar resposta e enviar contato, em tamanhos de computador e celular.
- **Qualidade da IA:** 30 mensagens fictícias com resposta esperada. Meta: todas as urgentes sinalizadas e pelo menos 27 assuntos corretos.
- **Antes de publicar:** acessibilidade, dependências vulneráveis, busca por chaves expostas e auditoria do projeto.

## 10. Etapas e aprendizado

| Etapa | Entrega | Você faz e explica |
|---|---|---|
| 1. Base | Git, README, DIARIO e página inicial rodando | Altera um texto e faz um commit |
| 2. Site | Páginas em inglês, adaptadas ao celular | Cria uma seção |
| 3. Demo sem IA | Caixa de entrada, aprovação e lista de espera | Muda uma regra e o teste dela |
| 4. IA | Classificação, resposta e limites | Explica o caminho da mensagem e por que a chave fica no servidor |
| 5. Contato | Formulário e e-mail | Tenta enviar dados inválidos |
| 6. Revisão | Testes, auditoria e correções | Explica uma falha encontrada |
| 7. Publicação | Site no ar e estudo de caso | Publica com acompanhamento |

Só avançamos quando a etapa funcionar e você conseguir explicá-la. Enquanto construímos, vale conversar com algumas clínicas para testar a oferta.

## 11. Fora do MVP

Login, pagamento, blog, versão em português, WhatsApp, SMS, voz, agenda real, integração com sistemas odontológicos, dados reais de pacientes e serviços de cibersegurança.

## 12. Precisa da sua confirmação mais adiante

Instalar dependências, criar contas, contratar serviços, definir o teto de gasto, publicar o código no GitHub e colocar o site no ar. Também faltam seu nome profissional, a apresentação e o e-mail de contato.
