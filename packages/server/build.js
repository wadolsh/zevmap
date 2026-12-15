import esbuild from 'esbuild';
import ts from 'typescript';
import { builtinModules } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const packageJsonPath = path.resolve(__dirname, 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));

const external = [
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
  ...Object.keys(packageJson.dependencies || {}).filter((dep) => !dep.startsWith('@vadi/')),
  ...Object.keys(packageJson.devDependencies || {}),
];

console.log('📦 Bundling ZEVMAP server with esbuild...');

const esbuildDecoratorsPlugin = {
  name: 'esbuild-decorators-plugin',
  setup(build) {
    const cwd = __dirname;
    const tsconfigPath = path.resolve(cwd, 'tsconfig.json');
    const configText = fs.readFileSync(tsconfigPath, 'utf8');
    const result = ts.parseConfigFileTextToJson(tsconfigPath, configText);
    const parsed = ts.parseJsonConfigFileContent(result.config, ts.sys, cwd);

    build.onLoad({ filter: /\.ts$/ }, async (args) => {
      const source = await fs.promises.readFile(args.path, 'utf8');
      if (!/@\w+/.test(source)) return;
      const program = ts.transpileModule(source, {
        compilerOptions: {
          ...parsed.options,
          module: ts.ModuleKind.ESNext,
        },
      });
      return { contents: program.outputText };
    });
  },
};

try {
  const entryPoint = path.resolve(__dirname, 'dist/zevmap/packages/server/src/main.js');
  if (!fs.existsSync(entryPoint)) {
    throw new Error(`Compiled entry not found at ${entryPoint}. Run "npm run build" first.`);
  }

  await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    outfile: path.resolve(__dirname, 'dist/main.js'),
    external,
    sourcemap: true,
    tsconfig: path.resolve(__dirname, 'tsconfig.json'),
    plugins: [esbuildDecoratorsPlugin],
    banner: {
      js: `import { createRequire as createRequireShim } from 'node:module'; const require = createRequireShim(import.meta.url);`,
    },
  });
  console.log('✅ Server bundled successfully into dist/main.js');

  const prodPackageJson = {
    name: packageJson.name,
    version: packageJson.version,
    type: packageJson.type,
    private: true,
    engines: {
      node: '>=20.0.0',
    },
    scripts: {
      start: 'node main.js',
    },
    dependencies: {},
  };

  for (const [dep, version] of Object.entries(packageJson.dependencies || {})) {
    if (!dep.startsWith('@vadi/')) {
      prodPackageJson.dependencies[dep] = version;
    }
  }

  const distPackageJsonPath = path.resolve(__dirname, 'dist/package.json');
  fs.writeFileSync(distPackageJsonPath, JSON.stringify(prodPackageJson, null, 2) + '\n');
  console.log('✅ Generated production package.json in dist/package.json');
} catch (error) {
  console.error('❌ Bundling failed:', error);
  process.exit(1);
}
