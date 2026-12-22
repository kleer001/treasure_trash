// Runs `searchWin` off the page: a level in, its answer out.
import { searchWin } from './winSearch.js';

onmessage = e => postMessage(searchWin(e.data));
