import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolContext } from "./context.js";
import { registerInitEpisodeTool } from "./init.js";
import { registerInspectTool } from "./inspect.js";
import { registerPlayerAndAppTools } from "./player.js";
import { registerRenderTool } from "./render.js";
import { registerScriptAndAudioTools } from "./script.js";

export type { ToolContext } from "./context.js";

export function registerAllTools(server: McpServer, ctx: ToolContext): void {
  registerInitEpisodeTool(server, ctx);
  registerScriptAndAudioTools(server, ctx);
  registerInspectTool(server, ctx);
  registerPlayerAndAppTools(server, ctx);
  registerRenderTool(server, ctx);
}
