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

// The playlists in the menu of YouTube Music, to choose one while nothing plays. Choosing one opens it, and then
// someone can play it from the start or from one of its songs. It works the same way.
export function createPlaylists({ read, open, play, playFrom }) {
  let names = [];
  let opened; // { number, name, songs }
  const numberIn = (id, letter) => (id.startsWith(letter) && /^.\d{1,3}$/.test(id) ? Number(id.slice(1)) : -1);
  return {
    async list() {
      names = (await read()).slice(0, MOST);
      if (!names.length) return 'No playlists found';
      return { from: 'Your playlists', list: names.map((label, i) => ({ id: `p${i}`, label })) };
    },
    async choose(id) {
      const name = names[numberIn(id, 'p')];
      if (name) {
        const number = numberIn(id, 'p') + 1;
        const songs = (await open(number, name)).slice(0, MOST);
        if (!songs.length) return 'No songs found';
        opened = { number, name, songs };
        return { from: name, list: [{ id: 'whole', label: 'Play from the start', icon: 'resume' }, ...songs.map(({ title, artist }, i) => ({ id: `s${i}`, label: title, detail: artist }))] };
      }
      if (id.startsWith('p') || !opened) return 'This playlist is gone';
      if (id === 'whole') return play(opened.number, opened.name);
      const song = opened.songs[numberIn(id, 's')];
      return song ? playFrom(opened.number, opened.name, numberIn(id, 's') + 1, song.title) : 'This song is gone';
    },
  };
}
export const isInPlaylists = (id) => id === 'whole' || /^[ps]\d{1,3}$/.test(id);
