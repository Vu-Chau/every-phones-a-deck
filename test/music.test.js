import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createMusic } from '../src/music.js';
import { createRecent } from '../src/recent.js';

const PNG = Buffer.from('89504e470d0a1a0a00000000', 'hex').toString('base64');

test('the player shows what Windows says', () => {
  const looks = [];
  const music = createMusic({ show: (look) => looks.push(look) });
  const now = () => looks.at(-1);
  music.read('now\tplaying\tĐường về nhà\tBa con mèo\r');
  assert.deepEqual(now(), { state: 'playing', label: 'Đường về nhà', artist: 'Ba con mèo', cover: undefined });
  music.read(`cover\t${PNG}`);
  const { cover } = now();
  assert.ok(cover);
  assert.equal(music.picture().type, 'image/png');
  music.read('now\tpaused\tĐường về nhà\tBa con mèo');
  assert.deepEqual([now().state, now().cover], ['paused', cover]);
  music.read(`cover\t${PNG}`);
  assert.notEqual(now().cover, cover); // so that the phone asks for the new one
  music.read(`cover\t${Buffer.from('<svg onload="x">').toString('base64')}`);
  assert.equal(music.picture(), undefined); // only pictures of a known kind
  music.read('now\tnone\t\t');
  assert.deepEqual(now(), { cover: undefined });
});

test('while nothing plays, it offers the last songs and the liked ones', () => {
  const file = path.join(os.tmpdir(), `deck-recent-${process.pid}.json`);
  const recent = createRecent({ file });
  const looks = [];
  const music = createMusic({ show: (look) => looks.push(look), program: 'Some player', recent });
  const ids = () => looks.at(-1).songs?.map(({ id }) => id);
  const label = (id) => looks.at(-1).songs.find((one) => one.id === id).label;
  music.follows(undefined); // not known yet
  assert.deepEqual([ids(), music.canChoose()], [undefined, false]);
  music.follows('closed');
  assert.deepEqual([ids(), label('open'), music.canChoose()], [['liked', 'open'], 'Open Some player', true]);
  assert.equal(looks.at(-1).state, 'closed'); // so that one tap can open it, if someone chose that

  music.read('now\tplaying\tFirst\tSomeone');
  assert.deepEqual([ids(), music.canChoose()], [undefined, false]);
  music.read(`cover\t${PNG}`);
  music.read('link\tAAAAAAAAAAA\tLM');
  music.read('now\tplaying\tSecond\tSomeone'); // its link never comes, so it can't be played again
  music.read('now\tplaying\tThird\tSomeone');
  music.read('link\tCCCCCCCCCCC\t');
  music.read('now\tnone\t\t');
  music.follows('open');
  assert.deepEqual([ids(), label('AAAAAAAAAAA')], [['liked', 'CCCCCCCCCCC', 'AAAAAAAAAAA'], 'First'], 'an open player is no choice next to songs');
  assert.deepEqual([looks.at(-1).state, looks.at(-1).playlists], [undefined, true]);
  music.follows('closed'); // then its playlists can't be read, and it can be opened
  assert.deepEqual([ids().at(-1), looks.at(-1).playlists], ['open', undefined]);
  assert.equal(recent.picture('AAAAAAAAAAA').type, 'image/png');
  assert.deepEqual(createRecent({ file }).list(), recent.list()); // also after a restart

  music.follows('missing'); // without the app there is nothing to offer
  assert.deepEqual([ids(), music.canChoose()], [undefined, false]);
  recent.keep(false);
  recent.add({ id: 'DDDDDDDDDDD', list: '', title: 'Fourth', artist: 'Someone' });
  assert.deepEqual([recent.list(), fs.existsSync(file)], [[], false]); // switched off in the app
});

test('it keeps the last songs, each one once, and nothing odd', () => {
  const recent = createRecent({ file: path.join(os.tmpdir(), 'no', 'such', 'folder.json'), most: 6 });
  const add = (letter) => recent.add({ id: letter.repeat(11), list: 'LM', title: letter, artist: '' });
  for (const letter of 'ABCDEFGHB') add(letter);
  assert.equal(recent.list().map(({ title }) => title).join(''), 'BHGFED');
  recent.add({ id: 'ZZZZZZZZZZZ', list: 'LM', title: 'G', artist: '' }); // the address was wrong before
  assert.equal(recent.list().map(({ title }) => title).join(''), 'GBHFED');
  recent.add({ id: '"AAAAAAAAA"', list: 'LM', title: 'x', artist: '' });
  recent.add({ id: 'AAAAAAAAAAA', list: 'a&b', title: 'x', artist: '' });
  assert.equal(recent.list().length, 6);
  assert.equal(recent.find('liked'), undefined);
});

test('the time goes on while it plays, and starts again with the next song', () => {
  const looks = [];
  let clock = 1000;
  const music = createMusic({ show: (look) => looks.push(look), clock: () => clock });
  const time = () => (({ position, length, rate }) => [position, length, rate])({ ...looks.at(-1) });
  music.read('now\tplaying\tSong\tArtist');
  music.read('time\t60\t240\t1');
  assert.deepEqual(time(), [60, 240, 1]);
  clock += 5000;
  assert.deepEqual(time(), [65, 240, 1]); // a phone that asks later gets the time of that moment
  music.read('time\t100\t240\t1.5');
  clock += 2000;
  assert.deepEqual(time(), [103, 240, 1.5]);
  clock += 1e6;
  assert.equal(time()[0], 240);
  music.read('now\tpaused\tSong\tArtist');
  music.read('time\t110\t240\t1');
  clock += 5000;
  assert.deepEqual(time(), [110, 240, 1]);
  music.read('now\tplaying\tNext song\tArtist');
  assert.deepEqual(time(), [undefined, undefined, undefined]);
  music.read('time\t'); // a live programme has no end
  assert.deepEqual(time(), [undefined, undefined, undefined]);
});

test('it only looks while the player is on the phone', () => {
  const looks = [];
  let started = 0;
  let stopped = 0;
  let crash;
  const start = (read, onEnd) => {
    started += 1;
    crash = onEnd;
    read('now\tplaying\tSong\tArtist');
    return () => { stopped += 1; };
  };
  const music = createMusic({ show: (look) => looks.push(look), start });
  music.follow(false);
  assert.equal(started, 0);
  music.follow(true);
  music.follow(true);
  assert.deepEqual([started, looks.at(-1).label], [1, 'Song']);
  music.follow(false);
  assert.deepEqual([stopped, looks.at(-1).label], [1, undefined]);
  music.follow(true);
  crash();
  assert.equal(looks.at(-1).label, undefined);
  music.follow(true); // after a crash, the next change starts it again
  assert.deepEqual([started, stopped], [3, 1]);
});
