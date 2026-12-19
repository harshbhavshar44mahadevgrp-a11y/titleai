// Runs in <head> before first paint (see app/layout.tsx) so the saved theme never flashes.
// Dark is the default: a visitor who has never chosen gets dark; a saved choice is kept.
// Kept in a plain module: the server layout needs the string itself, not a client reference.
export const THEME_SCRIPT = `try{var t=localStorage.getItem('tm-theme');document.documentElement.dataset.theme=(t==='dark'||t==='light')?t:'dark'}catch(e){document.documentElement.dataset.theme='dark'}`
