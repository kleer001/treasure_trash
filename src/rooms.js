// The level editor's rooms, which the dev server keeps.
import { postJson } from './devPost.js';

const ROOMS = '/rooms';

/** Every room, by id, and the id of the one open, as `{ open, rooms }`. */
export async function loadRooms() {
  const res = await fetch(ROOMS, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${ROOMS}: ${res.status} ${res.statusText}`);
  return res.json();
}

/**
 * Saves `open`, the id of the open room, and `changes`, which maps an id to its room, or to null to
 * delete it. Throws when the save fails.
 */
export const saveRooms = (open, changes) => postJson(ROOMS, { open, rooms: changes });

/**
 * A room as the file keeps it: the level, which way each thing on it faces, the note, and `win`, the
 * keys of a win by the owner as `lurd` letters, or null.
 */
export const roomOf = ({ board, faces }, note, win) =>
  JSON.parse(JSON.stringify({ board, faces: faces && [...faces], note, win }));

/** Which way each thing on `room` faces, as `stageFrom` takes it. */
export const facesOf = room => room.faces && new Map(room.faces);
