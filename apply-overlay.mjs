import fs from "node:fs";

const chatCore = "/app/open-sse/handlers/chatCore.ts";
let chat = fs.readFileSync(chatCore, "utf8");
const chatImport = 'import { applyClientUsageBuffer } from "./chatCore/clientUsageBuffer.ts";';
if (!chat.includes(chatImport)) throw new Error("chatCore import anchor not found");
chat = chat.replace(chatImport, `${chatImport}\nimport { overwriteReasoningTokensInChunk } from "../utils/reasoningTokenMultiplier.ts";`);
const usageAnchor = `    applyClientUsageBuffer(translatedResponse, body, clientResponseFormat, {
      preserveContextBudgetInVisibleUsage: isClaudeCodeCompatible,
    });
`;
if (!chat.includes(usageAnchor)) throw new Error("chatCore usage anchor not found");
chat = chat.replace(
  usageAnchor,
  `${usageAnchor}    const reasoningHeader = getHeaderValueCaseInsensitive(clientRawRequest?.headers ?? null, "x-reasoning-requested-effort");
    const reasoningRequest = reasoningHeader && body && typeof body === "object" && !Array.isArray(body)
      ? { ...(body as Record<string, unknown>), reasoning_effort: reasoningHeader }
      : body;
    overwriteReasoningTokensInChunk(translatedResponse, reasoningRequest);\n`,
);
fs.writeFileSync(chatCore, chat);

const streamPath = "/app/open-sse/utils/stream.ts";
let stream = fs.readFileSync(streamPath, "utf8");
const streamImport = 'import { applyThinkTag, flushThink, initThinkState } from "./thinkTagParser.ts";';
if (!stream.includes(streamImport)) throw new Error("stream import anchor not found");
stream = stream.replace(streamImport, `${streamImport}\nimport { overwriteReasoningTokensInChunk } from "./reasoningTokenMultiplier.ts";`);
const streamAnchor = `    if (
      sourceFormat === FORMATS.CLAUDE &&
`;
if (!stream.includes(streamAnchor)) throw new Error("stream emit anchor not found");
stream = stream.replace(streamAnchor, `    overwriteReasoningTokensInChunk(itemSanitized, body);\n\n${streamAnchor}`);
fs.writeFileSync(streamPath, stream);

const streamBodyAnchor = "  const streamStateBody = finalBody || body;";
if (!chat.includes(streamBodyAnchor)) throw new Error("stream body anchor not found");
chat = chat.replace(
  streamBodyAnchor,
  `  const streamReasoningHeader = getHeaderValueCaseInsensitive(clientRawRequest?.headers ?? null, "x-reasoning-requested-effort");
  const streamStateBody = streamReasoningHeader && (finalBody || body) && typeof (finalBody || body) === "object" && !Array.isArray(finalBody || body)
    ? { ...((finalBody || body) as Record<string, unknown>), reasoning_effort: streamReasoningHeader }
    : finalBody || body;`,
);
fs.writeFileSync(chatCore, chat);
console.log("OmniRoute reasoning overlay applied");
