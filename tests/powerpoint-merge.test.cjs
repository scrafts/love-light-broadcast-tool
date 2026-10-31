require('./helpers/register-typescript.cjs');
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const childProcess = require('node:child_process');
const { runPowerPointMerge } = require('../electron/powerpoint-merge.ts');

const fixture = () => {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.killCount = 0;
  child.kill = () => { child.killCount++; child.emit('close', 0); return true; };
  return child;
};

test('times out a stuck merge, kills only its script, and ignores a late success', async () => {
  const child = fixture();
  const spawn = mock.method(childProcess, 'spawn', () => child);
  try {
    await assert.rejects(runPowerPointMerge({ sourcePaths: ['song.pptx'], basePath: 'temporary.pptx' }, 'merge.vbs', 20), /2분.*중단/);
    assert.equal(child.killCount, 1);
    assert.equal(spawn.mock.calls[0].arguments[0], 'cscript.exe');
  } finally { spawn.mock.restore(); }
});

test('successful merges cancel their deadline, including an all-missing blank deck request', async () => {
  const child = fixture();
  const spawn = mock.method(childProcess, 'spawn', () => child);
  try {
    const result = runPowerPointMerge({ sourcePaths: [], basePath: 'temporary.pptx' }, 'merge.vbs', 30);
    child.emit('close', 0);
    await result;
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(child.killCount, 0);
    assert.equal(spawn.mock.calls[0].arguments[1][3], '0');
  } finally { spawn.mock.restore(); }
});

test('merge failures clear the deadline and retain readable error messages', async () => {
  const child = fixture();
  const spawn = mock.method(childProcess, 'spawn', () => child);
  try {
    const result = runPowerPointMerge({ sourcePaths: [], basePath: 'temporary.pptx' }, 'merge.vbs', 30);
    child.stdout.write('__LLBT_ERROR__SAVE_RESULT|1\n');
    child.emit('close', 1);
    await assert.rejects(result, /저장하지 못했습니다/);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(child.killCount, 0);
  } finally { spawn.mock.restore(); }
});

test('keeps empty song slots in the script arguments instead of renumbering later songs', async () => {
  const child = fixture();
  const spawn = mock.method(childProcess, 'spawn', () => child);
  try {
    const result = runPowerPointMerge({ sourcePaths: ['first.pptx', null, 'third.pptx'], basePath: 'temporary.pptx',
      closingSectionName: '봉헌' }, 'merge.vbs');
    const args = spawn.mock.calls[0].arguments[1];
    assert.deepEqual(args.slice(3), ['3', 'first.pptx', '', 'third.pptx', '봉헌', '']);
    child.emit('close', 0);
    await result;
  } finally { spawn.mock.restore(); }
});
