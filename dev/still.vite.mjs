// Serwer dla kilku osób naraz: czyjś zapis pliku nie przeładowuje cudzej strony w połowie zrzutu.
export default { base: './', optimizeDeps: { exclude: ['@babylonjs/havok'] }, server: { host: '127.0.0.1', hmr: false } };
