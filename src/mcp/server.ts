#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { MCP_TOOL_DEFINITIONS, handleToolCall } from './handlers.js';

export function createFacturCheckMcpServer(): Server {
  const server = new Server(
    {
      name: 'facturcheck-mcp',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [...MCP_TOOL_DEFINITIONS],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const result = handleToolCall(request.params.name, request.params.arguments);
    return {
      content: result.content,
      isError: result.isError,
    };
  });

  return server;
}

async function main(): Promise<void> {
  const server = createFacturCheckMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

function checkDirectExecution(): boolean {
  if (typeof process === 'undefined' || !process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return process.argv[1].endsWith('server.js') || process.argv[1].endsWith('server.ts');
  }
}

if (checkDirectExecution()) {
  main().catch((err) => {
    process.stderr.write(
      `FacturCheck MCP Server fatal error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`
    );
    process.exit(1);
  });
}
