import type { ParserRule, ParserTargetField } from "@workspace/db";

export type ExtractedFields = Partial<Record<ParserTargetField, string>>;

function applyRule(rule: ParserRule, text: string): string | null {
  const normalised = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  if (rule.extractType === "after_label" && rule.label) {
    const escapedLabel = rule.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`${escapedLabel}\\s*(.+?)(?:\\n|$)`, "i");
    const m = normalised.match(re);
    return m?.[1]?.trim() ?? null;
  }

  if (rule.extractType === "regex" && rule.pattern) {
    try {
      const re = new RegExp(rule.pattern, "is");
      const m = normalised.match(re);
      return m?.[1]?.trim() ?? null;
    } catch {
      return null;
    }
  }

  if (rule.extractType === "between" && rule.betweenStart) {
    const startIdx = normalised.indexOf(rule.betweenStart);
    if (startIdx === -1) return null;
    const afterStart = normalised.slice(startIdx + rule.betweenStart.length);
    if (!rule.betweenEnd) return afterStart.split("\n")[0]?.trim() ?? null;
    const endIdx = afterStart.indexOf(rule.betweenEnd);
    return (endIdx === -1 ? afterStart : afterStart.slice(0, endIdx)).trim();
  }

  return null;
}

export function applyParser(rules: ParserRule[], emailText: string): ExtractedFields {
  const result: ExtractedFields = {};
  for (const rule of rules) {
    const value = applyRule(rule, emailText);
    if (value) {
      result[rule.targetField] = value;
    }
  }
  return result;
}
