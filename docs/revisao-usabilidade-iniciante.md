# Revisão de usabilidade — primeiro uso

**Foco:** pessoa iniciante que ainda não sabe qual módulo escolher nem o que é real ou simulado.

## Diagnóstico da experiência anterior

1. **A página inicial começava no meio de um fluxo.** A pessoa caía numa tabela de manifestação sem um convite claro para escolher uma tarefa.
2. **A descoberta dos módulos estava invertida.** Os simuladores de documentos ficavam escondidos atrás do Modo Desenvolvedor, embora fossem funções centrais para explorar o produto.
3. **A navegação mostrava opções demais ao mesmo tempo.** Operação, aprendizado, suporte e ferramentas de engenharia competiam pelo mesmo espaço.
4. **Havia instruções de aprendizagem em páginas onde não eram necessárias.** A faixa da Academia ocupava o topo de alguns módulos e repetia etapas técnicas.
5. **O aviso de simulação sumia em telas menores.** No cabeçalho, o rótulo completo só aparecia em telas grandes; o controle técnico também não tinha rótulo visível no celular.

## Ajustes da primeira rodada

- A página inicial ganhou três entradas de tarefa; os simuladores ficaram acessíveis sem ativar o modo técnico.
- As rotas de aprendizado, engenharia e consulta foram agrupadas em seções recolhíveis.
- O cabeçalho ganhou indicador de simulação responsivo, e o modo de desenvolvimento foi renomeado para modo técnico.
- A faixa da Academia passou a ser opcional; 404 aponta para o início.

## Rodada seguinte — prioridade: analista fiscal/suporte

A prioridade foi escolhida pelo usuário. A entrada agora enfatiza **resolver um problema fiscal**, na ordem: conferir um XML, entender uma rejeição e conferir vários XMLs. Simulação e treinamento continuam disponíveis, mas abaixo das tarefas de suporte.

- O link para conferência em lote abre diretamente a aba correspondente, com estado refletido na URL.
- Na tela de conferência, os exemplos iniciais foram reduzidos a duas escolhas simples; casos adicionais e modelos de transporte/serviço ficaram recolhidos para diminuir ruído.
- A tela explica que o relatório usa verificações e tabelas locais e não prevê autorização/rejeição.
- O resultado leva o usuário até a análise e substitui o ícone verde de sucesso por informação neutra quando não há risco/erro.
- A exportação aparece depois dos achados; dados do documento e memória de cálculo ficam recolhidos até serem solicitados.
- O texto do detalhe muda conforme a severidade: riscos e informações pedem revisão/conferência, não “correção de erro” automática.
- A privacidade ficou explícita: o XML completo é analisado no navegador e não é persistido; até 200 registros locais de recorrência podem incluir nome/CNPJ/chave/modelo/achados. Há ação para apagar esse histórico.
- Ações do laudo passaram a usar verbos específicos: copiar resumo do chamado, copiar laudo e baixar XML analisado.
- A descrição dos cenários de amostra foi neutralizada para não sugerir previsão de decisão do autorizador.

## Roteiro de primeiro uso verificado

1. Abrir `/` e identificar as três tarefas principais de suporte.
2. Abrir **Conferir um XML** (`/auditor`), começar com exemplo, e distinguir a conferência local de uma validação oficial.
3. Abrir **Entender uma rejeição** (`/cstat`) e pesquisar um código/descrição.
4. Abrir **Conferir vários XMLs** e verificar que a URL direciona para a aba de lote.
5. Localizar o aviso de retenção local de metadados e a ação para apagar o histórico.
6. Encontrar os caminhos secundários para simulação e aprendizagem.

Foi feita verificação de renderização/HTTP nas rotas e checagens de código. **Não houve teste real de interação por navegador automatizado** (Playwright/Puppeteer não estão instalados), nem sessões observadas com analistas iniciantes. Portanto, estes passos ainda precisam ser validados com 3–5 usuários reais em celular e desktop.

## Limites e próximos passos

- O laboratório é de demonstração; não transmite documentos à SEFAZ nem a provedores.
- Resultados são auxiliares; devem ser interpretados conforme modelo, leiaute, versão, ambiente, vigência e fonte oficial.
- O registro de recorrência contém metadados potencialmente sensíveis no `localStorage`, embora não guarde o XML bruto; apagar ao usar computador compartilhado.
- A próxima rodada deve medir conclusão sem ajuda, primeiro clique correto, tempo, hesitações e compreensão dos limites. Corrigir primeiro os bloqueios observados; não considerar a UX validada apenas por build ou testes técnicos.
