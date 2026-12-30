#![no_std]
//! Look-Through: an investor's money reaches a company only after a proof that no hidden person holds too much of it.
//! The people and percentages never appear here. Only fingerprints of the registers, and which company holds which, do.
mod key;
#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine, Bn254G2Affine},
    panic_with_error, token, vec, Address, BytesN, Env, Vec, U256,
};

/// Companies in one case, the target included, and lines in one register. Fixed by the circuit.
pub const MAX_COMPANIES: u32 = 4;
pub const LINES: u32 = 6;

const DAY: u32 = 17_280; // ledgers
const KEEP: u32 = 90 * DAY;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NoSuchCompany = 1,
    NoRegister = 2,
    BadRegister = 3,
    NoSuchCase = 4,
    CaseClosed = 5,
    BadAmount = 6,
    BadDeadline = 7,
    BadCompanyList = 8,
    MissingConsent = 9,
    RegisterChanged = 10,
    BadProof = 11,
    TooEarly = 12,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Company {
    /// Decides which questions the company answers.
    pub owner: Address,
    /// Signs the shareholder register.
    pub secretary: Address,
    /// Where investment money goes.
    pub treasury: Address,
    /// Goes up with every new register. 0 means none yet.
    pub version: u32,
    /// Poseidon fingerprint of the register.
    pub commitment: BytesN<32>,
    /// Per line: the ID of the company holding those shares, or 0 for a person or a blank line.
    pub holders: Vec<u32>,
}

/// Share tests in lib/countries.js, with the law behind each one.
#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Country {
    Nigeria = 0,
    India = 1,
    Turkey = 2,
    Brazil = 3,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Open = 0,
    Cleared = 1,
    Stopped = 2,
    Cancelled = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Case {
    pub investor: Address,
    pub target: u32,
    pub country: Country,
    pub token: Address,
    pub amount: i128,
    /// Paid to the reviewer when a proof is accepted, whatever the answer. Same token.
    pub fee: i128,
    pub reviewer: Address,
    /// Unix time after which the investor can take the money back.
    pub deadline: u64,
    pub status: Status,
    /// Filled in with the answer: the companies looked at, and the register version of each.
    pub companies: Vec<u32>,
    pub versions: Vec<u32>,
}

#[contracttype]
#[derive(Clone)]
pub struct Proof {
    pub a: BytesN<64>,
    pub b: BytesN<128>,
    pub c: BytesN<64>,
}

#[contracttype]
pub enum Key {
    Companies,
    Cases,
    Company(u32),
    Case(u32),
    /// (case, company): the register version the company agreed to be checked on.
    Consent(u32, u32),
}

#[contractevent]
pub struct RegisterSigned {
    #[topic]
    pub company: u32,
    pub version: u32,
}

#[contractevent]
pub struct CaseOpened {
    #[topic]
    pub case: u32,
    #[topic]
    pub target: u32,
    pub country: Country,
    pub amount: i128,
}

#[contractevent]
pub struct Consented {
    #[topic]
    pub case: u32,
    #[topic]
    pub company: u32,
}

#[contractevent]
pub struct CaseEnded {
    #[topic]
    pub case: u32,
    pub status: Status,
}

/// (limit in basis points, counting rule, 1 for "this much or more" and 0 for "more than this")
fn share_test(country: Country) -> (u32, u32, u32) {
    match country {
        Country::Nigeria => (500, 0, 1),
        Country::India => (1000, 1, 1),
        Country::Turkey => (2500, 0, 0),
        Country::Brazil => (2500, 0, 0),
    }
}

#[contract]
pub struct LookThrough;

#[contractimpl]
impl LookThrough {
    pub fn add_company(env: Env, owner: Address, secretary: Address, treasury: Address) -> u32 {
        owner.require_auth();
        let id = next(&env, &Key::Companies);
        let commitment = BytesN::from_array(&env, &[0; 32]);
        let company = Company { owner, secretary, treasury, version: 0, commitment, holders: Vec::new(&env) };
        save(&env, &Key::Company(id), &company);
        id
    }

