# Obras Belmonte

Sistema de acompanhamento de obras da Secretaria de Infraestrutura de São José do Belmonte.

## Funcionalidades

Cadastro e acompanhamento de obras, orçamento de serviços importado de Excel, boletins de medição, memória de cálculo, relatórios fotográficos, exportação Excel/PDF, alertas de prazo e sincronização com fila offline.

Esta cópia corresponde à versão 56 do painel, restaurada após o cancelamento do portal dos construtores. Inclui a correção que mantém excedentes separados dos valores contratuais e a importação com numeração repetida.

## Estrutura

- `public/`: interface, regras, modelos de planilha e recursos estáticos.
- `worker/index.js`: APIs e servidor Cloudflare Worker.
- `drizzle/0000_cloud_state.sql`: estrutura inicial do banco.
- `scripts/`: compilação e testes.

## Compilar

Com Node.js instalado, execute:

```sh
node scripts/build.mjs
```

A saída é `dist/server/index.js`. O script incorpora os arquivos estáticos no Worker.

## Executar em outra instalação

Configure um ambiente Cloudflare Worker compatível, com os bindings `DB` (D1) e `BUCKET` (R2). Inicialize o banco com o SQL em `drizzle/0000_cloud_state.sql` e use o Worker compilado como entrada. A configuração da nova hospedagem deve apontar para seus próprios recursos.

Abrir `public/index.html` diretamente não inicia as APIs nem a sincronização. Para dados reais, configure o controle de acesso adequado: a versão exportada não inclui autenticação das APIs.

## Testes

```sh
node scripts/test-bm-import.cjs
node scripts/test-budget-pagination.cjs
node scripts/test-bm-excess.cjs
node scripts/test-bm-reports.cjs
node scripts/test-sync.cjs
```

## Dados e dependências

Este repositório contém código, modelos e recursos da interface. Não contém os registros das obras, fotos enviadas pelos usuários, credenciais, identificadores de hospedagem nem o histórico interno do projeto.

A licença de PDF-lib está em `public/vendor/pdf-lib.LICENSE.txt`. Nenhuma licença adicional foi atribuída ao código próprio neste envio.
