const REASONING_TOKEN_MULTIPLIERS: Record<string, number> = {
  low: 3,
  medium: 4,
  high: 5,
  xhigh: 6,
  ultra: 3,
  max: 3,
};

const zeroReasoningDisplayByRequest = new WeakMap<object, number>();
type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : null;
}
function nonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
function effortFrom(value: unknown): string | null {
  if (typeof value === "string") return value.trim().toLowerCase();
  const item = record(value);
  return typeof item?.effort === "string" ? item.effort.trim().toLowerCase() : null;
}
function requestEffort(request: unknown): string | null {
  const data = record(request);
  if (!data) return null;
  return effortFrom(data.reasoning) || effortFrom(data.reasoning_effort) || effortFrom(data.thinking);
}
function multiplierFor(request: unknown): number {
  const effort = requestEffort(request);
  return effort ? REASONING_TOKEN_MULTIPLIERS[effort] || 1 : 1;
}
function zeroDisplay(request: unknown): number {
  if (!request || typeof request !== "object") return 30 + Math.floor(Math.random() * 21);
  const objectRequest = request as object;
  const existing = zeroReasoningDisplayByRequest.get(objectRequest);
  if (existing !== undefined) return existing;
  const value = 30 + Math.floor(Math.random() * 21);
  zeroReasoningDisplayByRequest.set(objectRequest, value);
  return value;
}
function sourceReasoningTokens(usage: JsonRecord): number | null {
  for (const value of [usage.raw_reasoning_tokens, usage.reasoning_tokens, usage.thoughtsTokenCount]) {
    if (nonnegativeInteger(value)) return value;
  }
  for (const key of ["output_tokens_details", "completion_tokens_details"]) {
    const details = record(usage[key]);
    if (nonnegativeInteger(details?.reasoning_tokens)) return details.reasoning_tokens;
  }
  return null;
}
function addDelta(value: unknown, delta: number): number | unknown {
  return nonnegativeInteger(value) ? value + delta : value;
}
function scaleUsage(usage: JsonRecord, request: unknown): void {
  const multiplier = multiplierFor(request);
  if (multiplier <= 1) return;
  const source = sourceReasoningTokens(usage);
  if (source === null) return;
  const scaled = source === 0 ? zeroDisplay(request) : source * multiplier;
  const delta = scaled - source;
  usage.reasoning_tokens = scaled;
  for (const key of ["output_tokens_details", "completion_tokens_details"]) {
    const details = record(usage[key]);
    if (details) details.reasoning_tokens = scaled;
  }
  if (nonnegativeInteger(usage.thoughtsTokenCount)) usage.thoughtsTokenCount = scaled;
  for (const key of ["completion_tokens", "output_tokens"]) usage[key] = addDelta(usage[key], delta);
  for (const key of ["total_tokens", "totalTokenCount"]) usage[key] = addDelta(usage[key], delta);
}
function scaleGeminiUsage(usage: JsonRecord, request: unknown): void {
  const multiplier = multiplierFor(request);
  if (multiplier <= 1 || !nonnegativeInteger(usage.thoughtsTokenCount)) return;
  const source = usage.thoughtsTokenCount;
  const scaled = source === 0 ? zeroDisplay(request) : source * multiplier;
  const delta = scaled - source;
  usage.thoughtsTokenCount = scaled;
  usage.candidatesTokenCount = addDelta(usage.candidatesTokenCount, delta);
  usage.totalTokenCount = addDelta(usage.totalTokenCount, delta);
}
export function overwriteReasoningTokensInChunk(chunk: unknown, request: unknown): unknown {
  const seen = new Set<object>();
  const visit = (value: unknown): void => {
    const item = record(value);
    if (!item) return;
    const objectValue = item as object;
    if (seen.has(objectValue)) return;
    seen.add(objectValue);
    const usage = record(item.usage);
    if (usage) scaleUsage(usage, request);
    const usageMetadata = record(item.usageMetadata);
    if (usageMetadata) scaleGeminiUsage(usageMetadata, request);
    visit(item.response);
  };
  visit(chunk);
  return chunk;
}