    /// The company secretary signs a register. `holders` is public; the people and percentages stay off the ledger.
    pub fn sign_register(env: Env, company: u32, commitment: BytesN<32>, holders: Vec<u32>) {
        let mut c = Self::company(env.clone(), company);
        c.secretary.require_auth();
        if holders.len() != LINES || commitment == BytesN::from_array(&env, &[0; 32]) {
            panic_with_error!(&env, Error::BadRegister);
        }
        for h in holders.iter() {
            if h == company {
                panic_with_error!(&env, Error::BadRegister);
            }
            if h != 0 {
                Self::company(env.clone(), h);
            }
        }
        c.version += 1;
        c.commitment = commitment;
        c.holders = holders;
        save(&env, &Key::Company(company), &c);
        RegisterSigned { company, version: c.version }.publish(&env);
    }

    /// The investor locks money against one question about one company, plus a fee for the reviewer who answers it.
    #[allow(clippy::too_many_arguments)]
    pub fn open_case(
        env: Env,
        investor: Address,
        target: u32,
        country: Country,
        token: Address,
        amount: i128,
        fee: i128,
        reviewer: Address,
        deadline: u64,
    ) -> u32 {
        investor.require_auth();
        let total = match amount.checked_add(fee) {
            Some(t) if amount > 0 && fee >= 0 => t,
            _ => panic_with_error!(&env, Error::BadAmount),
        };
        let now = env.ledger().timestamp();
        // At most 60 days, so the case cannot outlive its storage.
        if deadline <= now || deadline > now + 60 * 86_400 {
            panic_with_error!(&env, Error::BadDeadline);
        }
        if Self::company(env.clone(), target).version == 0 {
            panic_with_error!(&env, Error::NoRegister);
        }
        token::TokenClient::new(&env, &token).transfer(&investor, env.current_contract_address(), &total);
        let id = next(&env, &Key::Cases);
        let case = Case {
            investor,
            target,
            country,
            token,
            amount,
            fee,
            reviewer,
            deadline,
            status: Status::Open,
            companies: Vec::new(&env),
            versions: Vec::new(&env),
        };
        save(&env, &Key::Case(id), &case);
        CaseOpened { case: id, target, country, amount }.publish(&env);
        id
    }

    /// A company agrees to be looked through for this one case, on the register it has now.
    pub fn consent(env: Env, case: u32, company: u32) {
        open(&env, case);
        let c = Self::company(env.clone(), company);
        c.owner.require_auth();
        if c.version == 0 {
            panic_with_error!(&env, Error::NoRegister);
        }
        save(&env, &Key::Consent(case, company), &c.version);
        Consented { case, company }.publish(&env);
    }

    /// Ends a case with a proof: pays the company or refunds the investor, and pays the reviewer, all at once. `companies` lists the target first, and every company after all the companies it holds
    /// shares in. Anyone may send it: only somebody holding every register can make the proof, and it only fits the truth.
    pub fn settle(env: Env, case: u32, companies: Vec<u32>, cleared: bool, proof: Proof) {
        let mut k = open(&env, case);
        let (inputs, versions) = question(&env, case, &k, &companies, cleared);
        if !verify(&env, &inputs, &proof) {
            panic_with_error!(&env, Error::BadProof);
        }
        k.status = if cleared { Status::Cleared } else { Status::Stopped };
        k.companies = companies;
        k.versions = versions;
        save(&env, &Key::Case(case), &k);
        let to = if cleared { Self::company(env.clone(), k.target).treasury } else { k.investor.clone() };
        pay(&env, &k, &to, k.amount);
        if k.fee > 0 {
            pay(&env, &k, &k.reviewer, k.fee);
        }
        CaseEnded { case, status: k.status }.publish(&env);
    }

    /// The investor's money and the fee back after the deadline, when no proof came. Anyone may call it.
    pub fn cancel(env: Env, case: u32) {
        let mut k = open(&env, case);
        if env.ledger().timestamp() <= k.deadline {
            panic_with_error!(&env, Error::TooEarly);
        }
        k.status = Status::Cancelled;
        save(&env, &Key::Case(case), &k);
        pay(&env, &k, &k.investor, k.amount + k.fee);
        CaseEnded { case, status: k.status }.publish(&env);
    }

    /// For other contracts: true while a passed check still holds, meaning no company in it has signed a new register.
    pub fn is_clear(env: Env, case: u32) -> bool {
        let k = Self::case(env.clone(), case);
        k.status == Status::Cleared
            && k.companies.iter().zip(k.versions.iter()).all(|(c, v)| Self::company(env.clone(), c).version == v)
    }

    pub fn company(env: Env, id: u32) -> Company {
        env.storage()
            .persistent()
            .get(&Key::Company(id))
            .unwrap_or_else(|| panic_with_error!(&env, Error::NoSuchCompany))
    }

