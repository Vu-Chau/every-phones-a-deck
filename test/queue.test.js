import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMusic } from '../src/music.js';
import { createPlaylists, createQueue, isInPlaylists, isInQueue } from '../src/queue.js';

const LIST = { from: 'Evening', songs: [{ title: 'First', artist: 'Someone' }, { title: 'Second', artist: 'Someone' }, { title: 'First', artist: 'Another' }] };

test('it gives the songs that come next, and plays the one that someone chooses', async () => {
  const asked = [];
  const queue = createQueue({
    read: async (title) => (title === 'Elsewhere' ? undefined : LIST),
    play: async (...what) => { asked.push(what); return ''; },
    resume: async () => { asked.push('resume'); return ''; },
  });
  const now = { state: 'playing', label: 'First' };
  assert.equal(await queue.choose('q0', now), 'This song is gone', 'nobody asked for the list yet');
  assert.equal(await queue.list({}), 'Nothing is playing');
  assert.equal(await queue.list({ state: 'playing', label: 'Elsewhere' }), 'No list for this player');
  const { from, list } = await queue.list(now);
  assert.equal(from, 'Evening');
  assert.deepEqual(list.map(({ id, label, detail }) => [id, label, detail].join(' ')), ['q0 First Someone', 'q1 Second Someone', 'q2 First Another']);

  assert.equal(await queue.choose('q1', now), '');
  assert.deepEqual(asked, [['First', 2, 'Second']]);
  await queue.choose('q0', now);
  assert.equal(asked.length, 1, 'it plays already');
  await queue.choose('q0', { ...now, state: 'paused' });
  assert.equal(asked[1], 'resume');
  for (const wrong of ['q3', 'q', 'q-1', 'q1 & more', 'queue', 'q9999']) assert.equal(await queue.choose(wrong, now), 'This song is gone', wrong);
  assert.deepEqual([isInQueue('q12'), isInQueue('queue'), isInQueue('qqqqqqqqqqq')], [true, false, false]);
});

test('the liked songs can be switched off, next to the last ones', () => {
  let look;
  const music = createMusic({ show: (now) => { look = now; }, program: 'Some player', recent: { list: () => [] } });
  music.follows('open');
  assert.deepEqual(look.songs.map(({ id }) => id), ['liked']);
  music.offerLiked(false);
  music.tell();
  assert.deepEqual(look.songs.map(({ id, label }) => [id, label]), [['open', 'Go to Some player']], 'without a song there is only the player itself');
});

test('it opens a playlist, and plays it from the start or from a song', async () => {
  const asked = [];
  const did = (what) => async (...how) => { asked.push([what, ...how]); return ''; };
  let names = ['Rainy Sunday', 'Piano', 'Rainy Sunday', 'Empty'];
  const playlists = createPlaylists({ read: async () => names, open: async (number, name) => { asked.push(['open', number, name]); return name === 'Empty' ? [] : LIST.songs; }, play: did('play'), playFrom: did('from') });
  for (const early of ['p0', 's0', 'whole']) assert.equal(await playlists.choose(early), 'This playlist is gone', 'nobody asked for them yet');
  const all = await playlists.list();
  assert.deepEqual([all.from, all.list.map(({ id, label }) => `${id} ${label}`)], ['Your playlists', ['p0 Rainy Sunday', 'p1 Piano', 'p2 Rainy Sunday', 'p3 Empty']]);
  const { from, list } = await playlists.choose('p2');
  assert.deepEqual([from, list.map(({ id, label, detail }) => [id, label, detail].join(' '))], ['Rainy Sunday', ['whole Play from the start ', 's0 First Someone', 's1 Second Someone', 's2 First Another']]);
  assert.equal(await playlists.choose('s2'), '');
  assert.equal(await playlists.choose('whole'), '');
  assert.equal(await playlists.choose('p3'), 'No songs found');
  assert.deepEqual(asked, [['open', 3, 'Rainy Sunday'], ['from', 3, 'Rainy Sunday', 3, 'First'], ['play', 3, 'Rainy Sunday'], ['open', 4, 'Empty']]);
  for (const wrong of ['s3', 's', 's-1', 's1 & more', 's9999']) assert.equal(await playlists.choose(wrong), 'This song is gone', wrong);
  for (const wrong of ['p4', 'p', 'p-1', 'playlists', 'p9999']) assert.equal(await playlists.choose(wrong), 'This playlist is gone', wrong);
  names = [];
  assert.equal(await playlists.list(), 'No playlists found');
  assert.deepEqual(['p12', 's3', 'whole', 'playlists', 'previous', 'play', 'q1', 'sssssssssss'].map(isInPlaylists), [true, true, true, false, false, false, false, false]);
});
