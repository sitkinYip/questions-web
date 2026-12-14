import type {
  ContentSegment,
  RichTextPreviewSpan,
} from "@/domain/content/types.ts";

const tokenPattern =
  /\[\[.*?\]\]|\(\(.*?\|\|.*?\)\)(?!\))|\{\{.*?\}\}|<<.*?>>|\r?\n/gs;

export interface SafeUrl {
  href: string;
  target: "internal" | "external";
}

export function classifySafeUrl(rawUrl: string): SafeUrl | null {
  const value = rawUrl.trim();
  if (value.includes("\\") || /[\t\r\n]/.test(value)) return null;
  if (value.startsWith("/") && !value.startsWith("//")) {
    return { href: value, target: "internal" };
  }

  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return { href: url.href, target: "external" };
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeMediaUrl(rawUrl: string): string | null {
  return classifySafeUrl(rawUrl)?.href ?? null;
}

export function withSafeQuery(
  rawUrl: string,
  query: Readonly<Record<string, string>> = {},
): SafeUrl | null {
  const safeUrl = classifySafeUrl(rawUrl);
  if (!safeUrl) return null;
  const url = new URL(safeUrl.href, "https://starward.local");
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return safeUrl.target === "internal"
    ? { href: `${url.pathname}${url.search}${url.hash}`, target: "internal" }
    : { href: url.href, target: "external" };
}

function splitPair(value: string): [string, string] | null {
  const separatorIndex = value.indexOf("||");
  if (separatorIndex === -1) return null;
  return [value.slice(0, separatorIndex), value.slice(separatorIndex + 2)];
}

function parseToken(token: string): ContentSegment[] {
  if (token === "\n" || token === "\r\n") return [{ type: "break" }];

  if (token.startsWith("[[")) {
    const content = token.slice(2, -2);
    return content ? [{ type: "highlight", content }] : [];
  }

  if (token.startsWith("((")) {
    const pair = splitPair(token.slice(2, -2));
    if (!pair) return [{ type: "text", content: token }];
    const [content, rawUrl] = pair;
    const safeUrl = classifySafeUrl(rawUrl);
    return safeUrl && content
      ? [{ type: "link", content, ...safeUrl }]
      : [{ type: "text", content: content || token }];
  }

  if (token.startsWith("{{")) {
    const url = sanitizeMediaUrl(token.slice(2, -2));
    return url ? [{ type: "image", url }] : [];
  }

  if (token.startsWith("<<")) {
    const value = token.slice(2, -2);
    const pair = splitPair(value);
    const url = sanitizeMediaUrl(pair?.[0] ?? value);
    if (!url) return [];
    const poster = pair ? sanitizeMediaUrl(pair[1]) : null;
    return [{ type: "video", url, ...(poster ? { poster } : {}) }];
  }

  return [{ type: "text", content: token }];
}

export function parseLegacyContent(source: string): ContentSegment[] {
  if (!source) return [];

  const segments: ContentSegment[] = [];
  let lastIndex = 0;
  for (const match of source.matchAll(tokenPattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({ type: "text", content: source.slice(lastIndex, index) });
    }
    segments.push(...parseToken(match[0]));
    lastIndex = index + match[0].length;
  }
  if (lastIndex < source.length) {
    segments.push({ type: "text", content: source.slice(lastIndex) });
  }
  return segments;
}

export interface LegacyPreviewOptions {
  /** 保留作者显式换行（连续空行折叠为单次换行）。 */
  readonly preserveLineBreaks?: boolean;
  /** 最大字符长度，非正数表示不截断。 */
  readonly maxLength?: number;
}

function appendPreviewSpan(
  spans: RichTextPreviewSpan[],
  text: string,
  highlight: boolean,
) {
  if (!text) return;
  const previous = spans[spans.length - 1];
  if (previous && !highlight && !previous.highlight) {
    spans[spans.length - 1] = {
      text: `${previous.text}${text}`,
      highlight: false,
    };
    return;
  }
  spans.push({ text, highlight });
}

function truncatePreviewSpans(
  spans: RichTextPreviewSpan[],
  maxLength: number,
): RichTextPreviewSpan[] {
  if (maxLength <= 0) return spans;
  const result: RichTextPreviewSpan[] = [];
  let remaining = maxLength;

  for (const span of spans) {
    if (remaining <= 0) break;
    if (span.text.length <= remaining) {
      result.push(span);
      remaining -= span.text.length;
      continue;
    }
    let cut = remaining;
    // 避免在 UTF-16 代理对中间截断表情符号等增补字符
    if (cut > 0) {
      const lastCode = span.text.charCodeAt(cut - 1);
      if (lastCode >= 0xd800 && lastCode <= 0xdbff) cut -= 1;
    }
    if (cut > 0) {
      result.push({ text: span.text.slice(0, cut), highlight: span.highlight });
    }
    remaining = 0;
  }

  while (result.length > 0) {
    const last = result[result.length - 1];
    const trimmed = last.text.replace(/\s+$/, "");
    if (!trimmed) {
      result.pop();
      continue;
    }
    if (trimmed.length < last.text.length) {
      result[result.length - 1] = { text: trimmed, highlight: last.highlight };
    }
    break;
  }

  return result;
}

/** 将旧版富文本标记解析为列表摘要可用的纯内联片段（保留高亮、去除链接交互、隐藏媒体）。 */
export function parseLegacyPreview(
  source: string,
  options: LegacyPreviewOptions = {},
): RichTextPreviewSpan[] {
  const preserveLineBreaks = options.preserveLineBreaks ?? false;
  const maxLength = options.maxLength ?? 0;
  if (!source) return [];

  const spans: RichTextPreviewSpan[] = [];
  let pendingBreak = false;
  let pendingSpace = false;

  const markBreak = () => {
    if (spans.length === 0) return;
    if (preserveLineBreaks) {
      pendingBreak = true;
      pendingSpace = false;
    } else {
      pendingSpace = true;
    }
  };

  const markSeparator = () => {
    if (spans.length > 0 && !pendingBreak) pendingSpace = true;
  };

  const feedInlineLine = (line: string, highlight: boolean) => {
    const hasLeading = /^[ \t\f\v]/.test(line);
    const hasTrailing = /[ \t\f\v]$/.test(line);
    const body = line.replace(/[ \t\f\v]+/g, " ").trim();
    if (!body) {
      markSeparator();
      return;
    }
    if (spans.length > 0) {
      if (pendingBreak) {
        appendPreviewSpan(spans, "\n", false);
        pendingBreak = false;
        pendingSpace = false;
      } else if (pendingSpace || hasLeading) {
        appendPreviewSpan(spans, " ", false);
        pendingSpace = false;
      }
    }
    appendPreviewSpan(spans, body, highlight);
    if (hasTrailing) pendingSpace = true;
  };

  const feedText = (raw: string, highlight: boolean) => {
    if (!preserveLineBreaks) {
      const hasLeading = /^\s/.test(raw);
      const hasTrailing = /\s$/.test(raw);
      const body = raw.replace(/\s+/g, " ").trim();
      if (!body) {
        markSeparator();
        return;
      }
      if (spans.length > 0 && (pendingSpace || hasLeading)) {
        appendPreviewSpan(spans, " ", false);
        pendingSpace = false;
      }
      appendPreviewSpan(spans, body, highlight);
      if (hasTrailing) pendingSpace = true;
      return;
    }

    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    lines.forEach((line, index) => {
      if (index > 0) markBreak();
      feedInlineLine(line, highlight);
    });
  };

  for (const segment of parseLegacyContent(source)) {
    switch (segment.type) {
      case "text":
      case "link":
        feedText(segment.content, false);
        break;
      case "highlight":
        feedText(segment.content, true);
        break;
      case "break":
        markBreak();
        break;
      case "image":
      case "video":
        markSeparator();
        break;
    }
  }

  return truncatePreviewSpans(spans, maxLength);
}

export function legacyPreviewPlainText(
  spans: readonly RichTextPreviewSpan[],
): string {
  return spans.map((span) => span.text).join("");
}
