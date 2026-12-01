const fs = require('fs');
const core = require('@actions/core');
const runtimeEnvPath = '/opt/hausgold/Envfile';

// Fetch the current runtime environment bundle and return the parsed object.
// When it does not yet exist we just return an empty object. The file holds
// exported settings, so only the owner may read or write it.
const runtimeEnvBase = () => {
  // Make sure to create the root actions directory
  fs.mkdirSync('/opt/hausgold', { recursive: true })
  if (!fs.existsSync(runtimeEnvPath)) {
    fs.writeFileSync(runtimeEnvPath, '{}', { mode: 0o600 });
  }
  fs.chmodSync(runtimeEnvPath, 0o600);

  return JSON.parse(fs.readFileSync(runtimeEnvPath, 'utf8'));
};

// Build a runtime environment by our own environment and the runtime
// environment. This allows us to overcome the children-parent environment
// barrier.
const runtimeEnv = () => Object.assign({}, process.env, runtimeEnvBase());

// Save the environment variable to the runtime Envfile. This is used by
// hausgold/actions to bundle multiple actions in one execution. This is
// needed because the parent process environment cannot be updated by its
// children. With this approach we make it possible. The Envfile holds the
// exported variables only, never the rest of the process environment.
const exportVariable = (key, val) => {
  core.exportVariable(key, val);
  let env = runtimeEnvBase();
  env[key] = val;
  fs.writeFileSync(runtimeEnvPath, JSON.stringify(env));
};

exports.runtimeEnv = runtimeEnv;
exports.exportVariable = exportVariable;
