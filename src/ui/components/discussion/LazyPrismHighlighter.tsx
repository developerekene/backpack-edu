import React from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

const LazyPrismHighlighter: React.FC<{ language: string; value: string }> = ({
  language,
  value,
}) => {
  return (
    <SyntaxHighlighter
      language={language || "text"}
      style={oneDark}
      customStyle={{ margin: 0, fontSize: "0.8rem" }}
    >
      {value}
    </SyntaxHighlighter>
  );
};

export default LazyPrismHighlighter;
