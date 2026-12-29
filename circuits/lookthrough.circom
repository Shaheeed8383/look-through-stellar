pragma circom 2.1.9;

include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/comparators.circom";
include "../node_modules/circomlib/circuits/bitify.circom";
include "../node_modules/circomlib/circuits/gates.circom";

// Proves the answer to one question about up to N companies, without revealing people or percentages.
// Company 0 is the target. A company may only be held by a company with a lower index's register, so there are no loops.
// Units: a stake is in basis points (10000 = 100%). Combined totals are scaled so that 100% = SCALE = 10000^4, which
// keeps every division below exact.
template LookThrough(N, L) {
    var LINES = N * L;
    var SCALE = 10000 ** 4;
    // 1/10000 in the field. Every value divided by it is a multiple of 10000, so the result is a whole number.
    var INV = 1 / 10000;

    signal input commitment[N]; // 0 for an unused slot
    signal input shape;         // 2 bits per line: 0 = a person, c = company slot c
    signal input active;        // how many slots are used, 1..N
    signal input limitBps;
    signal input rule;          // 0 multiply, 1 India's majority test, 2 majority test counting direct shares alone
    signal input inclusive;     // 1 "this much or more", 0 "more than this"
    signal input cleared;       // 1 nobody reaches the limit, 0 somebody does

    signal input person[LINES];
    signal input stake[LINES];
    signal input salt[N];

    inclusive * (inclusive - 1) === 0;
    cleared * (cleared - 1) === 0;

    // Which rule
    signal isIndia; signal isMajority; signal byMajority;
    component r1 = IsEqual(); r1.in[0] <== rule; r1.in[1] <== 1; isIndia <== r1.out;
    component r2 = IsEqual(); r2.in[0] <== rule; r2.in[1] <== 2; isMajority <== r2.out;
    component r0 = IsZero(); r0.in <== rule;
    r0.out + isIndia + isMajority === 1;
    byMajority <== isIndia + isMajority;

    component limitBits = Num2Bits(14); limitBits.in <== limitBps;

    // Which slots are used: slot c is used when c < active
    component slot[N];
    signal used[N];
    signal usedCount[N + 1];
    usedCount[0] <== 0;
    component activeBits = Num2Bits(3); activeBits.in <== active;
    for (var c = 0; c < N; c++) {
        slot[c] = LessThan(3);
        slot[c].in[0] <== c;
        slot[c].in[1] <== active;
        used[c] <== slot[c].out;
        usedCount[c + 1] <== usedCount[c] + used[c];
    }
    usedCount[N] === active;
    used[0] === 1;

    // Holders, unpacked
    component shapeBits = Num2Bits(2 * LINES); shapeBits.in <== shape;
    signal heldBy[LINES][N]; // heldBy[i][0] = 1 for a person
    for (var i = 0; i < LINES; i++) {
        var lo = 2 * i;
        var c = i \ L;
        heldBy[i][3] <== shapeBits.out[lo] * shapeBits.out[lo + 1];
        heldBy[i][1] <== shapeBits.out[lo] - heldBy[i][3];
        heldBy[i][2] <== shapeBits.out[lo + 1] - heldBy[i][3];
        heldBy[i][0] <== 1 - shapeBits.out[lo] - shapeBits.out[lo + 1] + heldBy[i][3];
        for (var h = 1; h < N; h++) {
            if (h <= c) heldBy[i][h] === 0;            // no loops
            else heldBy[i][h] * (1 - used[h]) === 0;   // no link to a missing register
        }
    }

    // Registers: opened, complete and well formed
    component stakeBits[LINES];
    component noPerson[LINES];
    component noStake[LINES];
    component hash[N];
    component samePerson[LINES][L];
    signal named[LINES];
    for (var c = 0; c < N; c++) {
        var sum = 0;
        var packed = 0;
        hash[c] = Poseidon(L + 2);
        for (var k = 0; k < L; k++) {
            var i = c * L + k;
            stakeBits[i] = Num2Bits(14); stakeBits[i].in <== stake[i];
            sum += stake[i];
            packed += stake[i] * (1 << (14 * k));
            hash[c].inputs[k] <== person[i];

            noPerson[i] = IsZero(); noPerson[i].in <== person[i];
            noStake[i] = IsZero(); noStake[i].in <== stake[i];
            // Somebody with shares must have an ID. ID 0 with 0% is a blank line.
            // A company line carries no person.
            named[i] <== noPerson[i].out * (1 - noStake[i].out);
            named[i] * heldBy[i][0] === 0;
            (1 - heldBy[i][0]) * (1 - noPerson[i].out) === 0;
            // One line per person, so a majority cannot be split up
            for (var m = 0; m < k; m++) {
                samePerson[i][m] = IsEqual();
                samePerson[i][m].in[0] <== person[i];
                samePerson[i][m].in[1] <== person[c * L + m];
                samePerson[i][m].out * (1 - noPerson[i].out) === 0;
            }
        }
        sum === 10000 * used[c];
        hash[c].inputs[L] <== packed;
        hash[c].inputs[L + 1] <== salt[c];
        used[c] * (commitment[c] - hash[c].out) === 0;
        (1 - used[c]) * commitment[c] === 0;
    }

    // How much of the target each company accounts for, and each person line
    signal share[N];
    component overHalf[LINES];
    signal product[LINES];
    signal counted[LINES];
    signal choose[LINES];
    signal flow[N][LINES];
    share[0] <== SCALE;
    for (var c = 0; c < N; c++) {
        if (c > 0) {
            var total = 0;
            for (var j = 0; j < c * L; j++) {
                flow[c][j] <== heldBy[j][c] * counted[j];
                total += flow[c][j];
            }
            share[c] <== total;
        }
        for (var k = 0; k < L; k++) {
            var i = c * L + k;
            overHalf[i] = LessThan(14); overHalf[i].in[0] <== 5000; overHalf[i].in[1] <== stake[i];
            product[i] <== share[c] * stake[i];
            if (c == 0) {
                choose[i] <== 0;
                counted[i] <== product[i] * INV;
            } else {
                choose[i] <== overHalf[i].out * share[c];
                counted[i] <== product[i] * INV + byMajority * (choose[i] - product[i] * INV);
            }
        }
    }

    // Every person's total, over all chains
    component same[LINES][LINES];
    component reach[LINES];
    component noIndirect[LINES];
    signal mine[LINES];
    signal part[LINES][LINES];
    signal direct[LINES];
    signal hit[LINES];
    signal flagged[LINES];
    signal clean[LINES + 1];
    clean[0] <== 1;
    for (var i = 0; i < LINES; i++) mine[i] <== heldBy[i][0] * counted[i];
    for (var i = 0; i < LINES; i++) {
        var total = 0;
        var indirect = 0;
        for (var j = 0; j < LINES; j++) {
            if (j == i) part[i][j] <== mine[j];
            else {
                if (j < i) { part[i][j] <== same[j][i].out * mine[j]; }
                else {
                    same[i][j] = IsEqual();
                    same[i][j].in[0] <== person[i];
                    same[i][j].in[1] <== person[j];
                    part[i][j] <== same[i][j].out * mine[j];
                }
            }
            total += part[i][j];
            if (j >= L) indirect += part[i][j];
        }
        // total + (1 - inclusive) > limit turns "more than" into "this much or more" on whole numbers
        reach[i] = LessEqThan(64);
        reach[i].in[0] <== limitBps * (SCALE / 10000) + 1 - inclusive;
        reach[i].in[1] <== total;
        noIndirect[i] = IsZero(); noIndirect[i].in <== indirect;
        direct[i] <== isIndia * noIndirect[i].out;
        hit[i] <== reach[i].out * (1 - direct[i]);
        // Blank and company lines share ID 0, but always hold nothing
        flagged[i] <== hit[i] * (1 - noPerson[i].out);
        clean[i + 1] <== clean[i] * (1 - flagged[i]);
    }
    cleared === clean[LINES];
}

component main {public [commitment, shape, active, limitBps, rule, inclusive, cleared]} = LookThrough(4, 6);
