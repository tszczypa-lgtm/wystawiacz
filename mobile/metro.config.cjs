const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The web server has its own React version; native bundles use only this app's dependencies.
config.watchFolders = [];
config.resolver.disableHierarchicalLookup = false;
config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules')];
module.exports = config;
