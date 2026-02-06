import * as esbuild from 'esbuild';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, '..');

async function build() {
  const entryFile = join(rootDir, 'api/entry.ts');

  // Skip build if entry file doesn't exist (e.g., on Vercel where api/index.js is pre-committed)
  if (!existsSync(entryFile)) {
    console.log('api/entry.ts not found, skipping API build (using pre-bundled api/index.js)');
    return;
  }

  try {
    await esbuild.build({
      entryPoints: [entryFile],
      bundle: true,
      platform: 'node',
      target: 'node18',
      format: 'esm',
      outfile: join(rootDir, 'api/index.js'),
      external: [
        // Node built-ins
        'node:*',
        // Heavy native dependencies that should be external
        'bcrypt',
        'postgres',
        // AWS SDK is large, keep external
        '@aws-sdk/*',
        // Lazy-loaded modules - externalized to reduce cold start time
        // These are only loaded when their specific features are used
        'pdf-lib',           // ~200KB - only used for PDF generation
        'nodemailer',        // ~300KB - only used when sending emails
      ],
      banner: {
        js: `
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
`.trim(),
      },
      define: {
        'process.env.NODE_ENV': '"production"',
      },
      sourcemap: false,
      minify: false, // Keep readable for debugging
      treeShaking: true,
    });
    console.log('API bundled successfully to api/index.js');
  } catch (error) {
    console.error('Build failed:', error);
    process.exit(1);
  }
}

build();
