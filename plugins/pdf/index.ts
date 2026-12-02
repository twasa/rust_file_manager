import type { PreviewPlugin } from "../../src/plugins/types";
import { PdfPreviewComponent } from "./PdfPreviewComponent";

export const pdfPlugin: PreviewPlugin = {
  id: "rfm.preview.pdf",
  name: "PDF Document Previewer",
  description: "Vector PDF viewer with zoom, rotation, password unlock support, and open-in-default-viewer action",
  version: "1.0.0",
  category: "viewer",
  defaultEnabled: true,
  extensions: [".pdf"],
  supports: (entry) => {
    const ext = (entry.extension || "").toLowerCase();
    return ext === "pdf";
  },
  component: PdfPreviewComponent,
};

export default pdfPlugin;
