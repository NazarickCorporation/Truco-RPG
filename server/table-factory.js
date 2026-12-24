'use strict';
/** Cria ou restaura a mesa do jogo certo. Mesa salva sem `gameType` é de antes do Pife: é Truco. */
const { Table } = require('./tables');
const { PifeTable } = require('./pife/table');

const GAMES = { truco: Table, pife: PifeTable };
const classFor = (o) => (Object.hasOwn(GAMES, o.gameType) ? GAMES[o.gameType] : Table);

const createTable = (opts, hooks, config) => new (classFor(opts))(opts, hooks, config);
const tableFromJSON = (data, hooks, config) => classFor(data).fromJSON(data, hooks, config);

module.exports = { createTable, tableFromJSON, GAME_TYPES: Object.keys(GAMES) };
