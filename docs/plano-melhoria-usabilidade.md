# Plano de melhoria da usabilidade

**Problema a resolver:** uma pessoa iniciante não entende rapidamente para quem é o laboratório, por onde começar nem a diferença entre conferir um XML, simular uma operação, consultar conhecimento fiscal e abrir ferramentas de engenharia.

**Objetivo:** tornar as tarefas principais encontráveis e concluíveis sem orientação, sem esconder funções essenciais atrás do modo técnico e sem sugerir que o laboratório substitui validação fiscal oficial.

## Contexto e diagnóstico

O produto atende públicos e objetivos diferentes — analistas fiscais, suporte de ERP, desenvolvedores e pessoas em aprendizagem — na mesma navegação. Isso causa sobrecarga: terminologia técnica aparece cedo, a central anterior começava no fluxo de manifestação e módulos importantes competiam com páginas de documentação e engenharia.

Já foi feita uma primeira redução de atrito: página inicial com três caminhos, simuladores acessíveis sem modo técnico, navegação agrupada, rótulos de simulação visíveis em telas menores e faixa técnica da Academia opcional. Esta é uma melhoria inicial, **não uma validação com usuários**.

## Princípios de produto

1. **Começar pela tarefa, não pelo nome interno do módulo.** Preferir “Conferir um XML” a “Auditor IBS/CBS”.
2. **Uma ação principal por etapa.** Explicação técnica deve aparecer sob demanda.
3. **Simulação sempre explícita.** Avisar antes e depois de cada ação simulada; não insinuar transmissão real.
4. **Conclusões fiscais calibradas.** Explicar escopo, versão, data e limitação; nenhum resultado promete autorização/rejeição nem substitui fonte oficial.
5. **Ajuda contextual, não uma segunda navegação.** Mostrar exemplo e próximo passo no ponto de dúvida.
6. **Não esconder tarefas comuns no modo técnico.** Esse modo é uma camada avançada, não uma autorização de acesso às funções centrais.

## Plano por etapas

### Etapa 1 — Descoberta e definição do público

**Objetivo:** decidir qual experiência deve ser otimizada primeiro e estabelecer uma linha de base.

- Entrevistar 5–8 pessoas, cobrindo iniciantes fiscais, suporte e desenvolvimento, separando evidências por perfil.
- Perguntar o que vieram resolver; observar como descrevem o trabalho, sem mostrar a navegação primeiro.
- Testar a versão atual com tarefas, sem explicar rótulos nem apontar links.
- Distinguir tarefas principais (por exemplo, conferir XML e executar cenário de teste) de consultas ocasionais e ferramentas de engenharia.
- Registrar termos que confundem, cliques equivocados, pontos de abandono e necessidade de ajuda.

**Entregáveis:** perfis/JTBD priorizados, mapa da jornada atual, lista de problemas com evidência e métricas-base. Não inferir que um único perfil representa todos os públicos.

### Etapa 2 — Arquitetura da informação e linguagem

**Objetivo:** fazer a pessoa localizar a ferramenta certa antes de conhecer siglas e arquitetura do ERP.

- Validar um menu curto por intenção: **Começar**, **Conferir XML**, **Simular**, **Aprender/consultar** e **Ferramentas técnicas**.
- Manter tarefas centrais visíveis; agrupar páginas de referência e engenharia em áreas secundárias/recolhíveis.
- Revisar nomes duplicados ou próximos — em especial “Conferir um XML”, “Conferir XML legado” e “Auditor IBS/CBS” — e definir quando são fluxos diferentes ou redundantes.
- Criar glossário simples para siglas inevitáveis (NF-e, NFC-e, NFS-e, CT-e, IBS/CBS), exibido no contexto.
- Desenhar wireframes de desktop e celular antes de alterar mais telas.

**Entregáveis:** mapa de navegação aprovado, dicionário de linguagem, fluxos e wireframes testados em avaliação rápida de árvore/cartões.

### Etapa 3 — Fluxos principais ponta a ponta

**Objetivo:** reduzir decisões e explicar o resultado de cada fluxo.

**A. Conferir XML**

- Primeiro passo: escolher arquivo, colar XML ou abrir amostra.
- Informar formatos/modelos cobertos, limite de tamanho, processamento local e cuidados com dados sensíveis antes do envio/colagem.
- Separar erros de leitura de achados fiscais; indicar trecho/campo, motivo, versão/data usada e ação sugerida.
- Explicar em linguagem simples que o relatório é uma análise auxiliar e não prevê o resultado do autorizador.

**B. Simular cenário**

- Pedir somente os dados mínimos para começar; preencher com dados fictícios claramente identificados.
- Distinguir “salvar cenário”, “gerar XML demonstrativo” e “transmitir em simulação”.
- Colocar aviso junto ao botão que executa a ação, não apenas no cabeçalho.
- Dar opção simples de recomeçar e explicar o que é mantido na sessão/localStorage.

**C. Aprender e consultar**

