// Ticks for Demo Mode. The engine page is hidden, and Chrome slows timers in hidden pages. Worker timers keep pace.
setInterval(() => postMessage(0), 66);
