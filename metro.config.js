const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Load each module when it is first used, instead of loading every screen before the first one shows.
config.transformer.getTransformOptions = async () => ({
  transform: { experimentalImportSupport: true, inlineRequires: true },
});

module.exports = config;
