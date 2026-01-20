require('dotenv').config({ path: '.env.local', quiet: true });
const { spawnSync } = require('node:child_process');
const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { stdio: 'inherit', env: process.env });
process.exit(result.status ?? 1);
