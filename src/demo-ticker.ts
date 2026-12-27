// Chrome throttles timers in hidden pages but not in workers.
setInterval(() => postMessage(0), 66);
