import type { PreviewPlugin } from "../../src/plugins/types";
import { MarkdownPreviewComponent } from "./MarkdownPreviewComponent";

export const markdownPlugin: PreviewPlugin = {
  id: "rfm.preview.markdown",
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

export default markdownPlugin;
