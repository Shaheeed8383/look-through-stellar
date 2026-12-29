// Made-up companies. 1 Northgate (target), 2 Alder, 3 Birch. Person 777 is Mr X. The salts are fixed so the tests repeat;
// real registers must use newSalt().
const northgate = [
  { company: 2, stake: 3000 }, { company: 3, stake: 2000 },
  { person: 13, stake: 2400 }, { person: 14, stake: 2400 }, { person: 15, stake: 200 },
];
const alder = [{ person: 777, stake: 6000 }, { person: 11, stake: 4000 }];
const birch = (who) => [{ person: who, stake: 4500 }, { person: 12, stake: 5500 }];
export const EXAMPLES = {
  // 18% through Alder and 9% through Birch: 27% in total
  hidden: { 1: { lines: northgate, salt: 1001n }, 2: { lines: alder, salt: 1002n }, 3: { lines: birch(777), salt: 1003n } },
  // Birch belongs to other people, so Mr X stops at 18%
  open: { 1: { lines: northgate, salt: 1001n }, 2: { lines: alder, salt: 1002n }, 3: { lines: birch(16), salt: 1004n } },
};
