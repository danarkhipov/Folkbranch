# Каталоги MCP · черновик на 23.12.2026

1. Проверить дубли на [Glama](https://glama.ai/mcp/servers). Для подключения репозитория нужны права на него. Указывать только публичный код. Семейный адрес и ключи не передавать.
2. По [правилам awesome-mcp-servers](https://github.com/punkpeye/awesome-mcp-servers/blob/main/CONTRIBUTING.md) сначала нужна обратная ссылка с сайта или из README на созданную карточку Glama. Сейчас её нет. Указать её в описании PR, поставить строку по алфавиту в подходящую категорию, сверить обозначения и требования к раскрытию участия агента.
3. Проверить [PulseMCP](https://www.pulsemcp.com/submit) и предложить сервер через форму, если карточки ещё нет. Это сервер в частной установке. Не заявлять его как публичный многопользовательский сервис. Календарный срок для этих трёх площадок не установлен.

Строка каталога

- [danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) 📇 🏠 - Search a private family tree, inspect sources and propose changes for review through the archive’s MCP endpoint.

Описание для карточки

Folkbranch exposes an MCP server at /api/mcp on the family's own installation. Start with a read-only bearer token to explore an invented tree. Read-only access excludes living people. A separate editing token lets the agent propose changes, which wait for human review by default. The owner can revoke tokens. [Setup guide](https://folkbranch.com/mcp/).
