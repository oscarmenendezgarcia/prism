'use strict';

/**
 * Which database Prism 2 opens: its own, next to that of a 1.x, which it leaves as it was, or that
 * of a beta of 2.0. And a port already in use, which leaves every one alone.
 *
 * Run with: node --test tests/databaseFile.test.js
 */

const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('child_process');
const { once } = require('node:events');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const { createStore } = require('../src/services/store');
const { locateDatabase } = require('../src/utils/databaseFile');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'cli.js');
const SPACE = { id: 's', name: 'Of 2.0', key: 'S', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };

let dir, children;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-test-database-'));
  children = [];
});
afterEach(async () => {
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    child.kill('SIGKILL');
    await once(child, 'exit');
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

const inDir = (name) => path.join(dir, name);
const files = () => fs.readdirSync(dir).sort();

/** What a 1.x leaves: tasks with their arc and comments inside, and no version. */
const OF_1X = `
  CREATE TABLE spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE tasks (id TEXT PRIMARY KEY, space_id TEXT NOT NULL, column TEXT NOT NULL, title TEXT NOT NULL, comments TEXT, arc TEXT);
  INSERT INTO spaces VALUES ('old', 'Of 1.x', 'x', 'x');
  INSERT INTO tasks VALUES ('t', 'old', 'todo', 'Old task', NULL, 'Billing');`;

/** Another process with prism.db open, as a server has it: with everything still in the log. */
async function serverOn(sql) {
  const child = spawn(process.execPath, ['-e', `
    const db = new (require('better-sqlite3'))(process.argv[1]);
    db.pragma('journal_mode = WAL');
    db.exec(process.argv[2]);
    console.log('ready');
    process.stdin.on('data', (sql) => { db.exec(String(sql)); console.log('done'); });
  `, inDir('prism.db'), sql], { cwd: ROOT, stdio: ['pipe', 'pipe', 'inherit'] });
  children.push(child);
  await once(child.stdout, 'data');
  return child;
}

async function killed(child) {
  child.kill('SIGKILL');
  await once(child, 'exit');
}

function stoppedServer(sql) {
  const db = new Database(inDir('prism.db'));
  db.pragma('journal_mode = WAL');
  db.exec(sql);
  db.close();
}

/** Opens the store and closes it, and gives its spaces and what it said. */
function open(work = () => {}) {
  const said = [];
  const log = console.log;
  console.log = (line) => said.push(line);
  try {
    const store = createStore(dir);
    work(store);
    const spaces = store.listSpaces().map((space) => space.name);
    store.close();
    return { spaces, said: said.join('\n') };
  } finally {
    console.log = log;
  }
}

const versionOf = (name) => {
  const db = new Database(inDir(name), { readonly: true });
  try {
    return db.pragma('user_version', { simple: true });
  } finally {
    db.close();
  }
};

describe('where there was a 1.x', () => {
  test('starts from scratch, says so once, and leaves its database as it was', () => {
    stoppedServer(OF_1X);
    const before = fs.readFileSync(inDir('prism.db'));

    const first = open((store) => store.upsertSpace(SPACE));
    assert.deepEqual(first.spaces, ['Of 2.0']);
    assert.ok(first.said.includes(`starts from scratch: it does not open the data of 1.x, which stays as it was in ${inDir('prism.db')}`), first.said);

    const second = open();
    assert.deepEqual(second.spaces, ['Of 2.0']);
    assert.doesNotMatch(second.said, /from scratch/);
    assert.deepEqual(fs.readFileSync(inDir('prism.db')), before);
    assert.deepEqual(files(), ['prism-2.db', 'prism.db']);
  });

  test('leaves that of one that was killed, with its data still in the log', async () => {
    await killed(await serverOn(OF_1X));
    const read = () => ['prism.db', 'prism.db-wal'].map((name) => fs.readFileSync(inDir(name)));
    const before = read();
    assert.ok(before[1].length > 0);

    assert.deepEqual(open((store) => store.upsertSpace(SPACE)).spaces, ['Of 2.0']);
    assert.deepEqual(read(), before);
  });

  test('leaves that of one that is running, which goes on with it', async () => {
    const old = await serverOn(OF_1X);
    assert.deepEqual(open((store) => store.upsertSpace(SPACE)).spaces, ['Of 2.0']);

    old.stdin.write("INSERT INTO tasks VALUES ('t2', 'old', 'todo', 'Another', NULL, NULL)");
    await once(old.stdout, 'data');
    await killed(old);
    const db = new Database(inDir('prism.db'), { readonly: true });
    assert.deepEqual(db.prepare('SELECT title FROM tasks').pluck().all(), ['Old task', 'Another']);
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all(), ['spaces', 'tasks']);
    db.close();
  });
});

describe('a database of a beta of 2.0, in prism.db', () => {
  const OF_BETA = "CREATE TABLE beta (id TEXT); INSERT INTO beta VALUES ('kept'); PRAGMA user_version = 5";
  const kept = () => {
    const db = new Database(inDir('prism.db'), { readonly: true });
    try {
      return db.prepare('SELECT id FROM beta').pluck().get();
    } finally {
      db.close();
    }
  };

  test('is opened where it is', () => {
    stoppedServer(OF_BETA);
    const { said } = open((store) => store.upsertSpace(SPACE));
    assert.doesNotMatch(said, /from scratch/);
    assert.deepEqual(open().spaces, ['Of 2.0']);
    assert.equal(kept(), 'kept');
    assert.ok(!fs.existsSync(inDir('prism-2.db')));
  });

  test('also if it was killed before its version left the log', async () => {
    await killed(await serverOn(OF_BETA));
    assert.equal(fs.readFileSync(inDir('prism.db')).readInt32BE(60), 0, 'only the log knows');
    assert.deepEqual(open((store) => store.upsertSpace(SPACE)).spaces, ['Of 2.0']);
    assert.equal(kept(), 'kept');
    assert.ok(!fs.existsSync(inDir('prism-2.db')));
  });

  test('one that is broken stops the start, instead of starting from scratch', () => {
    stoppedServer(OF_BETA);
    fs.writeFileSync(inDir('prism.db'), Buffer.alloc(100), { flag: 'r+' });
    assert.throws(() => locateDatabase(dir), /not a database, or is broken/);
    assert.ok(!fs.existsSync(inDir('prism-2.db')));
  });
});

test('a new database takes the name of 2, and one of a newer version keeps its number', () => {
  open();
  assert.deepEqual(files(), ['prism-2.db']);
  assert.equal(versionOf('prism-2.db'), 5);
  const newer = new Database(inDir('prism-2.db'));
  newer.pragma('user_version = 9');
  newer.close();
  open();
  assert.equal(versionOf('prism-2.db'), 9);
});

describe('a port already in use', () => {
  let other, port;
  beforeEach(async () => {
    other = net.createServer().listen(0, '127.0.0.1');
    await once(other, 'listening');
    port = other.address().port;
  });
  afterEach(() => other.close());

  const prism = (...args) => spawnSync(process.execPath, [CLI, ...args, '--port', String(port), '--no-update-check'], {
    encoding: 'utf8', timeout: 15000, env: { ...process.env, HOME: dir, PRISM_HOST: '' },
  });

  test('prism start says so and ends, and makes nothing', () => {
    const result = prism('start', '--data-dir', inDir('data'));
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, new RegExp(`Port ${port} is already in use`));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'not a stack trace');
    assert.deepEqual(files(), []);
  });

  for (const command of ['start', 'init']) {
    test(`prism ${command} does not touch the database of a 1.x, nor of a beta`, () => {
      for (const sql of [OF_1X, 'PRAGMA user_version = 5']) {
        stoppedServer(sql);
        const before = fs.readFileSync(inDir('prism.db'));
        const result = prism(command, '--data-dir', dir);
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, new RegExp(`Port ${port} is already in use`));
        assert.deepEqual(fs.readFileSync(inDir('prism.db')), before);
        assert.deepEqual(files().filter((name) => name !== 'settings.json'), ['prism.db']);
        fs.rmSync(inDir('prism.db'));
      }
    });
  }
});

test('prism init does not take a 1.x that runs here for Prism 2', () => {
  stoppedServer(OF_1X);
  fs.writeFileSync(inDir('prism.pid'), `${process.pid}\n`);
  const result = spawnSync(process.execPath, [CLI, 'init', '--data-dir', dir, '--no-update-check'], { encoding: 'utf8', timeout: 15000, env: { ...process.env, HOME: dir } });
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /a Prism 1\.x is running here/);
  assert.equal(fs.readFileSync(inDir('prism.pid'), 'utf8').trim(), String(process.pid));
  assert.ok(!fs.existsSync(inDir('prism-2.db')));
});
