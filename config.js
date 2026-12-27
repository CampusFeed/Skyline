// Every price and count in the game. Money is in thousands: 6 means $6K.
// Change a number, save, and restart the game.
export const SECTORS = ['Downtown', 'Tech', 'Harbor', 'Industrial', 'Entertainment'];
export const TYPES = ['Apartments', 'Shops', 'Offices', 'Hotel'];
export const CAREERS = ['Contractor', 'Banker', 'Finance', 'Realtor', 'Entrepreneur', 'City Planner'];

export const CONFIG = {
  startCash: 20,
  actionsPerTurn: 2,
  maxRounds: 15,
  pieces: [5, 3, 3, 1],        // Apartments, Shops, Offices, Hotel
  sizes: [2, 2, 3, 3],         // squares each type covers
  floorsPerBuilding: 4,

  // Settings by number of players. Sectors are numbers from the SECTORS list above.
  players: {
    6: { sectors: [0, 1, 2, 3, 4], shares: 3, goal: 200, entrepreneurBonus: 3, landCommission: 0 },
    5: { sectors: [0, 1, 2, 3, 4], shares: 3, goal: 200, entrepreneurBonus: 3, landCommission: 1 },
    4: { sectors: [0, 1, 2, 3], shares: 2, goal: 175, entrepreneurBonus: 5, landCommission: 2 },
    3: { sectors: [0, 1, 2], shares: 2, goal: 150, entrepreneurBonus: 5, landCommission: 2 },
  },

  // Three prices each: bank, career, wholesale.
  floor: [
    { bank: 2, career: 1, wholesale: 1 },
    { bank: 4, career: 3, wholesale: 2 },
    { bank: 6, career: 5, wholesale: 4 },
    { bank: 8, career: 6, wholesale: 5 },
  ],
  business: { bank: 7, career: 6, wholesale: 4 },
  license: { bank: 4, career: 3, wholesale: 0 },
  brokerFee: { bank: 2, career: 1, wholesale: 0 },
  saleFee: { bank: 3, career: 2, wholesale: 0 },
  taxHelp: { bank: 3, career: 2, wholesale: 0 },

  land: { 2: 4, 3: 6 },
  landRealtor: { 2: 2, 3: 3 },

  buildOnOthers: 2,
  toll: 2,
  tollBuildings: 2,            // buildings in one sector needed to charge tolls

  income: { apartments: 2, shops: 2, offices: 3, hotel: 2, business: 3, businessInShops: 4, sharesPer1: 2, minimum: 3 },
  interest: { per: 5, max: 5 },
  shareBase: 2,
  sharePerBuilding: 2,
  sharesPerBusiness: 2,

  boom: { floor: 1, hotel: 5, business: 1 },
  unlicensedTax: 1,
  hardTimesCash: 8,
  changeCareer: 5,
  wrongAudit: 5,
  maxDeals: 2,
  maxOffers: 6,                // offers one player can make in a turn, so nobody stalls the game
  auditFromRound: 5,           // the audit question is skipped before this round

  worth: { business: 2, land: 2, building: 2 },
  deck: { boomsPerSector: 2, slumpsPerSector: 1, taxDays: 3, hardTimes: 2 },

  // Seconds before the server answers for a player.
  timers: { offer: 30, audit: 20, bid: 25, tax: 25 },
  botDelay: 1100,              // milliseconds between computer player moves
};
