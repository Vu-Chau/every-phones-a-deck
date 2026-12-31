import fs from 'node:fs';

const BIGGEST = 150_000; // bytes, for a cover
const isSong = (song) => /^[\w-]{11}$/.test(song?.id) && /^[\w-]{0,100}$/.test(song.list ?? '') && typeof song.title === 'string' && typeof song.artist === 'string';

// The songs that played last in YouTube Music, so that the phone can offer them again. They stay in this
// one file on the PC. Switched off in the app, the file is deleted.
export function createRecent({ file, most = 20 }) {
  let songs = []; // [{ id, list, title, artist, type, cover }], the newest first, the cover as base64
  let wanted = true;
  try {
    songs = JSON.parse(fs.readFileSync(file, 'utf8')).songs.filter(isSong).slice(0, most);
  } catch { /* the first time */ }

  return {
    list: () => songs,
    find: (id) => songs.find((song) => song.id === id),
    picture(id) {
      const { type, cover } = songs.find((song) => song.id === id) || {};
      return cover && { type, data: Buffer.from(cover, 'base64') };
    },
    add({ id, list, title, artist, picture }) {
      const song = { id, list, title, artist, ...(picture?.data.length < BIGGEST && { type: picture.type, cover: picture.data.toString('base64') }) };
      if (!wanted || !isSong(song) || JSON.stringify(song) === JSON.stringify(songs[0])) return;
      songs = [song, ...songs.filter((one) => one.id !== id && (one.title !== title || one.artist !== artist))].slice(0, most);
      try {
        fs.writeFileSync(file, JSON.stringify({ songs }));
      } catch { /* then it only knows them until it stops */ }
    },
    keep(now) {
      wanted = now;
      if (now) return;
      songs = [];
      fs.rmSync(file, { force: true });
    },
  };
}
