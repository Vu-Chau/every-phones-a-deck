// The songs that YouTube Music plays one after another. The deck only reads them when someone asks, and
// keeps the last answer to know which song they mean when they choose one.
const MOST = 200;

export function createQueue({ read, play, resume }) {
  let songs = []; // [{ title, artist }]
  return {
    // `now` is what plays, as Windows says it: { state, label }.
    async list(now) {
      if (!now.label) return 'Nothing is playing';
      const answer = await read(now.label);
      if (!answer) return 'No list for this player';
      songs = answer.songs.slice(0, MOST);
      return { from: answer.from, list: songs.map(({ title, artist }, i) => ({ id: `q${i}`, label: title, detail: artist })) };
    },
    async choose(id, now) {
      const number = Number(/^q(\d{1,3})$/.exec(id)?.[1]);
      const song = songs[number];
      if (!song) return 'This song is gone';
      if (song.title === now.label) return now.state === 'paused' ? resume() : '';
      return play(now.label, number + 1, song.title);
    },
  };
}
export const isInQueue = (id) => /^q\d{1,3}$/.test(id);

// The playlists in the menu of YouTube Music, to choose one while nothing plays. It works the same way.
export function createPlaylists({ read, play }) {
  let names = [];
  return {
    async list() {
      names = (await read()).slice(0, MOST);
      if (!names.length) return 'No playlists found';
      return { from: 'Your playlists', list: names.map((label, i) => ({ id: `p${i}`, label })) };
    },
    async choose(id) {
      const number = Number(/^p(\d{1,3})$/.exec(id)?.[1]);
      return names[number] ? play(number + 1, names[number]) : 'This playlist is gone';
    },
  };
}
export const isPlaylist = (id) => /^p\d{1,3}$/.test(id);
