import { MarkdownPreviewComponent } from "../../../plugins/markdown/MarkdownPreviewComponent";
import type { PreviewPlugin } from "../types";

export { MarkdownPreviewComponent };

export const markdownPreviewPlugin: PreviewPlugin = {
  id: "builtin.markdown",
  name: "Markdown Previewer",
  description: "Live rendered Markdown (headings, checklists, code blocks, GFM tables) with raw source toggle",
  version: "1.0.0",
  category: "viewer",
  defaultEnabled: true,
  extensions: [".md", ".markdown", ".mdown", ".mkd"],
  supports: (entry) => {
    const ext = (entry.extension || "").toLowerCase();
    return ["md", "markdown", "mdown", "mkd"].includes(ext);
  },
  component: MarkdownPreviewComponent,
};
