import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcPath = path.join(
  root,
  "node_modules",
  "pdfjs-dist",
  "build",
  "pdf.worker.min.mjs"
);
const publicDir = path.join(root, "public");
const destPath = path.join(publicDir, "pdf.worker.min.mjs");

if (!fs.existsSync(srcPath)) {
  console.error(
    `[copy-pdf-worker] Missing source file: ${srcPath}. Run "npm install" first.`
  );
  process.exit(1);
}

fs.mkdirSync(publicDir, { recursive: true });
fs.copyFileSync(srcPath, destPath);
console.log(`[copy-pdf-worker] Copied ${srcPath} -> ${destPath}`);
