import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Store } from "../store/store";
import { TOOL_NAMES, toolsFor, type Role } from "./tools";

const [dbPath, role, eventId] = process.argv.slice(2);
if (!dbPath || !role || !(role in TOOL_NAMES) || eventId === undefined) throw new Error("usage: server <db> <role> <event>");

const tools = toolsFor(new Store(dbPath), role as Role, eventId);
const server = new Server({ name: "store", version: "1.0.0" }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, () => ({
  tools: tools.map((t) => ({
    name: t.name, description: t.description, inputSchema: z.toJSONSchema(t.input) as { type: "object" },
  })),
}));

server.setRequestHandler(CallToolRequestSchema, (request) => {
  const tool = tools.find((t) => t.name === request.params.name);
  try {
    if (!tool) throw new Error("unknown tool");
    return { content: [{ type: "text", text: JSON.stringify(tool.run(request.params.arguments ?? {})) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "failed" }] };
  }
});

await server.connect(new StdioServerTransport());