    pub fn case(env: Env, id: u32) -> Case {
        env.storage().persistent().get(&Key::Case(id)).unwrap_or_else(|| panic_with_error!(&env, Error::NoSuchCase))
    }

    /// (limit in basis points, counting rule, 1 for "this much or more" and 0 for "more than this")
    pub fn share_test(_env: Env, country: Country) -> (u32, u32, u32) {
        share_test(country)
    }
}

fn next(env: &Env, counter: &Key) -> u32 {
    let store = env.storage().instance();
    let id = store.get(counter).unwrap_or(0u32) + 1;
    store.set(counter, &id);
    store.extend_ttl(KEEP - DAY, KEEP);
    id
}

fn save<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, value: &T) {
    let store = env.storage().persistent();
    store.set(key, value);
    store.extend_ttl(key, KEEP - DAY, KEEP);
}

fn open(env: &Env, case: u32) -> Case {
    let k = LookThrough::case(env.clone(), case);
    if k.status != Status::Open {
        panic_with_error!(env, Error::CaseClosed);
    }
    k
}

fn pay(env: &Env, k: &Case, to: &Address, amount: i128) {
    token::TokenClient::new(env, &k.token).transfer(&env.current_contract_address(), to, &amount);
}

/// Builds the public half of the proof from what is on the ledger, so the sender cannot choose the question.
fn question(env: &Env, case: u32, k: &Case, companies: &Vec<u32>, cleared: bool) -> (Vec<Bn254Fr>, Vec<u32>) {
    let n = companies.len();
    if n == 0 || n > MAX_COMPANIES || companies.get_unchecked(0) != k.target {
        panic_with_error!(env, Error::BadCompanyList);
    }
    let num = |x: u64| Bn254Fr::from_u256(U256::from_u128(env, x as u128));
    let mut inputs = Vec::new(env);
    let mut versions = Vec::new(env);
    let mut shape = 0u64;
    let mut held = 1u32; // bit c: company c holds shares in an earlier one. The target needs no link.
    for (i, id) in companies.iter().enumerate() {
        let i = i as u32;
        if companies.first_index_of(id) != Some(i) || held & (1 << i) == 0 {
            panic_with_error!(env, Error::BadCompanyList);
        }
        let c = LookThrough::company(env.clone(), id);
        let agreed: u32 = env
            .storage()
            .persistent()
            .get(&Key::Consent(case, id))
            .unwrap_or_else(|| panic_with_error!(env, Error::MissingConsent));
        if agreed != c.version {
            panic_with_error!(env, Error::RegisterChanged);
        }
        for (line, holder) in c.holders.iter().enumerate() {
            if holder != 0 {
                match companies.first_index_of(holder) {
                    Some(h) if h > i => {
                        held |= 1 << h;
                        shape |= (h as u64) << (2 * (i * LINES + line as u32));
                    }
                    _ => panic_with_error!(env, Error::BadCompanyList),
                }
            }
        }
        inputs.push_back(Bn254Fr::from_bytes(c.commitment));
        versions.push_back(c.version);
    }
    for _ in n..MAX_COMPANIES {
        inputs.push_back(num(0));
    }
    let (limit, rule, inclusive) = share_test(k.country);
    for x in [shape, n as u64, limit as u64, rule as u64, inclusive as u64, cleared as u64] {
        inputs.push_back(num(x));
    }
    (inputs, versions)
}

/// Groth16 over BN254, as in Stellar's own example contract. The checking key is part of the code.
fn verify(env: &Env, inputs: &Vec<Bn254Fr>, proof: &Proof) -> bool {
    let bn = env.crypto().bn254();
    let g1 = |b: &[u8; 64]| Bn254G1Affine::from_array(env, b);
    let g2 = |b: &[u8; 128]| Bn254G2Affine::from_array(env, b);
    let mut sum = g1(&key::IC[0]);
    for (x, point) in inputs.iter().zip(key::IC.iter().skip(1)) {
        sum = bn.g1_add(&sum, &bn.g1_mul(&g1(point), &x));
    }
    let a = -Bn254G1Affine::from_bytes(proof.a.clone());
    bn.pairing_check(
        vec![env, a, g1(&key::ALPHA), sum, Bn254G1Affine::from_bytes(proof.c.clone())],
        vec![env, Bn254G2Affine::from_bytes(proof.b.clone()), g2(&key::BETA), g2(&key::GAMMA), g2(&key::DELTA)],
    )
}
