import JSZip from "jszip";
import cmake from "../vst/CMakeLists.txt?raw";
import workflow from "../vst/.github/workflows/build.yml?raw";
import readme from "../vst/README.md?raw";
import procH from "../vst/Source/PluginProcessor.h?raw";
import procCpp from "../vst/Source/PluginProcessor.cpp?raw";
import edH from "../vst/Source/PluginEditor.h?raw";
import edCpp from "../vst/Source/PluginEditor.cpp?raw";

export interface SourceFile {
  path: string;
  content: string;
}

export const FILES: SourceFile[] = [
  { path: "CMakeLists.txt", content: cmake },
  { path: ".github/workflows/build.yml", content: workflow },
  { path: "README.md", content: readme },
  { path: "Source/PluginProcessor.h", content: procH },
  { path: "Source/PluginProcessor.cpp", content: procCpp },
  { path: "Source/PluginEditor.h", content: edH },
  { path: "Source/PluginEditor.cpp", content: edCpp },
];

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function downloadZip() {
  const zip = new JSZip();
  const root = zip.folder("EchoForge")!;
  FILES.forEach((f) => root.file(f.path, f.content));
  const blob = await zip.generateAsync({ type: "blob" });
  save(blob, "EchoForge-VST3-source.zip");
}

export function downloadFile(f: SourceFile) {
  save(new Blob([f.content], { type: "text/plain" }), f.path.split("/").pop()!);
}
