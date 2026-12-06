// Copies the game into www/ with local copies of three.js and Firebase, so the app works without a CDN.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), src = path.join(root, 'src'), www = path.join(root, 'www');
fs.rmSync(www, { recursive: true, force: true }); fs.mkdirSync(path.join(www, 'lib'), { recursive: true });
fs.cpSync(src, www, { recursive: true });
const lib = {
  'three.min.js': 'node_modules/three/build/three.min.js',
  'Pass.js': 'node_modules/three/examples/js/postprocessing/Pass.js',
  'CopyShader.js': 'node_modules/three/examples/js/shaders/CopyShader.js',
  'LuminosityHighPassShader.js': 'node_modules/three/examples/js/shaders/LuminosityHighPassShader.js',
  'GammaCorrectionShader.js': 'node_modules/three/examples/js/shaders/GammaCorrectionShader.js',
  'EffectComposer.js': 'node_modules/three/examples/js/postprocessing/EffectComposer.js',
  'RenderPass.js': 'node_modules/three/examples/js/postprocessing/RenderPass.js',
  'ShaderPass.js': 'node_modules/three/examples/js/postprocessing/ShaderPass.js',
  'GLTFLoader.js': 'node_modules/three/examples/js/loaders/GLTFLoader.js',
  'UnrealBloomPass.js': 'node_modules/three/examples/js/postprocessing/UnrealBloomPass.js',
  'firebase-app-compat.js': 'node_modules/firebase/firebase-app-compat.js',
  'firebase-auth-compat.js': 'node_modules/firebase/firebase-auth-compat.js',
  'firebase-firestore-compat.js': 'node_modules/firebase/firebase-firestore-compat.js',
};
for (const [n, p] of Object.entries(lib)) fs.copyFileSync(path.join(root, p), path.join(www, 'lib', n));
let html = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
html = html.replace(/<script src="https:\/\/cdnjs[^"]*three[^"]*"><\/script>/, '<script src="lib/three.min.js"></script>');
html = html.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.128\.0\/examples\/js\/(postprocessing|shaders|loaders)\//g, 'lib/');
html = html.replace('<script src="config.js"></script>',
  '<script src="lib/firebase-app-compat.js"></script>\n<script src="lib/firebase-auth-compat.js"></script>\n<script src="lib/firebase-firestore-compat.js"></script>\n<script src="config.js"></script>');
fs.writeFileSync(path.join(www, 'index.html'), html);
fs.writeFileSync(path.join(www, 'version.js'), 'window.APP_VERSION = ' + (parseInt(process.env.BUILD_NUMBER, 10) || 0) + ';\nwindow.UPDATE_REPO = "Charlesori/fleet-royale";\n');
console.log('www built:', fs.readdirSync(www).join(', '));
