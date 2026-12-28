/**
 * 菜单抽签独立于可复现的关卡随机流。只记自动生成的上一个值，不存手填种子。
 * 离线浏览器禁用存储或 Web Crypto 时仍可继续玩，重复时有界换一位。
 */
import { generateRandomSeedString } from './rng.js?v=5.1.1';

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const sessionKey='star_legion_last_random_v51';
export function freshSeed(current='') {
  let last, candidate;
  try { last=sessionStorage.getItem(sessionKey); } catch {}
  try {
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(6));
    candidate='STAR-'+Array.from(bytes,n=>alphabet[n%32]).join('');
  } catch {
    candidate=generateRandomSeedString();
  }
  const avoid=String(current).trim().toUpperCase();
  for (let i=0; i<2 && (candidate===last || candidate===avoid); i++) {
    candidate=candidate.slice(0,-1)+alphabet[(alphabet.indexOf(candidate.at(-1))+1)%32];
  }
  try { sessionStorage.setItem(sessionKey,candidate); } catch {}
  return candidate;
}
