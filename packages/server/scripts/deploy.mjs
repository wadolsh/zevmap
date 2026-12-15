import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const serverDir = path.resolve(__dirname, '..');
const envPath = path.resolve(serverDir, '.env');

if (!fs.existsSync(envPath)) {
  console.error('❌ .env file not found at packages/server/.env');
  process.exit(1);
}

const envConfig = dotenv.parse(fs.readFileSync(envPath));
const prodEnv = {
  NODE_ENV: 'production',
};

const keysToCopy = [
  'MONGODB_URI',
  'MONGODB_DB_NAME',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
  'ALLOWED_ORIGINS',
  'LINE_CHANNEL_ID',
  'LINE_CHANNEL_SECRET',
  'LINE_DEV_CHANNEL_ID',
  'LINE_DEV_CHANNEL_SECRET',
  'LINE_REVIEW_CHANNEL_ID',
  'LINE_REVIEW_CHANNEL_SECRET',
  'LINE_PROD_CHANNEL_ID',
  'LINE_PROD_CHANNEL_SECRET',
  'FIREBASE_PROJECT_ID',
];

for (const key of keysToCopy) {
  if (envConfig[key]) {
    prodEnv[key] = envConfig[key];
  }
}

const prodEnvPath = path.resolve(serverDir, '.env.production');
if (fs.existsSync(prodEnvPath)) {
  const prodEnvConfig = dotenv.parse(fs.readFileSync(prodEnvPath));
  for (const [key, val] of Object.entries(prodEnvConfig)) {
    if (val !== undefined && val !== '') {
      prodEnv[key] = val;
    }
  }
  console.log('✅ Loaded production environment variables from packages/server/.env.production');
} else {
  console.warn('⚠️  packages/server/.env.production not found. Falling back to packages/server/.env');
}

// Cloud Run reserves PORT
delete prodEnv.PORT;

const gcpProject = process.env.GCP_PROJECT_ID || prodEnv.FIREBASE_PROJECT_ID || 'zevmap-web';
const gcpRegion = process.env.GCP_REGION || 'asia-northeast1';
const serviceName = process.env.CLOUD_RUN_SERVICE || 'zevmap-server';

const envYamlPath = path.resolve(serverDir, '.env.yaml');
const yamlContent = Object.entries(prodEnv)
  .filter(([key]) => key !== 'PORT')
  .map(([key, val]) => `${key}: "${String(val).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
  .join('\n');

fs.writeFileSync(envYamlPath, yamlContent + '\n');
console.log(`✅ Prepared Cloud Run env vars (${Object.keys(prodEnv).length} keys) -> .env.yaml`);

console.log('🔄 Running production bundle build...');
execSync('npm run build:bundle', { cwd: serverDir, stdio: 'inherit' });

// Copy Firebase Admin service account key if placed in packages/server/
const candidateSaFiles = [
  'firebase-service-account.json',
  ...fs.readdirSync(serverDir).filter((f) => /firebase-adminsdk.*\.json$/.test(f)),
];
for (const file of candidateSaFiles) {
  const src = path.resolve(serverDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.resolve(serverDir, 'dist', 'firebase-service-account.json'));
    console.log(`✅ Copied ${file} -> dist/firebase-service-account.json`);
    break;
  }
}

console.log(`🚀 Deploying ${serviceName} to GCP Cloud Run (project: ${gcpProject}, region: ${gcpRegion})...`);
const deployCmd = [
  `gcloud run deploy ${serviceName}`,
  `--project ${gcpProject}`,
  `--source "${path.resolve(serverDir, 'dist')}"`,
  '--platform managed',
  `--region ${gcpRegion}`,
  '--allow-unauthenticated',
  `--env-vars-file "${envYamlPath}"`,
].join(' ');

try {
  execSync(deployCmd, { cwd: serverDir, stdio: 'inherit' });
  console.log('✅ GCP Cloud Run deployment successful!');
} catch (error) {
  console.error('❌ GCP Cloud Run deployment failed:', error.message);
  process.exit(1);
} finally {
  if (fs.existsSync(envYamlPath)) {
    fs.unlinkSync(envYamlPath);
    console.log('🧹 Cleaned up temporary .env.yaml file.');
  }
}
