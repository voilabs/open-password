const { getDefaultConfig } = require('expo/metro-config');
const fs = require('fs');
const path = require('path');

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, '../..');
const config = getDefaultConfig(projectRoot);

// Paylaşılan çekirdek (src/core) depo kökünde yaşar. EAS sunucusunda depo kökü yoktur;
// orada `npm run sync-core` ile kopyalanan shared-core kullanılır.
const repoCore = path.join(repoRoot, 'src/core');
const inRepo = !process.env.OP_SHARED_CORE && fs.existsSync(repoCore);
const coreDir = inRepo ? repoCore : path.join(projectRoot, 'shared-core');

if (inRepo) config.watchFolders = [path.join(repoRoot, 'src')];
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules'), path.join(repoRoot, 'node_modules')];
config.resolver.extraNodeModules = { '@core': coreDir };
// "@core/x" alt yollarını açıkça çekirdek klasörüne yönlendir (tsconfig paths depo kökünü gösterir,
// EAS'te o yol yoktur).
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  if (moduleName.startsWith('@core/')) {
    return resolve(context, path.join(coreDir, moduleName.slice('@core/'.length)), platform);
  }
  return resolve(context, moduleName, platform);
};
module.exports = config;
