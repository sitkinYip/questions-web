import { Fragment } from "react";
import type { RichTextPreviewSpan } from "@/domain/content/types";

/** 列表摘要专用内联富文本渲染：仅输出短语级标签（mark / br / 文本），可安全嵌套于按钮行内。 */
export function RichTextPreview({
  spans,
}: {
  spans: readonly RichTextPreviewSpan[];
}) {
  return (
    <>
      {spans.map((span, spanIndex) => {
        if (span.highlight) {
          return <mark key={`h-${spanIndex}`}>{span.text}</mark>;
        }
        const lines = span.text.split("\n");
        if (lines.length === 1) {
          return <Fragment key={`t-${spanIndex}`}>{span.text}</Fragment>;
        }
        return (
          <Fragment key={`t-${spanIndex}`}>
            {lines.map((line, lineIndex) => (
              <Fragment key={`${spanIndex}-${lineIndex}`}>
                {lineIndex > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </Fragment>
        );
      })}
    </>
  );
}
