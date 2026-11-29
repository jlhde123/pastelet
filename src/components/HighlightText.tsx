import React from "react";
import { splitHighlightSegments } from "../utils/format";

interface HighlightTextProps {
  text: string;
  query?: string;
}

export const HighlightText: React.FC<HighlightTextProps> = ({
  text,
  query = "",
}) => {
  if (!query.trim()) return <>{text}</>;
  const segments = splitHighlightSegments(text, query);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.match ? (
          <mark key={idx} className="search-hit">
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        ),
      )}
    </>
  );
};
