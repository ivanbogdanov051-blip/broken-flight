// Where the game runs. This is the version for an ordinary web page; the build for IU Arena swaps in arena/host.js.
const PRE = 'bf_';
export const keep = {                                       // what this browser remembers, as text
  get: k => localStorage.getItem(PRE + k),
  set: (k, v) => localStorage.setItem(PRE + k, v),
};
export const fit = s => s;                                  // a saved world may be as big as it is
export const pilot = s => s;                                // people type their own names
// A hidden tab gets no animation frames, but if it is the host the world must go on: a worker keeps time.
export const metronome = f => { new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }))).onmessage = f; };
