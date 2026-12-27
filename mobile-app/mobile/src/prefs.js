import * as SecureStore from 'expo-secure-store';

const KEY = 'pw_celebrate';
export async function getCelebrate() { return (await SecureStore.getItemAsync(KEY)) !== 'off'; }
export async function setCelebrate(on) { await SecureStore.setItemAsync(KEY, on ? 'on' : 'off'); }

const LANG = 'pw_lang';
export async function getLang() { return SecureStore.getItemAsync(LANG); }
export async function setLang(code) { await SecureStore.setItemAsync(LANG, code); }
