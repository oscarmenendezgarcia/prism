'use strict';

/** Prism — a port that another program already listens on. */

const net = require('net');

/** What to say when Prism did not start because of it. */
const portTakenMessage = (port) => `Port ${port} is already in use, maybe by another Prism. Nothing was started and no data was touched. Stop what uses it, or choose another port with --port <n>.`;

/**
 * @param {number} port
 * @param {string} host - The address Prism would listen on.
 * @returns {Promise<boolean>}
 */
function isPortTaken(port, host) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', (err) => resolve(err.code === 'EADDRINUSE'));
    probe.listen(port, host, () => probe.close(() => resolve(false)));
  });
}

module.exports = { portTakenMessage, isPortTaken };
