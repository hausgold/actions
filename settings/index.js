const lib = require('lib');
const core = require('@actions/core');
const exec = require('@actions/exec');

const app = core.getInput('app', { required: true }).split('/').slice(-1)[0];
const token = core.getInput('clone_token', { required: true });
const secret_key = core.getInput('secret_key', { required: true });

// Mask the clone token, because it is part of the clone URL which shows up
// in git error messages
core.setSecret(token);

const filterList = [
  'AUTH', 'CERTIFICATE', 'CREDENTIAL', 'DSN', 'ENCRYPTION', 'ghp_', 'KEY',
  'PASSWORD', 'PRIVATE', 'SECRET', 'SLACK_.*_CHANNEL', 'TOKEN', 'WEBHOOK',
  'ZAP_URL'
];
const filterPattern = new RegExp(filterList.join('|'), 'i');
const isPrivate = (name) => filterPattern.test(name);

// Return the password of a URL with credentials, or an empty string
const urlPassword = (val) => {
  try {
    return new URL(val).password;
  } catch {
    return '';
  }
};

let stdout = '';
let stderr = '';

// Perform the low-level settings extraction and save the output. The clone
// token and the secret key reach +settings.sh+ through its environment only,
// so they never end up in our process environment or the runtime Envfile.
exec.exec('bash', [`${__dirname}/../settings.sh`, app], {
  env: Object.assign({}, process.env, {
    CLONE_TOKEN: token,
    SECRET_KEY: secret_key
  }),
  silent: true,
  listeners: {
    stdout: (data) => { stdout += data.toString(); },
    stderr: (data) => { stderr += data.toString(); }
  }
}).then(() => {
  // Sanitize the environment variables, then register them for export
  stdout.trim().split(/\n/).forEach((cur) => {
    let parts = cur.trim().split('=');
    let key = parts.shift();
    let val = parts.join('=').replace(/^['"]|['"]$/g, '');

    lib.exportVariable(key, val);

    if (isPrivate(key) && val != '') {
      core.setSecret(val);
    }

    const password = urlPassword(val);
    if (password != '') {
      core.setSecret(password);
    }

    core.info(`exported environment variable: ${key}=${val}`)
  });

  process.exit(0);
}).catch((err) => {
  if (err) {
    core.error(err.message);
    core.error(err.stack);
  }

  stderr.split(/\n/).forEach((line) => core.warning(line));
  process.exit(1);
});
