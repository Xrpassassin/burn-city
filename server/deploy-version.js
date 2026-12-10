'use strict';
const fs = require('node:fs');
const path = require('node:path');
const sha = file => {
  try {
    const value = fs.readFileSync(file, 'utf8').trim();
    return /^[0-9a-f]{40}$/.test(value) ? value : null;
  } catch { return null; }
};

function deployVersion(root, dataDir, env = process.env) {
  const active = path.resolve(root), data = path.resolve(dataDir || '/data');
  if (active === path.join(data, 'gh', 'cur')) {
    return { source: 'github-volume', commit: sha(path.join(data, 'gh', 'SHA')) };
  }
  // Never report the cached GitHub SHA as an image SHA. The image build writes
  // its own marker outside the data mount; patched/legacy boots stay distinct.
  const imageCommit = env.BURN_IMAGE_RELEASE === '1' && active === '/app'
    ? sha(path.join(active, '.burn-image-commit')) : null;
  return { source: imageCommit ? 'image-release' : 'image-or-override', commit: imageCommit };
}

module.exports = { deployVersion };