- Começar com poucas rotas recomendadas por objetivo (“sou iniciante”, “preciso corrigir rejeição”, “quero integrar no ERP”).
- Oferecer próximos passos contextualizados e links de retorno para a tarefa de origem.

**Entregáveis:** protótipo navegável, textos revisados e critérios de aceitação por fluxo.

### Etapa 4 — Implementação e consistência

**Objetivo:** aplicar o desenho sem quebrar a precisão fiscal ou a segurança do simulador.

- Ajustar página inicial, menu, cabeçalho, estados vazios, confirmações e resultados.
- Harmonizar os padrões de botões, verbos, alertas, badges, carregamento e mensagens de erro.
- Revisar responsividade, teclado, foco, contraste, nomes acessíveis e áreas de toque.
- Garantir que cada página declare escopo, fonte/versão e limitações quando exibir resultados fiscais.
- Não recolher XML ou telemetria fiscal para análise de UX sem consentimento explícito, minimização e política de retenção definida.

**Entregáveis:** implementação responsiva, checklist de acessibilidade e revisão técnica de privacidade/segurança.

### Etapa 5 — Teste observado e iteração

**Objetivo:** verificar se a experiência funciona para pessoas que não participaram do desenho.

Rodada recomendada: 5 participantes iniciantes, celular e desktop, com fala em voz alta opcional e sem treinamento prévio. Pedir que concluam:

1. Encontrar como conferir um XML sem carregar documento real.
2. Executar uma amostra e explicar com as próprias palavras o que o resultado significa.
3. Encontrar e testar um simulador de documento.
4. Descobrir onde começar para aprender ou entender uma rejeição.
5. Identificar se qualquer ação transmite algo a um ambiente fiscal real.

Registrar taxa de conclusão, tempo, primeiro clique, erros, hesitações e frases usadas pelos participantes. Corrigir primeiro bloqueios e rótulos que causam caminhos errados; repetir o teste com participantes novos após mudanças significativas.

**Entregável:** relatório por tarefa com evidências e lista priorizada da próxima iteração.

### Etapa 6 — Qualidade e acompanhamento

**Objetivo:** evitar regressão e manter melhorias baseadas em evidência.

- Cobrir navegação e fluxos essenciais com testes automatizados de navegador quando a infraestrutura estiver disponível.
- Manter testes de componentes para navegação, avisos de simulação, carregamento, erro e sucesso.
- Rodar typecheck, lint, testes e build antes de integrar alterações.
- Revisar trimestralmente rótulos, cobertura de modelos, links e avisos; revisão fiscal deve continuar versionada e separada de uma revisão visual.

## Indicadores de sucesso

Estabelecer a linha de base na Etapa 1; usar estes alvos como hipótese inicial, não como resultados já medidos:

- Pelo menos **4 de 5** iniciantes concluem cada tarefa principal sem ajuda.
- **Primeiro clique correto ≥ 80%** para “conferir XML” e “simular cenário”.
- A pessoa identifica corretamente que o ambiente é simulado e que o laudo não garante autorização/rejeição em **5 de 5** sessões.
- Mediana de conclusão: até **2 minutos** para localizar e abrir cada tarefa; até **5 minutos** para completar a amostra de auditoria.
- Nenhuma tarefa central exige ativar o modo técnico.
- Nenhum bloqueio crítico de teclado, leitor de tela ou viewport móvel nas tarefas principais.

Amostra pequena é diagnóstica, não prova estatística; combinar observação qualitativa e taxas de conclusão.

## Priorização

| Prioridade | Trabalho                                                     | Razão                                                            |
| ---------- | ------------------------------------------------------------ | ---------------------------------------------------------------- |
| P0         | Entrevistas/teste rápido e mapa de tarefas                   | Evita otimizar para o público errado                             |
| P0         | Unificar linguagem e caminhos para conferir XML/simular      | São as ações mais diretas do laboratório                         |
| P1         | Revisar fluxo de XML, privacidade e interpretação de achados | Alto impacto e risco de falsa confiança                          |
| P1         | Reduzir duplicidade de páginas e melhorar retornos/contexto  | Diminui becos sem saída                                          |
| P2         | Busca, trilhas e ferramentas avançadas                       | Importantes, mas posteriores à descoberta das tarefas            |
| P2         | Telemetria opcional e dashboards                             | Só após política de privacidade/consentimento e objetivos claros |

## Fora do escopo deste plano

- Fazer emissão, transmissão ou consulta fiscal real.
- Alterar regra fiscal com base apenas em preferência de interface.
- Tratar auditoria como previsão de autorização/rejeição.
- Publicar, fazer push ou commit sem solicitação explícita.

## Prioridade escolhida e execução

A prioridade primária escolhida pelo usuário foi **analista fiscal/suporte que confere XML**. A primeira iteração de aplicação deve privilegiar conferir XML individual ou em lote, entender rejeições e preparar encaminhamento de suporte. Simulação e aprendizagem permanecem acessíveis como tarefas secundárias. Entrevistas e testes observados continuam pendentes: não se deve apresentar os alvos deste plano como métricas já alcançadas.
